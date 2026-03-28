import {
  ChampionOrigin,
  ChampionRarity,
  ChampionType,
  Prisma,
  PrismaClient,
} from "@/app/generated/prisma";
import { getXpToNextLevel, shouldUnlockAppearance } from "@/lib/champion-progression";

export const STARTER_SLOT_ORDER: ChampionType[] = ["GOD", "DRAGON", "MONSTRE", "GUERRIER", "CUTIE"];

type ArchetypeSeed = {
  rarity: ChampionRarity;
  baseAttack: number;
  baseLife: number;
  range: number;
};

const ARCHETYPE_SEEDS: Record<ChampionType, ArchetypeSeed> = {
  GOD: { rarity: "ULTRA_RARE", baseAttack: 10, baseLife: 15, range: 3 },
  DRAGON: { rarity: "RARE", baseAttack: 8, baseLife: 12, range: 2 },
  MONSTRE: { rarity: "UNCOMMON", baseAttack: 6, baseLife: 10, range: 1 },
  GUERRIER: { rarity: "COMMON", baseAttack: 4, baseLife: 8, range: 1 },
  CUTIE: { rarity: "VERY_COMMON", baseAttack: 2, baseLife: 6, range: 1 },
};

type StarterTemplateSeed = {
  name: string;
  prompt: string;
  category: string;
  imageIdleUrl: string;
  imageAttackUrl: string;
  imageInjuredUrl: string;
  imageDefenseUrl: string;
};

export const STARTER_TEMPLATE_SEEDS: Record<ChampionType, StarterTemplateSeed> = {
  GOD: {
    name: "Starter GOD",
    prompt: "Starter GOD champion available to all players.",
    category: "Starter",
    imageIdleUrl: "/heros/champions/god/god-pose.png",
    imageAttackUrl: "/heros/champions/god/god-attack.png",
    imageInjuredUrl: "/heros/champions/god/god-pose.png",
    imageDefenseUrl: "/heros/champions/god/god-pose.png",
  },
  DRAGON: {
    name: "Starter DRAGON",
    prompt: "Starter DRAGON champion available to all players.",
    category: "Starter",
    imageIdleUrl: "/heros/champions/dragon/dragon-pose.png",
    imageAttackUrl: "/heros/champions/dragon/dragon-attack.png",
    imageInjuredUrl: "/heros/champions/dragon/dragon-pose.png",
    imageDefenseUrl: "/heros/champions/dragon/dragon-pose.png",
  },
  MONSTRE: {
    name: "Starter MONSTRE",
    prompt: "Starter MONSTRE champion available to all players.",
    category: "Starter",
    imageIdleUrl: "/heros/champions/monster/monster-pose.png",
    imageAttackUrl: "/heros/champions/monster/monster-attack.png",
    imageInjuredUrl: "/heros/champions/monster/monster-pose.png",
    imageDefenseUrl: "/heros/champions/monster/monster-pose.png",
  },
  GUERRIER: {
    name: "Starter GUERRIER",
    prompt: "Starter GUERRIER champion available to all players.",
    category: "Starter",
    imageIdleUrl: "/heros/champions/guerrier/guerrier-pose.png",
    imageAttackUrl: "/heros/champions/guerrier/guerrier-attack.png",
    imageInjuredUrl: "/heros/champions/guerrier/guerrier-pose.png",
    imageDefenseUrl: "/heros/champions/guerrier/guerrier-pose.png",
  },
  CUTIE: {
    name: "Starter CUTIE",
    prompt: "Starter CUTIE champion available to all players.",
    category: "Starter",
    imageIdleUrl: "/heros/champions/cutie/cutie-pose.png",
    imageAttackUrl: "/heros/champions/cutie/cutie-attack.png",
    imageInjuredUrl: "/heros/champions/cutie/cutie-pose.png",
    imageDefenseUrl: "/heros/champions/cutie/cutie-pose.png",
  },
};

type StarterDbClient = Prisma.TransactionClient | PrismaClient;

function hasChampionTemplateDelegate(tx: StarterDbClient): boolean {
  const maybe = tx as unknown as { championTemplate?: { upsert?: unknown; findMany?: unknown } };
  return typeof maybe.championTemplate?.upsert === "function" && typeof maybe.championTemplate?.findMany === "function";
}

export function isStarterSchemaMissingError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2022") {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("cannot read properties of undefined") ||
    lower.includes("reading 'upsert'")
  );
}

export async function ensureChampionArchetypes(tx: StarterDbClient): Promise<void> {
  for (const [type, seed] of Object.entries(ARCHETYPE_SEEDS) as Array<[ChampionType, ArchetypeSeed]>) {
    await tx.championArchetype.upsert({
      where: { type },
      create: { type, ...seed },
      update: seed,
    });
  }
}

export async function ensureStarterTemplates(tx: StarterDbClient): Promise<void> {
  if (!hasChampionTemplateDelegate(tx)) {
    return;
  }

  await ensureChampionArchetypes(tx);

  const archetypes = await tx.championArchetype.findMany({
    where: { type: { in: STARTER_SLOT_ORDER } },
    select: { id: true, type: true },
  });
  const archetypeByType = new Map(archetypes.map((a) => [a.type, a.id]));

  for (const type of STARTER_SLOT_ORDER) {
    const archetypeId = archetypeByType.get(type);
    if (!archetypeId) {
      throw new Error(`Missing archetype for starter template: ${type}`);
    }

    const seed = STARTER_TEMPLATE_SEEDS[type];
    await tx.championTemplate.upsert({
      where: { type },
      create: {
        type,
        archetypeId,
        ...seed,
      },
      update: {
        archetypeId,
        ...seed,
      },
    });
  }
}

