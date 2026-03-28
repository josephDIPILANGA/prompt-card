import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRecoveryPercent, isChampionRecovered } from "@/lib/champion-recovery";

const AI_PROFILE_CATEGORY = "AI_PROFILE";

function hasMissingRecoveryColumns(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.toLowerCase().includes("does not exist");
}

export async function GET() {
  try {
    const now = new Date();
    try {
      const champions = await prisma.champion.findMany({
        where: {
          category: { not: AI_PROFILE_CATEGORY },
        },
        include: { archetype: true },
        orderBy: { createdAt: "desc" },
        take: 120,
      });

      const championsWithRecovery = champions.map((champion) => {
        const isReady = isChampionRecovered(champion.isRecovering, champion.recoveryEndsAt, now);
        const recoveryPercent = isReady
          ? 100
          : getRecoveryPercent(champion.recoveryStartedAt, champion.recoveryEndsAt, now);
        return {
          ...champion,
          isReady,
          recoveryPercent,
        };
      });

      return NextResponse.json({ champions: championsWithRecovery }, { status: 200 });
    } catch (error) {
      if (!hasMissingRecoveryColumns(error)) throw error;
      const champions = await prisma.champion.findMany({
        where: {
          category: { not: AI_PROFILE_CATEGORY },
        },
        include: { archetype: true },
        orderBy: { createdAt: "desc" },
        take: 120,
      });
      const fallback = champions.map((champion) => ({
        ...champion,
        isRecovering: false,
        recoveryStartedAt: null,
        recoveryEndsAt: null,
        recoveryDurationSec: 0,
        lastKnockedAt: null,
        isReady: true,
        recoveryPercent: 100,
      }));

      return NextResponse.json({ champions: fallback }, { status: 200 });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load public champions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
