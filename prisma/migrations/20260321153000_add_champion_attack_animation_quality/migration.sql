-- CreateEnum
CREATE TYPE "ChampionAnimationQuality" AS ENUM ('FAST', 'SMOOTH', 'CINEMATIC');

-- AlterTable
ALTER TABLE "Champion"
ADD COLUMN     "imageAttackFrameUrls" JSONB,
ADD COLUMN     "attackFrameCount" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "animationQuality" "ChampionAnimationQuality" NOT NULL DEFAULT 'SMOOTH';

-- Backfill existing champions with a single-frame attack sequence.
UPDATE "Champion"
SET
  "imageAttackFrameUrls" = jsonb_build_array("imageAttackUrl"),
  "attackFrameCount" = 1
WHERE "imageAttackUrl" IS NOT NULL;
