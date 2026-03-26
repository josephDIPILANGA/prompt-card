export const CHAMPION_ANIMATION_QUALITIES = ["FAST", "SMOOTH", "CINEMATIC"] as const;

export type ChampionAnimationQuality = (typeof CHAMPION_ANIMATION_QUALITIES)[number];

export type ChampionAnimationPreset = {
  quality: ChampionAnimationQuality;
  label: string;
  description: string;
  attackFrameCount: number;
  totalImageCount: number;
  aiCreditCost: number;
};

export const CHAMPION_ANIMATION_PRESETS: Record<ChampionAnimationQuality, ChampionAnimationPreset> = {
  FAST: {
    quality: "FAST",
    label: "Rapide",
    description: "2 frames d'attaque pour une action nerveuse et economique.",
    attackFrameCount: 2,
    totalImageCount: 4,
    aiCreditCost: 18,
  },
  SMOOTH: {
    quality: "SMOOTH",
    label: "Fluide",
    description: "3 frames d'attaque pour une meilleure transition.",
    attackFrameCount: 3,
    totalImageCount: 5,
    aiCreditCost: 22,
  },
  CINEMATIC: {
    quality: "CINEMATIC",
    label: "Cinematique",
    description: "4 frames d'attaque pour l'animation la plus riche.",
    attackFrameCount: 4,
    totalImageCount: 6,
    aiCreditCost: 26,
  },
};

export const DEFAULT_CHAMPION_ANIMATION_QUALITY: ChampionAnimationQuality = "SMOOTH";

export function isChampionAnimationQuality(value: string): value is ChampionAnimationQuality {
  return CHAMPION_ANIMATION_QUALITIES.includes(value as ChampionAnimationQuality);
}

export function getChampionAnimationPreset(
  quality: ChampionAnimationQuality = DEFAULT_CHAMPION_ANIMATION_QUALITY
): ChampionAnimationPreset {
  return CHAMPION_ANIMATION_PRESETS[quality] ?? CHAMPION_ANIMATION_PRESETS[DEFAULT_CHAMPION_ANIMATION_QUALITY];
}
