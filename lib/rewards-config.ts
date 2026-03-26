export type RewardAssetType = "GOLD" | "ESSENCE" | "DIAMOND";
export type ChampionCraftType = "CUTIE" | "GUERRIER" | "MONSTRE" | "DRAGON" | "GOD";

export type CraftCost = Partial<Record<RewardAssetType, number>>;

export const CHAMPION_CRAFT_COSTS: Record<ChampionCraftType, CraftCost> = {
  CUTIE: { GOLD: 20 },
  GUERRIER: { GOLD: 60, ESSENCE: 1 },
  MONSTRE: { GOLD: 140, ESSENCE: 2, DIAMOND: 1 },
  DRAGON: { GOLD: 320, ESSENCE: 4, DIAMOND: 3 },
  GOD: { GOLD: 700, ESSENCE: 8, DIAMOND: 6 },
};

export const REWARD_ASSET_LABELS: Record<RewardAssetType, string> = {
  GOLD: "Gold",
  ESSENCE: "Essence",
  DIAMOND: "Diamond",
};
