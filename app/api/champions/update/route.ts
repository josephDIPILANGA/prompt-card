import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/authoptions";
import { DEFAULT_CHAMPION_ANIMATION_QUALITY, isChampionAnimationQuality } from "@/lib/champion-animation";
import { debitAssets, getMissingAssets } from "@/lib/billing";
import { getChampionUpgradeCost } from "@/lib/champion-upgrade";
import { Prisma, type ChampionAnimationQuality as PrismaChampionAnimationQuality } from "@/app/generated/prisma";
import { AssetSource } from "@/app/generated/prisma";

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

export async function PATCH(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json();
    const championId = typeof body?.championId === "string" ? body.championId.trim() : "";
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const imageStates = body?.imageStates as ChampionImageStates | undefined;
    const rawAnimationQuality = typeof body?.animationQuality === "string" ? body.animationQuality.trim().toUpperCase() : "";
    const animationQuality = isChampionAnimationQuality(rawAnimationQuality)
      ? rawAnimationQuality
      : DEFAULT_CHAMPION_ANIMATION_QUALITY;
    const promptModules = (body?.promptModules ?? null) as PromptModulesPayload | null;
    const promptModulesJson = sanitizePromptModulesJson(promptModules);
    const injuredUrl = imageStates?.injured || imageStates?.defense;
    const attackFrameUrls = Array.isArray(imageStates?.attackFrames)
      ? imageStates.attackFrames.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
      : (typeof imageStates?.attack === "string" && imageStates.attack.trim().length > 0 ? [imageStates.attack] : []);
    const primaryAttackUrl = attackFrameUrls[0];

    if (!championId) {
      return NextResponse.json({ error: "championId is required." }, { status: 400 });
    }

    if (!imageStates?.idle || !primaryAttackUrl || !injuredUrl) {
      return NextResponse.json(
        { error: "Missing champion image states (idle/attack/injured)." },
        { status: 400 }
      );
    }

    const champion = await prisma.champion.findFirst({
      where: {
        id: championId,
        userId,
      },
      select: {
        id: true,
        level: true,
        appearanceUpdatesUsed: true,
        pendingUpgradeTier: true,
        pendingUpgradeLevel: true,
        appearanceTier: true,
        resolvedUpgradeTier: true,
      },
    });

    if (!champion) {
      return NextResponse.json({ error: "Champion introuvable." }, { status: 404 });
    }

    const hasPendingUpgrade = Boolean(champion.pendingUpgradeTier);
    if (!hasPendingUpgrade) {
      const availableUpgrades = Math.max(0, champion.level - champion.appearanceUpdatesUsed);
      if (availableUpgrades <= 0) {
        return NextResponse.json(
          { error: "Aucun upgrade disponible pour ce champion." },
          { status: 403 }
        );
      }
    }

    if (hasPendingUpgrade) {
      const cost = getChampionUpgradeCost("UPGRADE_LOOK", champion.pendingUpgradeTier);
      const missing = await getMissingAssets(userId, cost);
      if (missing.length > 0) {
        return NextResponse.json(
          { error: "Missing assets.", missing, upgradeRequired: true },
          { status: 400 }
        );
      }

      await debitAssets({
        userId,
        amounts: cost,
        source: AssetSource.CRAFT,
      });
    }

    const updated = await prisma.champion.update({
      where: { id: championId },
      data: {
        imageIdleUrl: imageStates.idle,
        imageAttackUrl: primaryAttackUrl,
        imageAttackFrameUrls: attackFrameUrls,
        attackFrameCount: attackFrameUrls.length,
        animationQuality: animationQuality as PrismaChampionAnimationQuality,
        imageDefenseUrl: injuredUrl,
        imageInjuredUrl: injuredUrl,
        promptModulesJson,
        appearanceUpdatesUsed: {
          increment: 1,
        },
        ...(hasPendingUpgrade
          ? {
              appearanceTier: champion.pendingUpgradeTier ?? champion.appearanceTier,
              resolvedUpgradeTier: champion.pendingUpgradeTier ?? champion.resolvedUpgradeTier,
              pendingUpgradeTier: null,
              pendingUpgradeLevel: null,
              isPlayable: true,
            }
          : {}),
        ...(prompt ? { prompt } : {}),
      },
      select: {
        id: true,
        level: true,
        appearanceUpdatesUsed: true,
        appearanceTier: true,
        resolvedUpgradeTier: true,
        pendingUpgradeTier: true,
        pendingUpgradeLevel: true,
        isPlayable: true,
      },
    });

    return NextResponse.json(
      {
        championId: updated.id,
        upgradesRemaining: Math.max(0, updated.level - updated.appearanceUpdatesUsed),
        message: "Champion updated successfully.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("update champion error:", error);
    const message = error instanceof Error ? error.message : "Failed to update champion.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
