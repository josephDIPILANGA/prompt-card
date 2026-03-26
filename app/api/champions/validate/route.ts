import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { AssetSource, AssetType, ChampionAnimationQuality as PrismaChampionAnimationQuality, ChampionRarity, ChampionType, Prisma } from "@/app/generated/prisma";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/authoptions";
import { getXpToNextLevel, shouldUnlockAppearance } from "@/lib/champion-progression";
import { DEFAULT_CHAMPION_ANIMATION_QUALITY, isChampionAnimationQuality } from "@/lib/champion-animation";
import { CHAMPION_CRAFT_COSTS, type RewardAssetType } from "@/lib/rewards-config";

type ChampionImageStates = {
  idle: string;
  attackFrames: string[];
  attack?: string;
  injured?: string;
  defense?: string;
};

type PromptModulesPayload = {
  activeModules?: unknown;
  moduleValues?: unknown;
  moduleImages?: unknown;
  generationMode?: unknown;
  aiPromptAtGeneration?: unknown;
  promptUsed?: unknown;
};

function sanitizePromptModulesJson(
  payload: PromptModulesPayload | null
): Prisma.InputJsonValue | undefined {
  if (!payload) return undefined;
  return JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue;
}

type ArchetypeSeed = {
  rarity: ChampionRarity;
  baseAttack: number;
  baseLife: number;
  range: number;
};

const ARCHETYPES: Record<ChampionType, ArchetypeSeed> = {
  GOD: { rarity: "ULTRA_RARE", baseAttack: 10, baseLife: 15, range: 3 },
  DRAGON: { rarity: "RARE", baseAttack: 8, baseLife: 12, range: 2 },
  MONSTRE: { rarity: "UNCOMMON", baseAttack: 6, baseLife: 10, range: 1 },
  GUERRIER: { rarity: "COMMON", baseAttack: 4, baseLife: 8, range: 1 },
  CUTIE: { rarity: "VERY_COMMON", baseAttack: 2, baseLife: 6, range: 1 },
};

function inferChampionType(input: { name?: string; category?: string; prompt?: string }): ChampionType {
  const haystack = `${input.name ?? ""} ${input.category ?? ""} ${input.prompt ?? ""}`.toLowerCase();

  if (haystack.includes("god") || haystack.includes("dieu")) return "GOD";
  if (haystack.includes("dragon")) return "DRAGON";
  if (haystack.includes("monstre") || haystack.includes("monster")) return "MONSTRE";
  if (haystack.includes("guerrier") || haystack.includes("warrior")) return "GUERRIER";
  return "CUTIE";
}

async function ensureArchetypes() {
  await Promise.all(
    (Object.entries(ARCHETYPES) as Array<[ChampionType, ArchetypeSeed]>).map(([type, seed]) =>
      prisma.championArchetype.upsert({
        where: { type },
        create: { type, ...seed },
        update: seed,
      })
    )
  );
}

class InsufficientAssetsError extends Error {
  details: Array<{ type: RewardAssetType; required: number; current: number }>;
  constructor(details: Array<{ type: RewardAssetType; required: number; current: number }>) {
    super("Insufficient assets.");
    this.name = "InsufficientAssetsError";
    this.details = details;
  }
}

