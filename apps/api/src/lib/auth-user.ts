import type { Prisma } from "@prisma/client";

export const authUserSelect = {
  id: true,
  phone: true,
  name: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  neighborhoodId: true,
  neighborhoodVerifiedAt: true,
  neighborhoodVerificationMethod: true,
  role: true,
  isActive: true,
  createdAt: true,
  neighborhood: {
    select: {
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
    },
  },
} satisfies Prisma.UserSelect;

export type AuthUser = Prisma.UserGetPayload<{ select: typeof authUserSelect }>;

export function publicNeighborhood(neighborhood: AuthUser["neighborhood"]) {
  if (!neighborhood) {
    return null;
  }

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
  };
}

export const publicUser = (user: AuthUser) => ({
  id: user.id,
  phone: user.phone,
  name: user.name,
  displayName: user.displayName,
  avatarUrl: user.avatarUrl,
  bio: user.bio,
  neighborhoodId: user.neighborhoodId,
  neighborhoodVerifiedAt: user.neighborhoodVerifiedAt,
  neighborhoodVerificationMethod: user.neighborhoodVerificationMethod,
  neighborhood: publicNeighborhood(user.neighborhood),
  role: user.role,
  createdAt: user.createdAt,
});
