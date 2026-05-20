import crypto from "node:crypto";

export function normalizeInviteCode(value) {
  return value.trim().replace(/\s+/g, "-").toUpperCase();
}

export function hashInviteCode(value) {
  return crypto.createHash("sha256").update(normalizeInviteCode(value)).digest("hex");
}

export function generateInviteCode(slug) {
  const prefix = slug.replace(/[^a-z0-9]/gi, "").slice(0, 12).toUpperCase() || "MUHALLA";
  return `${prefix}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}
