import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRecoveryPercent, isChampionRecovered } from "@/lib/champion-recovery";

const AI_PROFILE_CATEGORY = "AI_PROFILE";

function hasMissingRecoveryColumns(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.toLowerCase().includes("does not exist");
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ username: string }> }
) {
  try {
    const { username } = await params;
    const normalizedUsername = decodeURIComponent(username).trim();
    if (!normalizedUsername) {
      return NextResponse.json({ error: "Missing username." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { username: normalizedUsername },
      select: {
        id: true,
        username: true,
        avatarUrl: true,
      },
    });
    if (!user) {
      return NextResponse.json({ error: "Player not found." }, { status: 404 });
    }

    const now = new Date();
    try {
      const champions = await prisma.champion.findMany({
        where: {
          userId: user.id,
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
          isReady,
          recoveryPercent,
        };
      });

      return NextResponse.json(
        {
          player: user,
          champions: championsWithRecovery,
        },
        { status: 200 }
      );
    } catch (error) {
      if (!hasMissingRecoveryColumns(error)) throw error;
      const champions = await prisma.champion.findMany({
        where: {
          userId: user.id,
          category: { not: AI_PROFILE_CATEGORY },
        },
        include: { archetype: true },
        orderBy: { createdAt: "desc" },
      });

      return NextResponse.json(
        {
          player: user,
          champions: champions.map((champion) => ({
            ...champion,
            isRecovering: false,
            recoveryStartedAt: null,
            recoveryEndsAt: null,
            recoveryDurationSec: 0,
            isReady: true,
            recoveryPercent: 100,
          })),
        },
        { status: 200 }
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load player champions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
