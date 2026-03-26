type ChampionRecoveryInput = {
  level?: number | null;
  attack?: number | null;
  maxLife?: number | null;
  rarity?: "ULTRA_RARE" | "RARE" | "UNCOMMON" | "COMMON" | "VERY_COMMON" | null;
};

// Base durations at level 0.
// Requested rules:
// - baseline card at level 0: 5 minutes
// - DRAGON-like rarity (RARE): 15 minutes
// - GOD-like rarity (ULTRA_RARE): 20 minutes
const BASE_RECOVERY_BY_RARITY_SECONDS: Record<NonNullable<ChampionRecoveryInput["rarity"]>, number> = {
  VERY_COMMON: 5 * 60,
  COMMON: 5 * 60,
  UNCOMMON: 8 * 60,
  RARE: 15 * 60,
  ULTRA_RARE: 20 * 60,
};

export function computeRecoveryDurationSec(input: ChampionRecoveryInput): number {
  const safeLevel = Math.max(0, Math.floor(Number(input.level ?? 0)));
  const rarity = input.rarity ?? "COMMON";

  const baseByRarity = BASE_RECOVERY_BY_RARITY_SECONDS[rarity] ?? (5 * 60);
  // Level scaling: each level increases recovery time by 12% of rarity base.
  const levelBonus = Math.floor(baseByRarity * 0.12 * safeLevel);
  const total = baseByRarity + levelBonus;

  return Math.max(5 * 60, Math.min(24 * 60 * 60, total));
}

export function getRecoveryPercent(
  recoveryStartedAt?: Date | null,
  recoveryEndsAt?: Date | null,
  now: Date = new Date()
): number {
  if (!recoveryStartedAt || !recoveryEndsAt) return 100;
  const started = recoveryStartedAt.getTime();
  const ends = recoveryEndsAt.getTime();
  const current = now.getTime();
  const duration = Math.max(1, ends - started);
  const elapsed = Math.max(0, Math.min(duration, current - started));
  return Math.max(0, Math.min(100, (elapsed / duration) * 100));
}

export function isChampionRecovered(
  isRecovering: boolean,
  recoveryEndsAt?: Date | null,
  now: Date = new Date()
): boolean {
  if (!isRecovering) return true;
  if (!recoveryEndsAt) return false;
  return recoveryEndsAt.getTime() <= now.getTime();
}
