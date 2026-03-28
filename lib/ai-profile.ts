import {
  ChampionAnimationQuality,
  ChampionOrigin,
  ChampionType,
  Prisma,
  PrismaClient,
} from "@/app/generated/prisma";
import type { PlayerDeckCard } from "@/shared/types";
import {
  STARTER_SLOT_ORDER,
  STARTER_TEMPLATE_SEEDS,
  ensureChampionArchetypes,
  ensureStarterTemplates,
} from "@/lib/champion-starters";
import { getXpToNextLevel, shouldUnlockAppearance } from "@/lib/champion-progression";

const AI_PROFILE_CATEGORY = "AI_PROFILE";
const AI_PROFILE_NAME_PREFIX = "AI";
const AI_PROMPT_PREFIX = "AI_PROFILE";
const DEFAULT_AI_ANIMATION_QUALITY: ChampionAnimationQuality = "SMOOTH";

type AiDbClient = PrismaClient;

type PersistedAiChampion = Awaited<ReturnType<typeof getUserAiChampions>>[number];

function buildAiChampionName(type: ChampionType): string {
  return `${AI_PROFILE_NAME_PREFIX} ${type}`;
}

function buildAiChampionPrompt(type: ChampionType): string {
  return `${AI_PROMPT_PREFIX}::${type}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeStat(value: number, min: number): number {
  return Math.max(min, Math.round(value));
}

export async function getUserAiChampions(db: AiDbClient, userId: string) {
  return db.champion.findMany({
    where: {
      userId,
      category: AI_PROFILE_CATEGORY,
      archetype: {
        type: { in: STARTER_SLOT_ORDER },
      },
    },
    include: {
      archetype: true,
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function ensureUserHasAiChampions(
  db: AiDbClient,
  userId: string
): Promise<{ champions: PersistedAiChampion[]; created: boolean; mode: "starter" }> {
  await ensureChampionArchetypes(db);
  await ensureStarterTemplates(db);

  const existingChampions = await getUserAiChampions(db, userId);
  const existingByType = new Map(existingChampions.map((champion) => [champion.archetype.type, champion]));

  const missingTypes = STARTER_SLOT_ORDER.filter((type) => !existingByType.has(type));
  if (missingTypes.length === 0) {
    return { champions: existingChampions, created: false, mode: "starter" };
  }

  const [templates, archetypes] = await Promise.all([
    db.championTemplate.findMany({
      where: { type: { in: STARTER_SLOT_ORDER } },
      include: { archetype: true },
    }),
    db.championArchetype.findMany({
      where: { type: { in: STARTER_SLOT_ORDER } },
    }),
  ]);

  const templateByType = new Map(templates.map((template) => [template.type, template]));
  const archetypeByType = new Map(archetypes.map((archetype) => [archetype.type, archetype]));

  for (const type of missingTypes) {
    const template = templateByType.get(type);
    const archetype = archetypeByType.get(type);
    const seed = STARTER_TEMPLATE_SEEDS[type];
    const sourceArchetype = template?.archetype ?? archetype;
    if (!sourceArchetype) {
      throw new Error(`Missing archetype for AI champion type ${type}`);
    }

    await db.champion.create({
      data: {
        userId,
        archetypeId: sourceArchetype.id,
        templateId: template?.id ?? null,
        origin: ChampionOrigin.TEMPLATE,
        name: buildAiChampionName(type),
        prompt: buildAiChampionPrompt(type),
        promptModulesJson: template?.promptModulesJson ?? Prisma.JsonNull,
        category: AI_PROFILE_CATEGORY,
        imageIdleUrl: template?.imageIdleUrl ?? seed.imageIdleUrl,
        imageAttackUrl: template?.imageAttackUrl ?? seed.imageAttackUrl,
        imageAttackFrameUrls: Prisma.JsonNull,
        attackFrameCount: 1,
        animationQuality: DEFAULT_AI_ANIMATION_QUALITY,
        imageDefenseUrl: template?.imageDefenseUrl ?? seed.imageDefenseUrl,
        imageInjuredUrl: template?.imageInjuredUrl ?? seed.imageInjuredUrl,
        level: 0,
        xp: 0,
        totalXp: 0,
        xpToNextLevel: getXpToNextLevel(0),
        kills: 0,
        appearanceUnlocked: shouldUnlockAppearance(0),
        attack: sourceArchetype.baseAttack,
        maxLife: sourceArchetype.baseLife,
        range: sourceArchetype.range,
      },
    });
  }

  const champions = await getUserAiChampions(db, userId);
  return { champions, created: true, mode: "starter" };
}

export function buildScaledAiDeckForMatch(
  aiChampions: PersistedAiChampion[],
  humanDeck: PlayerDeckCard[]
): PlayerDeckCard[] {
  const aiByType = new Map(aiChampions.map((champion) => [champion.archetype.type, champion]));
  const orderedAiChampions = STARTER_SLOT_ORDER
    .map((type) => aiByType.get(type))
    .filter((champion): champion is PersistedAiChampion => Boolean(champion));

  const usableHumanDeck = humanDeck.filter((card) => card?.type && typeof card.attack === "number" && typeof card.maxLife === "number");
  const humanAverageAttack =
    usableHumanDeck.length > 0
      ? usableHumanDeck.reduce((sum, card) => sum + (card.attack ?? 0), 0) / usableHumanDeck.length
      : 6;
  const humanAverageLife =
    usableHumanDeck.length > 0
      ? usableHumanDeck.reduce((sum, card) => sum + (card.maxLife ?? 0), 0) / usableHumanDeck.length
      : 10;
  const humanAverageLevel =
    usableHumanDeck.length > 0
      ? usableHumanDeck.reduce((sum, card) => sum + (card.level ?? 0), 0) / usableHumanDeck.length
      : 0;

  const aiAverageAttack =
    orderedAiChampions.length > 0
      ? orderedAiChampions.reduce((sum, card) => sum + card.attack, 0) / orderedAiChampions.length
      : humanAverageAttack;
  const aiAverageLife =
    orderedAiChampions.length > 0
      ? orderedAiChampions.reduce((sum, card) => sum + card.maxLife, 0) / orderedAiChampions.length
      : humanAverageLife;

  const attackScale = clamp(humanAverageAttack / Math.max(aiAverageAttack, 1), 0.85, 1.35);
  const lifeScale = clamp(humanAverageLife / Math.max(aiAverageLife, 1), 0.85, 1.35);
  const simulatedLevel = clamp(Math.round(humanAverageLevel), 0, 12);

  return orderedAiChampions.map((champion) => ({
    championId: champion.id,
    type: champion.archetype.type as PlayerDeckCard["type"],
    level: simulatedLevel,
    attack: normalizeStat(champion.attack * attackScale + simulatedLevel * 0.35, 1),
    maxLife: normalizeStat(champion.maxLife * lifeScale + simulatedLevel * 0.6, 1),
    rarity: champion.archetype.rarity,
    imageIdleUrl: champion.imageIdleUrl,
    imageAttackUrl: champion.imageAttackUrl,
    imageAttackFrameUrls: Array.isArray(champion.imageAttackFrameUrls)
      ? champion.imageAttackFrameUrls.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
      : undefined,
    attackFrameCount: champion.attackFrameCount,
    animationQuality: champion.animationQuality,
    imageDefenseUrl: champion.imageDefenseUrl,
    imageInjuredUrl: champion.imageInjuredUrl ?? champion.imageDefenseUrl,
  }));
}

export function getAiProfileStatus(champions: PersistedAiChampion[]): "ready" | "missing" {
  const typeSet = new Set(champions.map((champion) => champion.archetype.type));
  return STARTER_SLOT_ORDER.every((type) => typeSet.has(type)) ? "ready" : "missing";
}
