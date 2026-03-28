import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { AssetSource } from "@/app/generated/prisma";
import { authOptions } from "@/lib/authoptions";
import { prisma } from "@/lib/prisma";
import { debitAssets, getMissingAssets } from "@/lib/billing";
import { ChampionUpgradeChoice, getChampionUpgradeCost } from "@/lib/champion-upgrade";

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = (await request.json()) as {
      championId?: unknown;
      choice?: unknown;
    };

    const championId = typeof body?.championId === "string" ? body.championId.trim() : "";
    const choice = typeof body?.choice === "string" ? body.choice.trim().toUpperCase() : "";

    if (!championId) {
      return NextResponse.json({ error: "championId is required." }, { status: 400 });
    }

    if (choice !== "KEEP_LOOK") {
      return NextResponse.json({ error: "Unsupported choice." }, { status: 400 });
    }

    const champion = await prisma.champion.findFirst({
      where: {
        id: championId,
        userId,
      },
      select: {
        id: true,
        pendingUpgradeTier: true,
        pendingUpgradeLevel: true,
        resolvedUpgradeTier: true,
      },
    });

    if (!champion) {
      return NextResponse.json({ error: "Champion introuvable." }, { status: 404 });
    }

    if (!champion.pendingUpgradeTier) {
      return NextResponse.json({ error: "No pending upgrade." }, { status: 400 });
    }

    const cost = getChampionUpgradeCost(choice as ChampionUpgradeChoice, champion.pendingUpgradeTier);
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

    const updated = await prisma.champion.update({
      where: { id: champion.id },
      data: {
        resolvedUpgradeTier: champion.pendingUpgradeTier,
        pendingUpgradeTier: null,
        pendingUpgradeLevel: null,
        isPlayable: true,
      },
      select: {
        id: true,
        appearanceTier: true,
        resolvedUpgradeTier: true,
        pendingUpgradeTier: true,
        pendingUpgradeLevel: true,
        isPlayable: true,
      },
    });

    return NextResponse.json(
      {
        champion: updated,
        message: "Keep Look applied.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("resolve upgrade error:", error);
    const message = error instanceof Error ? error.message : "Failed to resolve upgrade.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
