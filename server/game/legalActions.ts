import { getSmartTargets } from "./engine";
import { CardInstance, GameState, LegalAction, SpecialCard } from "../../shared/types";

function getCurrentPlayer(state: GameState) {
  return state.players[state.turnIndex];
}

function getPlayableCards(state: GameState, playerId: string): CardInstance[] {
  const blockedCardIds = new Set(state.playedCardIdsByPlayer?.[playerId] ?? []);
  const livingCards = state.arena.filter(
    (card) => card.ownerId === playerId && card.status !== "tombstone"
  );
  const shouldIgnoreLocks = livingCards.length <= 1;
  return state.arena.filter(
    (card) =>
      card.ownerId === playerId &&
      card.status !== "tombstone" &&
      (shouldIgnoreLocks || !blockedCardIds.has(card.id))
  );
}

function getDefaultSpecialSourceCard(state: GameState, playerId: string): CardInstance | null {
  return (
    state.arena.find((card) => card.ownerId === playerId && card.status !== "tombstone") ?? null
  );
}

function buildActionId(parts: Array<string | number>): string {
  return parts.join(":");
}

function getAllEnemyLivingTargets(state: GameState, ownerId: string): string[] {
  return state.arena
    .filter((card) => card.ownerId !== ownerId && card.status !== "tombstone")
    .map((card) => card.id);
}

function getAttackTargetGroups(state: GameState, activeCard: CardInstance): string[][] {
  const attackerIndex = state.arena.findIndex((card) => card.id === activeCard.id);
  if (attackerIndex < 0) {
    return [];
  }

  const godLineActive = Boolean(state.godLineByPlayer?.[activeCard.ownerId]?.active);
  if (godLineActive && activeCard.modifiers.godEmpowered) {
    const targets = getAllEnemyLivingTargets(state, activeCard.ownerId);
    return targets.length > 0 ? [targets] : [];
  }

  if (activeCard.type === "GUERRIER") {
    return getAllEnemyLivingTargets(state, activeCard.ownerId).map((targetId) => [targetId]);
  }

  const maxRangeByType = {
    GOD: 3,
    DRAGON: 2,
    MONSTRE: 1,
    GUERRIER: 1,
    CUTIE: 1,
  } as const;

  const maxRange = maxRangeByType[activeCard.type] ?? 1;
  const smartTargets = getSmartTargets(state, attackerIndex, maxRange);

  if (smartTargets.length === 0) {
    return [];
  }

  const groups: string[][] = [];
  const total = 1 << smartTargets.length;
  for (let mask = 1; mask < total; mask++) {
    const group: string[] = [];
    for (let index = 0; index < smartTargets.length; index++) {
      if (mask & (1 << index)) {
        group.push(smartTargets[index]);
      }
    }
    if (group.length > 0) {
      groups.push(group);
    }
  }

  return groups.sort((a, b) => b.length - a.length);
}

function getMoveActions(state: GameState, activeCard: CardInstance): LegalAction[] {
  return state.arena
    .filter((card) => card.id !== activeCard.id && card.status === "tombstone")
    .map((card) => ({
      actionId: buildActionId(["move", activeCard.id, card.id]),
      type: "MOVE",
      cardId: activeCard.id,
      targetIds: [card.id],
      label: `Deplacer ${activeCard.id} vers la position de ${card.id}`,
    }));
}

function getSingleTargetSpecialActions(
  state: GameState,
  activeCard: CardInstance,
  specialCard: SpecialCard,
  targets: CardInstance[]
): LegalAction[] {
  return targets.map((target) => ({
    actionId: buildActionId(["special", specialCard.id, target.id]),
    type: "SPECIAL",
    cardId: activeCard.id,
    specialCardId: specialCard.id,
    specialCardName: specialCard.name,
    targetIds: [target.id],
    label: `${specialCard.name} sur ${target.id}`,
  }));
}

