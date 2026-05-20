import crypto from "node:crypto";

import {
  NeighborhoodJoinStatus,
  NeighborhoodVerificationMethod,
  type Prisma,
} from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { z, type ZodIssue } from "zod";

import { requireAuth } from "./auth.controller.js";
import { authUserSelect, publicNeighborhood, publicUser } from "../lib/auth-user.js";
import { prisma } from "../lib/prisma.js";

const router = Router();
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 25;

type AuthenticatedRequest = Request & {
  auth?: {
    userId: string;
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

const neighborhoodQuerySchema = z
  .object({
    q: z.preprocess((value) => {
      if (value === undefined) {
        return undefined;
      }

      if (typeof value !== "string") {
        return value;
      }

      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }, z.string().min(2).max(120).optional()),
    limit: z.preprocess((value) => {
      if (value === undefined) {
        return undefined;
      }

      return typeof value === "string" ? value.trim() : value;
    }, z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT)),
  })
  .strict();

const paramsSchema = z.object({
  id: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
});

const joinBodySchema = z.discriminatedUnion("verificationMethod", [
  z
    .object({
      verificationMethod: z.literal(NeighborhoodVerificationMethod.PINCODE),
      pincode: z.preprocess((value) => {
        if (typeof value !== "string") {
          return value;
        }

        return value.replace(/\D/g, "");
      }, z.string().regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit pincode.")),
    })
    .strict(),
  z
    .object({
      verificationMethod: z.literal(NeighborhoodVerificationMethod.LOCATION),
      latitude: z.coerce.number().min(-90).max(90),
      longitude: z.coerce.number().min(-180).max(180),
    })
    .strict(),
  z
    .object({
      verificationMethod: z.literal(NeighborhoodVerificationMethod.INVITE_CODE),
      inviteCode: z.string().trim().min(6).max(80),
    })
    .strict(),
]);

function zodIssueToMessage(issue: ZodIssue) {
  const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}

function parseNeighborhoodQuery(query: unknown) {
  const parsed = neighborhoodQuerySchema.safeParse(query);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_NEIGHBORHOOD_QUERY",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

function parseParams(params: unknown) {
  const parsed = paramsSchema.safeParse(params);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_NEIGHBORHOOD_ID",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

function parseJoinBody(body: unknown) {
  const parsed = joinBodySchema.safeParse(body);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_JOIN_PROOF",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

const neighborhoodSelect = {
  id: true,
  name: true,
  slug: true,
  city: true,
  district: true,
  state: true,
  country: true,
  pincode: true,
  centerLat: true,
  centerLng: true,
  _count: {
    select: {
      users: true,
    },
  },
} satisfies Prisma.NeighborhoodSelect;

const joinNeighborhoodSelect = {
  id: true,
  name: true,
  pincode: true,
  boundaryGeojson: true,
} satisfies Prisma.NeighborhoodSelect;

type NeighborhoodResult = Prisma.NeighborhoodGetPayload<{ select: typeof neighborhoodSelect }>;

function toNeighborhoodSummary(neighborhood: NeighborhoodResult) {
  return {
    id: neighborhood.id,
    name: neighborhood.name,
    slug: neighborhood.slug,
    city: neighborhood.city,
    district: neighborhood.district,
    state: neighborhood.state,
    country: neighborhood.country,
    pincode: neighborhood.pincode,
    centerLat: neighborhood.centerLat ? Number(neighborhood.centerLat) : null,
    centerLng: neighborhood.centerLng ? Number(neighborhood.centerLng) : null,
    memberCount: neighborhood._count.users,
  };
}

function buildNeighborhoodWhere(query: string | undefined): Prisma.NeighborhoodWhereInput {
  const baseWhere: Prisma.NeighborhoodWhereInput = {
    deletedAt: null,
  };

  if (!query) {
    return baseWhere;
  }

  return {
    ...baseWhere,
    OR: [
      { name: { contains: query, mode: "insensitive" } },
      { slug: { contains: query.toLowerCase(), mode: "insensitive" } },
      { city: { contains: query, mode: "insensitive" } },
      { district: { contains: query, mode: "insensitive" } },
      { state: { contains: query, mode: "insensitive" } },
      { pincode: { contains: query, mode: "insensitive" } },
    ],
  };
}

function normalizeInviteCode(value: string) {
  return value.trim().replace(/\s+/g, "-").toUpperCase();
}

function hashInviteCode(value: string) {
  return crypto.createHash("sha256").update(normalizeInviteCode(value)).digest("hex");
}

function isNumberPair(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  );
}

function pointInRing(longitude: number, latitude: number, ring: unknown[]) {
  let inside = false;

  for (let index = 0, previousIndex = ring.length - 1; index < ring.length; previousIndex = index++) {
    const current = ring[index];
    const previous = ring[previousIndex];

    if (!isNumberPair(current) || !isNumberPair(previous)) {
      continue;
    }

    const [currentLng, currentLat] = current;
    const [previousLng, previousLat] = previous;
    const crossesLatitude = currentLat > latitude !== previousLat > latitude;
    const intersectionLng =
      ((previousLng - currentLng) * (latitude - currentLat)) / (previousLat - currentLat) +
      currentLng;

    if (crossesLatitude && longitude < intersectionLng) {
      inside = !inside;
    }
  }

  return inside;
}

function pointInBoundary(longitude: number, latitude: number, boundaryGeojson: Prisma.JsonValue) {
  if (
    typeof boundaryGeojson !== "object" ||
    boundaryGeojson === null ||
    Array.isArray(boundaryGeojson)
  ) {
    return false;
  }

  const geometry = boundaryGeojson as { type?: unknown; coordinates?: unknown };

  if (geometry.type !== "MultiPolygon" || !Array.isArray(geometry.coordinates)) {
    return false;
  }

  return geometry.coordinates.some((polygon) => {
    if (!Array.isArray(polygon) || polygon.length === 0) {
      return false;
    }

    const [outerRing, ...holes] = polygon;

    if (!Array.isArray(outerRing) || !pointInRing(longitude, latitude, outerRing)) {
      return false;
    }

    return !holes.some((hole) => Array.isArray(hole) && pointInRing(longitude, latitude, hole));
  });
}

async function rejectJoinAttempt(params: {
  userId: string;
  neighborhoodId: string;
  method: NeighborhoodVerificationMethod;
  evidence: Prisma.InputJsonObject;
  reason: string;
}) {
  await prisma.neighborhoodJoinRequest.create({
    data: {
      userId: params.userId,
      neighborhoodId: params.neighborhoodId,
      method: params.method,
      status: NeighborhoodJoinStatus.REJECTED,
      evidence: params.evidence,
      rejectedAt: new Date(),
      rejectionReason: params.reason,
    },
  });
}

async function verifyJoinProof(params: {
  userId: string;
  neighborhood: Prisma.NeighborhoodGetPayload<{ select: typeof joinNeighborhoodSelect }>;
  input: ReturnType<typeof parseJoinBody>;
}) {
  const { input, neighborhood, userId } = params;

  if (input.verificationMethod === NeighborhoodVerificationMethod.PINCODE) {
    const evidence = {
      pincode: input.pincode,
      expectedPincodeAvailable: Boolean(neighborhood.pincode),
    };

    if (!neighborhood.pincode || input.pincode !== neighborhood.pincode) {
      await rejectJoinAttempt({
        userId,
        neighborhoodId: neighborhood.id,
        method: input.verificationMethod,
        evidence,
        reason: "The pincode did not match this neighborhood.",
      });
      throw new HttpError(403, "NEIGHBORHOOD_VERIFICATION_FAILED", "The pincode did not match this neighborhood.");
    }

    return {
      method: input.verificationMethod,
      evidence,
    };
  }

  if (input.verificationMethod === NeighborhoodVerificationMethod.LOCATION) {
    const evidence = {
      latitude: input.latitude,
      longitude: input.longitude,
    };

    if (!pointInBoundary(input.longitude, input.latitude, neighborhood.boundaryGeojson)) {
      await rejectJoinAttempt({
        userId,
        neighborhoodId: neighborhood.id,
        method: input.verificationMethod,
        evidence,
        reason: "The provided location was outside this neighborhood boundary.",
      });
      throw new HttpError(
        403,
        "NEIGHBORHOOD_VERIFICATION_FAILED",
        "That location is outside this neighborhood boundary.",
      );
    }

    return {
      method: input.verificationMethod,
      evidence,
      homeLat: input.latitude,
      homeLng: input.longitude,
    };
  }

  const normalizedInviteCode = normalizeInviteCode(input.inviteCode);
  const invite = await prisma.neighborhoodInvite.findFirst({
    where: {
      neighborhoodId: neighborhood.id,
      codeHash: hashInviteCode(normalizedInviteCode),
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: {
      id: true,
      maxUses: true,
      uses: true,
    },
  });

  const evidence = {
    inviteCodePrefix: normalizedInviteCode.slice(0, 4),
  };

  if (!invite || invite.uses >= invite.maxUses) {
    await rejectJoinAttempt({
      userId,
      neighborhoodId: neighborhood.id,
      method: input.verificationMethod,
      evidence,
      reason: "The invite code was invalid, expired, or fully used.",
    });
    throw new HttpError(
      403,
      "NEIGHBORHOOD_VERIFICATION_FAILED",
      "The invite code is invalid, expired, or fully used.",
    );
  }

  return {
    method: input.verificationMethod,
    evidence,
    inviteId: invite.id,
    inviteMaxUses: invite.maxUses,
  };
}

const listNeighborhoods = asyncHandler(async (req: Request, res: Response) => {
  const query = parseNeighborhoodQuery(req.query);

  const neighborhoods = await prisma.neighborhood.findMany({
    where: buildNeighborhoodWhere(query.q),
    orderBy: [{ state: "asc" }, { city: "asc" }, { name: "asc" }],
    take: query.limit,
    select: neighborhoodSelect,
  });

  res.status(200).json({
    items: neighborhoods.map(toNeighborhoodSummary),
  });
});

const joinNeighborhood = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth;

  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  const { id } = parseParams(req.params);
  const input = parseJoinBody(req.body);
  const neighborhood = await prisma.neighborhood.findFirst({
    where: {
      id,
      deletedAt: null,
    },
    select: joinNeighborhoodSelect,
  });

  if (!neighborhood) {
    throw new HttpError(404, "NEIGHBORHOOD_NOT_FOUND", "Neighborhood was not found.");
  }

  const proof = await verifyJoinProof({
    userId: auth.userId,
    neighborhood,
    input,
  });
  const now = new Date();

  const user = await prisma.$transaction(async (tx) => {
    if (proof.inviteId) {
      const inviteUpdate = await tx.neighborhoodInvite.updateMany({
        where: {
          id: proof.inviteId,
          uses: { lt: proof.inviteMaxUses },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        data: {
          uses: { increment: 1 },
        },
      });

      if (inviteUpdate.count !== 1) {
        throw new HttpError(
          409,
          "INVITE_CODE_ALREADY_USED",
          "The invite code was just used. Ask for a fresh invite.",
        );
      }
    }

    await tx.neighborhoodJoinRequest.create({
      data: {
        userId: auth.userId,
        neighborhoodId: neighborhood.id,
        method: proof.method,
        status: NeighborhoodJoinStatus.VERIFIED,
        evidence: proof.evidence,
        verifiedAt: now,
      },
    });

    return tx.user.update({
      where: { id: auth.userId },
      data: {
        neighborhoodId: neighborhood.id,
        neighborhoodVerifiedAt: now,
        neighborhoodVerificationMethod: proof.method,
        ...(typeof proof.homeLat === "number" && typeof proof.homeLng === "number"
          ? {
              homeLat: proof.homeLat,
              homeLng: proof.homeLng,
            }
          : {}),
      },
      select: authUserSelect,
    });
  });

  res.status(200).json({
    user: publicUser(user),
    neighborhood: publicNeighborhood(user.neighborhood),
  });
});

router.get("/", requireAuth, listNeighborhoods);
router.post("/:id/join", requireAuth, joinNeighborhood);

export default router;
