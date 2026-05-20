import assert from "node:assert/strict";
import crypto from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { Server } from "node:http";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { PrismaPg } from "@prisma/adapter-pg";
import { NeighborhoodVerificationMethod, PostType, PrismaClient } from "@prisma/client";

process.env.NODE_ENV = "test";
loadEnvFileIfExists(new URL("../../.env", import.meta.url));
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-at-least-32-chars";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-at-least-32-chars";
process.env.OTP_PEPPER ??= "test-otp-pepper-at-least-32-chars";
process.env.TEST_OTP_CODE ??= "123456";

const databaseUrl = process.env.DATABASE_URL;
const requiresReachableDatabase = Boolean(process.env.TEST_DATABASE_URL);
const databaseSkipReason = await getDatabaseSkipReason(databaseUrl, requiresReachableDatabase);

const testPrisma =
  databaseUrl && !databaseSkipReason
    ? new PrismaClient({
        adapter: new PrismaPg(databaseUrl),
      })
    : undefined;

type JsonRecord = Record<string, unknown>;

type TestResponse = {
  status: number;
  headers: Headers;
  body: JsonRecord | null;
};

const runId = `mvp-test-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
const testPhone = randomIndianPhone();
const changedPhone = randomIndianPhone();
const otherPhone = randomIndianPhone();
const quietBypassPhone = randomIndianPhone();
process.env.QUIET_OTP_BYPASS_PHONES = quietBypassPhone;
const deviceId = `api-test-${crypto.randomUUID()}`;

let server: Server | undefined;
let baseUrl: string;
let neighborhoodId: string;
let userId: string;
let accessToken: string;
let refreshToken: string;
let createdPostId: string;
let otherPostId: string;

describe("MVP API integration", { skip: databaseSkipReason }, () => {
  const prisma = requirePrismaClient();

  before(async () => {
    const neighborhood = await prisma.neighborhood.create({
      data: {
        name: "MVP Test Nagar",
        slug: runId,
        city: "Bengaluru",
        district: "Bengaluru Urban",
        state: "Karnataka",
        country: "IN",
        pincode: "560001",
        centerLat: 12.9716,
        centerLng: 77.5946,
        boundaryGeojson: rectangularMultiPolygon([77.58, 12.96, 77.61, 12.99]),
      },
      select: { id: true },
    });
    neighborhoodId = neighborhood.id;

    const { default: app } = await import("../../src/server.js");
    server = app.listen(0);
    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Could not start API test server.");
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      if (!server?.listening) {
        resolve();
        return;
      }

      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    try {
      await prisma.verification.deleteMany({
        where: { phone: { in: [testPhone, changedPhone, otherPhone, quietBypassPhone] } },
      });
      if (userId) {
        await prisma.user.deleteMany({ where: { id: userId } });
      }
      await prisma.user.deleteMany({
        where: { phone: { in: [testPhone, changedPhone, otherPhone, quietBypassPhone] } },
      });
      if (neighborhoodId) {
        await prisma.neighborhood.deleteMany({ where: { id: neighborhoodId } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  test("rejects an invalid bearer token", async () => {
    const response = await requestJson("/api/auth/me", {
      headers: { Authorization: "Bearer not-a-real-token" },
    });

    assert.equal(response.status, 401);
    assert.equal(response.body?.error && getString(response.body.error, "code"), "INVALID_TOKEN");
  });

  test("requests an OTP", async () => {
    const response = await requestJson("/api/auth/otp/request", {
      method: "POST",
      body: {
        phone: testPhone,
        channel: "SMS",
      },
    });

    assert.equal(response.status, 202);
    assert.equal(response.body?.expiresInSeconds, 300);
  });

  test("verifies an OTP and issues session-backed tokens", async () => {
    const response = await requestJson("/api/auth/otp/verify", {
      method: "POST",
      body: {
        phone: testPhone,
        otp: process.env.TEST_OTP_CODE,
      },
    });

    assert.equal(response.status, 200);
    const tokens = getRecord(response.body, "tokens");
    const user = getRecord(response.body, "user");

    userId = getString(user, "id");
    accessToken = getString(tokens, "accessToken");
    refreshToken = getString(tokens, "refreshToken");

    assert.equal(getString(user, "phone"), testPhone);
    assert.ok(accessToken.length > 40);
    assert.ok(refreshToken.length > 40);
  });

  test("quietly bypasses OTP delivery for allowlisted phones", async () => {
    const requestResponse = await requestJson("/api/auth/otp/request", {
      method: "POST",
      body: {
        phone: quietBypassPhone,
        channel: "SMS",
      },
    });
    const bypassOtp = process.env.TEST_OTP_CODE === "000000" ? "999999" : "000000";

    assert.equal(requestResponse.status, 202);

    const verifyResponse = await requestJson("/api/auth/otp/verify", {
      method: "POST",
      body: {
        phone: quietBypassPhone,
        otp: bypassOtp,
      },
    });

    assert.equal(verifyResponse.status, 200);
    assert.equal(getString(getRecord(verifyResponse.body, "user"), "phone"), quietBypassPhone);
  });

  test("refreshes tokens and returns /me for the active session", async () => {
    const refreshResponse = await requestJson("/api/auth/refresh", {
      method: "POST",
      body: { refreshToken },
    });

    assert.equal(refreshResponse.status, 200);
    const refreshedTokens = getRecord(refreshResponse.body, "tokens");
    const nextAccessToken = getString(refreshedTokens, "accessToken");
    const nextRefreshToken = getString(refreshedTokens, "refreshToken");

    assert.notEqual(nextRefreshToken, refreshToken);
    accessToken = nextAccessToken;
    refreshToken = nextRefreshToken;

    const meResponse = await requestJson("/api/auth/me", {
      headers: authHeaders(),
    });

    assert.equal(meResponse.status, 200);
    assert.equal(getString(getRecord(meResponse.body, "user"), "id"), userId);
  });

  test("updates profile fields", async () => {
    const response = await requestJson("/api/auth/me", {
      method: "PATCH",
      headers: authHeaders(),
      body: {
        displayName: "MVP Neighbor",
        name: "Padosan Test User",
        bio: "Testing the core product loop.",
        avatarUrl: null,
      },
    });

    assert.equal(response.status, 200);
    const user = getRecord(response.body, "user");
    assert.equal(getString(user, "displayName"), "MVP Neighbor");
    assert.equal(getString(user, "bio"), "Testing the core product loop.");
  });

  test("changes phone number with OTP verification", async () => {
    const requestResponse = await requestJson("/api/auth/phone-change/request", {
      method: "POST",
      headers: authHeaders(),
      body: {
        phone: changedPhone,
        channel: "SMS",
      },
    });

    assert.equal(requestResponse.status, 202);

    const verifyResponse = await requestJson("/api/auth/phone-change/verify", {
      method: "POST",
      headers: authHeaders(),
      body: {
        phone: changedPhone,
        otp: process.env.TEST_OTP_CODE,
      },
    });

    assert.equal(verifyResponse.status, 200);
    assert.equal(getString(getRecord(verifyResponse.body, "user"), "phone"), changedPhone);
  });

  test("rejects joining a missing neighborhood", async () => {
    const response = await requestJson("/api/neighborhoods/missingneighborhood123/join", {
      method: "POST",
      headers: authHeaders(),
      body: {
        verificationMethod: "PINCODE",
        pincode: "560001",
      },
    });

    assert.equal(response.status, 404);
    assert.equal(
      response.body?.error && getString(response.body.error, "code"),
      "NEIGHBORHOOD_NOT_FOUND",
    );
  });

  test("creates a neighborhood post", async () => {
    await prisma.user.update({
      where: { id: userId },
      data: {
        neighborhoodId,
        neighborhoodVerifiedAt: new Date(),
        neighborhoodVerificationMethod: NeighborhoodVerificationMethod.PINCODE,
      },
    });

    const response = await requestJson("/api/feed", {
      method: "POST",
      headers: authHeaders(),
      body: {
        title: "Water supply update",
        body: "Water pressure is low near the test lane until 6 PM.",
        type: "ALERT",
        imageUrls: [],
      },
    });

    assert.equal(response.status, 201);
    const item = getRecord(response.body, "item");
    createdPostId = getString(item, "id");

    assert.equal(getString(item, "title"), "Water supply update");
    assert.equal(getString(item, "type"), "ALERT");
  });

  test("paginates the feed with a cursor", async () => {
    const now = Date.now();

    await prisma.post.createMany({
      data: [
        {
          title: "Test bazaar listing",
          body: "A lightly used study table is available.",
          type: PostType.MARKETPLACE,
          authorId: userId,
          neighborhoodId,
          createdAt: new Date(now - 1_000),
        },
        {
          title: "Test event",
          body: "Residents meet near the park this evening.",
          type: PostType.EVENT,
          authorId: userId,
          neighborhoodId,
          createdAt: new Date(now - 2_000),
        },
      ],
    });

    const firstPage = await requestJson("/api/feed?limit=2", {
      headers: authHeaders(),
    });

    assert.equal(firstPage.status, 200);
    const firstItems = getArray(firstPage.body, "items");
    const pageInfo = getRecord(firstPage.body, "pageInfo");

    assert.equal(firstItems.length, 2);
    assert.equal(pageInfo.hasNextPage, true);
    assert.ok(typeof pageInfo.nextCursor === "string");
    assert.ok(firstItems.some((item) => getString(item, "id") === createdPostId));

    const secondPage = await requestJson(
      `/api/feed?limit=2&cursor=${encodeURIComponent(getString(pageInfo, "nextCursor"))}`,
      { headers: authHeaders() },
    );

    assert.equal(secondPage.status, 200);
    const secondItems = getArray(secondPage.body, "items");
    const firstIds = new Set(firstItems.map((item) => getString(item, "id")));

    assert.ok(secondItems.length >= 1);
    assert.ok(secondItems.every((item) => !firstIds.has(getString(item, "id"))));
  });

  test("loads post detail, edits own post, and manages comments", async () => {
    const detailResponse = await requestJson(`/api/feed/${createdPostId}`, {
      headers: authHeaders(),
    });

    assert.equal(detailResponse.status, 200);
    assert.equal(
      getString(getRecord(detailResponse.body, "item"), "body"),
      "Water pressure is low near the test lane until 6 PM.",
    );

    const updateResponse = await requestJson(`/api/feed/${createdPostId}`, {
      method: "PATCH",
      headers: authHeaders(),
      body: {
        title: "Water supply restored",
        body: "Water pressure is back to normal near the test lane.",
        type: "GENERAL",
      },
    });

    assert.equal(updateResponse.status, 200);
    const updatedPost = getRecord(updateResponse.body, "item");
    assert.equal(getString(updatedPost, "title"), "Water supply restored");
    assert.equal(getString(updatedPost, "body"), "Water pressure is back to normal near the test lane.");

    const commentResponse = await requestJson(`/api/feed/${createdPostId}/comments`, {
      method: "POST",
      headers: authHeaders(),
      body: {
        body: "Thanks for the update.",
      },
    });

    assert.equal(commentResponse.status, 201);
    assert.equal(getString(getRecord(commentResponse.body, "item"), "body"), "Thanks for the update.");

    const commentsResponse = await requestJson(`/api/feed/${createdPostId}/comments`, {
      headers: authHeaders(),
    });

    assert.equal(commentsResponse.status, 200);
    assert.equal(getArray(commentsResponse.body, "items").length, 1);
  });

  test("reports another neighbor's post", async () => {
    const otherUser = await prisma.user.create({
      data: {
        phone: otherPhone,
        phoneVerifiedAt: new Date(),
        displayName: "Other Neighbor",
        neighborhoodId,
        neighborhoodVerifiedAt: new Date(),
        neighborhoodVerificationMethod: NeighborhoodVerificationMethod.PINCODE,
      },
      select: { id: true },
    });
    const otherPost = await prisma.post.create({
      data: {
        title: "Suspicious listing",
        body: "This listing should be reviewed.",
        authorId: otherUser.id,
        neighborhoodId,
      },
      select: { id: true },
    });
    otherPostId = otherPost.id;

    const response = await requestJson(`/api/feed/${otherPostId}/report`, {
      method: "POST",
      headers: authHeaders(),
      body: {
        reason: "SPAM",
        details: "Looks suspicious.",
      },
    });

    assert.equal(response.status, 202);

    const report = await prisma.postReport.findUnique({
      where: {
        postId_reporterId: {
          postId: otherPostId,
          reporterId: userId,
        },
      },
      select: { reason: true },
    });

    assert.equal(report?.reason, "SPAM");
  });

  test("deletes own post", async () => {
    const response = await requestJson(`/api/feed/${createdPostId}`, {
      method: "DELETE",
      headers: authHeaders(),
    });

    assert.equal(response.status, 204);

    const detailResponse = await requestJson(`/api/feed/${createdPostId}`, {
      headers: authHeaders(),
    });

    assert.equal(detailResponse.status, 404);
  });
});

async function getDatabaseSkipReason(databaseUrl: string | undefined, failOnUnavailable: boolean) {
  if (!databaseUrl) {
    const reason = "DATABASE_URL or TEST_DATABASE_URL is required for API integration tests.";

    if (failOnUnavailable) {
      throw new Error(reason);
    }

    return reason;
  }

  const probe = new PrismaClient({
    adapter: new PrismaPg(databaseUrl),
  });

  try {
    await probe.$queryRaw`SELECT 1`;
    return false;
  } catch (error) {
    const reason = [
      `PostgreSQL is not reachable for API integration tests (${getErrorCode(error)}).`,
      "Set TEST_DATABASE_URL to a migrated test database or start the database configured by DATABASE_URL.",
    ].join(" ");

    if (failOnUnavailable) {
      throw new Error(reason, { cause: error });
    }

    return reason;
  } finally {
    await probe.$disconnect().catch(() => undefined);
  }
}

function requirePrismaClient() {
  if (!testPrisma) {
    throw new Error("API integration tests were started without a test Prisma client.");
  }

  return testPrisma;
}

function getErrorCode(error: unknown) {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    return error.code;
  }

  return "unknown error";
}

function loadEnvFileIfExists(fileUrl: URL) {
  const filePath = fileURLToPath(fileUrl);

  if (!existsSync(filePath)) {
    return;
  }

  for (const rawLine of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const value = stripOptionalQuotes(line.slice(separatorIndex + 1).trim());

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function stripOptionalQuotes(value: string) {
  const quote = value[0];

  if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
    return value.slice(1, -1);
  }

  return value;
}

function randomIndianPhone() {
  const suffix = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  return `+919810${suffix}`;
}

function rectangularMultiPolygon([west, south, east, north]: [number, number, number, number]) {
  return {
    type: "MultiPolygon",
    coordinates: [
      [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south],
        ],
      ],
    ],
  };
}

function authHeaders() {
  return {
    Authorization: `Bearer ${accessToken}`,
  };
}

async function requestJson(
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {},
): Promise<TestResponse> {
  const headers = new Headers({
    Accept: "application/json",
    "X-Device-ID": deviceId,
    ...(options.headers ?? {}),
  });

  let body: string | undefined;

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body,
  });
  const text = await response.text();

  return {
    status: response.status,
    headers: response.headers,
    body: text ? (JSON.parse(text) as JsonRecord) : null,
  };
}

function getRecord(value: unknown, key: string): JsonRecord {
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  const record = value as JsonRecord;
  const child = record[key];
  assert.ok(child && typeof child === "object" && !Array.isArray(child));
  return child as JsonRecord;
}

function getArray(value: unknown, key: string): JsonRecord[] {
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  const child = (value as JsonRecord)[key];
  assert.ok(Array.isArray(child));
  return child as JsonRecord[];
}

function getString(value: unknown, key: string): string {
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  const child = (value as JsonRecord)[key];
  assert.equal(typeof child, "string");
  return child as string;
}
