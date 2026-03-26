-- CreateTable
CREATE TABLE IF NOT EXISTS "UserFreeCraft" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "ChampionType" NOT NULL,
    "remaining" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserFreeCraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserFreeCraft_userId_idx" ON "UserFreeCraft"("userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "UserFreeCraft_userId_type_key" ON "UserFreeCraft"("userId", "type");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'UserFreeCraft_userId_fkey'
  ) THEN
    ALTER TABLE "UserFreeCraft"
      ADD CONSTRAINT "UserFreeCraft_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
