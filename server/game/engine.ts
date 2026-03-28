// server/game/engine.ts
import {
  GameState,
  CardInstance,
  CardType,
  PlayerDeckCard,
  SpecialCard,
  SpecialCardRarity,
  PlayerActionPayload,
  GodLineSnapshot,
  PlayerController,
  MatchType,
} from "../../shared/types";
import { v4 as uuidv4 } from 'uuid';

type HealEvent = NonNullable<NonNullable<GameState["lastAction"]>["healEvents"]>[number];
type DamageEvent = NonNullable<NonNullable<GameState["lastAction"]>["damageEvents"]>[number];

const STATS = {
  GOD: { attack: 10, maxLife: 15, range: 3, rarity: 'ULTRA_RARE' as const },
  DRAGON: { attack: 8, maxLife: 12, range: 2, rarity: 'RARE' as const },
  MONSTRE: { attack: 6, maxLife: 10, range: 1, rarity: 'UNCOMMON' as const },
  GUERRIER: { attack: 4, maxLife: 8, range: 1, rarity: 'COMMON' as const },
  CUTIE: { attack: 2, maxLife: 6, range: 1, rarity: 'VERY_COMMON' as const },
};

const DEFAULT_CHAMPION_IDLE_IMAGE_BY_TYPE: Record<CardType, string> = {
  GOD: "/heros/champions/god/god-pose.png",
  DRAGON: "/heros/champions/dragon/dragon-pose.png",
  MONSTRE: "/heros/champions/monster/monster-pose.png",
  GUERRIER: "/heros/champions/guerrier/guerrier-pose.png",
  CUTIE: "/heros/champions/cutie/cutie-pose.png",
};

const DEFAULT_CHAMPION_ATTACK_IMAGE_BY_TYPE: Record<CardType, string> = {
  GOD: "/heros/champions/god/god-attack.png",
  DRAGON: "/heros/champions/dragon/dragon-attack.png",
  MONSTRE: "/heros/champions/monster/monster-attack.png",
  GUERRIER: "/heros/champions/guerrier/guerrier-attack.png",
  CUTIE: "/heros/champions/cutie/cutie-attack.png",
};

function getDefaultChampionIdleImage(type: CardType): string {
  return DEFAULT_CHAMPION_IDLE_IMAGE_BY_TYPE[type] ?? "/heros/champions/cutie/cutie-pose.png";
}

function getDefaultChampionAttackImage(type: CardType): string {
  return DEFAULT_CHAMPION_ATTACK_IMAGE_BY_TYPE[type] ?? "/heros/champions/cutie/cutie-attack.png";
}

// Exemple de chemins (adapte selon ta structure de dossier)

const SPECIAL_CARDS_POOL = [
  { name: 'Potion', rarity: 'COMMON', image: `/special-cards/potion.png` },
  { name: 'Potion Plus', rarity: 'UNCOMMON', image: `/special-cards/potion-plus.png` },
  { name: 'Changement de place', rarity: 'RARE', image: `/special-cards/swap.png` },
  { name: 'Immunité', rarity: 'RARE', image: `/special-cards/shield.png` },
  { name: 'Phoenix', rarity: 'RARE', image: `/special-cards/phoenix.png` },
  { name: 'Mélange (Chaos)', rarity: 'LEGENDARY', image: `/special-cards/chaos.png` },
] as const;
const SHARED_SPECIAL_POOL_SIZE = 4;

// 2. Les poids (sur un total de 100 pour faciliter les probabilités)
const SPECIAL_RARITY_WEIGHTS: Record<SpecialCardRarity, number> = {
  COMMON: 40,    // Très fréquent
  UNCOMMON: 30,  // Fréquent
  RARE: 20,      // Moins courant
  EPIC: 8,       // Rare
  LEGENDARY: 2   // Très rare
};

function generateRandomSpecialCard(): SpecialCard {
  const cardsByRarity = new Map<SpecialCardRarity, typeof SPECIAL_CARDS_POOL[number][]>();
  for (const card of SPECIAL_CARDS_POOL) {
    const rarity = card.rarity as SpecialCardRarity;
    const list = cardsByRarity.get(rarity) || [];
    list.push(card);
    cardsByRarity.set(rarity, list);
  }

  const availableRarities = Object.keys(SPECIAL_RARITY_WEIGHTS)
    .map((rarity) => rarity as SpecialCardRarity)
    .filter((rarity) => (cardsByRarity.get(rarity)?.length || 0) > 0);

  const totalWeight = availableRarities.reduce(
    (sum, rarity) => sum + SPECIAL_RARITY_WEIGHTS[rarity],
    0
  );

  let random = Math.random() * totalWeight;
  let selectedRarity: SpecialCardRarity = availableRarities[0] || 'COMMON';

  for (const rarity of availableRarities) {
    const weight = SPECIAL_RARITY_WEIGHTS[rarity];
    if (random < weight) {
      selectedRarity = rarity;
      break;
    }
    random -= weight;
  }

  const rarityCards = cardsByRarity.get(selectedRarity) || [...SPECIAL_CARDS_POOL];
  const card = rarityCards[Math.floor(Math.random() * rarityCards.length)];

  return {
    ...card,
    id: uuidv4()
  };
}

function generateSharedSpecialCardsPool(size: number = SHARED_SPECIAL_POOL_SIZE): SpecialCard[] {
  return Array.from({ length: size }, () => generateRandomSpecialCard());
}

