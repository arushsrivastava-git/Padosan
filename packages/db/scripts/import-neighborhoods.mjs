import { readFileSync } from "node:fs";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { loadDatabaseEnv } from "./lib/env.mjs";

const filePath = process.argv[2];

if (!filePath) {
  throw new Error("Usage: pnpm --filter @muhalla/db neighborhoods:import <neighborhoods.json>");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg(loadDatabaseEnv(import.meta.url)),
});

const records = normalizeInput(JSON.parse(readFileSync(filePath, "utf8")));
let upsertedCount = 0;

for (const record of records) {
  const neighborhood = normalizeNeighborhood(record);

  await prisma.neighborhood.upsert({
    where: { slug: neighborhood.slug },
    create: neighborhood,
    update: {
      ...neighborhood,
      deletedAt: null,
    },
  });

  upsertedCount += 1;
}

await prisma.$disconnect();

console.info(`Imported ${upsertedCount} neighborhoods.`);

function normalizeInput(input) {
  if (Array.isArray(input)) {
    return input;
  }

  if (input?.type === "FeatureCollection" && Array.isArray(input.features)) {
    return input.features.map((feature) => ({
      ...feature.properties,
      boundaryGeojson: feature.geometry,
    }));
  }

  if (input?.type === "Feature") {
    return [
      {
        ...input.properties,
        boundaryGeojson: input.geometry,
      },
    ];
  }

  throw new Error("Input must be an array, a GeoJSON Feature, or a GeoJSON FeatureCollection.");
}

function normalizeNeighborhood(record) {
  const requiredStrings = ["name", "slug", "city", "state"];
  const missing = requiredStrings.filter((field) => typeof record[field] !== "string" || !record[field].trim());

  if (missing.length > 0) {
    throw new Error(`Neighborhood is missing required fields: ${missing.join(", ")}`);
  }

  const boundaryGeojson = record.boundaryGeojson ?? boundaryFromBounds(record.bounds);

  if (!boundaryGeojson) {
    throw new Error(`Neighborhood ${record.slug} needs boundaryGeojson or bounds.`);
  }

  return {
    name: record.name.trim(),
    slug: slugify(record.slug),
    city: record.city.trim(),
    district: optionalString(record.district),
    state: record.state.trim(),
    country: optionalString(record.country) ?? "IN",
    pincode: optionalString(record.pincode),
    centerLat: optionalNumber(record.centerLat),
    centerLng: optionalNumber(record.centerLng),
    boundaryGeojson,
  };
}

function boundaryFromBounds(bounds) {
  if (!Array.isArray(bounds) || bounds.length !== 4) {
    return null;
  }

  const [west, south, east, north] = bounds.map(Number);

  if (![west, south, east, north].every(Number.isFinite)) {
    return null;
  }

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

function slugify(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function optionalString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function optionalNumber(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
