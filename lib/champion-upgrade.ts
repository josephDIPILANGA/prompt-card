import { AssetType } from "@/app/generated/prisma";

export type ChampionUpgradeChoice = "KEEP_LOOK" | "UPGRADE_LOOK";

export type ChampionUpgradeCost = Partial<Record<AssetType, number>>;

export const CHAMPION_UPGRADE_LEVELS = [3, 5, 7] as const;

const TIER_BY_LEVEL = new Map<number, number>(
  CHAMPION_UPGRADE_LEVELS.map((level, index) => [level, index + 1])
);

const KEEP_LOOK_COST: ChampionUpgradeCost = {
  GOLD: 50,
};

const UPGRADE_LOOK_COSTS_BY_TIER: Record<number, ChampionUpgradeCost> = {
  1: { GOLD: 700 },
  2: { GOLD: 1800 },
  3: { GOLD: 3600 },
};

export function getUpgradeTierForLevel(level: number): number | null {
  const safeLevel = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  return TIER_BY_LEVEL.get(safeLevel) ?? null;
}

export function getUpgradeLevelForTier(tier: number): number | null {
  const safeTier = Number.isFinite(tier) ? Math.max(0, Math.floor(tier)) : 0;
  return CHAMPION_UPGRADE_LEVELS[safeTier - 1] ?? null;
}

export function getHighestUnlockedUpgradeTier(level: number): number {
  const safeLevel = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  let highestTier = 0;
  for (const unlockLevel of CHAMPION_UPGRADE_LEVELS) {
    if (safeLevel >= unlockLevel) {
      highestTier += 1;
    }
  }
  return highestTier;
}

export function getPendingUpgradeTier(params: {
  level: number;
  resolvedUpgradeTier?: number | null;
  pendingUpgradeTier?: number | null;
}): number | null {
  const currentPendingTier = Number.isFinite(params.pendingUpgradeTier)
    ? Math.max(0, Math.floor(params.pendingUpgradeTier ?? 0))
    : 0;
  if (currentPendingTier > 0) {
    return currentPendingTier;
  }

  const resolvedTier = Number.isFinite(params.resolvedUpgradeTier)
    ? Math.max(0, Math.floor(params.resolvedUpgradeTier ?? 0))
    : 0;
  const highestUnlockedTier = getHighestUnlockedUpgradeTier(params.level);
  return highestUnlockedTier > resolvedTier ? resolvedTier + 1 : null;
}

export function getChampionUpgradeCost(
  choice: ChampionUpgradeChoice,
  pendingUpgradeTier: number | null | undefined
): ChampionUpgradeCost {
  if (choice === "KEEP_LOOK") {
    return KEEP_LOOK_COST;
  }

  const safeTier = Number.isFinite(pendingUpgradeTier) ? Math.max(0, Math.floor(pendingUpgradeTier ?? 0)) : 0;
  return UPGRADE_LOOK_COSTS_BY_TIER[safeTier] ?? {};
}

export function getUpgradeRequiredLabel() {
  return "Upgrade Required";
}
