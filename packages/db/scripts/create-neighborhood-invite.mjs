import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { loadDatabaseEnv } from "./lib/env.mjs";
import { generateInviteCode, hashInviteCode, normalizeInviteCode } from "./lib/invites.mjs";

const args = parseArgs(process.argv.slice(2));

if (!args.slug) {
  throw new Error(
    "Usage: pnpm --filter @muhalla/db neighborhoods:create-invite --slug <slug> [--code <code>] [--max-uses 10] [--expires-at 2026-12-31T23:59:59Z] [--label Label]",
  );
}

const prisma = new PrismaClient({
  adapter: new PrismaPg(loadDatabaseEnv(import.meta.url)),
});

const neighborhood = await prisma.neighborhood.findUnique({
  where: { slug: args.slug },
  select: {
    id: true,
    name: true,
    slug: true,
  },
});

if (!neighborhood) {
  await prisma.$disconnect();
  throw new Error(`Neighborhood not found for slug: ${args.slug}`);
}

const inviteCode = normalizeInviteCode(args.code ?? generateInviteCode(neighborhood.slug));
const maxUses = parsePositiveInt(args["max-uses"], 1);
const expiresAt = args["expires-at"] ? new Date(args["expires-at"]) : null;

if (expiresAt && Number.isNaN(expiresAt.getTime())) {
  await prisma.$disconnect();
  throw new Error("expires-at must be an ISO date string.");
}

await prisma.neighborhoodInvite.create({
  data: {
    neighborhoodId: neighborhood.id,
    codeHash: hashInviteCode(inviteCode),
    label: args.label ?? "Admin invite",
    maxUses,
    expiresAt,
  },
});

await prisma.$disconnect();

console.info(`Created invite for ${neighborhood.name} (${neighborhood.slug})`);
console.info(`Invite code: ${inviteCode}`);

function parseArgs(rawArgs) {
  const parsed = {};

  for (let index = 0; index < rawArgs.length; index += 1) {
    const token = rawArgs[index];

    if (!token.startsWith("--")) {
      continue;
    }

    const key = token.slice(2);
    const value = rawArgs[index + 1];

    if (!value || value.startsWith("--")) {
      parsed[key] = "true";
      continue;
    }

    parsed[key] = value;
    index += 1;
  }

  return parsed;
}

function parsePositiveInt(value, fallback) {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new Error("max-uses must be a positive integer.");
  }

  return parsed;
}