export async function ensureUserHasStarterChampions(
  tx: StarterDbClient,
  userId: string,
  options?: { autoElectIfEmpty?: boolean }
): Promise<{ createdChampions: number }> {
  const autoElectIfEmpty = options?.autoElectIfEmpty ?? true;
  const hasTemplates = hasChampionTemplateDelegate(tx);
  await ensureChampionArchetypes(tx);
  if (hasTemplates) {
    await ensureStarterTemplates(tx);
  }

  const [archetypes, existingChampions] = await Promise.all([
    tx.championArchetype.findMany({
      where: { type: { in: STARTER_SLOT_ORDER } },
      select: {
        id: true,
        type: true,
        baseAttack: true,
        baseLife: true,
        range: true,
      },
    }),
    tx.champion.findMany({
      where: {
        userId,
        archetype: {
          type: { in: STARTER_SLOT_ORDER },
        },
      },
      include: { archetype: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const archetypeByType = new Map(archetypes.map((entry) => [entry.type, entry]));

  const templates = hasTemplates
    ? await tx.championTemplate.findMany({
        where: { type: { in: STARTER_SLOT_ORDER } },
        include: { archetype: true },
      })
    : [];

  const existingStarterByType = new Map<ChampionType, (typeof existingChampions)[number]>();
  const existingAnyByType = new Map<ChampionType, (typeof existingChampions)[number]>();
  for (const champion of existingChampions) {
    const championType = champion.archetype.type;
    if (!existingAnyByType.has(championType)) {
      existingAnyByType.set(championType, champion);
    }

    const seed = STARTER_TEMPLATE_SEEDS[championType];
    const looksLikeStarter =
      champion.name === seed.name ||
      champion.category === seed.category ||
      champion.prompt === seed.prompt ||
      champion.origin === ChampionOrigin.TEMPLATE;

    if (looksLikeStarter && !existingStarterByType.has(championType)) {
      existingStarterByType.set(championType, champion);
    }
  }

  let createdChampions = 0;
  for (const type of STARTER_SLOT_ORDER) {
    const template = templates.find((entry) => entry.type === type);
    const archetype = archetypeByType.get(type);
    if (!archetype) continue;
    const seed = STARTER_TEMPLATE_SEEDS[type];

    const existingChampion = existingStarterByType.get(type);
    if (existingChampion) {
      if (hasTemplates && template && existingChampion.origin === ChampionOrigin.TEMPLATE) {
        await tx.champion.update({
          where: { id: existingChampion.id },
          data: {
            templateId: template.id,
            name: template.name,
            prompt: template.prompt,
            category: template.category,
            promptModulesJson: template.promptModulesJson ?? Prisma.JsonNull,
            imageIdleUrl: template.imageIdleUrl,
            imageAttackUrl: template.imageAttackUrl,
            imageDefenseUrl: template.imageDefenseUrl,
            imageInjuredUrl: template.imageInjuredUrl,
          },
        });
      }
      continue;
    }

    const baseData = {
      userId,
      archetypeId: archetype.id,
      name: template?.name ?? seed.name,
      prompt: template?.prompt ?? seed.prompt,
      promptModulesJson: template?.promptModulesJson ?? Prisma.JsonNull,
      category: template?.category ?? seed.category,
      imageIdleUrl: template?.imageIdleUrl ?? seed.imageIdleUrl,
      imageAttackUrl: template?.imageAttackUrl ?? seed.imageAttackUrl,
      imageDefenseUrl: template?.imageDefenseUrl ?? seed.imageDefenseUrl,
      level: 0,
      xp: 0,
      totalXp: 0,
      xpToNextLevel: getXpToNextLevel(0),
      kills: 0,
      appearanceUnlocked: shouldUnlockAppearance(0),
      attack: archetype.baseAttack,
      maxLife: archetype.baseLife,
      range: archetype.range,
    };

    const extendedData = hasTemplates && template
      ? {
          ...baseData,
          templateId: template.id,
          origin: ChampionOrigin.TEMPLATE,
          imageInjuredUrl: template.imageInjuredUrl,
        }
      : baseData;

    let created;
    try {
      created = await tx.champion.create({
        data: extendedData as never,
        include: { archetype: true },
      });
    } catch (error) {
      if (!isStarterSchemaMissingError(error)) throw error;
      created = await tx.champion.create({
        data: baseData,
        include: { archetype: true },
      });
    }

    existingStarterByType.set(type, created);
    if (!existingAnyByType.has(type)) {
      existingAnyByType.set(type, created);
    }
    createdChampions += 1;
  }

  if (autoElectIfEmpty) {
    const existingElections = await tx.championElected.findMany({
      where: { userId },
      select: { id: true },
      take: 1,
    });

    if (existingElections.length === 0) {
      for (let index = 0; index < STARTER_SLOT_ORDER.length; index += 1) {
        const type = STARTER_SLOT_ORDER[index];
        const champion = existingStarterByType.get(type) ?? existingAnyByType.get(type);
        if (!champion) continue;

        await tx.championElected.upsert({
          where: {
            userId_slot: {
              userId,
              slot: index + 1,
            },
          },
          create: {
            userId,
            championId: champion.id,
            slot: index + 1,
          },
          update: {
            championId: champion.id,
          },
        });
      }
    }
  }

  return { createdChampions };
}
