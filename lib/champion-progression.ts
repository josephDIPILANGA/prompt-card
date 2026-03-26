const XP_BASE_REQUIREMENT = 100;
const XP_GROWTH_FACTOR = 1.22;
const APPEARANCE_UNLOCK_LEVEL = 5;

export function getXpToNextLevel(level: number): number {
  const safeLevel = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  return Math.max(50, Math.floor(XP_BASE_REQUIREMENT * Math.pow(XP_GROWTH_FACTOR, safeLevel)));
}

export function shouldUnlockAppearance(level: number): boolean {
  return level >= APPEARANCE_UNLOCK_LEVEL;
}

export function applyChampionXp(
  currentLevel: number,
  currentXp: number,
  currentTotalXp: number,
  gainedXp: number
) {
  let level = Math.max(0, Math.floor(currentLevel));
  let xp = Math.max(0, Math.floor(currentXp));
  let totalXp = Math.max(0, Math.floor(currentTotalXp)) + Math.max(0, Math.floor(gainedXp));
  let xpToNextLevel = getXpToNextLevel(level);

  xp += Math.max(0, Math.floor(gainedXp));
  while (xp >= xpToNextLevel) {
    xp -= xpToNextLevel;
    level += 1;
    xpToNextLevel = getXpToNextLevel(level);
  }

  return {
    level,
    xp,
    totalXp,
    xpToNextLevel,
    appearanceUnlocked: shouldUnlockAppearance(level),
  };
}

