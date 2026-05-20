import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, env } from "prisma/config";

const configDir = dirname(fileURLToPath(import.meta.url));

/**
 * Prisma 7 reads datasource URLs from prisma.config.ts, not schema.prisma.
 *
 * We load env files explicitly because this DB package lives outside the API
 * package, while the local DATABASE_URL currently lives in apps/api/.env.
 *
 * Lookup order:
 * 1. packages/db/.env      - optional DB-package-local override
 * 2. apps/api/.env         - current API runtime env file
 *
 * Existing shell environment variables win over file values. That lets CI and
 * production inject DATABASE_URL securely without being overridden by local files.
 */
for (const envFile of [
  resolve(configDir, ".env"),
  resolve(configDir, "../../apps/api/.env"),
]) {
  loadEnvFileIfExists(envFile);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});

function loadEnvFileIfExists(filePath: string) {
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
