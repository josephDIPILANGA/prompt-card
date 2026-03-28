import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/authoptions";
import { getRecoveryPercent, isChampionRecovered } from "@/lib/champion-recovery";
import { ensureUserHasStarterChampions, isStarterSchemaMissingError } from "@/lib/champion-starters";

const AI_PROFILE_CATEGORY = "AI_PROFILE";

function hasMissingRecoveryColumns(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  return lower.includes("does not exist") || lower.includes("unknown field");
}

export async function GET(_request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const now = new Date();
    try {
      try {
        await ensureUserHasStarterChampions(prisma, userId, { autoElectIfEmpty: true });
      } catch (error) {
        if (!isStarterSchemaMissingError(error)) {
          throw error;
        }
      }

      await prisma.champion.updateMany({
        where: {
          userId,
          isRecovering: true,
          recoveryEndsAt: { lte: now },
        },
        data: {
          isRecovering: false,
          recoveryStartedAt: null,
          recoveryEndsAt: null,
          recoveryDurationSec: 0,
        },
      });

      const champions = await prisma.champion.findMany({
        where: {
          userId,
          category: { not: AI_PROFILE_CATEGORY },
        },
        include: { archetype: true },
        orderBy: { createdAt: "desc" },
      });

      const championsWithRecovery = champions.map((champion) => {
        const isReady = isChampionRecovered(champion.isRecovering, champion.recoveryEndsAt, now);
        const recoveryPercent = isReady
          ? 100
          : getRecoveryPercent(champion.recoveryStartedAt, champion.recoveryEndsAt, now);
        return {
          ...champion,
          imageInjuredUrl: champion.imageInjuredUrl ?? champion.imageDefenseUrl,
          isReady,
          recoveryPercent,
        };
      });

      return NextResponse.json({ champions: championsWithRecovery }, { status: 200 });
    } catch (error) {
      if (!hasMissingRecoveryColumns(error)) throw error;

      const champions = await prisma.champion.findMany({
        where: {
          userId,
          category: { not: AI_PROFILE_CATEGORY },
        },
        select: {
          id: true,
          userId: true,
          archetypeId: true,
          name: true,
          prompt: true,
          promptModulesJson: true,
          category: true,
          imageIdleUrl: true,
          imageAttackUrl: true,
          imageDefenseUrl: true,
          level: true,
          appearanceTier: true,
          resolvedUpgradeTier: true,
          pendingUpgradeTier: true,
          pendingUpgradeLevel: true,
          isPlayable: true,
          appearanceUpdatesUsed: true,
          xp: true,
          totalXp: true,
          xpToNextLevel: true,
          kills: true,
          appearanceUnlocked: true,
          appearancePromptUnlockedAt: true,
          attack: true,
          maxLife: true,
          range: true,
          createdAt: true,
          updatedAt: true,
          archetype: true,
        },
        orderBy: { createdAt: "desc" },
      });

      const championsWithFallbackRecovery = champions.map((champion) => ({
        ...champion,
        imageInjuredUrl: champion.imageDefenseUrl,
        isRecovering: false,
        recoveryStartedAt: null,
        recoveryEndsAt: null,
        recoveryDurationSec: 0,
        lastKnockedAt: null,
        isReady: true,
        recoveryPercent: 100,
      }));

      return NextResponse.json({ champions: championsWithFallbackRecovery }, { status: 200 });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load champions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