function ensureGodLineMap(state: GameState): void {
  if (!state.godLineByPlayer) {
    state.godLineByPlayer = {};
  }
}

function getCardById(state: GameState, cardId: string): CardInstance | undefined {
  return state.arena.find((card) => card.id === cardId);
}

function healCard(card: CardInstance, healAmount: number): number {
  const normalizedHeal = Math.max(0, Math.floor(healAmount));
  if (normalizedHeal <= 0 || card.status === "tombstone") {
    return 0;
  }

  const previousLife = card.currentLife;
  card.currentLife = Math.min(card.currentLife + normalizedHeal, card.base.maxLife);
  return card.currentLife - previousLife;
}

function getWeakestAlliedLivingCard(state: GameState, ownerId: string): CardInstance | undefined {
  const alliedLivingCards = state.arena.filter(
    (card) => card.ownerId === ownerId && card.status !== "tombstone"
  );

  if (alliedLivingCards.length === 0) {
    return undefined;
  }

  return alliedLivingCards.reduce<CardInstance | undefined>((weakest, card) => {
    if (!weakest) {
      return card;
    }

    const weakestLifeRatio = weakest.currentLife / Math.max(weakest.base.maxLife, 1);
    const cardLifeRatio = card.currentLife / Math.max(card.base.maxLife, 1);

    if (cardLifeRatio < weakestLifeRatio) {
      return card;
    }

    if (cardLifeRatio === weakestLifeRatio && card.currentLife < weakest.currentLife) {
      return card;
    }

    return weakest;
  }, undefined);
}

function applyOnAttackedReaction(
  state: GameState,
  target: CardInstance,
  attacker: CardInstance
): { healEvents: HealEvent[]; damageEvents: DamageEvent[] } {
  const healEvents: HealEvent[] = [];
  const damageEvents: DamageEvent[] = [];

  if (target.status === "tombstone") {
    return { healEvents, damageEvents };
  }

  if (target.type === "CUTIE") {
    const weakestAlly = getWeakestAlliedLivingCard(state, target.ownerId);
    if (!weakestAlly) {
      return { healEvents, damageEvents };
    }

    const healAmount = weakestAlly.base.maxLife * 0.2;
    const appliedHeal = healCard(weakestAlly, healAmount);

    if (appliedHeal > 0) {
      healEvents.push({
        sourceCardId: target.id,
        targetCardId: weakestAlly.id,
        amount: appliedHeal,
        reason: "CUTIE_REACTION",
      });
      console.log(
        `[REACTION] CUTIE ${target.id} triggered after attack by ${attacker.id}. Healed ${weakestAlly.id} for ${appliedHeal} HP.`
      );
    }
  }

  if (target.type === "MONSTRE" && attacker.status !== "tombstone") {
    const counterDamage = target.base.attack;
    attacker.currentLife -= counterDamage;

    if (attacker.currentLife <= 0) {
      attacker.currentLife = 0;
      attacker.status = "tombstone";
    } else {
      attacker.status = "revealed";
    }

    damageEvents.push({
      sourceCardId: target.id,
      targetCardId: attacker.id,
      amount: counterDamage,
      reason: "MONSTRE_REACTION",
    });

    console.log(
      `[REACTION] MONSTRE ${target.id} counter-attacked ${attacker.id} for ${counterDamage} damage.`
    );
  }

  return { healEvents, damageEvents };
}

function isGodLineStillValid(state: GameState, playerId: string): boolean {
  const lineState = state.godLineByPlayer?.[playerId];
  if (!lineState?.active || lineState.cardIds.length !== 5) return false;
  return lineState.cardIds.every((cardId) => {
    const card = getCardById(state, cardId);
    return Boolean(card && card.ownerId === playerId && card.status !== "tombstone");
  });
}

function restoreGodLineSnapshot(state: GameState, snapshots: GodLineSnapshot[]): void {
  for (const snapshot of snapshots) {
    const card = getCardById(state, snapshot.cardId);
    if (!card) continue;
    card.type = snapshot.type;
    card.imageIdleUrl = snapshot.imageIdleUrl;
    card.imageAttackUrl = snapshot.imageAttackUrl;
    card.imageAttackFrameUrls = snapshot.imageAttackFrameUrls;
    card.attackFrameCount = snapshot.attackFrameCount;
    card.animationQuality = snapshot.animationQuality;
    card.imageDefenseUrl = snapshot.imageDefenseUrl;
    card.imageInjuredUrl = snapshot.imageInjuredUrl;
    card.modifiers.godEmpowered = false;
  }
}

function deactivateGodLineForPlayer(state: GameState, playerId: string): void {
  ensureGodLineMap(state);
  const lineState = state.godLineByPlayer?.[playerId];
  if (!lineState?.active) return;
  restoreGodLineSnapshot(state, lineState.snapshots);
  for (const cardId of lineState.cardIds) {
    const card = getCardById(state, cardId);
    if (!card) continue;
    card.modifiers.godEmpowered = false;
  }
  state.godLineByPlayer![playerId] = {
    active: false,
    indices: [],
    cardIds: [],
    activatedAt: Date.now(),
    snapshots: [],
  };
}

function findConsecutiveFiveIndices(state: GameState, playerId: string): number[] | null {
  const total = state.arena.length;
  if (total < 5) return null;

  for (let start = 0; start < total; start++) {
    const indices: number[] = [];
    let ok = true;

    for (let offset = 0; offset < 5; offset++) {
      const idx = (start + offset) % total;
      const card = state.arena[idx];
      if (!card || card.ownerId !== playerId || card.status === "tombstone") {
        ok = false;
        break;
      }
      indices.push(idx);
    }

    if (ok) return indices;
  }

  return null;
}

