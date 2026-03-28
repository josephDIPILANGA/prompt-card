require("dotenv/config");

const { PrismaClient, AssetType, AssetSource } = require("../app/generated/prisma");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");

const ESSENCE_TO_GOLD = 120;
const DIAMOND_TO_GOLD = 400;

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is missing.");
  }

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const assets = await prisma.userAsset.findMany({
      where: {
        type: { in: [AssetType.GOLD, AssetType.ESSENCE, AssetType.DIAMOND] },
      },
      select: {
        userId: true,
        type: true,
        amount: true,
      },
    });

    const byUser = new Map();
    for (const asset of assets) {
      const current = byUser.get(asset.userId) ?? { GOLD: 0, ESSENCE: 0, DIAMOND: 0 };
      current[asset.type] = Math.max(0, asset.amount);
      byUser.set(asset.userId, current);
    }

    let convertedUsers = 0;
    for (const [userId, wallet] of byUser.entries()) {
      const convertedGold =
        (wallet.GOLD ?? 0) +
        (wallet.ESSENCE ?? 0) * ESSENCE_TO_GOLD +
        (wallet.DIAMOND ?? 0) * DIAMOND_TO_GOLD;

      await prisma.$transaction(async (tx) => {
        await tx.userAsset.upsert({
          where: {
            userId_type: {
              userId,
              type: AssetType.GOLD,
            },
          },
          update: {
            amount: convertedGold,
          },
          create: {
            userId,
            type: AssetType.GOLD,
            amount: convertedGold,
          },
        });

        await tx.userAsset.upsert({
          where: {
            userId_type: {
              userId,
              type: AssetType.ESSENCE,
            },
          },
          update: { amount: 0 },
          create: { userId, type: AssetType.ESSENCE, amount: 0 },
        });

        await tx.userAsset.upsert({
          where: {
            userId_type: {
              userId,
              type: AssetType.DIAMOND,
            },
          },
          update: { amount: 0 },
          create: { userId, type: AssetType.DIAMOND, amount: 0 },
        });

        await tx.assetLedger.create({
          data: {
            userId,
            type: AssetType.GOLD,
            delta: 0,
            source: AssetSource.ADMIN,
            matchId: "gold-only-conversion",
          },
        });
      });

      convertedUsers += 1;
    }

    console.log(`[gold-only] converted ${convertedUsers} users`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error("[gold-only] conversion failed:", error);
  process.exit(1);
});
