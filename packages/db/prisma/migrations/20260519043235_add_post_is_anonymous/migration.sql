-- DropIndex
DROP INDEX "neighborhoods_boundary_gist_idx";

-- DropIndex
DROP INDEX "neighborhoods_center_point_gist_idx";

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "is_anonymous" BOOLEAN NOT NULL DEFAULT false;
