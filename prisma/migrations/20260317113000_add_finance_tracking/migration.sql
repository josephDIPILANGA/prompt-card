DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BillingKind') THEN
    CREATE TYPE "BillingKind" AS ENUM ('REWARD_PACK', 'AI_CREDIT_PACK');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BillingTransactionStatus') THEN
    CREATE TYPE "BillingTransactionStatus" AS ENUM ('PAID', 'FAILED', 'REFUNDED');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AiGenerationAction') THEN
    CREATE TYPE "AiGenerationAction" AS ENUM ('CHAMPION_STATES', 'PROFILE_AVATAR', 'PROMPT_ENHANCE');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AiGenerationStatus') THEN
    CREATE TYPE "AiGenerationStatus" AS ENUM ('SUCCESS', 'FAILED', 'REFUNDED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "BillingTransaction" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "kind" "BillingKind" NOT NULL,
  "packId" TEXT,
  "stripeSessionId" TEXT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'eur',
  "grossAmountCents" INTEGER NOT NULL,
  "feeAmountCents" INTEGER NOT NULL DEFAULT 0,
  "netAmountCents" INTEGER NOT NULL,
  "status" "BillingTransactionStatus" NOT NULL DEFAULT 'PAID',
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3),
  CONSTRAINT "BillingTransaction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "BillingTransaction_stripeSessionId_key"
  ON "BillingTransaction"("stripeSessionId");
CREATE INDEX IF NOT EXISTS "BillingTransaction_userId_createdAt_idx"
  ON "BillingTransaction"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "BillingTransaction_kind_createdAt_idx"
  ON "BillingTransaction"("kind", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'BillingTransaction_userId_fkey'
  ) THEN
    ALTER TABLE "BillingTransaction"
      ADD CONSTRAINT "BillingTransaction_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "AiGenerationLog" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "route" TEXT NOT NULL,
  "action" "AiGenerationAction" NOT NULL,
  "status" "AiGenerationStatus" NOT NULL,
  "model" TEXT,
  "reference" TEXT,
  "creditsSpent" INTEGER NOT NULL DEFAULT 0,
  "estimatedCostCents" INTEGER NOT NULL DEFAULT 0,
  "promptLength" INTEGER,
  "imageCount" INTEGER NOT NULL DEFAULT 0,
  "errorMessage" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiGenerationLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AiGenerationLog_userId_createdAt_idx"
  ON "AiGenerationLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "AiGenerationLog_status_createdAt_idx"
  ON "AiGenerationLog"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "AiGenerationLog_route_createdAt_idx"
  ON "AiGenerationLog"("route", "createdAt");
CREATE INDEX IF NOT EXISTS "AiGenerationLog_reference_idx"
  ON "AiGenerationLog"("reference");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'AiGenerationLog_userId_fkey'
  ) THEN
    ALTER TABLE "AiGenerationLog"
      ADD CONSTRAINT "AiGenerationLog_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
