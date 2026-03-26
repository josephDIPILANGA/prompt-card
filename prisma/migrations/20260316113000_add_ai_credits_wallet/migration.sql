DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AiCreditSource') THEN
    CREATE TYPE "AiCreditSource" AS ENUM ('PURCHASE', 'GENERATION', 'REFUND', 'ADMIN');
  END IF;
END
$$;

ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "aiCredits" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "AiCreditLedger" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "delta" INTEGER NOT NULL,
  "source" "AiCreditSource" NOT NULL,
  "reference" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiCreditLedger_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'AiCreditLedger_userId_fkey'
      AND table_name = 'AiCreditLedger'
  ) THEN
    ALTER TABLE "AiCreditLedger"
    ADD CONSTRAINT "AiCreditLedger_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS "AiCreditLedger_userId_createdAt_idx"
ON "AiCreditLedger"("userId", "createdAt");

CREATE INDEX IF NOT EXISTS "AiCreditLedger_source_createdAt_idx"
ON "AiCreditLedger"("source", "createdAt");

CREATE INDEX IF NOT EXISTS "AiCreditLedger_reference_idx"
ON "AiCreditLedger"("reference");
