DO $$
BEGIN
  CREATE TYPE "ChampionOrigin" AS ENUM ('TEMPLATE', 'PERSONAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

ALTER TABLE "Champion"
  ADD COLUMN IF NOT EXISTS "templateId" TEXT,
  ADD COLUMN IF NOT EXISTS "origin" "ChampionOrigin" NOT NULL DEFAULT 'PERSONAL',
  ADD COLUMN IF NOT EXISTS "imageInjuredUrl" TEXT;

CREATE TABLE IF NOT EXISTS "ChampionTemplate" (
  "id" TEXT NOT NULL,
  "type" "ChampionType" NOT NULL,
  "archetypeId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "prompt" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "imageIdleUrl" TEXT NOT NULL,
  "imageAttackUrl" TEXT NOT NULL,
  "imageInjuredUrl" TEXT NOT NULL,
  "imageDefenseUrl" TEXT NOT NULL,
  "promptModulesJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChampionTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ChampionTemplate_type_key" ON "ChampionTemplate"("type");
CREATE INDEX IF NOT EXISTS "ChampionTemplate_archetypeId_idx" ON "ChampionTemplate"("archetypeId");
CREATE INDEX IF NOT EXISTS "Champion_templateId_idx" ON "Champion"("templateId");
CREATE INDEX IF NOT EXISTS "Champion_origin_idx" ON "Champion"("origin");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ChampionTemplate_archetypeId_fkey'
  ) THEN
    ALTER TABLE "ChampionTemplate"
      ADD CONSTRAINT "ChampionTemplate_archetypeId_fkey"
      FOREIGN KEY ("archetypeId") REFERENCES "ChampionArchetype"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Champion_templateId_fkey'
  ) THEN
    ALTER TABLE "Champion"
      ADD CONSTRAINT "Champion_templateId_fkey"
      FOREIGN KEY ("templateId") REFERENCES "ChampionTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;
