import type { RewardAssetType } from "@/lib/rewards-config";

export type BillingPackId = "STARTER" | "PRO" | "ELITE";

export type BillingPack = {
  id: BillingPackId;
  label: string;
  description: string;
  priceCents: number;
  currency: "eur";
  assets: Record<RewardAssetType, number>;
  stripePriceEnvKey?: string;
};

export const BILLING_PACKS: Record<BillingPackId, BillingPack> = {
  STARTER: {
    id: "STARTER",
    label: "Starter Pack",
    description: "Pack d'entrée pour débloquer plus vite tes créations.",
    priceCents: 499,
    currency: "eur",
    assets: {
      GOLD: 250,
      ESSENCE: 2,
      DIAMOND: 1,
    },
    stripePriceEnvKey: "STRIPE_PRICE_ID_STARTER",
  },
  PRO: {
    id: "PRO",
    label: "Pro Pack",
    description: "Pack intermédiaire avec bonus d'assets.",
    priceCents: 1499,
    currency: "eur",
    assets: {
      GOLD: 900,
      ESSENCE: 8,
      DIAMOND: 4,
    },
    stripePriceEnvKey: "STRIPE_PRICE_ID_PRO",
  },
  ELITE: {
    id: "ELITE",
    label: "Elite Pack",
    description: "Pack premium pour les joueurs avancés.",
    priceCents: 3499,
    currency: "eur",
    assets: {
      GOLD: 2600,
      ESSENCE: 20,
      DIAMOND: 12,
    },
    stripePriceEnvKey: "STRIPE_PRICE_ID_ELITE",
  },
};

export function isBillingPackId(value: string): value is BillingPackId {
  return value === "STARTER" || value === "PRO" || value === "ELITE";
}

export function getBillingPackById(packId: string): BillingPack | null {
  if (!isBillingPackId(packId)) return null;
  return BILLING_PACKS[packId];
}
