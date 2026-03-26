-- Add champion recovery/fatigue fields
ALTER TABLE "Champion"
ADD COLUMN "isRecovering" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "recoveryStartedAt" TIMESTAMP(3),
ADD COLUMN "recoveryEndsAt" TIMESTAMP(3),
ADD COLUMN "recoveryDurationSec" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lastKnockedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Champion_isRecovering_recoveryEndsAt_idx"
ON "Champion"("isRecovering", "recoveryEndsAt");