function activateGodLineForPlayer(state: GameState, playerId: string, indices: number[]): void {
  if (indices.length !== 5) return;
  ensureGodLineMap(state);

  const snapshots: GodLineSnapshot[] = [];
  const cardIds: string[] = [];

  for (const idx of indices) {
    const card = state.arena[idx];
    if (!card) return;
    snapshots.push({
      cardId: card.id,
      type: card.type,
      imageIdleUrl: card.imageIdleUrl,
      imageAttackUrl: card.imageAttackUrl,
      imageAttackFrameUrls: card.imageAttackFrameUrls,
      attackFrameCount: card.attackFrameCount,
      animationQuality: card.animationQuality,
      imageDefenseUrl: card.imageDefenseUrl,
      imageInjuredUrl: card.imageInjuredUrl,
    });
    cardIds.push(card.id);
  }

  for (const idx of indices) {
    const card = state.arena[idx];
    if (!card) continue;
    // Keep original card visuals/stats; only activate God Mode capability.
    card.modifiers.godEmpowered = true;
  }

  state.godLineByPlayer![playerId] = {
    active: true,
    indices,
    cardIds,
    activatedAt: Date.now(),
    snapshots,
  };
}

function evaluateGodLines(state: GameState): void {
  ensureGodLineMap(state);

  for (const player of state.players) {
    const playerId = player.playerId;
    const isActive = Boolean(state.godLineByPlayer?.[playerId]?.active);

    if (isActive && !isGodLineStillValid(state, playerId)) {
      deactivateGodLineForPlayer(state, playerId);
    }

    const stillActive = Boolean(state.godLineByPlayer?.[playerId]?.active);
    if (!stillActive) {
      const lineIndices = findConsecutiveFiveIndices(state, playerId);
      if (lineIndices) {
        activateGodLineForPlayer(state, playerId, lineIndices);
      }
    }
  }
}

function getAllEnemyLivingTargets(state: GameState, ownerId: string): string[] {
  return state.arena
    .filter((card) => card.ownerId !== ownerId && card.status !== "tombstone")
    .map((card) => card.id);
}

function getWarriorSelectableTargets(state: GameState, ownerId: string): string[] {
  return state.arena
    .filter((card) => card.ownerId !== ownerId && card.status !== "tombstone")
    .map((card) => card.id);
}

function getValidatedAttackTargets(
  state: GameState,
  attacker: CardInstance,
  attackerIndex: number,
  requestedTargetIds: string[] | undefined
): string[] {
  // God Mode: always attack all living enemies.
  const godLineActive = Boolean(state.godLineByPlayer?.[attacker.ownerId]?.active);
  if (godLineActive && attacker.modifiers.godEmpowered) {
    return getAllEnemyLivingTargets(state, attacker.ownerId);
  }

  // Guerrier special rule: can choose any living enemy.
  if (attacker.type === "GUERRIER") {
    const warriorTargets = new Set(getWarriorSelectableTargets(state, attacker.ownerId));
    const chosen = (requestedTargetIds ?? []).find((targetId) => warriorTargets.has(targetId));
    if (chosen) return [chosen];
    return [];
  }

  const maxRange = STATS[attacker.type]?.range ?? 1;
  const smartTargets = getSmartTargets(state, attackerIndex, maxRange);
  if (!requestedTargetIds || requestedTargetIds.length === 0) {
    return smartTargets;
  }

  const allowed = new Set(smartTargets);
  const selected = requestedTargetIds.filter((targetId) => allowed.has(targetId));
  return selected.length > 0 ? selected : smartTargets;
}

function rotateSharedSpecialCardsPool(state: GameState): void {
  const incomingCard = generateRandomSpecialCard();
  const currentPool = Array.isArray(state.specialCardsPool) ? state.specialCardsPool : [];
  state.specialCardsPool = [incomingCard, ...currentPool].slice(0, SHARED_SPECIAL_POOL_SIZE);
}

const RARITY_WEIGHTS: Record<CardType, number> = {
  GOD: 1,      // 1%
  DRAGON: 5,   // 5%
  MONSTRE: 14, // 14%
  GUERRIER: 30,// 30%
  CUTIE: 50    // 50%
};

const CHAMPION_RARITY_XP_BONUS: Record<CardInstance["rarity"], number> = {
  VERY_COMMON: 2,
  COMMON: 4,
  UNCOMMON: 7,
  RARE: 12,
  ULTRA_RARE: 18,
};

function getRandomCardType(): CardType {
  const totalWeight = Object.values(RARITY_WEIGHTS).reduce((sum, w) => sum + w, 0);
  let random = Math.random() * totalWeight;

  for (const [type, weight] of Object.entries(RARITY_WEIGHTS)) {
    if (random < weight) return type as CardType;
    random -= weight;
  }
  return 'CUTIE';
}

/**
 * Sélection intelligente des cibles vers la DROITE.
 * Règles: 
 * - Sauter les morts (tombstone)
 * - Sauter les alliés
 * - Sauter les immunisés (activeEffects.effect === 'IMMUNITY')
 * - S'arrêter dès qu'on a trouvé 'range' cibles valides ou qu'on a fait le tour.
 */

