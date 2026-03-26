import { prisma } from "@/lib/prisma";
import { AssetSource, AssetType } from "@/app/generated/prisma";

export type AssetAmountMap = Partial<Record<AssetType, number>>;
export type Wallet = Record<AssetType, number>;

const ASSET_TYPES: AssetType[] = ["GOLD", "ESSENCE", "DIAMOND"];

function normalizeAmounts(input: AssetAmountMap): AssetAmountMap {
  const clean: AssetAmountMap = {};

  for (const type of ASSET_TYPES) {
    const raw = Number(input[type] ?? 0);
    if (Number.isFinite(raw) && raw > 0) {
      clean[type] = Math.floor(raw);
    }
  }

  return clean;
}

function emptyWallet(): Wallet {
  return {
    GOLD: 0,
    ESSENCE: 0,
    DIAMOND: 0,
  };
}

// Fallback défensif si un appelant passe une source inconnue à runtime.
function toSafeAssetSource(source?: AssetSource): AssetSource {
  if (!source) return AssetSource.ADMIN;
  return source;
}

export async function getUserWallet(userId: string): Promise<Wallet> {
  const assets = await prisma.userAsset.findMany({
    where: { userId },
    select: { type: true, amount: true },
  });

  const wallet = emptyWallet();
  for (const entry of assets) {
    wallet[entry.type] = Math.max(0, entry.amount);
  }

  return wallet;
}

export async function canUserAfford(userId: string, cost: AssetAmountMap): Promise<boolean> {
  const normalizedCost = normalizeAmounts(cost);
  const wallet = await getUserWallet(userId);

  return ASSET_TYPES.every((type) => wallet[type] >= (normalizedCost[type] ?? 0));
}

export async function getMissingAssets(userId: string, cost: AssetAmountMap) {
  const normalizedCost = normalizeAmounts(cost);
  const wallet = await getUserWallet(userId);

  return ASSET_TYPES
    .map((type) => {
      const required = normalizedCost[type] ?? 0;
      const current = wallet[type] ?? 0;
      if (required <= 0 || current >= required) return null;
      return { type, required, current, missing: required - current };
    })
    .filter(Boolean) as Array<{ type: AssetType; required: number; current: number; missing: number }>;
}

export async function debitAssets(params: {
  userId: string;
  amounts: AssetAmountMap;
  source?: AssetSource;
  matchId?: string | null;
}) {
  const { userId, source, matchId = null } = params;
  const amounts = normalizeAmounts(params.amounts);
  const requiredTypes = ASSET_TYPES.filter((type) => (amounts[type] ?? 0) > 0);

  if (requiredTypes.length === 0) {
    return { debited: amounts, walletAfter: await getUserWallet(userId) };
  }

  return prisma.$transaction(async (tx) => {
    // Lock logique via transaction + validation des montants courants.
    const currentEntries = await tx.userAsset.findMany({
      where: {
        userId,
        type: { in: requiredTypes },
      },
      select: { type: true, amount: true },
    });

    const currentByType = new Map<AssetType, number>(
      currentEntries.map((entry) => [entry.type, entry.amount])
    );

    const missing = requiredTypes
      .map((type) => {
        const required = amounts[type] ?? 0;
        const current = currentByType.get(type) ?? 0;
        return { type, required, current, missing: required - current };
      })
      .filter((entry) => entry.missing > 0);

    if (missing.length > 0) {
      const error = new Error("Insufficient assets");
      (error as Error & { code: string; missing: typeof missing }).code = "INSUFFICIENT_ASSETS";
      (error as Error & { code: string; missing: typeof missing }).missing = missing;
      throw error;
    }

    for (const type of requiredTypes) {
      const amount = amounts[type] ?? 0;

      await tx.userAsset.upsert({
        where: {
          userId_type: {
            userId,
            type,
          },
        },
        update: {
          amount: {
            decrement: amount,
          },
        },
        create: {
          userId,
          type,
          amount: 0,
        },
      });

      await tx.assetLedger.create({
        data: {
          userId,
          type,
          delta: -amount,
          source: toSafeAssetSource(source),
          matchId,
        },
      });
    }

    const refreshed = await tx.userAsset.findMany({
      where: { userId },
      select: { type: true, amount: true },
    });

    const walletAfter = emptyWallet();
    for (const entry of refreshed) {
      walletAfter[entry.type] = Math.max(0, entry.amount);
    }

    return { debited: amounts, walletAfter };
  });
}

export async function creditAssets(params: {
  userId: string;
  amounts: AssetAmountMap;
  source?: AssetSource;
  matchId?: string | null;
}) {
  const { userId, source, matchId = null } = params;
  const amounts = normalizeAmounts(params.amounts);
  const creditTypes = ASSET_TYPES.filter((type) => (amounts[type] ?? 0) > 0);

  if (creditTypes.length === 0) {
    return { credited: amounts, walletAfter: await getUserWallet(userId) };
  }

  return prisma.$transaction(async (tx) => {
    for (const type of creditTypes) {
      const amount = amounts[type] ?? 0;

      await tx.userAsset.upsert({
        where: {
          userId_type: {
            userId,
            type,
          },
        },
        update: {
          amount: {
            increment: amount,
          },
        },
        create: {
          userId,
          type,
          amount,
        },
      });

      await tx.assetLedger.create({
        data: {
          userId,
          type,
          delta: amount,
          source: toSafeAssetSource(source),
          matchId,
        },
      });
    }

    const refreshed = await tx.userAsset.findMany({
      where: { userId },
      select: { type: true, amount: true },
    });

    const walletAfter = emptyWallet();
    for (const entry of refreshed) {
      walletAfter[entry.type] = Math.max(0, entry.amount);
    }

    return { credited: amounts, walletAfter };
  });
}
