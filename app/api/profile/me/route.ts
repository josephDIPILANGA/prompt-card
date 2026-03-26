import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { AssetSource, AssetType } from "@/app/generated/prisma";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/authoptions";
import { getProfileLevelFromWins } from "@/lib/profile-level";

type Wallet = Record<AssetType, number>;

type PrismaUserLooseReader = {
  user: {
    findUnique: (args: unknown) => Promise<{
      id: string;
      username: string;
      email: string;
      avatarUrl: string | null;
      avatarPrompt?: string | null;
    } | null>;
  };
};

function emptyWallet(): Wallet {
  return {
    GOLD: 0,
    ESSENCE: 0,
    DIAMOND: 0,
  };
}

function isAvatarPromptFieldUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  return lower.includes("unknown field `avatarprompt`") || lower.includes("unknown field avatarprompt");
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const prismaAny = prisma as unknown as PrismaUserLooseReader;
    const [assets, wins] = await Promise.all([
      prisma.userAsset.findMany({
        where: { userId },
        select: { type: true, amount: true },
      }),
      prisma.assetLedger.count({
        where: {
          userId,
          source: AssetSource.MATCH_WIN,
          delta: { gt: 0 },
          type: AssetType.DIAMOND,
        },
      }),
    ]);

    let user: {
      id: string;
      username: string;
      email: string;
      avatarUrl: string | null;
      avatarPrompt?: string | null;
    } | null = null;
    try {
      user = await prismaAny.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          email: true,
          avatarUrl: true,
          avatarPrompt: true,
        },
      });
    } catch (error) {
      if (!isAvatarPromptFieldUnavailable(error)) throw error;
      user = await prismaAny.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          email: true,
          avatarUrl: true,
        },
      });
    }

    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const wallet = emptyWallet();
    for (const asset of assets) {
      wallet[asset.type] = Math.max(0, asset.amount);
    }

    const level = getProfileLevelFromWins(wins);
    return NextResponse.json(
      {
        profile: {
          id: user.id,
          username: user.username,
          email: user.email,
          avatarUrl: user.avatarUrl,
          avatarPrompt: user.avatarPrompt ?? null,
          wallet,
          level,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load profile.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
