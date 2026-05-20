import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function loadDatabaseEnv(importMetaUrl) {
  const scriptDir = dirname(fileURLToPath(importMetaUrl));

  for (const envFile of [
    resolve(scriptDir, "../.env"),
    resolve(scriptDir, "../../../apps/api/.env"),
  ]) {
    loadEnvFileIfExists(envFile);
  }

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set before running DB admin scripts.");
  }

  return process.env.DATABASE_URL;
}

function loadEnvFileIfExists(filePath) {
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

function stripOptionalQuotes(value) {
  const quote = value[0];

  if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
    return value.slice(1, -1);
  }

  return value;
}
