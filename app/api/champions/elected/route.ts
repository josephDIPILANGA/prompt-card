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
  return (
    lower.includes("does not exist") ||
    lower.includes("unknown field") ||
    lower.includes("invalid `prisma.") ||
    lower.includes("available options are marked with ?")
  );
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

      await prisma.championElected.deleteMany({
        where: {
          userId,
          champion: {
            isRecovering: true,
            recoveryEndsAt: { gt: now },
          },
        },
      });

      const elected = await prisma.championElected.findMany({
        where: { userId },
        include: {
          champion: {
            select: {
              id: true,
              name: true,
              level: true,
              xp: true,
              xpToNextLevel: true,
              appearanceTier: true,
              resolvedUpgradeTier: true,
              pendingUpgradeTier: true,
              pendingUpgradeLevel: true,
              isPlayable: true,
              isRecovering: true,
              recoveryStartedAt: true,
              recoveryEndsAt: true,
              recoveryDurationSec: true,
              imageIdleUrl: true,
              imageAttackUrl: true,
              imageAttackFrameUrls: true,
              attackFrameCount: true,
              animationQuality: true,
              imageDefenseUrl: true,
              imageInjuredUrl: true,
              attack: true,
              maxLife: true,
              range: true,
              archetype: {
                select: {
                  type: true,
                  rarity: true,
                },
              },
            },
          },
        },
        orderBy: { slot: "asc" },
      });

      const electedWithRecovery = elected.map((entry) => {
        const champion = entry.champion;
        const isReady = isChampionRecovered(champion.isRecovering, champion.recoveryEndsAt, now);
        const recoveryPercent = isReady
          ? 100
          : getRecoveryPercent(champion.recoveryStartedAt, champion.recoveryEndsAt, now);
        return {
          ...entry,
          champion: {
            ...champion,
            imageInjuredUrl: champion.imageInjuredUrl ?? champion.imageDefenseUrl,
            isReady,
            recoveryPercent,
          },
        };
      });

      return NextResponse.json({ elected: electedWithRecovery }, { status: 200 });
    } catch (error) {
      if (!hasMissingRecoveryColumns(error)) throw error;

      const elected = await prisma.championElected.findMany({
        where: { userId },
        include: {
          champion: {
            select: {
              id: true,
              name: true,
              level: true,
              xp: true,
              xpToNextLevel: true,
              appearanceTier: true,
              resolvedUpgradeTier: true,
              pendingUpgradeTier: true,
              pendingUpgradeLevel: true,
              isPlayable: true,
              imageIdleUrl: true,
              imageAttackUrl: true,
              imageDefenseUrl: true,
              attack: true,
              maxLife: true,
              range: true,
              archetype: {
                select: {
                  type: true,
                  rarity: true,
                },
              },
            },
          },
        },
        orderBy: { slot: "asc" },
      });

      const electedWithFallbackRecovery = elected.map((entry) => ({
        ...entry,
        champion: {
          ...entry.champion,
          imageInjuredUrl: entry.champion.imageDefenseUrl,
          isRecovering: false,
          recoveryStartedAt: null,
          recoveryEndsAt: null,
          recoveryDurationSec: 0,
          isReady: true,
          recoveryPercent: 100,
        },
      }));

      return NextResponse.json({ elected: electedWithFallbackRecovery }, { status: 200 });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load elected champions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    try {
      await ensureUserHasStarterChampions(prisma, userId, { autoElectIfEmpty: true });
    } catch (error) {
      if (!isStarterSchemaMissingError(error)) {
        throw error;
      }
    }

    const body = (await request.json()) as { championIds?: unknown[] };
    const championIds = Array.isArray(body?.championIds)
      ? body.championIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      : [];

    if (championIds.length > 5) {
      return NextResponse.json({ error: "Maximum 5 champions can be elected." }, { status: 400 });
    }

    const dedupedChampionIds = [...new Set(championIds)];

    let ownedChampions: Array<{ id: string; isRecovering?: boolean; recoveryEndsAt?: Date | null; isPlayable?: boolean }> = [];
    try {
      ownedChampions = await prisma.champion.findMany({
        where: {
          userId,
          id: { in: dedupedChampionIds },
          category: { not: AI_PROFILE_CATEGORY },
        },
        select: {
          id: true,
          isPlayable: true,
          isRecovering: true,
          recoveryEndsAt: true,
        },
      });
    } catch (error) {
      if (!hasMissingRecoveryColumns(error)) throw error;
      const fallbackOwnedChampions = await prisma.champion.findMany({
        where: {
          userId,
          id: { in: dedupedChampionIds },
          category: { not: AI_PROFILE_CATEGORY },
        },
        select: { id: true },
      });
      ownedChampions = fallbackOwnedChampions.map((c) => ({ id: c.id, isRecovering: false, recoveryEndsAt: null, isPlayable: true }));
    }

    if (ownedChampions.length !== dedupedChampionIds.length) {
      return NextResponse.json({ error: "Some champions do not belong to this user." }, { status: 400 });
    }

    const now = new Date();
    try {
      const upgradeLockedChampion = ownedChampions.find((champion) => champion.isPlayable === false);
      if (upgradeLockedChampion) {
        return NextResponse.json({ error: "Upgrade Required" }, { status: 400 });
      }

      const notReadyChampion = ownedChampions.find((champion) => {
        return champion.isRecovering === true && (!champion.recoveryEndsAt || champion.recoveryEndsAt > now);
      });
      if (notReadyChampion) {
        return NextResponse.json(
          { error: "Un champion sélectionné est en régénération et ne peut pas combattre." },
          { status: 400 }
        );
      }
    } catch (error) {
      if (!hasMissingRecoveryColumns(error)) throw error;
    }

    await prisma.$transaction(async (tx) => {
      await tx.championElected.deleteMany({ where: { userId } });

      for (let i = 0; i < dedupedChampionIds.length; i += 1) {
        await tx.championElected.create({
          data: {
            userId,
            championId: dedupedChampionIds[i],
            slot: i + 1,
          },
        });
      }
    });

    try {
      const elected = await prisma.championElected.findMany({
        where: { userId },
        include: {
          champion: {
            select: {
              id: true,
              name: true,
              level: true,
              xp: true,
              xpToNextLevel: true,
              appearanceTier: true,
              resolvedUpgradeTier: true,
              pendingUpgradeTier: true,
              pendingUpgradeLevel: true,
              isPlayable: true,
              isRecovering: true,
              recoveryStartedAt: true,
              recoveryEndsAt: true,
              recoveryDurationSec: true,
              imageIdleUrl: true,
              imageAttackUrl: true,
              imageAttackFrameUrls: true,
              attackFrameCount: true,
              animationQuality: true,
              imageDefenseUrl: true,
              imageInjuredUrl: true,
              attack: true,
              maxLife: true,
              range: true,
              archetype: { select: { type: true, rarity: true } },
            },
          },
        },
        orderBy: { slot: "asc" },
      });

      const electedWithRecovery = elected.map((entry) => {
        const champion = entry.champion;
        const isReady = isChampionRecovered(champion.isRecovering, champion.recoveryEndsAt, now);
        const recoveryPercent = isReady
          ? 100
          : getRecoveryPercent(champion.recoveryStartedAt, champion.recoveryEndsAt, now);
        return {
          ...entry,
          champion: {
            ...champion,
            imageInjuredUrl: champion.imageInjuredUrl ?? champion.imageDefenseUrl,
            isReady,
            recoveryPercent,
          },
        };
      });

      return NextResponse.json({ elected: electedWithRecovery }, { status: 200 });
    } catch (error) {
      if (!hasMissingRecoveryColumns(error)) throw error;

      const elected = await prisma.championElected.findMany({
        where: { userId },
        include: {
          champion: {
            select: {
              id: true,
              name: true,
              level: true,
              xp: true,
              xpToNextLevel: true,
              appearanceTier: true,
              resolvedUpgradeTier: true,
              pendingUpgradeTier: true,
              pendingUpgradeLevel: true,
              isPlayable: true,
              imageIdleUrl: true,
              imageAttackUrl: true,
              imageDefenseUrl: true,
              attack: true,
              maxLife: true,
              range: true,
              archetype: { select: { type: true, rarity: true } },
            },
          },
        },
        orderBy: { slot: "asc" },
      });

      const electedWithFallbackRecovery = elected.map((entry) => ({
        ...entry,
        champion: {
          ...entry.champion,
          imageInjuredUrl: entry.champion.imageDefenseUrl,
          isRecovering: false,
          recoveryStartedAt: null,
          recoveryEndsAt: null,
          recoveryDurationSec: 0,
          isReady: true,
          recoveryPercent: 100,
        },
      }));

      return NextResponse.json({ elected: electedWithFallbackRecovery }, { status: 200 });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to save elected champions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
