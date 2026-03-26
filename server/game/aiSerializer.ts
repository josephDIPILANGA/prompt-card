import { CardInstance, GameState, LegalAction } from "../../shared/types";

export interface AiTurnCardSnapshot {
  id: string;
  arenaIndex: number;
  ownerId: string;
  type: CardInstance["type"] | "UNKNOWN";
  status: CardInstance["status"];
  currentLife: number | null;
  maxLife: number | null;
  attack: number | null;
  level: number | null;
  rarity: CardInstance["rarity"] | null;
  activeEffects: CardInstance["activeEffects"];
  isActiveTurnCard: boolean;
  isVisibleToAi: boolean;
}

export interface AiTurnPlayerSnapshot {
  playerId: string;
  controller: "HUMAN" | "AI";
  displayName?: string;
  livingCards: number;
  tombstones: number;
}

export interface AiTurnPayload {
  gameId: string;
  matchType: GameState["matchType"];
  turnCount: number;
  timeline: number;
  activePlayerId: string;
  activeCardId: string | null;
  me: AiTurnPlayerSnapshot | null;
  opponents: AiTurnPlayerSnapshot[];
  arena: AiTurnCardSnapshot[];
  tacticalState: {
    myLongestLine: number;
    opponentLongestLine: number;
    visibleEnemyThreats: Array<{
      cardId: string;
      type: AiTurnCardSnapshot["type"];
      arenaIndex: number;
      threatScore: number;
    }>;
    weakestVisibleEnemies: Array<{
      cardId: string;
      type: AiTurnCardSnapshot["type"];
      arenaIndex: number;
      remainingLife: number;
    }>;
  };
  specialCardsPool: Array<{
    id: string;
    name: string;
    rarity: string;
  }>;
  lastAction:
    | {
        type: NonNullable<GameState["lastAction"]>["type"];
        attackerId: string;
        targetIds: string[];
        specialCardName?: string;
        timestamp: number;
      }
    | null;
  legalActions: Array<{
    actionId: string;
    type: LegalAction["type"];
    label: string;
    cardId: string;
    targetIds?: string[];
    specialCardId?: string;
    specialCardName?: string;
  }>;
}

function summarizePlayer(state: GameState, playerId: string): AiTurnPlayerSnapshot | null {
  const player = state.players.find((entry) => entry.playerId === playerId);
  if (!player) {
    return null;
  }

  const cards = state.arena.filter((card) => card.ownerId === playerId);
  const livingCards = cards.filter((card) => card.status !== "tombstone").length;
  const tombstones = cards.length - livingCards;

  return {
    playerId: player.playerId,
    controller: player.controller,
    displayName: player.displayName,
    livingCards,
    tombstones,
  };
}

function isCardVisibleToAi(card: CardInstance, playerId: string): boolean {
  return card.ownerId === playerId || card.status === "revealed" || card.status === "tombstone";
}

function getLongestLivingRun(cards: AiTurnCardSnapshot[], playerId: string): number {
  const total = cards.length;
  if (total === 0) return 0;

  let best = 0;
  for (let start = 0; start < total; start += 1) {
    let run = 0;
    for (let offset = 0; offset < total; offset += 1) {
      const card = cards[(start + offset) % total];
      if (card.ownerId === playerId && card.status !== "tombstone") {
        run += 1;
        best = Math.max(best, run);
      } else {
        break;
      }
    }
  }

  return best;
}

export function serializeGameStateForAi(
  state: GameState,
  playerId: string,
  legalActions: LegalAction[]
): AiTurnPayload {
  const activeCard = state.arena[state.currentPlayerCardIndex] ?? null;
  const serializedArena = state.arena.map((card, index) => {
    const isVisibleToAi = isCardVisibleToAi(card, playerId);
    return {
      id: card.id,
      arenaIndex: index,
      ownerId: card.ownerId,
      type: isVisibleToAi ? card.type : "UNKNOWN",
      status: card.status,
      currentLife: isVisibleToAi ? card.currentLife : null,
      maxLife: isVisibleToAi ? card.base.maxLife : null,
      attack: isVisibleToAi ? card.base.attack : null,
      level: isVisibleToAi ? (card.level ?? 0) : null,
      rarity: isVisibleToAi ? card.rarity : null,
      activeEffects: isVisibleToAi ? card.activeEffects : [],
      isActiveTurnCard: index === state.currentPlayerCardIndex,
      isVisibleToAi,
    } satisfies AiTurnCardSnapshot;
  });

  const visibleEnemyCards = serializedArena.filter(
    (card) => card.ownerId !== playerId && card.isVisibleToAi && card.status !== "tombstone"
  );
  const visibleEnemyThreats = [...visibleEnemyCards]
    .map((card) => ({
      cardId: card.id,
      type: card.type,
      arenaIndex: card.arenaIndex,
      threatScore: (card.attack ?? 0) + (card.currentLife ?? 0) + ((card.level ?? 0) * 2),
    }))
    .sort((left, right) => right.threatScore - left.threatScore)
    .slice(0, 5);
  const weakestVisibleEnemies = [...visibleEnemyCards]
    .filter((card) => typeof card.currentLife === "number")
    .sort((left, right) => (left.currentLife ?? 999) - (right.currentLife ?? 999))
    .slice(0, 5)
    .map((card) => ({
      cardId: card.id,
      type: card.type,
      arenaIndex: card.arenaIndex,
      remainingLife: card.currentLife ?? 0,
    }));

  return {
    gameId: state.gameId,
    matchType: state.matchType,
    turnCount: state.turnCount,
    timeline: state.timeline,
    activePlayerId: state.players[state.turnIndex]?.playerId ?? "",
    activeCardId: activeCard?.id ?? null,
    me: summarizePlayer(state, playerId),
    opponents: state.players
      .filter((player) => player.playerId !== playerId)
      .map((player) => summarizePlayer(state, player.playerId))
      .filter((player): player is AiTurnPlayerSnapshot => Boolean(player)),
    arena: serializedArena,
    tacticalState: {
      myLongestLine: getLongestLivingRun(serializedArena, playerId),
      opponentLongestLine: Math.max(
        0,
        ...state.players
          .filter((player) => player.playerId !== playerId)
          .map((player) => getLongestLivingRun(serializedArena, player.playerId))
      ),
      visibleEnemyThreats,
      weakestVisibleEnemies,
    },
    specialCardsPool: state.specialCardsPool.map((card) => ({
      id: card.id,
      name: card.name,
      rarity: card.rarity,
    })),
    lastAction: state.lastAction
      ? {
          type: state.lastAction.type,
          attackerId: state.lastAction.attackerId,
          targetIds: state.lastAction.targetIds,
          specialCardName: state.lastAction.specialCardName,
          timestamp: state.lastAction.timestamp,
        }
      : null,
    legalActions: legalActions.map((action) => ({
      actionId: action.actionId,
      type: action.type,
      label: action.label,
      cardId: action.cardId,
      targetIds: action.targetIds,
      specialCardId: action.specialCardId,
      specialCardName: action.specialCardName,
    })),
  };
}