export function getSmartTargets(state: GameState, attackerIndex: number, maxRange: number): string[] {
  const attacker = state.arena[attackerIndex];
  const targetIds: string[] = [];
  const totalCards = state.arena.length;

  // On commence à l'index suivant (vers la droite)
  for (let i = 1; i < totalCards && targetIds.length < maxRange; i++) {
    const checkIdx = (attackerIndex + i) % totalCards;
    const candidate = state.arena[checkIdx];

    // Ignorer si mort
    if (candidate.status === 'tombstone') continue;
    // Ignorer si allié
    if (candidate.ownerId === attacker.ownerId) continue;
    // Ignorer si immunisé
    if (candidate.activeEffects.some(e => e.effect === 'IMMUNITY')) continue;

    targetIds.push(candidate.id);
  }
  return targetIds;
}

export function createCard(ownerId: string, type: CardType): CardInstance {
  const stats = STATS[type];
  const idleImage = getDefaultChampionIdleImage(type);
  const attackImage = getDefaultChampionAttackImage(type);
  return {
    id: uuidv4(),
    ownerId,
    type,
    imageIdleUrl: idleImage,
    imageAttackUrl: attackImage,
    imageAttackFrameUrls: [attackImage],
    attackFrameCount: 1,
    animationQuality: "FAST",
    imageDefenseUrl: idleImage,
    imageInjuredUrl: idleImage,
    base: { attack: stats.attack, maxLife: stats.maxLife },
    currentLife: stats.maxLife,
    status: 'hidden',
    rarity: stats.rarity,
    modifiers: {},
    activeEffects: []
  };
}

function createCardFromDeck(ownerId: string, deckCard: PlayerDeckCard): CardInstance {
  const fallback = STATS[deckCard.type];
  const fallbackIdleImage = getDefaultChampionIdleImage(deckCard.type);
  const fallbackAttackImage = getDefaultChampionAttackImage(deckCard.type);
  const attack = deckCard.attack ?? fallback.attack;
  const maxLife = deckCard.maxLife ?? fallback.maxLife;
  const rarity = deckCard.rarity ?? fallback.rarity;
  const idleImage = deckCard.imageIdleUrl || fallbackIdleImage;
  const attackImage = deckCard.imageAttackUrl || fallbackAttackImage;
  const attackFrameUrls = Array.isArray(deckCard.imageAttackFrameUrls)
    ? deckCard.imageAttackFrameUrls.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
    : [];
  const injuredImage = deckCard.imageInjuredUrl || deckCard.imageDefenseUrl || idleImage;

  return {
    id: uuidv4(),
    ownerId,
    type: deckCard.type,
    imageIdleUrl: idleImage,
    imageAttackUrl: attackImage,
    imageAttackFrameUrls: attackFrameUrls.length > 0 ? attackFrameUrls : [attackImage],
    attackFrameCount: attackFrameUrls.length > 0 ? attackFrameUrls.length : 1,
    animationQuality: deckCard.animationQuality,
    imageDefenseUrl: injuredImage,
    imageInjuredUrl: injuredImage,
    championId: deckCard.championId,
    level: deckCard.level ?? 0,
    base: { attack, maxLife },
    currentLife: maxLife,
    status: 'hidden',
    rarity,
    modifiers: {},
    activeEffects: []
  };
}

function calculateKillXp(target: CardInstance): number {
  const rarityBonus = CHAMPION_RARITY_XP_BONUS[target.rarity] ?? 0;
  const levelBonus = Math.max(0, Math.floor((target.level ?? 0) * 3));
  const statBonus = Math.floor((target.base.attack + target.base.maxLife) * 0.6);
  const baseXp = 12;
  return Math.max(5, baseXp + rarityBonus + levelBonus + statBonus);
}

