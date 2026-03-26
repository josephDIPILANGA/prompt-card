-- Store structured prompt modules used to generate champion visuals.
ALTER TABLE "Champion"
ADD COLUMN "promptModulesJson" JSONB;

