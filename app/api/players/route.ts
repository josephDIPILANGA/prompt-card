import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AssetSource, AssetType } from "@/app/generated/prisma";
import { getProfileLevelFromWins } from "@/lib/profile-level";

const DEFAULT_AVATAR = "/avatar/ecrant-paint.png";

export async function GET() {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        createdAt: true,
        _count: {
          select: {
            champions: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 150,
    });

    const userIds = users.map((user) => user.id);
    const winsByUser = new Map<string, number>();

    if (userIds.length > 0) {
      try {
        const wins = await prisma.assetLedger.groupBy({
          by: ["userId"],
          where: {
            userId: { in: userIds },
            source: AssetSource.MATCH_WIN,
            type: AssetType.GOLD,
            delta: { gt: 0 },
          },
          _count: {
            _all: true,
          },
        });

        for (const row of wins) {
          winsByUser.set(row.userId, row._count._all);
        }
      } catch (error) {
        console.error("[PLAYERS] Failed to aggregate wins, falling back to zero wins:", error);
      }
    }

    const players = users.map((user) => {
      const wins = winsByUser.get(user.id) ?? 0;
      const level = getProfileLevelFromWins(wins);
      return {
        id: user.id,
        username: user.username,
        avatarUrl: user.avatarUrl || DEFAULT_AVATAR,
        championCount: user._count.champions,
        level: level.level,
        wins: level.wins,
      };
    });

    return NextResponse.json({ players }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load players.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