function getCraftAssetSource(): AssetSource {
  const maybeCraft = (AssetSource as unknown as Record<string, AssetSource>)["CRAFT"];
  return maybeCraft ?? AssetSource.ADMIN;
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const category = typeof body?.category === "string" ? body.category.trim() : "Autre";
    const requestedChampionType = typeof body?.championType === "string" ? body.championType.trim().toUpperCase() : "";
    const imageStates = body?.imageStates as ChampionImageStates | undefined;
    const rawAnimationQuality = typeof body?.animationQuality === "string" ? body.animationQuality.trim().toUpperCase() : "";
    const animationQuality = isChampionAnimationQuality(rawAnimationQuality)
      ? rawAnimationQuality
      : DEFAULT_CHAMPION_ANIMATION_QUALITY;
    const promptModules = (body?.promptModules ?? null) as PromptModulesPayload | null;
    const promptModulesJson = sanitizePromptModulesJson(promptModules);

    const injuredStateUrl = imageStates?.injured || imageStates?.defense;
    const attackFrameUrls = Array.isArray(imageStates?.attackFrames)
      ? imageStates.attackFrames.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
      : (typeof imageStates?.attack === "string" && imageStates.attack.trim().length > 0 ? [imageStates.attack] : []);
    const primaryAttackUrl = attackFrameUrls[0];

    if (!imageStates?.idle || !primaryAttackUrl || !injuredStateUrl) {
      return NextResponse.json(
        { error: "Missing champion image states (idle/attack/injured)." },
        { status: 400 }
      );
    }

    await ensureArchetypes();

    const championType: ChampionType = (requestedChampionType && requestedChampionType in ARCHETYPES)
      ? (requestedChampionType as ChampionType)
      : inferChampionType({ name, category, prompt });
    const craftCost = CHAMPION_CRAFT_COSTS[championType];
    const requiredAssetEntries = (Object.entries(craftCost) as Array<[RewardAssetType, number]>).filter(
      ([, amount]) => amount > 0
    );

    const result = await prisma.$transaction(async (tx) => {
      const archetype = await tx.championArchetype.findUnique({
        where: { type: championType },
      });
      if (!archetype) {
        throw new Error("Champion archetype not found.");
      }

      const freeCraftRow = await tx.userFreeCraft.findUnique({
        where: {
          userId_type: {
            userId,
            type: championType,
          },
        },
        select: { remaining: true },
      });

      let usedFreeCraft = false;
      let freeCraftRemaining = freeCraftRow?.remaining ?? 0;
      const requiredTypes = requiredAssetEntries.map(([assetType]) => assetType as AssetType);

      if (freeCraftRemaining > 0) {
        const updated = await tx.userFreeCraft.update({
          where: {
            userId_type: {
              userId,
              type: championType,
            },
          },
          data: {
            remaining: {
              decrement: 1,
            },
          },
          select: { remaining: true },
        });
        usedFreeCraft = true;
        freeCraftRemaining = updated.remaining;
      } else {
        const walletEntries =
          requiredTypes.length > 0
            ? await tx.userAsset.findMany({
                where: {
                  userId,
                  type: { in: requiredTypes },
                },
                select: { type: true, amount: true },
              })
            : [];

        const walletByType = new Map<AssetType, number>(walletEntries.map((entry) => [entry.type, entry.amount]));
        const missing = requiredAssetEntries
          .map(([assetType, required]) => {
            const current = walletByType.get(assetType as AssetType) ?? 0;
            return { type: assetType, required, current };
          })
          .filter((entry) => entry.current < entry.required);

        if (missing.length > 0) {
          throw new InsufficientAssetsError(missing);
        }

        for (const [assetType, required] of requiredAssetEntries) {
          await tx.userAsset.update({
            where: {
              userId_type: {
                userId,
                type: assetType as AssetType,
              },
            },
            data: {
              amount: {
                decrement: required,
              },
            },
          });

          await tx.assetLedger.create({
            data: {
              userId,
              type: assetType as AssetType,
              delta: -required,
              source: getCraftAssetSource(),
              matchId: null,
            },
          });
        }
      }

      const champion = await tx.champion.create({
        data: {
          userId,
          archetypeId: archetype.id,
          name: name || `Champion ${new Date().toISOString().slice(0, 10)}`,
          prompt: prompt || "No prompt provided",
          promptModulesJson,
          category,
          imageIdleUrl: imageStates.idle,
          imageAttackUrl: primaryAttackUrl,
          imageAttackFrameUrls: attackFrameUrls,
          attackFrameCount: attackFrameUrls.length,
          animationQuality: animationQuality as PrismaChampionAnimationQuality,
          imageDefenseUrl: injuredStateUrl,
          imageInjuredUrl: injuredStateUrl,
          level: 0,
          xp: 0,
          totalXp: 0,
          xpToNextLevel: getXpToNextLevel(0),
          kills: 0,
          appearanceUnlocked: shouldUnlockAppearance(0),
          attack: archetype.baseAttack,
          maxLife: archetype.baseLife,
          range: archetype.range,
        },
      });

      const refreshedWallet = requiredTypes.length
        ? await tx.userAsset.findMany({
            where: {
              userId,
              type: { in: requiredTypes },
            },
            select: { type: true, amount: true },
          })
        : [];

      return {
        champion,
        refreshedWallet,
        usedFreeCraft,
        freeCraftRemaining,
      };
    });

    return NextResponse.json(
      {
        championId: result.champion.id,
        userId,
        championType,
        costPaid: craftCost,
        usedFreeCraft: result.usedFreeCraft,
        freeCraftRemaining: result.freeCraftRemaining,
        walletAfter: result.refreshedWallet,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof InsufficientAssetsError) {
      return NextResponse.json(
        {
          error: "Assets insuffisants pour créer ce champion.",
          missingAssets: error.details,
        },
        { status: 402 }
      );
    }

    console.error("error: ", error);
    const message = error instanceof Error ? error.message : "Failed to validate champion.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
