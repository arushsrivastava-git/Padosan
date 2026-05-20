import crypto from "node:crypto";

import { VerificationChannel, VerificationPurpose } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import multer from "multer";
import { z, type ZodIssue } from "zod";

import { authUserSelect, publicUser, type AuthUser } from "../lib/auth-user.js";
import { avatarStorage, localAvatarKey } from "../lib/avatar-storage.js";
import { prisma } from "../lib/prisma.js";

const router = Router();

const isProduction = process.env.NODE_ENV === "production";
const OTP_LENGTH = 6;
const OTP_TTL_SECONDS = 5 * 60;
const OTP_RESEND_COOLDOWN_SECONDS = 45;
const ACCESS_TOKEN_TTL_SECONDS = readPositiveInt("JWT_ACCESS_TTL_SECONDS", 15 * 60);
const REFRESH_TOKEN_TTL_SECONDS = readPositiveInt("JWT_REFRESH_TTL_SECONDS", 30 * 24 * 60 * 60);
const JWT_ISSUER = process.env.JWT_ISSUER ?? "padosan-api";
const JWT_AUDIENCE = process.env.JWT_AUDIENCE ?? "padosan-client";

const JWT_ACCESS_SECRET = readRequiredSecret("JWT_ACCESS_SECRET", 32);
const JWT_REFRESH_SECRET = readRequiredSecret("JWT_REFRESH_SECRET", 32);
const OTP_PEPPER = readRequiredSecret("OTP_PEPPER", 32);
const OTP_PROVIDER_URL = process.env.OTP_PROVIDER_URL;
const OTP_PROVIDER_TOKEN = process.env.OTP_PROVIDER_TOKEN;
const hasOtpProviderConfig = Boolean(OTP_PROVIDER_URL && OTP_PROVIDER_TOKEN);

const profileUpdateSchema = z
  .object({
    name: z
      .preprocess((value) => normalizeOptionalString(value), z.string().max(120).nullable().optional()),
    displayName: z.preprocess(
      (value) => normalizeOptionalString(value),
      z.string().min(2).max(80).nullable().optional(),
    ),
    avatarUrl: z.preprocess(
      (value) => normalizeOptionalString(value),
      z.string().url().max(2_048).nullable().optional(),
    ),
    bio: z.preprocess(
      (value) => normalizeOptionalString(value),
      z.string().max(280).nullable().optional(),
    ),
  })
  .strict();

if ((OTP_PROVIDER_URL || OTP_PROVIDER_TOKEN) && !hasOtpProviderConfig) {
  throw new Error("OTP_PROVIDER_URL and OTP_PROVIDER_TOKEN must be configured together.");
}

if (isProduction && !hasOtpProviderConfig) {
  throw new Error("Production auth requires OTP_PROVIDER_URL and OTP_PROVIDER_TOKEN.");
}

type AuthenticatedRequest = Request & {
  auth?: {
    userId: string;
    sessionId: string;
    role: string;
    neighborhoodId: string | null;
  };
};

