import { CHAMPION_ANIMATION_PRESETS } from "@/lib/champion-animation";

export type AiCreditPackId = "STARTER" | "PRO" | "ELITE";

export type AiCreditPack = {
  id: AiCreditPackId;
  label: string;
  description: string;
  priceCents: number;
  currency: "eur";
  aiCredits: number;
  stripePriceEnvKey?: string;
};

export const AI_CREDIT_PACKS: Record<AiCreditPackId, AiCreditPack> = {
  STARTER: {
    id: "STARTER",
    label: "Starter Credits",
    description: "Pack d'entree pour generer tes premiers champions IA.",
    priceCents: 499,
    currency: "eur",
    aiCredits: 120,
    stripePriceEnvKey: "STRIPE_PRICE_ID_AI_STARTER",
  },
  PRO: {
    id: "PRO",
    label: "Pro Credits",
    description: "Pack intermediaire pour generation reguliere.",
    priceCents: 1499,
    currency: "eur",
    aiCredits: 420,
    stripePriceEnvKey: "STRIPE_PRICE_ID_AI_PRO",
  },
  ELITE: {
    id: "ELITE",
    label: "Elite Credits",
    description: "Pack premium pour gros volume de generations.",
    priceCents: 3499,
    currency: "eur",
    aiCredits: 1100,
    stripePriceEnvKey: "STRIPE_PRICE_ID_AI_ELITE",
  },
};

export const AI_CREDIT_COSTS = {
  GENERATE_CHAMPION_STATES: CHAMPION_ANIMATION_PRESETS.SMOOTH.aiCreditCost,
  ENHANCE_PROMPT: 3,
  GENERATE_PROFILE_AVATAR: 8,
} as const;

export function isAiCreditPackId(value: string): value is AiCreditPackId {
  return value === "STARTER" || value === "PRO" || value === "ELITE";
}

export function getAiCreditPackById(packId: string): AiCreditPack | null {
  if (!isAiCreditPackId(packId)) return null;
  return AI_CREDIT_PACKS[packId];
}
