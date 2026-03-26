DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RateWindowType') THEN
    CREATE TYPE "RateWindowType" AS ENUM ('MINUTE', 'DAY');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "AiRateLimitCounter" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "route" TEXT NOT NULL,
  "action" "AiGenerationAction" NOT NULL,
  "windowType" "RateWindowType" NOT NULL,
  "windowStart" TIMESTAMP(3) NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiRateLimitCounter_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiRateLimitCounter_key_route_action_windowType_windowStart_key"
  ON "AiRateLimitCounter"("key", "route", "action", "windowType", "windowStart");
CREATE INDEX IF NOT EXISTS "AiRateLimitCounter_windowType_windowStart_idx"
  ON "AiRateLimitCounter"("windowType", "windowStart");
CREATE INDEX IF NOT EXISTS "AiRateLimitCounter_action_windowStart_idx"
  ON "AiRateLimitCounter"("action", "windowStart");
