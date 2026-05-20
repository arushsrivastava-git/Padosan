-- CreateEnum
CREATE TYPE "NeighborhoodVerificationMethod" AS ENUM ('PINCODE', 'LOCATION', 'INVITE_CODE');

-- CreateEnum
CREATE TYPE "NeighborhoodJoinStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- AlterTable
ALTER TABLE "users"
ADD COLUMN "neighborhood_verified_at" TIMESTAMP(3),
ADD COLUMN "neighborhood_verification_method" "NeighborhoodVerificationMethod";

-- CreateTable
CREATE TABLE "neighborhood_invites" (
    "id" TEXT NOT NULL,
    "neighborhood_id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "label" VARCHAR(120),
    "max_uses" INTEGER NOT NULL DEFAULT 1,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "neighborhood_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "neighborhood_join_requests" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "neighborhood_id" TEXT NOT NULL,
    "method" "NeighborhoodVerificationMethod" NOT NULL,
    "status" "NeighborhoodJoinStatus" NOT NULL DEFAULT 'PENDING',
    "evidence" JSONB,
    "verified_at" TIMESTAMP(3),
    "rejected_at" TIMESTAMP(3),
    "rejection_reason" VARCHAR(240),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "neighborhood_join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "neighborhood_invites_code_hash_key" ON "neighborhood_invites"("code_hash");

-- CreateIndex
CREATE INDEX "neighborhood_invites_neighborhood_expires_at_idx" ON "neighborhood_invites"("neighborhood_id", "expires_at");

-- CreateIndex
CREATE INDEX "neighborhood_join_requests_user_created_at_idx" ON "neighborhood_join_requests"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "neighborhood_join_requests_neighborhood_status_created_at_idx" ON "neighborhood_join_requests"("neighborhood_id", "status", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "neighborhood_invites" ADD CONSTRAINT "neighborhood_invites_neighborhood_id_fkey" FOREIGN KEY ("neighborhood_id") REFERENCES "neighborhoods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "neighborhood_join_requests" ADD CONSTRAINT "neighborhood_join_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "neighborhood_join_requests" ADD CONSTRAINT "neighborhood_join_requests_neighborhood_id_fkey" FOREIGN KEY ("neighborhood_id") REFERENCES "neighborhoods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