export function addPlayer(
  state: GameState,
  playerId: string,
  selectedChampions?: PlayerDeckCard[],
  options?: {
    controller?: PlayerController;
    displayName?: string;
    avatar?: string;
  }
): GameState {
  // Vérifier si le joueur est déjà présent
  if (state.players.find(p => p.playerId === playerId)) return state;

  const playerCards: CardInstance[] = [];
  const sanitizedDeck = Array.isArray(selectedChampions)
    ? selectedChampions.filter((champion): champion is PlayerDeckCard => {
      return Boolean(champion?.type && STATS[champion.type]);
    }).slice(0, 5)
    : [];

  if (sanitizedDeck.length > 0) {
    for (const champion of sanitizedDeck) {
      const card = createCardFromDeck(playerId, champion);
      playerCards.push(card);
      state.arena.push(card);
    }
  }

  // Compléter jusqu'à 5 cartes avec le fallback aléatoire.
  while (playerCards.length < 5) {
    const type = getRandomCardType();
    const card = createCard(playerId, type);
    playerCards.push(card);
    state.arena.push(card);
  }

  state.players.push({
    playerId,
    avatar: options?.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${playerId}`,
    cards: playerCards.map(c => c.id),
    controller: options?.controller ?? "HUMAN",
    displayName: options?.displayName,
  });

  // Re-mélanger l'arène pour inclure les nouvelles cartes de façon aléatoire
  state.arena = state.arena.sort(() => Math.random() - 0.5);

  return state;
}

export function initGame(
  gameId: string,
  playerIds: string[],
  maxPlayers: number = 2,
  matchType: MatchType = "PVP"
): GameState {
  const state: GameState = {
    gameId,
    maxPlayers,
    matchType,
    phase: 'waiting',
    turnIndex: 0,
    turnActionStep: 0,
    turnCount: 1,
    currentPlayerCardIndex: 0,
    players: [],
    specialCardsPool: generateSharedSpecialCardsPool(),
    matchRewardsByPlayer: {},
    godLineByPlayer: {},
    playedCardIdsByPlayer: {},
    arena: [],
    timeline: 25
  };

  playerIds.forEach(pid => addPlayer(state, pid));

  return state;
}

function findFirstLivingCardIndexForPlayer(state: GameState, playerId: string): number {
  const foundIndex = state.arena.findIndex(
    (card) => card.ownerId === playerId && card.status !== "tombstone"
  );
  return foundIndex >= 0 ? foundIndex : 0;
}

function getLivingCardIdsForPlayer(state: GameState, playerId: string): string[] {
  return state.arena
    .filter((card) => card.ownerId === playerId && card.status !== "tombstone")
    .map((card) => card.id);
}

function normalizePlayedCardsCycleForPlayer(state: GameState, playerId: string): string[] {
  if (!state.playedCardIdsByPlayer) {
    state.playedCardIdsByPlayer = {};
  }

  const livingCardIds = getLivingCardIdsForPlayer(state, playerId);
  if (livingCardIds.length <= 1) {
    state.playedCardIdsByPlayer[playerId] = [];
    return [];
  }

  const livingCardIdSet = new Set(livingCardIds);
  const filtered = (state.playedCardIdsByPlayer[playerId] ?? []).filter((cardId) => livingCardIdSet.has(cardId));

  if (filtered.length >= livingCardIds.length) {
    state.playedCardIdsByPlayer[playerId] = [];
    return [];
  }

  state.playedCardIdsByPlayer[playerId] = filtered;
  return filtered;
}

function normalizeAllPlayedCardsCycles(state: GameState) {
  for (const player of state.players) {
    normalizePlayedCardsCycleForPlayer(state, player.playerId);
  }
}

function canPlayCardThisCycle(state: GameState, playerId: string, cardId: string): boolean {
  const livingCardIds = getLivingCardIdsForPlayer(state, playerId);
  if (!livingCardIds.includes(cardId)) {
    return false;
  }
  if (livingCardIds.length <= 1) {
    return true;
  }

  const playedCardIds = normalizePlayedCardsCycleForPlayer(state, playerId);
  return !playedCardIds.includes(cardId);
}

function markCardPlayedThisCycle(state: GameState, playerId: string, cardId: string) {
  if (!state.playedCardIdsByPlayer) {
    state.playedCardIdsByPlayer = {};
  }

  const livingCardIds = getLivingCardIdsForPlayer(state, playerId);
  if (livingCardIds.length <= 1) {
    state.playedCardIdsByPlayer[playerId] = [];
    return;
  }

  const playedCardIds = normalizePlayedCardsCycleForPlayer(state, playerId);
  const nextPlayed = playedCardIds.includes(cardId) ? playedCardIds : [...playedCardIds, cardId];

  state.playedCardIdsByPlayer[playerId] =
    nextPlayed.length >= livingCardIds.length ? [] : nextPlayed;
}

function findNextLivingPlayerTurnIndex(state: GameState): number {
  if (state.players.length === 0) {
    return 0;
  }

  let nextTurnIndex = (state.turnIndex + 1) % state.players.length;
  for (let i = 0; i < state.players.length; i += 1) {
    const player = state.players[nextTurnIndex];
    const hasLivingCard = state.arena.some(
      (card) => card.ownerId === player.playerId && card.status !== "tombstone"
    );
    if (hasLivingCard) {
      return nextTurnIndex;
    }
    nextTurnIndex = (nextTurnIndex + 1) % state.players.length;
  }

  return state.turnIndex;
}

function processMoveAction(state: GameState, activeCardId: string, targetIds?: string[]): boolean {
  if (!Array.isArray(targetIds) || targetIds.length !== 1) {
    console.warn("[MOVE] Invalid payload: exactly one destination targetId is required.");
    return false;
  }

  const destinationCardId = targetIds[0];
  const fromIndex = state.arena.findIndex((card) => card.id === activeCardId);
  const toIndex = state.arena.findIndex((card) => card.id === destinationCardId);

  if (fromIndex === -1 || toIndex === -1) {
    console.warn(`[MOVE] Destination not found: ${destinationCardId}`);
    return false;
  }

  const activeCard = state.arena[fromIndex];
  if (!activeCard || activeCard.id !== activeCardId) {
    console.warn(`[MOVE] Active card mismatch. expected=${activeCard?.id} received=${activeCardId}`);
    return false;
  }

  if (fromIndex === toIndex) {
    console.warn("[MOVE] Source and destination are the same slot.");
    return false;
  }

  if (activeCard.status === "tombstone") {
    console.warn("[MOVE] Tombstone cards cannot be moved.");
    return false;
  }

  const destinationCard = state.arena[toIndex];
  if (!destinationCard) {
    console.warn("[MOVE] Destination card slot is invalid.");
    return false;
  }

  if (destinationCard.status !== "tombstone") {
    console.warn("[MOVE] Destination must be a tombstone slot.");
    return false;
  }

  // Strict switch between current active card and tombstone slot.
  const tmp = state.arena[fromIndex];
  state.arena[fromIndex] = state.arena[toIndex];
  state.arena[toIndex] = tmp;
  state.currentPlayerCardIndex = toIndex;

  state.lastAction = {
    type: "MOVE",
    attackerId: activeCard.id,
    targetIds: [destinationCard.id],
    timestamp: Date.now(),
  };

  console.log(`[MOVE] ${activeCard.id} swapped with tombstone slot ${destinationCard.id}`);
  return true;
}

export function resolveAttack(state: GameState, attackerIndex: number, targetIds: string[]): GameState {
  const attacker = state.arena[attackerIndex];
  if (!attacker || attacker.status === 'tombstone' || targetIds.length === 0) return state;

  const totalDamage = attacker.base.attack;
  const damagePerTarget = Math.floor(totalDamage / targetIds.length);
  const healEvents: HealEvent[] = [];
  const damageEvents: DamageEvent[] = [];
  const xpEvents: NonNullable<GameState["lastAction"]>["xpEvents"] = [];

  targetIds.forEach(tid => {
    const target = state.arena.find(c => c.id === tid);
    if (target && target.status !== 'tombstone') {
      // IMMUNITY Rule: cancels all damage
      if (target.activeEffects.some(e => e.effect === 'IMMUNITY')) {
        console.log(`[BLOCK] ${target.id} is IMMUNE. Damage canceled.`);
        state.lastAction = {
          type: 'BLOCK_IMMUNITY',
          attackerId: attacker.id,
          targetIds: [target.id],
          timestamp: Date.now()
        };
        return; // Skip damage for this target
      }

      let finalDamage = damagePerTarget;

      // Fortification Rule: reduces damage by 20% per stack
      const fortifiedEffect = target.activeEffects.find(e => e.effect === 'FORTIFIED');
      if (fortifiedEffect) {
        const stacks = fortifiedEffect.stacks || 1;
        const reduction = stacks * 0.2; // 20% per stack
        finalDamage = Math.floor(damagePerTarget * (1 - reduction));

        console.log(`[DEFEND] Stacks: ${stacks} | Reduction: ${reduction * 100}% | Damage: ${damagePerTarget} -> ${finalDamage}`);

        // Gradual consumption: remove 1 stack
        fortifiedEffect.stacks = stacks - 1;

        // Remove effect if last stack consumed
        if (fortifiedEffect.stacks <= 0) {
          const idx = target.activeEffects.indexOf(fortifiedEffect);
          target.activeEffects.splice(idx, 1);
        }
      }

      target.currentLife -= finalDamage;
      if (target.currentLife <= 0) {
        target.currentLife = 0;
        target.status = 'tombstone';
        if (attacker.championId) {
          const xpGained = calculateKillXp(target);
          xpEvents.push({
            championId: attacker.championId,
            xpGained,
            attackerCardId: attacker.id,
            defeatedCardId: target.id,
            defeatedRarity: target.rarity,
            defeatedLevel: target.level ?? 0,
          });
        }
      } else {
        target.status = 'revealed';
      }

      const reactionEvents = applyOnAttackedReaction(state, target, attacker);
      if (reactionEvents.healEvents.length > 0) {
        healEvents.push(...reactionEvents.healEvents);
      }
      if (reactionEvents.damageEvents.length > 0) {
        damageEvents.push(...reactionEvents.damageEvents);
      }
    }
  });

  if (attacker.currentLife > 0) {
    attacker.status = 'revealed';
  }

  state.lastAction = {
    type: 'ATTACK',
    attackerId: attacker.id,
    targetIds: targetIds,
    healEvents,
    damageEvents,
    xpEvents,
    timestamp: Date.now()
  };

  return state;
}

export function checkWinCondition(state: GameState): GameState {
  const aliveCards = state.arena.filter(c => c.status !== 'tombstone');
  const livingPlayerIds = new Set(aliveCards.map(c => c.ownerId));

  if (livingPlayerIds.size === 1) {
    state.winnerId = Array.from(livingPlayerIds)[0];
    state.phase = 'end_turn'; // Ou une phase dédiée 'game_over'
  } else if (aliveCards.length === 0) {
    // Cas rare d'égalité totale
    state.winnerId = 'DRAW';
    state.phase = 'end_turn';
  }

  return state;
}

export function nextTurn(state: GameState): GameState {
  if (state.winnerId) return state;

  state.turnIndex = findNextLivingPlayerTurnIndex(state);
  state.turnActionStep = 0;
  const currentPlayer = state.players[state.turnIndex];
  const newActiveCard = currentPlayer
    ? state.arena[findFirstLivingCardIndexForPlayer(state, currentPlayer.playerId)]
    : undefined;
  state.currentPlayerCardIndex = currentPlayer
    ? findFirstLivingCardIndexForPlayer(state, currentPlayer.playerId)
    : 0;
  state.timeline = 25;
  state.turnCount += 1;

  // Decrement effect durations ONLY for the newly active card
  // This means an IMMUNITY with duration=2 lasts: the current turn + the next (opponent) turn before expiring.
  if (newActiveCard && newActiveCard.activeEffects.length > 0) {
    newActiveCard.activeEffects.forEach((effect: { effect: string; duration: number }) => {
      if (effect.duration !== 99) {
        effect.duration -= 1;
      }
    });
    newActiveCard.activeEffects = newActiveCard.activeEffects.filter(
      (e: { effect: string; duration: number }) => e.duration > 0 || e.duration === 99
    );
  }

  return state;
}

export function processAction(state: GameState, action: Pick<PlayerActionPayload, "cardId" | "type" | "targetIds" | "specialCardId">): GameState {
  if (state.winnerId) return state;

  const currentPlayer = state.players[state.turnIndex];
  if (!currentPlayer) return state;

  if (state.turnActionStep === 0 && (action.type === "SPECIAL" || action.type === "SKIP_SPECIAL")) {
    return state;
  }

  if (state.turnActionStep === 1 && action.type !== "SPECIAL" && action.type !== "SKIP_SPECIAL") {
    return state;
  }

  const activeCardIndex = state.arena.findIndex((card) => card.id === action.cardId);
  if (activeCardIndex < 0) return state;

  const activeCard = state.arena[activeCardIndex];
  if (!activeCard || activeCard.ownerId !== currentPlayer.playerId || activeCard.status === "tombstone") {
    return state;
  }

  const requiresPlayableCardLock = state.turnActionStep === 0;
  if (requiresPlayableCardLock && !canPlayCardThisCycle(state, currentPlayer.playerId, activeCard.id)) {
    console.warn(`[ACTION] ${activeCard.id} is locked for ${currentPlayer.playerId} until the current card cycle completes.`);
    return state;
  }

  state.currentPlayerCardIndex = activeCardIndex;

  let actionSuccess = false;

  if (action.type === 'ATTACK') {
    const targetIds = getValidatedAttackTargets(state, activeCard, activeCardIndex, action.targetIds);

    if (targetIds.length > 0) {
      resolveAttack(state, activeCardIndex, targetIds);
      actionSuccess = true;
    }
  } else if (action.type === 'MOVE') {
    actionSuccess = processMoveAction(state, action.cardId, action.targetIds);
  } else if (action.type === 'DEFEND') {
    // Add/Increment FORTIFIED effect (Max 4 stacks)
    const existingFortify = activeCard.activeEffects.find(e => e.effect === 'FORTIFIED');
    if (existingFortify) {
      if ((existingFortify.stacks || 1) < 4) {
        existingFortify.stacks = (existingFortify.stacks || 1) + 1;
      }
    } else {
      activeCard.activeEffects.push({ effect: 'FORTIFIED', duration: 99, stacks: 1 });
    }
    console.log(`[ACTION] ${activeCard.id} activates FORTIFY.`);
    state.lastAction = {
      type: 'DEFEND',
      attackerId: activeCard.id,
      targetIds: [activeCard.id],
      timestamp: Date.now()
    };
    actionSuccess = true;
  } else if (action.type === 'SPECIAL' && action.specialCardId) {
    actionSuccess = processSpecialAction(state, action.specialCardId, action.targetIds);
  } else if (action.type === 'SKIP_SPECIAL' && state.turnActionStep === 1) {
    state.lastAction = undefined;
    actionSuccess = true;
  }

  if (actionSuccess) {
    if (state.turnActionStep === 0) {
      markCardPlayedThisCycle(state, currentPlayer.playerId, activeCard.id);
    }

    evaluateGodLines(state);
    // Vérifier si la partie est finie
    checkWinCondition(state);
    normalizeAllPlayedCardsCycles(state);

    if (!state.winnerId) {
      if (state.turnActionStep === 0) {
        state.turnActionStep = 1;
      } else {
        nextTurn(state);
      }
    }
  }

  return state;
}

function findNextActiveCardIndex(state: GameState): number {
  let nextIdx = (state.currentPlayerCardIndex + 1) % state.arena.length;
  // On boucle au max une fois pour trouver une carte vivante
  for (let i = 0; i < state.arena.length; i++) {
    const card = state.arena[nextIdx];
    if (card.status !== 'tombstone') return nextIdx;
    nextIdx = (nextIdx + 1) % state.arena.length;
  }
  return state.currentPlayerCardIndex;
}

function processSpecialAction(state: GameState, specialCardId: string, targetIds?: string[]): boolean {
  const currentPlayer = state.players[state.turnIndex];
  if (!currentPlayer) return false;
  if (!Array.isArray(state.specialCardsPool)) {
    state.specialCardsPool = generateSharedSpecialCardsPool();
  }

  const hasCard = state.specialCardsPool.some(c => c.id === specialCardId);
  if (!hasCard) return false;

  const specialCard = state.specialCardsPool.find(c => c.id === specialCardId);
  if (!specialCard) return false;

  if (specialCard.name !== 'Potion' && specialCard.name !== 'Potion Plus' && specialCard.name !== 'Phoenix' && specialCard.name !== 'Changement de place' && specialCard.name !== 'Immunité' && specialCard.name !== 'Mélange (Chaos)') return false;

  let affectedUnitIds: string[] = [];
  const primaryTargetId = targetIds && targetIds.length > 0 ? targetIds[0] : undefined;

  if (specialCard.name === 'Potion Plus') {
    // AOE Heal for all allied living units
    state.arena.forEach(card => {
      if (card.ownerId === currentPlayer.playerId && card.status !== 'tombstone') {
        const currentLife = card.currentLife;
        const maxLife = card.base.maxLife;
        const healAmount = maxLife * 0.20;
        card.currentLife = Math.min(currentLife + healAmount, maxLife);
        affectedUnitIds.push(card.id);
      }
    });
    console.log(`[ACTION] ${specialCard.name} used. AOE Heal applied to ${affectedUnitIds.length} units.`);
  } else if (specialCard.name === 'Mélange (Chaos)') {
    // === MÉLANGE (CHAOS) ===
    // 1. Mélanger toutes les cartes de l'arène (Fisher-Yates)
    const arenaLength = state.arena.length;
    for (let i = arenaLength - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = state.arena[i];
      state.arena[i] = state.arena[j];
      state.arena[j] = tmp;
    }

    // 2. Remettre toutes les cartes vivantes à 'hidden' (re-brouiller les informations)
    state.arena.forEach(card => {
      if (card.status !== 'tombstone') {
        card.status = 'hidden';
      }
      affectedUnitIds.push(card.id);
    });

    // 3. Ajuster l'index de la carte active vers une carte valide après le shuffle
    const activeCard = state.arena.find(c => c.id === state.arena[state.currentPlayerCardIndex]?.id);
    if (activeCard) {
      const newIdx = state.arena.indexOf(activeCard);
      if (newIdx !== -1) state.currentPlayerCardIndex = newIdx;
    }

    console.log(`[ACTION] Mélange (Chaos) used. ${arenaLength} cards shuffled. All revealed cards hidden.`);
  } else if (specialCard.name === 'Changement de place') {
    // Échanger la place de DEUX cartes
    if (!targetIds || targetIds.length < 2) {
      console.warn(`[SPECIAL] Changement de place nécessite 2 cibles.`);
      return false;
    }

    const id1 = targetIds[0];
    const id2 = targetIds[1];

    const idx1 = state.arena.findIndex(c => c.id === id1);
    const idx2 = state.arena.findIndex(c => c.id === id2);

    if (idx1 === -1 || idx2 === -1) return false;

    // Swap positions in the array
    const temp = state.arena[idx1];
    state.arena[idx1] = state.arena[idx2];
    state.arena[idx2] = temp;

    console.log(`[ACTION] Changement de place: ${id1} <-> ${id2}`);
    affectedUnitIds = [id1, id2];
  } else {
    // Single Target Special Action
    if (!primaryTargetId) {
      console.warn(`[SPECIAL] ${specialCard.name} utilisée sans cible.`);
      return false;
    }
    const targetCard = state.arena.find(c => c.id === primaryTargetId);
    if (!targetCard) return false;

    if (specialCard.name === 'Immunité') {
      // RÈGLE : Immunité ne cible que SES PROPRES unités vivantes
      if (targetCard.status === 'tombstone' || targetCard.ownerId !== currentPlayer.playerId) {
        console.warn(`[SPECIAL] Immunité: Cible invalide.`);
        return false;
      }
      targetCard.activeEffects.push({ effect: 'IMMUNITY', duration: 2 });
      console.log(`[ACTION] Immunité used on ${targetCard.id}. Duration: 2 turns.`);
    } else if (specialCard.name === 'Phoenix') {
      // RÈGLE : Phoenix ne cible que SES PROPRES tombstone
      if (targetCard.status !== 'tombstone' || targetCard.ownerId !== currentPlayer.playerId) {
        console.warn(`[SPECIAL] Phoenix: Cible invalide.`);
        return false;
      }
      // Résurrection
      targetCard.status = 'revealed';
      targetCard.currentLife = Math.floor(targetCard.base.maxLife * 0.5);
      console.log(`[ACTION] Phoenix used on ${targetCard.id}. Resurrected with ${targetCard.currentLife} HP`);
    } else {
      // RÈGLE : Potion Classique ne cible que SES PROPRES unités vivantes
      if (targetCard.status === 'tombstone' || targetCard.ownerId !== currentPlayer.playerId) {
        console.warn(`[SPECIAL] Potion: Cible invalide.`);
        return false;
      }
      const currentLife = targetCard.currentLife;
      const maxLife = targetCard.base.maxLife;
      const healAmount = maxLife * 0.20;
      targetCard.currentLife = Math.min(currentLife + healAmount, maxLife);
      console.log(`[ACTION] ${specialCard.name} used on ${targetCard.id}. Heal: +${healAmount} HP`);
    }
    affectedUnitIds.push(targetCard.id);
  }

  // RÈGLE : La carte est enlevée du pool global partagé
  state.specialCardsPool = state.specialCardsPool.filter(c => c.id !== specialCardId);
  while (state.specialCardsPool.length < SHARED_SPECIAL_POOL_SIZE) {
    state.specialCardsPool.push(generateRandomSpecialCard());
  }

  state.lastAction = {
    type: 'SPECIAL',
    attackerId: specialCardId,
    targetIds: affectedUnitIds,
    specialCardName: specialCard.name,
    timestamp: Date.now()
  };

  return true;
}

export function filterGameStateForPlayer(state: GameState, playerId: string): GameState {
  // Deep copy for filtering
  const filteredState = JSON.parse(JSON.stringify(state)) as GameState;

  filteredState.arena.forEach(card => {
    // Si la carte n'appartient pas au joueur qui reçoit le state
    if (card.ownerId !== playerId) {
      // Masquer l'effet IMMUNITY
      card.activeEffects = card.activeEffects.filter(e => e.effect !== 'IMMUNITY');
    }
  });

  // Fog of War sur les actions spéciales secrètes
  if (filteredState.lastAction && filteredState.lastAction.type === 'SPECIAL') {
    const action = filteredState.lastAction;
    // Si l'action est l'utilisation d'Immunité et que le destinataire n'est pas le lanceur
    // On trouve le lanceur via le tour actuel (ou via le specialCardId si on stockait l'owner)
    // Ici on va se baser sur le fait que si la cible n'appartient pas au joueur, c'est probablement une action adverse.
    // Plus simple : si le specialCardName est 'Immunité', on le cache pour tout le monde sauf le propriétaire de la carte ciblée.
    if (action.specialCardName === 'Immunité') {
      const targetId = action.targetIds[0];
      const targetCard = state.arena.find(c => c.id === targetId);
      if (targetCard && targetCard.ownerId !== playerId) {
        action.specialCardName = 'SECRET_ACTION';
      }
    }
  }

  return filteredState;
}
