export type ProfileLevelProgress = {
  level: number;
  wins: number;
  winsIntoCurrentLevel: number;
  winsNeededForNextLevel: number;
  nextLevel: number;
};

function winsNeededToReachLevel(level: number): number {
  if (level <= 1) return 0;
  // L2 needs +1 win, L3 needs +3, L4 needs +4, etc.
  let total = 1;
  for (let current = 3; current <= level; current += 1) {
    total += current;
  }
  return total;
}

export function getProfileLevelFromWins(totalWinsInput: number): ProfileLevelProgress {
  const wins = Math.max(0, Math.floor(Number(totalWinsInput || 0)));
  let level = 1;

  while (wins >= winsNeededToReachLevel(level + 1)) {
    level += 1;
  }

  const currentLevelStartWins = winsNeededToReachLevel(level);
  const nextLevel = level + 1;
  const nextLevelWins = winsNeededToReachLevel(nextLevel);

  return {
    level,
    wins,
    winsIntoCurrentLevel: wins - currentLevelStartWins,
    winsNeededForNextLevel: nextLevelWins - currentLevelStartWins,
    nextLevel,
  };
}

