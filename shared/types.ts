export type CardType = 'GOD' | 'DRAGON' | 'MONSTRE' | 'GUERRIER' | 'CUTIE';
export type CardStatus = 'hidden' | 'revealed' | 'tombstone';
export type GamePhase = 'waiting' | 'action' | 'resolve' | 'end_turn';
export type MatchType = 'PVP' | 'VS_AI';
export type PlayerController = 'HUMAN' | 'AI';
export type SpecialCardRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
export type ChampionAnimationQuality = 'FAST' | 'SMOOTH' | 'CINEMATIC';

export interface SpecialCard {
  id: string;
  name: string;
  rarity: SpecialCardRarity;
  icon?: string;
  image?: string;
}

export interface CardStats {
  attack: number;
  maxLife: number;
}

export interface RuntimeModifiers {
  tempLife?: number;
  immunity?: boolean;
  fortified?: boolean;
  godEmpowered?: boolean;
}

export interface PlayerDeckCard {
  championId?: string;
  type: CardType;
  level?: number;
  attack?: number;
  maxLife?: number;
  rarity?: 'ULTRA_RARE' | 'RARE' | 'UNCOMMON' | 'COMMON' | 'VERY_COMMON';
  imageIdleUrl?: string;
  imageAttackUrl?: string;
  imageAttackFrameUrls?: string[];
  attackFrameCount?: number;
  animationQuality?: ChampionAnimationQuality;
  imageDefenseUrl?: string;
  imageInjuredUrl?: string;
}

export interface CardInstance {
  id: string;
  championId?: string;
  ownerId: string;
  type: CardType;
  level?: number;
  imageIdleUrl?: string;
  imageAttackUrl?: string;
  imageAttackFrameUrls?: string[];
  attackFrameCount?: number;
  animationQuality?: ChampionAnimationQuality;
  imageDefenseUrl?: string;
  imageInjuredUrl?: string;
  base: CardStats;
  currentLife: number;
  status: CardStatus;
  rarity: 'ULTRA_RARE' | 'RARE' | 'UNCOMMON' | 'COMMON' | 'VERY_COMMON';
  modifiers: RuntimeModifiers;
  activeEffects: { effect: 'IMMUNITY' | 'PHOENIX' | 'FORTIFIED', duration: number, stacks?: number }[];
}

export interface GodLineSnapshot {
  cardId: string;
  type: CardType;
  imageIdleUrl?: string;
  imageAttackUrl?: string;
  imageAttackFrameUrls?: string[];
  attackFrameCount?: number;
  animationQuality?: ChampionAnimationQuality;
  imageDefenseUrl?: string;
  imageInjuredUrl?: string;
}

export interface GodLineState {
  active: boolean;
  indices: number[];
  cardIds: string[];
  activatedAt: number;
  snapshots: GodLineSnapshot[];
}

export interface GamePlayer {
  playerId: string;
  avatar: string;
  cards: string[]; // IDs des cartes possédées par ce joueur
  controller: PlayerController;
  displayName?: string;
}

export interface GameState {
  gameId: string;
  maxPlayers: number;
  matchType: MatchType;
  phase: GamePhase;
  turnIndex: number;
  turnActionStep: 0 | 1;
  turnCount: number;
  currentPlayerCardIndex: number;
  winnerId?: string;
  players: GamePlayer[];
  specialCardsPool: SpecialCard[];
  matchRewardsByPlayer?: Record<
    string,
    {
      GOLD: number;
      ESSENCE: number;
      DIAMOND: number;
    }
  >;
  godLineByPlayer?: Record<string, GodLineState>;
  aiState?: {
    playerId: string;
    status: "idle" | "thinking";
    message?: string;
    updatedAt: number;
  };
  playedCardIdsByPlayer?: Record<string, string[]>;
  arena: CardInstance[]; // tableau circulaire global
  timeline: number; // secondes restantes
  lastAction?: {
    type: 'ATTACK' | 'DEFEND' | 'SPECIAL' | 'BLOCK_IMMUNITY' | 'MOVE';
    attackerId: string;
    targetIds: string[];
    healEvents?: {
      sourceCardId: string;
      targetCardId: string;
      amount: number;
      reason: 'CUTIE_REACTION' | 'SPECIAL';
    }[];
    damageEvents?: {
      sourceCardId: string;
      targetCardId: string;
      amount: number;
      reason: 'MONSTRE_REACTION';
    }[];
    xpEvents?: {
      championId: string;
      xpGained: number;
      attackerCardId: string;
      defeatedCardId: string;
      defeatedRarity: 'ULTRA_RARE' | 'RARE' | 'UNCOMMON' | 'COMMON' | 'VERY_COMMON';
      defeatedLevel: number;
    }[];
    levelUps?: {
      championId: string;
      attackerCardId: string;
      newLevel: number;
    }[];
    specialCardName?: string;
    timestamp: number;
  };
}

export interface PlayerActionPayload {
  gameId: string;
  cardId: string;
  type: 'ATTACK' | 'DEFEND' | 'SPECIAL' | 'MOVE' | 'SKIP_SPECIAL';
  targetIds?: string[];
  specialCardId?: string;
}

export interface JoinGamePayload {
  gameId: string;
  playerId: string;
  maxPlayers?: number;
  matchType?: MatchType;
  includeAi?: boolean;
  selectedChampions?: PlayerDeckCard[];
}

export interface LobbyRoomSummary {
  gameId: string;
  maxPlayers: number;
  currentPlayers: number;
  includeAi?: boolean;
  phase: GamePhase;
  createdAt: number;
}

export interface LegalAction {
  actionId: string;
  type: PlayerActionPayload["type"];
  cardId: string;
  targetIds?: string[];
  specialCardId?: string;
  specialCardName?: string;
  label: string;
}
