import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { loadDatabaseEnv } from "../scripts/lib/env.mjs";
import { hashInviteCode } from "../scripts/lib/invites.mjs";

const prisma = new PrismaClient({
  adapter: new PrismaPg(loadDatabaseEnv(import.meta.url)),
});

const neighborhoods = [
  {
    name: "Indiranagar",
    slug: "indiranagar-bengaluru",
    city: "Bengaluru",
    district: "Bengaluru Urban",
    state: "Karnataka",
    pincode: "560038",
    centerLat: 12.9784,
    centerLng: 77.6408,
    bounds: [77.6275, 12.9675, 77.6538, 12.9895],
  },
  {
    name: "Koramangala",
    slug: "koramangala-bengaluru",
    city: "Bengaluru",
    district: "Bengaluru Urban",
    state: "Karnataka",
    pincode: "560034",
    centerLat: 12.9352,
    centerLng: 77.6245,
    bounds: [77.6055, 12.9205, 77.6455, 12.9485],
  },
  {
    name: "Bandra West",
    slug: "bandra-west-mumbai",
    city: "Mumbai",
    district: "Mumbai Suburban",
    state: "Maharashtra",
    pincode: "400050",
    centerLat: 19.0607,
    centerLng: 72.8362,
    bounds: [72.8195, 19.045, 72.852, 19.075],
  },
  {
    name: "Andheri West",
    slug: "andheri-west-mumbai",
    city: "Mumbai",
    district: "Mumbai Suburban",
    state: "Maharashtra",
    pincode: "400053",
    centerLat: 19.1364,
    centerLng: 72.8296,
    bounds: [72.805, 19.118, 72.852, 19.154],
  },
  {
    name: "Hauz Khas",
    slug: "hauz-khas-delhi",
    city: "New Delhi",
    district: "South Delhi",
    state: "Delhi",
    pincode: "110016",
    centerLat: 28.5494,
    centerLng: 77.2001,
    bounds: [77.185, 28.537, 77.214, 28.561],
  },
  {
    name: "Lajpat Nagar",
    slug: "lajpat-nagar-delhi",
    city: "New Delhi",
    district: "South East Delhi",
    state: "Delhi",
    pincode: "110024",
    centerLat: 28.5677,
    centerLng: 77.2433,
    bounds: [77.231, 28.556, 77.257, 28.579],
  },
  {
    name: "Anna Nagar",
    slug: "anna-nagar-chennai",
    city: "Chennai",
    district: "Chennai",
    state: "Tamil Nadu",
    pincode: "600040",
    centerLat: 13.085,
    centerLng: 80.2101,
    bounds: [80.194, 13.071, 80.227, 13.101],
  },
  {
    name: "Salt Lake Sector V",
    slug: "salt-lake-sector-v-kolkata",
    city: "Kolkata",
    district: "North 24 Parganas",
    state: "West Bengal",
    pincode: "700091",
    centerLat: 22.5769,
    centerLng: 88.4336,
    bounds: [88.42, 22.565, 88.447, 22.589],
  },
];

for (const neighborhood of neighborhoods) {
  const { bounds, ...data } = neighborhood;

  const savedNeighborhood = await prisma.neighborhood.upsert({
    where: { slug: neighborhood.slug },
    create: {
      ...data,
      boundaryGeojson: rectangularMultiPolygon(bounds),
    },
    update: {
      ...data,
      boundaryGeojson: rectangularMultiPolygon(bounds),
      deletedAt: null,
    },
  });

  const inviteCode = demoInviteCode(neighborhood.slug);

  await prisma.neighborhoodInvite.upsert({
    where: { codeHash: hashInviteCode(inviteCode) },
    create: {
      neighborhoodId: savedNeighborhood.id,
      codeHash: hashInviteCode(inviteCode),
      label: "Seed invite",
      maxUses: 100,
    },
    update: {
      neighborhoodId: savedNeighborhood.id,
      label: "Seed invite",
      maxUses: 100,
      expiresAt: null,
    },
  });
}

await prisma.$disconnect();

console.info(`Seeded ${neighborhoods.length} neighborhoods.`);

function rectangularMultiPolygon([west, south, east, north]) {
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

function demoInviteCode(slug) {
  return `${slug.replace(/[^a-z0-9]/gi, "").slice(0, 16).toUpperCase()}-DEMO`;
}
