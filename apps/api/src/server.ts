import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import compression from "compression";
import cors, { type CorsOptions } from "cors";
import express, {
  type ErrorRequestHandler,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import helmet from "helmet";
import hpp from "hpp";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

import authRouter from "./controllers/auth.controller.js";
import feedRouter from "./controllers/feed.controller.js";
import neighborhoodRouter from "./controllers/neighborhood.controller.js";

const app = express();
const isProduction = process.env.NODE_ENV === "production";

/**
 * Trust only the configured number of reverse proxies.
 *
 * In production this API will normally sit behind a load balancer/API gateway.
 * Express must trust that hop count so req.ip uses X-Forwarded-For correctly.
 * Never set this to `true` blindly; that lets clients spoof their source IP.
 */
const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? "1", 10);
app.set("trust proxy", Number.isFinite(trustProxyHops) ? trustProxyHops : 1);

// Remove implementation details from responses.
app.disable("x-powered-by");

/**
 * Express JSON escaping replaces `<`, `>`, and `&` in JSON responses with their
 * Unicode escape sequences. This reduces the blast radius of clients or proxies
 * that accidentally render API JSON as HTML.
 */
app.set("json escape", true);

app.use((req: Request, res: Response, next: NextFunction) => {
  const incomingRequestId = req.header("x-request-id");
  const requestId =
    incomingRequestId && incomingRequestId.length <= 128
      ? incomingRequestId
      : crypto.randomUUID();

  res.locals.requestId = requestId;
  res.setHeader("X-Request-ID", requestId);

  // Padosan API responses can contain private neighborhood and account data.
  res.setHeader("Cache-Control", "no-store");
  next();
});

/**
 * Helmet applies a hardened set of HTTP response headers.
 *
 * This API does not serve browser-rendered pages, so the CSP is intentionally
 * strict. If you later serve Swagger, uploaded media, or public assets from the
 * API domain, relax only the specific directive required by that feature.
 */
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        connectSrc: ["'self'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", "data:", "blob:"],
        objectSrc: ["'none'"],
        scriptSrc: ["'none'"],
        styleSrc: ["'none'"],
        upgradeInsecureRequests: isProduction ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: "same-origin" },
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" },
    strictTransportSecurity: isProduction
      ? {
          maxAge: 63_072_000,
          includeSubDomains: true,
          preload: true,
        }
      : false,
    xFrameOptions: { action: "deny" },
  }),
);

const allowedOrigins = new Set(
  (process.env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

/**
 * Native mobile clients do not use browser CORS, so requests without an Origin
 * header are allowed through without CORS headers. Browser clients, including
 * the Next.js web app, must be explicitly allow-listed in CORS_ALLOWED_ORIGINS.
 */
const corsOptions: CorsOptions = {
  origin(origin, callback) {
    if (!origin) {
      callback(null, false);
      return;
    }

    const localhostOrigin =
      !isProduction &&
      /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);

    if (localhostOrigin || allowedOrigins.has(origin)) {
      callback(null, true);
      return;
    }

    const error = new Error("Origin is not allowed by CORS") as Error & {
      code?: string;
      statusCode?: number;
    };
    error.code = "CORS_ORIGIN_DENIED";
    error.statusCode = 403;
    callback(error);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Authorization",
    "Content-Type",
    "X-Client-Version",
    "X-Device-ID",
    "X-Request-ID",
  ],
  exposedHeaders: ["RateLimit", "RateLimit-Policy", "Retry-After", "X-Request-ID"],
  maxAge: 86_400,
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.use(compression());

// Keep request bodies tight. OTP/auth endpoints need very small JSON payloads.
app.use(
  express.json({
    limit: "64kb",
    strict: true,
    type: ["application/json", "application/*+json"],
  }),
);
app.use(express.urlencoded({ extended: false, limit: "16kb" }));

// Defend against query-string parameter pollution such as ?role=user&role=admin.
app.use(hpp());

app.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({
    ok: true,
    service: "padosan-api",
    timestamp: new Date().toISOString(),
  });
});

const hashRateLimitPart = (value: string) =>
  crypto.createHash("sha256").update(value).digest("hex").slice(0, 32);

const getGlobalRateLimitKey = (req: Request) => {
  const ip = ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown", 56);
  const deviceId = req.header("x-device-id");

  /**
   * Mobile carriers often NAT thousands of devices behind a small IP range.
   * Prefer a stable device identifier when the app supplies one, while still
   * mixing in the IP bucket so one spoofed device ID cannot dominate the quota.
   */
  if (deviceId && /^[a-zA-Z0-9._:-]{16,128}$/.test(deviceId)) {
    return `device:${hashRateLimitPart(deviceId)}:${ip}`;
  }

  return `ip:${ip}`;
};

const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1_500,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: getGlobalRateLimitKey,
  skip: (req) => req.path === "/health",
  /**
   * The in-memory store is acceptable for local development. In production,
   * attach a Redis-backed store so limits are shared across all API instances.
   */
  passOnStoreError: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please retry after a short pause.",
        requestId: res.locals.requestId,
      },
    });
  },
});

app.use("/api", globalApiLimiter);
app.use("/api/auth", authRouter);
app.use("/api/feed", feedRouter);
app.use("/api/neighborhoods", neighborhoodRouter);

// ─── Static: uploaded avatar images ──────────────────────────────────────────
// Served outside /api so they bypass the global rate limiter and JSON parser.
// In production, replace local disk storage with an S3-compatible provider
// (see README) and remove this block entirely — the CDN serves the files.
const avatarUploadDir =
  process.env.AVATAR_UPLOAD_DIR ??
  path.join(process.cwd(), "uploads", "avatars");
fs.mkdirSync(avatarUploadDir, { recursive: true });

app.use(
  "/uploads/avatars",
  express.static(avatarUploadDir, {
    maxAge: "7d",
    etag: true,
    lastModified: true,
    // Prevent serving non-image files that may have been placed in the dir.
    setHeaders(res, filePath) {
      const ext = path.extname(filePath).toLowerCase();
      const mime: Record<string, string> = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
      };
      if (mime[ext]) {
        res.setHeader("Content-Type", mime[ext]);
      }
      // Allow web app to load images even if hosted on a different subdomain.
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    },
  }),
);

app.use((_req: Request, res: Response) => {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "The requested resource was not found.",
      requestId: res.locals.requestId,
    },
  });
});

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const rawStatusCode = typeof err.statusCode === "number" ? err.statusCode : err.status;
  const statusCode =
    typeof rawStatusCode === "number" && rawStatusCode >= 400 && rawStatusCode < 600
      ? rawStatusCode
      : 500;

  const publicMessage =
    statusCode >= 500 ? "Something went wrong." : err.message ?? "Request failed.";

  if (statusCode >= 500) {
    // Replace this with pino/winston plus your log pipeline once the API package exists.
    console.error({
      message: err.message,
      stack: err.stack,
      requestId: res.locals.requestId,
    });
  }

  res.status(statusCode).json({
    error: {
      code: err.code ?? "REQUEST_FAILED",
      message: publicMessage,
      requestId: res.locals.requestId,
    },
  });
};

app.use(errorHandler);

const port = Number.parseInt(process.env.PORT ?? "4000", 10);

if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    console.info(`Padosan API listening on port ${port}`);
  });
}

export default app;