function getSwapActions(state: GameState, activeCard: CardInstance, specialCard: SpecialCard): LegalAction[] {
  const actions: LegalAction[] = [];

  for (let i = 0; i < state.arena.length; i++) {
    for (let j = i + 1; j < state.arena.length; j++) {
      const first = state.arena[i];
      const second = state.arena[j];
      actions.push({
        actionId: buildActionId(["special", specialCard.id, first.id, second.id]),
        type: "SPECIAL",
        cardId: activeCard.id,
        specialCardId: specialCard.id,
        specialCardName: specialCard.name,
        targetIds: [first.id, second.id],
        label: `${specialCard.name} entre ${first.id} et ${second.id}`,
      });
    }
  }

  return actions;
}

function getSpecialCardActions(state: GameState, activeCard: CardInstance): LegalAction[] {
  const currentPlayer = getCurrentPlayer(state);
  if (!currentPlayer) {
    return [];
  }

  const alliedLivingUnits = state.arena.filter(
    (card) => card.ownerId === currentPlayer.playerId && card.status !== "tombstone"
  );
  const alliedTombstones = state.arena.filter(
    (card) => card.ownerId === currentPlayer.playerId && card.status === "tombstone"
  );

  return state.specialCardsPool.flatMap((specialCard) => {
    if (specialCard.name === "Potion Plus" || specialCard.name === "Mélange (Chaos)") {
      return [
        {
          actionId: buildActionId(["special", specialCard.id]),
          type: "SPECIAL",
          cardId: activeCard.id,
          specialCardId: specialCard.id,
          specialCardName: specialCard.name,
          label: `Utiliser ${specialCard.name}`,
        },
      ];
    }

    if (specialCard.name === "Potion" || specialCard.name === "Immunité") {
      return getSingleTargetSpecialActions(state, activeCard, specialCard, alliedLivingUnits);
    }

    if (specialCard.name === "Phoenix") {
      return getSingleTargetSpecialActions(state, activeCard, specialCard, alliedTombstones);
    }

    if (specialCard.name === "Changement de place") {
      return getSwapActions(state, activeCard, specialCard);
    }

    return [];
  });
}

export function getLegalActions(state: GameState, playerId?: string): LegalAction[] {
  if (state.phase !== "action" || state.winnerId) {
    return [];
  }

  const currentPlayer = getCurrentPlayer(state);
  if (!currentPlayer) {
    return [];
  }

  if (playerId && currentPlayer.playerId !== playerId) {
    return [];
  }

  if (state.turnActionStep === 1) {
    const specialSourceCard = getDefaultSpecialSourceCard(state, currentPlayer.playerId);
    if (!specialSourceCard) {
      return [];
    }

    const specialActions = getSpecialCardActions(state, specialSourceCard);
    const skipAction: LegalAction = {
      actionId: buildActionId(["skip-special", specialSourceCard.id]),
      type: "SKIP_SPECIAL",
      cardId: specialSourceCard.id,
      label: "Passer l'action speciale",
    };

    return [...specialActions, skipAction];
  }

  const playableCards = getPlayableCards(state, currentPlayer.playerId);
  return playableCards.flatMap((activeCard) => {
    const attackActions = getAttackTargetGroups(state, activeCard).map((targetIds) => ({
      actionId: buildActionId(["attack", activeCard.id, ...targetIds]),
      type: "ATTACK" as const,
      cardId: activeCard.id,
      targetIds,
      label: `Attaquer ${targetIds.join(", ")}`,
    }));

    const defendAction: LegalAction = {
      actionId: buildActionId(["defend", activeCard.id]),
      type: "DEFEND",
      cardId: activeCard.id,
      targetIds: [activeCard.id],
      label: `Defendre ${activeCard.id}`,
    };

    const moveActions = getMoveActions(state, activeCard);

    return [...attackActions, defendAction, ...moveActions];
  });
}
