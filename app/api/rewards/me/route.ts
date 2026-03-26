import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { AssetType, ChampionType } from "@/app/generated/prisma";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/authoptions";
import { CHAMPION_CRAFT_COSTS, REWARD_ASSET_LABELS } from "@/lib/rewards-config";

type Wallet = Record<AssetType, number>;

function emptyWallet(): Wallet {
  return {
    GOLD: 0,
    ESSENCE: 0,
    DIAMOND: 0,
  };
}

function emptyFreeCraftMap(): Record<ChampionType, number> {
  return {
    CUTIE: 0,
    GUERRIER: 0,
    MONSTRE: 0,
    DRAGON: 0,
    GOD: 0,
  };
}

export async function GET(_request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const assets = await prisma.userAsset.findMany({
      where: { userId },
      select: { type: true, amount: true, updatedAt: true },
    });
    const freeCrafts = await prisma.userFreeCraft.findMany({
      where: { userId },
      select: { type: true, remaining: true },
    });

    const wallet = emptyWallet();
    for (const asset of assets) {
      wallet[asset.type] = Math.max(0, asset.amount);
    }
    const freeCraftRemaining = emptyFreeCraftMap();
    for (const row of freeCrafts) {
      freeCraftRemaining[row.type] = Math.max(0, row.remaining);
    }

    const assetMeta = {
      GOLD: {
        label: REWARD_ASSET_LABELS.GOLD,
        image: "/reward/gold.png",
      },
      ESSENCE: {
        label: REWARD_ASSET_LABELS.ESSENCE,
        image: "/reward/silver.png",
      },
      DIAMOND: {
        label: REWARD_ASSET_LABELS.DIAMOND,
        image: "/reward/blue_diamond.png",
      },
    };

    return NextResponse.json(
      {
        wallet,
        freeCraftRemaining,
        assetMeta,
        craftCosts: CHAMPION_CRAFT_COSTS,
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load rewards.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