class HttpError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const asyncHandler =
  (handler: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

function readPositiveInt(name: string, fallback: number) {
  const rawValue = process.env[name];
  if (!rawValue) {
    return fallback;
  }

  const parsed = Number.parseInt(rawValue, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function readRequiredSecret(name: string, minLength: number) {
  const value = process.env[name];

  if (!value || value.length < minLength) {
    throw new Error(`${name} must be set and at least ${minLength} characters long.`);
  }

  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getStringField(body: unknown, field: string) {
  if (!isRecord(body) || typeof body[field] !== "string") {
    throw new HttpError(400, "INVALID_REQUEST", `${field} is required.`);
  }

  return body[field].trim();
}

function normalizeOptionalString(value: unknown) {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function zodIssueToMessage(issue: ZodIssue) {
  const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}

function parseProfileUpdate(body: unknown) {
  const parsed = profileUpdateSchema.safeParse(body);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_PROFILE",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  if (Object.keys(parsed.data).length === 0) {
    throw new HttpError(400, "INVALID_PROFILE", "At least one profile field is required.");
  }

  return parsed.data;
}

/**
 * Normalizes Indian mobile numbers to E.164 format.
 *
 * Accepted examples:
 * - 9876543210
 * - 09876543210
 * - 91 98765 43210
 * - +91-98765-43210
 *
 * This intentionally accepts only Indian mobile prefixes 6-9. Landlines should
 * use a separate verification flow if Muhalla later supports them.
 */
function normalizeIndianMobileNumber(input: string) {
  const compact = input.replace(/[^\d+]/g, "");
  let digits = compact.startsWith("+") ? compact.slice(1) : compact;

  if (digits.startsWith("0") && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (digits.startsWith("91") && digits.length === 12) {
    digits = digits.slice(2);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new HttpError(400, "INVALID_PHONE", "Enter a valid Indian mobile number.");
  }

  return `+91${digits}`;
}

function parseQuietOtpBypassPhones(input: string | undefined) {
  const phones = new Set<string>();

  for (const rawValue of (input ?? "").split(",")) {
    const value = rawValue.trim();

    if (!value) {
      continue;
    }

    try {
      phones.add(normalizeIndianMobileNumber(value));
    } catch (error) {
      throw new Error("QUIET_OTP_BYPASS_PHONES must contain valid Indian mobile numbers.", {
        cause: error,
      });
    }
  }

  return phones;
}

const quietOtpBypassPhones = parseQuietOtpBypassPhones(process.env.QUIET_OTP_BYPASS_PHONES);

function shouldQuietlyBypassOtp(phone: string) {
  return !isProduction && quietOtpBypassPhones.has(phone);
}

function normalizeChannel(input: unknown) {
  if (input === undefined || input === null || input === "") {
    return VerificationChannel.SMS;
  }

  if (input === VerificationChannel.SMS || input === VerificationChannel.WHATSAPP) {
    return input;
  }

  throw new HttpError(400, "INVALID_CHANNEL", "channel must be SMS or WHATSAPP.");
}

function normalizeOtp(input: string) {
  const otp = input.trim();

  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(otp)) {
    throw new HttpError(400, "INVALID_OTP", `otp must be a ${OTP_LENGTH}-digit code.`);
  }

  return otp;
}

function generateOtp() {
  if (process.env.NODE_ENV === "test" && process.env.TEST_OTP_CODE) {
    if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(process.env.TEST_OTP_CODE)) {
      throw new Error(`TEST_OTP_CODE must be a ${OTP_LENGTH}-digit code.`);
    }

    return process.env.TEST_OTP_CODE;
  }

  const min = 10 ** (OTP_LENGTH - 1);
  const max = 10 ** OTP_LENGTH;
  return String(crypto.randomInt(min, max));
}

/**
 * OTPs are low-entropy secrets, so the database never stores the raw code or a
 * plain hash. HMAC with a server-side pepper prevents offline guessing from a
 * database-only leak. Keep OTP_PEPPER outside the database and rotate it like a
 * credential if exposed.
 */
function hashOtp(
  phone: string,
  otp: string,
  purpose: VerificationPurpose = VerificationPurpose.LOGIN,
) {
  return crypto
    .createHmac("sha256", OTP_PEPPER)
    .update(`${purpose}:${phone}:${otp}`)
    .digest("hex");
}

function secureEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function maskPhone(phone: string) {
  return phone.replace(/^(\+91)(\d{2})\d{5}(\d{3})$/, "$1$2*****$3");
}

function getClientIp(req: Request) {
  return req.ip ?? req.socket.remoteAddress ?? null;
}

function getUserAgent(req: Request) {
  const userAgent = req.header("user-agent");
  return userAgent ? userAgent.slice(0, 512) : null;
}

function getDeviceId(req: Request) {
  const deviceId = req.header("x-device-id");
  return deviceId && /^[a-zA-Z0-9._:-]{16,128}$/.test(deviceId) ? deviceId : null;
}

function hashRateLimitPart(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex").slice(0, 32);
}

function hashRefreshToken(refreshToken: string) {
  return crypto.createHmac("sha256", JWT_REFRESH_SECRET).update(refreshToken).digest("hex");
}

function hashDeviceId(deviceId: string | null) {
  return deviceId
    ? crypto.createHash("sha256").update(deviceId).digest("hex")
    : null;
}

function getPhoneAwareRateLimitKey(req: Request) {
  const ip = ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown", 56);

  try {
    const phone = normalizeIndianMobileNumber(getStringField(req.body, "phone"));
    return `${hashRateLimitPart(phone)}:${ip}`;
  } catch {
    return `invalid-phone:${ip}`;
  }
}

const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: getPhoneAwareRateLimitKey,
  passOnStoreError: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: "OTP_REQUEST_RATE_LIMITED",
        message: "Too many OTP requests. Please wait before trying again.",
        requestId: res.locals.requestId,
      },
    });
  },
});

const otpVerifyLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: getPhoneAwareRateLimitKey,
  passOnStoreError: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: "OTP_VERIFY_RATE_LIMITED",
        message: "Too many verification attempts. Please request a new code later.",
        requestId: res.locals.requestId,
      },
    });
  },
});

async function deliverOtp(params: {
  phone: string;
  otp: string;
  channel: VerificationChannel;
  requestId: string;
}) {
  /**
   * Local development escape hatch. This is deliberately disabled in
   * production so OTPs never appear in logs or HTTP responses by accident.
   */
  if (!hasOtpProviderConfig) {
    if (process.env.NODE_ENV === "test") {
      return;
    }

    if (!isProduction) {
      console.info(`[auth] OTP for ${maskPhone(params.phone)} is ${params.otp}`);
      return;
    }

    throw new Error("OTP delivery provider is not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);

  try {
    const response = await fetch(OTP_PROVIDER_URL!, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OTP_PROVIDER_TOKEN!}`,
        "Content-Type": "application/json",
        "X-Request-ID": params.requestId,
      },
      body: JSON.stringify({
        to: params.phone,
        channel: params.channel,
        template: "PADOSAN_LOGIN_OTP",
        variables: {
          otp: params.otp,
          ttlMinutes: Math.ceil(OTP_TTL_SECONDS / 60),
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`OTP provider returned ${response.status}`);
    }
  } finally {
    clearTimeout(timeout);
  }
}

function signTokenPair(user: AuthUser, sessionId: string) {
  const commonOptions: Pick<SignOptions, "algorithm" | "audience" | "issuer"> = {
    algorithm: "HS256",
    audience: JWT_AUDIENCE,
    issuer: JWT_ISSUER,
  };

  const accessToken = jwt.sign(
    {
      typ: "access",
      role: user.role,
      neighborhoodId: user.neighborhoodId,
      sid: sessionId,
    },
    JWT_ACCESS_SECRET,
    {
      ...commonOptions,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      jwtid: crypto.randomUUID(),
      subject: user.id,
    },
  );

  const refreshToken = jwt.sign(
    {
      typ: "refresh",
      sid: sessionId,
    },
    JWT_REFRESH_SECRET,
    {
      ...commonOptions,
      expiresIn: REFRESH_TOKEN_TTL_SECONDS,
      jwtid: crypto.randomUUID(),
      subject: user.id,
    },
  );

  return {
    accessToken,
    refreshToken,
    tokenType: "Bearer",
    accessTokenExpiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenExpiresInSeconds: REFRESH_TOKEN_TTL_SECONDS,
  };
}

function verifyJwt(token: string, expectedType: "access" | "refresh") {
  const secret = expectedType === "access" ? JWT_ACCESS_SECRET : JWT_REFRESH_SECRET;
  let decoded: string | JwtPayload;

  try {
    decoded = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      audience: JWT_AUDIENCE,
      issuer: JWT_ISSUER,
    });
  } catch {
    throw new HttpError(401, "INVALID_TOKEN", "Invalid or expired session token.");
  }

  if (typeof decoded !== "object" || decoded === null) {
    throw new HttpError(401, "INVALID_TOKEN", "Invalid session token.");
  }

  const payload = decoded as JwtPayload & { typ?: string; role?: string; sid?: string };

  if (payload.typ !== expectedType || typeof payload.sub !== "string" || typeof payload.sid !== "string") {
    throw new HttpError(401, "INVALID_TOKEN", "Invalid session token.");
  }

  return payload;
}

function readBearerToken(req: Request) {
  const authorization = req.header("authorization");

  if (!authorization) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  const [scheme, token] = authorization.split(" ");

  if (scheme !== "Bearer" || !token) {
    throw new HttpError(401, "INVALID_AUTHORIZATION_HEADER", "Use a Bearer token.");
  }

  return token;
}

async function loadActiveUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: authUserSelect,
  });

  if (!user || !user.isActive) {
    throw new HttpError(401, "SESSION_REVOKED", "Session is no longer valid.");
  }

  return user;
}

async function loadActiveSession(params: { sessionId: string; userId: string }) {
  const session = await prisma.authSession.findFirst({
    where: {
      id: params.sessionId,
      userId: params.userId,
    },
    select: {
      id: true,
      userId: true,
      refreshTokenHash: true,
      expiresAt: true,
      revokedAt: true,
      createdAt: true,
      lastUsedAt: true,
    },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    throw new HttpError(401, "SESSION_REVOKED", "Session is no longer valid.");
  }

  return session;
}

async function createSessionTokens(params: { user: AuthUser; req: Request }) {
  const sessionId = crypto.randomUUID();
  const tokens = signTokenPair(params.user, sessionId);
  const now = new Date();

  await prisma.authSession.create({
    data: {
      id: sessionId,
      userId: params.user.id,
      refreshTokenHash: hashRefreshToken(tokens.refreshToken),
      deviceIdHash: hashDeviceId(getDeviceId(params.req)),
      ipAddress: getClientIp(params.req),
      userAgent: getUserAgent(params.req),
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    },
  });

  return tokens;
}

function publicSession(session: {
  id: string;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  userAgent: string | null;
  ipAddress: string | null;
}) {
  return {
    id: session.id,
    createdAt: session.createdAt,
    lastUsedAt: session.lastUsedAt,
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    userAgent: session.userAgent,
    ipAddress: session.ipAddress,
  };
}

export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const token = readBearerToken(req);
  const payload = verifyJwt(token, "access");
  const user = await loadActiveUser(payload.sub as string);
  await loadActiveSession({
    sessionId: payload.sid as string,
    userId: user.id,
  });

  (req as AuthenticatedRequest).auth = {
    userId: user.id,
    sessionId: payload.sid as string,
    role: user.role,
    neighborhoodId: user.neighborhoodId,
  };

  next();
});

const requestOtp = asyncHandler(async (req: Request, res: Response) => {
  const phone = normalizeIndianMobileNumber(getStringField(req.body, "phone"));
  const channel = normalizeChannel(isRecord(req.body) ? req.body.channel : undefined);
  const now = new Date();

  const recentVerification = await prisma.verification.findFirst({
    where: {
      phone,
      purpose: VerificationPurpose.LOGIN,
      consumedAt: null,
      verifiedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (recentVerification) {
    const secondsSinceLastOtp = Math.floor(
      (now.getTime() - recentVerification.createdAt.getTime()) / 1000,
    );

    if (secondsSinceLastOtp < OTP_RESEND_COOLDOWN_SECONDS) {
      res.status(202).json({
        message: "If this phone number can receive OTPs, a verification code has been sent.",
        retryAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS - secondsSinceLastOtp,
      });
      return;
    }
  }

  const otp = generateOtp();
  const existingUser = await prisma.user.findUnique({
    where: { phone },
    select: { id: true },
  });

  /**
   * Keep one active login OTP per phone number. Consuming earlier rows prevents
   * users from logging in with stale codes after requesting a newer one.
   */
  await prisma.verification.updateMany({
    where: {
      phone,
      purpose: VerificationPurpose.LOGIN,
      consumedAt: null,
      verifiedAt: null,
    },
    data: { consumedAt: now },
  });

  const verification = await prisma.verification.create({
    data: {
      phone,
      userId: existingUser?.id,
      channel,
      purpose: VerificationPurpose.LOGIN,
      otpHash: hashOtp(phone, otp),
      expiresAt: new Date(now.getTime() + OTP_TTL_SECONDS * 1000),
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    },
    select: { id: true },
  });

  if (!shouldQuietlyBypassOtp(phone)) {
    try {
      await deliverOtp({
        phone,
        otp,
        channel,
        requestId: String(res.locals.requestId ?? ""),
      });
    } catch (error) {
      await prisma.verification.update({
        where: { id: verification.id },
        data: { consumedAt: new Date() },
      });
      throw error;
    }
  }

  res.status(202).json({
    message: "If this phone number can receive OTPs, a verification code has been sent.",
    expiresInSeconds: OTP_TTL_SECONDS,
  });
});

const verifyOtp = asyncHandler(async (req: Request, res: Response) => {
  const phone = normalizeIndianMobileNumber(getStringField(req.body, "phone"));
  const otp = normalizeOtp(getStringField(req.body, "otp"));
  const now = new Date();

  const verification = await prisma.verification.findFirst({
    where: {
      phone,
      purpose: VerificationPurpose.LOGIN,
      consumedAt: null,
      verifiedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      otpHash: true,
      attempts: true,
      maxAttempts: true,
    },
  });

  if (!verification) {
    throw new HttpError(401, "INVALID_OR_EXPIRED_OTP", "Invalid or expired OTP.");
  }

  if (verification.attempts >= verification.maxAttempts) {
    await prisma.verification.update({
      where: { id: verification.id },
      data: { consumedAt: now },
    });
    throw new HttpError(429, "OTP_ATTEMPTS_EXCEEDED", "Please request a new OTP.");
  }

  const attemptRecorded = await prisma.verification.updateMany({
    where: {
      id: verification.id,
      consumedAt: null,
      verifiedAt: null,
      expiresAt: { gt: now },
    },
    data: {
      attempts: { increment: 1 },
    },
  });

  if (attemptRecorded.count !== 1) {
    throw new HttpError(401, "INVALID_OR_EXPIRED_OTP", "Invalid or expired OTP.");
  }

  const validOtp = shouldQuietlyBypassOtp(phone)
    || secureEqual(hashOtp(phone, otp), verification.otpHash);

  if (!validOtp) {
    if (verification.attempts + 1 >= verification.maxAttempts) {
      await prisma.verification.update({
        where: { id: verification.id },
        data: { consumedAt: new Date() },
      });
    }

    throw new HttpError(401, "INVALID_OR_EXPIRED_OTP", "Invalid or expired OTP.");
  }

  const existingUser = await prisma.user.findUnique({
    where: { phone },
    select: {
      id: true,
      isActive: true,
    },
  });

  if (existingUser && !existingUser.isActive) {
    await prisma.verification.update({
      where: { id: verification.id },
      data: {
        verifiedAt: new Date(),
        consumedAt: new Date(),
        userId: existingUser.id,
      },
    });
    throw new HttpError(403, "ACCOUNT_UNAVAILABLE", "This account is not available.");
  }

  const user = await prisma.$transaction(async (tx) => {
    const authedUser = await tx.user.upsert({
      where: { phone },
      create: {
        phone,
        phoneVerifiedAt: new Date(),
      },
      update: {
        phoneVerifiedAt: new Date(),
      },
      select: authUserSelect,
    });

    const consumed = await tx.verification.updateMany({
      where: {
        id: verification.id,
        consumedAt: null,
        verifiedAt: null,
      },
      data: {
        verifiedAt: new Date(),
        consumedAt: new Date(),
        userId: authedUser.id,
      },
    });

    if (consumed.count !== 1) {
      throw new HttpError(401, "INVALID_OR_EXPIRED_OTP", "Invalid or expired OTP.");
    }

    return authedUser;
  });

  res.status(200).json({
    user: publicUser(user),
    tokens: await createSessionTokens({ user, req }),
  });
});

const refreshSession = asyncHandler(async (req: Request, res: Response) => {
  const refreshToken = getStringField(req.body, "refreshToken");
  const payload = verifyJwt(refreshToken, "refresh");
  const session = await loadActiveSession({
    sessionId: payload.sid as string,
    userId: payload.sub as string,
  });

  const presentedTokenHash = hashRefreshToken(refreshToken);

  if (!secureEqual(presentedTokenHash, session.refreshTokenHash)) {
    await prisma.authSession.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokeReason: "refresh_token_reuse",
      },
    });

    throw new HttpError(401, "SESSION_REVOKED", "Session is no longer valid.");
  }

  const user = await loadActiveUser(payload.sub as string);
  const tokens = signTokenPair(user, session.id);
  const now = new Date();

  const rotated = await prisma.authSession.updateMany({
    where: {
      id: session.id,
      userId: user.id,
      refreshTokenHash: presentedTokenHash,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    data: {
      refreshTokenHash: hashRefreshToken(tokens.refreshToken),
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    },
  });

  if (rotated.count !== 1) {
    await prisma.authSession.updateMany({
      where: {
        id: session.id,
        userId: user.id,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
        revokeReason: "refresh_token_reuse",
      },
    });

    throw new HttpError(401, "SESSION_REVOKED", "Session is no longer valid.");
  }

  res.status(200).json({
    user: publicUser(user),
    tokens,
  });
});

const logoutCurrentSession = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  await prisma.authSession.updateMany({
    where: {
      id: auth.sessionId,
      userId: auth.userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
      revokeReason: "logout",
    },
  });

  res.status(204).send();
});

const listSessions = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  const sessions = await prisma.authSession.findMany({
    where: {
      userId: auth.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { lastUsedAt: "desc" },
    take: 20,
    select: {
      id: true,
      createdAt: true,
      lastUsedAt: true,
      expiresAt: true,
      revokedAt: true,
      userAgent: true,
      ipAddress: true,
    },
  });

  res.status(200).json({
    items: sessions.map((session) => ({
      ...publicSession(session),
      isCurrent: session.id === auth.sessionId,
    })),
  });
});

const revokeSession = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;
  const sessionId = req.params.id;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  if (typeof sessionId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) {
    throw new HttpError(400, "INVALID_SESSION_ID", "Session id is invalid.");
  }

  const revoked = await prisma.authSession.updateMany({
    where: {
      id: sessionId,
      userId: auth.userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
      revokeReason: sessionId === auth.sessionId ? "logout" : "user_revoked",
    },
  });

  if (revoked.count !== 1) {
    throw new HttpError(404, "SESSION_NOT_FOUND", "Session was not found.");
  }

  res.status(204).send();
});

const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  const input = parseProfileUpdate(req.body);
  const user = await prisma.user.update({
    where: { id: auth.userId },
    data: input,
    select: authUserSelect,
  });

  res.status(200).json({
    user: publicUser(user),
  });
});

const requestPhoneChange = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  const phone = normalizeIndianMobileNumber(getStringField(req.body, "phone"));
  const channel = normalizeChannel(isRecord(req.body) ? req.body.channel : undefined);
  const now = new Date();
  const currentUser = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { phone: true },
  });

  if (!currentUser) {
    throw new HttpError(401, "SESSION_REVOKED", "Session is no longer valid.");
  }

  if (phone === currentUser.phone) {
    throw new HttpError(400, "PHONE_UNCHANGED", "Enter a different phone number.");
  }

  const existingUser = await prisma.user.findUnique({
    where: { phone },
    select: { id: true },
  });

  if (existingUser) {
    throw new HttpError(409, "PHONE_UNAVAILABLE", "This phone number cannot be used.");
  }

  const recentVerification = await prisma.verification.findFirst({
    where: {
      userId: auth.userId,
      phone,
      purpose: VerificationPurpose.PHONE_CHANGE,
      consumedAt: null,
      verifiedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (recentVerification) {
    const secondsSinceLastOtp = Math.floor(
      (now.getTime() - recentVerification.createdAt.getTime()) / 1000,
    );

    if (secondsSinceLastOtp < OTP_RESEND_COOLDOWN_SECONDS) {
      res.status(202).json({
        message: "If this phone number can receive OTPs, a verification code has been sent.",
        retryAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS - secondsSinceLastOtp,
      });
      return;
    }
  }

  await prisma.verification.updateMany({
    where: {
      userId: auth.userId,
      purpose: VerificationPurpose.PHONE_CHANGE,
      consumedAt: null,
      verifiedAt: null,
    },
    data: { consumedAt: now },
  });

  const otp = generateOtp();
  const verification = await prisma.verification.create({
    data: {
      phone,
      userId: auth.userId,
      channel,
      purpose: VerificationPurpose.PHONE_CHANGE,
      otpHash: hashOtp(phone, otp, VerificationPurpose.PHONE_CHANGE),
      expiresAt: new Date(now.getTime() + OTP_TTL_SECONDS * 1000),
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    },
    select: { id: true },
  });

  if (!shouldQuietlyBypassOtp(phone)) {
    try {
      await deliverOtp({
        phone,
        otp,
        channel,
        requestId: String(res.locals.requestId ?? ""),
      });
    } catch (error) {
      await prisma.verification.update({
        where: { id: verification.id },
        data: { consumedAt: new Date() },
      });
      throw error;
    }
  }

  res.status(202).json({
    message: "If this phone number can receive OTPs, a verification code has been sent.",
    expiresInSeconds: OTP_TTL_SECONDS,
  });
});

const verifyPhoneChange = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  const phone = normalizeIndianMobileNumber(getStringField(req.body, "phone"));
  const otp = normalizeOtp(getStringField(req.body, "otp"));
  const now = new Date();

  const verification = await prisma.verification.findFirst({
    where: {
      userId: auth.userId,
      phone,
      purpose: VerificationPurpose.PHONE_CHANGE,
      consumedAt: null,
      verifiedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      otpHash: true,
      attempts: true,
      maxAttempts: true,
    },
  });

  if (!verification) {
    throw new HttpError(401, "INVALID_OR_EXPIRED_OTP", "Invalid or expired OTP.");
  }

  if (verification.attempts >= verification.maxAttempts) {
    await prisma.verification.update({
      where: { id: verification.id },
      data: { consumedAt: now },
    });
    throw new HttpError(429, "OTP_ATTEMPTS_EXCEEDED", "Please request a new OTP.");
  }

  const attemptRecorded = await prisma.verification.updateMany({
    where: {
      id: verification.id,
      consumedAt: null,
      verifiedAt: null,
      expiresAt: { gt: now },
    },
    data: {
      attempts: { increment: 1 },
    },
  });

  if (attemptRecorded.count !== 1) {
    throw new HttpError(401, "INVALID_OR_EXPIRED_OTP", "Invalid or expired OTP.");
  }

  const validOtp = shouldQuietlyBypassOtp(phone)
    || secureEqual(
      hashOtp(phone, otp, VerificationPurpose.PHONE_CHANGE),
      verification.otpHash,
    );

  if (!validOtp) {
    if (verification.attempts + 1 >= verification.maxAttempts) {
      await prisma.verification.update({
        where: { id: verification.id },
        data: { consumedAt: new Date() },
      });
    }

    throw new HttpError(401, "INVALID_OR_EXPIRED_OTP", "Invalid or expired OTP.");
  }

  const user = await prisma.$transaction(async (tx) => {
    const existingUser = await tx.user.findUnique({
      where: { phone },
      select: { id: true },
    });

    if (existingUser && existingUser.id !== auth.userId) {
      throw new HttpError(409, "PHONE_UNAVAILABLE", "This phone number cannot be used.");
    }

    const consumed = await tx.verification.updateMany({
      where: {
        id: verification.id,
        consumedAt: null,
        verifiedAt: null,
      },
      data: {
        verifiedAt: new Date(),
        consumedAt: new Date(),
      },
    });

    if (consumed.count !== 1) {
      throw new HttpError(401, "INVALID_OR_EXPIRED_OTP", "Invalid or expired OTP.");
    }

    return tx.user.update({
      where: { id: auth.userId },
      data: {
        phone,
        phoneVerifiedAt: new Date(),
      },
      select: authUserSelect,
    });
  });

  res.status(200).json({
    user: publicUser(user),
  });
});

const me = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  const user = await loadActiveUser(auth.userId);

  res.status(200).json({
    user: publicUser(user),
  });
});

// ─── Avatar upload ───────────────────────────────────────────────────────────

const ALLOWED_AVATAR_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
    files: 1,
  },
  fileFilter(_req, file, callback) {
    if (ALLOWED_AVATAR_MIME_TYPES.has(file.mimetype)) {
      callback(null, true);
    } else {
      callback(
        new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Only JPEG, PNG, WebP, and GIF images are accepted."),
      );
    }
  },
});

const uploadAvatar = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  if (!req.file) {
    throw new HttpError(400, "MISSING_FILE", "No image file was provided.");
  }

  // Delete the previous locally-stored avatar so uploads directory doesn't grow unbounded.
  const existingUser = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { avatarUrl: true },
  });
  const oldKey = localAvatarKey(existingUser?.avatarUrl ?? null);

  const { url } = await avatarStorage.store(req.file.buffer, req.file.mimetype);

  const user = await prisma.user.update({
    where: { id: auth.userId },
    data: { avatarUrl: url },
    select: authUserSelect,
  });

  if (oldKey) {
    // Fire-and-forget cleanup — don't block the response.
    void avatarStorage.remove(oldKey);
  }

  res.status(200).json({ user: publicUser(user) });
});

const deleteAvatar = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  const existingUser = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { avatarUrl: true },
  });

  const user = await prisma.user.update({
    where: { id: auth.userId },
    data: { avatarUrl: null },
    select: authUserSelect,
  });

  const oldKey = localAvatarKey(existingUser?.avatarUrl ?? null);
  if (oldKey) void avatarStorage.remove(oldKey);

  res.status(200).json({ user: publicUser(user) });
});

// ─── Routes ──────────────────────────────────────────────────────────────────

router.post("/otp/request", otpRequestLimiter, requestOtp);
router.post("/otp/verify", otpVerifyLimiter, verifyOtp);
router.post("/refresh", refreshSession);
router.post("/logout", requireAuth, logoutCurrentSession);
router.get("/sessions", requireAuth, listSessions);
router.delete("/sessions/:id", requireAuth, revokeSession);
router.patch("/me", requireAuth, updateProfile);
router.post("/me/avatar", requireAuth, avatarUpload.single("avatar"), uploadAvatar);
router.delete("/me/avatar", requireAuth, deleteAvatar);
router.post("/phone-change/request", requireAuth, otpRequestLimiter, requestPhoneChange);
router.post("/phone-change/verify", requireAuth, otpVerifyLimiter, verifyPhoneChange);
router.get("/me", requireAuth, me);

export default router;
