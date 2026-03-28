import { GameState, LegalAction, PlayerActionPayload } from "../../shared/types";
import { AiTurnCardSnapshot, AiTurnPayload, serializeGameStateForAi } from "./aiSerializer";
import { getLegalActions } from "./legalActions";

const OPENAI_DECISION_MODEL = process.env.OPENAI_GAME_DECISION_MODEL || "gpt-4o-mini";

type OpenAiChatCompletionsResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
};

function getOpenAiApiKey(): string | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  return apiKey ? apiKey : null;
}

type TacticalProfile = {
  aggression: number;
  survivalBias: number;
  targetPriority: number;
  lineBias: number;
};

const CARD_TACTICAL_PROFILES: Record<AiTurnCardSnapshot["type"], TacticalProfile> = {
  GOD: { aggression: 1.5, survivalBias: 0.95, targetPriority: 1.1, lineBias: 1.3 },
  DRAGON: { aggression: 1.35, survivalBias: 0.8, targetPriority: 1.0, lineBias: 1.2 },
  MONSTRE: { aggression: 1.0, survivalBias: 1.05, targetPriority: 0.95, lineBias: 0.95 },
  GUERRIER: { aggression: 1.15, survivalBias: 0.85, targetPriority: 1.45, lineBias: 0.9 },
  CUTIE: { aggression: 0.6, survivalBias: 1.35, targetPriority: 0.7, lineBias: 1.15 },
  UNKNOWN: { aggression: 1, survivalBias: 1, targetPriority: 1, lineBias: 1 },
};

function getCardById(payload: AiTurnPayload, cardId: string | undefined): AiTurnCardSnapshot | null {
  if (!cardId) return null;
  return payload.arena.find((card) => card.id === cardId) ?? null;
}

function getThreatScore(card: AiTurnCardSnapshot | null): number {
  if (!card || !card.isVisibleToAi || card.status === "tombstone") return 0;
  return (card.attack ?? 0) + (card.currentLife ?? 0) + ((card.level ?? 0) * 2);
}

function getVisibleEnemyAttackCeiling(payload: AiTurnPayload): number {
  return payload.arena
    .filter((card) => card.ownerId !== payload.activePlayerId && card.isVisibleToAi && card.status !== "tombstone")
    .reduce((max, card) => Math.max(max, card.attack ?? 0), 0);
}

function getLifeRatio(card: AiTurnCardSnapshot | null): number {
  if (!card || card.currentLife === null || card.maxLife === null || card.maxLife <= 0) {
    return 1;
  }
  return Math.max(0, Math.min(1, card.currentLife / card.maxLife));
}

function isThreatenedByVisibleEnemy(payload: AiTurnPayload, card: AiTurnCardSnapshot | null): boolean {
  if (!card || card.currentLife === null) return false;
  return card.currentLife <= getVisibleEnemyAttackCeiling(payload);
}

function getThreatenedAllies(payload: AiTurnPayload): AiTurnCardSnapshot[] {
  return payload.arena.filter(
    (card) =>
      card.ownerId === payload.activePlayerId &&
      card.status !== "tombstone" &&
      card.currentLife !== null &&
      isThreatenedByVisibleEnemy(payload, card)
  );
}

function getWeakAllies(payload: AiTurnPayload): AiTurnCardSnapshot[] {
  return payload.arena.filter(
    (card) =>
      card.ownerId === payload.activePlayerId &&
      card.status !== "tombstone" &&
      getLifeRatio(card) <= 0.45
  );
}

function getLivingRunLength(arena: AiTurnPayload["arena"], playerId: string): number {
  const total = arena.length;
  if (total === 0) return 0;

  let best = 0;
  for (let start = 0; start < total; start += 1) {
    let run = 0;
    for (let offset = 0; offset < total; offset += 1) {
      const card = arena[(start + offset) % total];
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

function getMoveLineGain(payload: AiTurnPayload, action: LegalAction): number {
  const source = getCardById(payload, action.cardId);
  const destination = getCardById(payload, action.targetIds?.[0]);
  if (!source || !destination || destination.status !== "tombstone") {
    return 0;
  }

  const before = getLivingRunLength(payload.arena, payload.activePlayerId);
  const arenaCopy = payload.arena.map((card) => ({ ...card }));
  const fromIndex = arenaCopy.findIndex((card) => card.id === source.id);
  const toIndex = arenaCopy.findIndex((card) => card.id === destination.id);
  if (fromIndex < 0 || toIndex < 0) {
    return 0;
  }

  const temp = arenaCopy[fromIndex];
  arenaCopy[fromIndex] = arenaCopy[toIndex];
  arenaCopy[toIndex] = temp;

  return getLivingRunLength(arenaCopy, payload.activePlayerId) - before;
}

function scoreAttackAction(payload: AiTurnPayload, action: LegalAction): { score: number; reason: string } {
  const actor = getCardById(payload, action.cardId);
  if (!actor) {
    return { score: -999, reason: "Carte attaquante introuvable." };
  }

  const profile = CARD_TACTICAL_PROFILES[actor.type] ?? CARD_TACTICAL_PROFILES.UNKNOWN;
  const targets = (action.targetIds ?? [])
    .map((targetId) => getCardById(payload, targetId))
    .filter((target): target is AiTurnCardSnapshot => Boolean(target));
  const splitDamage = Math.max(1, Math.floor((actor.attack ?? 0) / Math.max(targets.length, 1)));

  let score = 180 * profile.aggression;
  let reason = "attaque tactique";

  for (const target of targets) {
    const visibleThreat = getThreatScore(target) * profile.targetPriority;
    score += visibleThreat * 3;

    if (target.currentLife !== null && splitDamage >= target.currentLife) {
      score += 180;
      reason = `peut eliminer ${target.type}`;
    } else if (target.currentLife !== null) {
      score += Math.min(90, splitDamage * 12);
    }

    if (actor.type === "GUERRIER" && target.isVisibleToAi) {
      score += visibleThreat * 5;
      reason = `guerrier cible la menace ${target.type}`;
    }
  }

  if (actor.type === "DRAGON" || actor.type === "GOD") {
    score += (targets.length - 1) * 120;
    if (targets.length > 1) {
      reason = `${actor.type} rentabilise une attaque multi-cible`;
    }
  }

  const enemyAttackCeiling = getVisibleEnemyAttackCeiling(payload);
  if ((actor.currentLife ?? 0) <= enemyAttackCeiling) {
    score -= 70 * profile.survivalBias;
  }

  if (payload.tacticalState.opponentLongestLine >= 4 && targets.some((target) => target.ownerId !== payload.activePlayerId)) {
    score += 60;
  }

  return { score, reason };
}

function scoreDefendAction(payload: AiTurnPayload, action: LegalAction): { score: number; reason: string } {
  const actor = getCardById(payload, action.cardId);
  if (!actor) {
    return { score: -999, reason: "Carte defense introuvable." };
  }

  const profile = CARD_TACTICAL_PROFILES[actor.type] ?? CARD_TACTICAL_PROFILES.UNKNOWN;
  const enemyAttackCeiling = getVisibleEnemyAttackCeiling(payload);
  const threatened = (actor.currentLife ?? 0) <= enemyAttackCeiling;
  let score = 80 * profile.survivalBias;
  let reason = "defense standard";

  if (threatened) {
    score += 170 * profile.survivalBias;
    reason = `${actor.type} risque de tomber, defense prioritaire`;
  }

  if (payload.tacticalState.myLongestLine >= 4) {
    score += 110 * profile.lineBias;
    reason = `${actor.type} protege une ligne proche du mode 5`;
  }

  if (actor.type === "CUTIE" || actor.type === "MONSTRE") {
    score += 35;
  }

  return { score, reason };
}

function scoreMoveAction(payload: AiTurnPayload, action: LegalAction): { score: number; reason: string } {
  const actor = getCardById(payload, action.cardId);
  if (!actor) {
    return { score: -999, reason: "Carte deplacement introuvable." };
  }

  const profile = CARD_TACTICAL_PROFILES[actor.type] ?? CARD_TACTICAL_PROFILES.UNKNOWN;
  const lineGain = getMoveLineGain(payload, action);
  let score = 50;
  let reason = "deplacement mineur";

  if (lineGain > 0) {
    score += 180 * lineGain * profile.lineBias;
    reason = `prepare une ligne de ${payload.tacticalState.myLongestLine + lineGain}`;
  }

  if (payload.tacticalState.opponentLongestLine >= 4) {
    score += 45;
  }

  if (actor.type === "CUTIE" || actor.type === "MONSTRE") {
    score += 20;
  }

  return { score, reason };
}

function scoreSpecialAction(payload: AiTurnPayload, action: LegalAction): { score: number; reason: string } {
  const actor = getCardById(payload, action.cardId);
  const actorProfile = CARD_TACTICAL_PROFILES[actor?.type ?? "UNKNOWN"] ?? CARD_TACTICAL_PROFILES.UNKNOWN;
  const primaryTarget = getCardById(payload, action.targetIds?.[0]);
  const enemyAttackCeiling = getVisibleEnemyAttackCeiling(payload);
  const threatenedAllies = getThreatenedAllies(payload);
  const weakAllies = getWeakAllies(payload);
  const myPressureState =
    payload.me && payload.opponents.length > 0
      ? payload.me.livingCards <= Math.max(...payload.opponents.map((opponent) => opponent.livingCards))
      : false;
  const targetThreatScore = getThreatScore(primaryTarget);
  const targetLifeRatio = getLifeRatio(primaryTarget);

  switch (action.specialCardName) {
    case "Phoenix":
      return {
        score:
          primaryTarget
            ? 420 +
              (targetThreatScore * 4) +
              ((primaryTarget.level ?? 0) * 18) +
              (payload.me ? Math.max(0, 5 - payload.me.livingCards) * 40 : 0)
            : 280,
        reason:
          primaryTarget && targetThreatScore > 0
            ? `Phoenix restores ${primaryTarget.type} as a major threat`
            : "Phoenix brings back a fallen ally",
      };
    case "Immunité":
      return {
        score:
          primaryTarget
            ? 190 +
              (isThreatenedByVisibleEnemy(payload, primaryTarget) ? 260 : 0) +
              ((1 - targetLifeRatio) * 180) +
              (targetThreatScore * 2.4) +
              (payload.tacticalState.myLongestLine >= 4 ? 90 : 0)
            : 160,
        reason:
          primaryTarget && isThreatenedByVisibleEnemy(payload, primaryTarget)
            ? `Immunity protects ${primaryTarget.type} from a likely takedown`
            : "Immunity secures an important ally",
      };
    case "Potion Plus":
      return {
        score:
          180 +
          (threatenedAllies.length * 95) +
          (weakAllies.length * 70) +
          (payload.me ? Math.max(0, 5 - payload.me.livingCards) * 28 : 0) +
          (myPressureState ? 70 : 0),
        reason:
          threatenedAllies.length >= 2 || weakAllies.length >= 2
            ? "Potion Plus stabilizes the whole team under pressure"
            : "Potion Plus improves team survival",
      };
    case "Potion":
      return {
        score:
          primaryTarget
            ? (150 * actorProfile.survivalBias) +
              (isThreatenedByVisibleEnemy(payload, primaryTarget) ? 220 : 0) +
              ((1 - targetLifeRatio) * 210) +
              (targetThreatScore * 2.1)
            : 130,
        reason:
          primaryTarget && getLifeRatio(primaryTarget) < 0.4
            ? `Potion keeps ${primaryTarget.type} alive`
            : "Potion restores a weakened ally",
      };
    case "Changement de place":
      return {
        score:
          120 +
          (payload.tacticalState.myLongestLine >= 4 ? 90 : 0) +
          (payload.tacticalState.opponentLongestLine >= 4 ? 110 : 0) +
          (myPressureState ? 60 : 0),
        reason: "Swap can improve positioning or break a dangerous setup",
      };
    case "Mélange (Chaos)":
      return {
        score:
          90 +
          (payload.tacticalState.opponentLongestLine >= 4 ? 260 : 0) +
          (payload.tacticalState.opponentLongestLine >= payload.tacticalState.myLongestLine + 2 ? 120 : 0) +
          (myPressureState ? 80 : 0),
        reason:
          payload.tacticalState.opponentLongestLine >= 4
            ? "Chaos breaks the opponent line before it snowballs"
            : "Chaos reshuffles a bad board state",
      };
    default:
      return { score: 100, reason: "speciale generique" };
  }
}

function scoreAction(payload: AiTurnPayload, action: LegalAction): { score: number; reason: string } {
  if (action.type === "SKIP_SPECIAL") {
    return {
      score: payload.tacticalState.opponentLongestLine >= 4 ? 40 : 120,
      reason: "skip special when no tactical special is clearly worth it",
    };
  }
  if (action.type === "ATTACK") {
    return scoreAttackAction(payload, action);
  }
  if (action.type === "DEFEND") {
    return scoreDefendAction(payload, action);
  }
  if (action.type === "MOVE") {
    return scoreMoveAction(payload, action);
  }
  if (action.type === "SPECIAL") {
    return scoreSpecialAction(payload, action);
  }
  return { score: 0, reason: "action non priorisee" };
}

function pickBestAction(payload: AiTurnPayload): LegalAction | null {
  if (payload.legalActions.length === 0) {
    return null;
  }

  return [...payload.legalActions]
    .map((action) => ({ action, ...scoreAction(payload, action) }))
    .sort((left, right) => right.score - left.score)[0]?.action ?? null;
}

export interface AiDecisionResponse {
  chosenActionId: string | null;
  reason: string;
}

function normalizeDelimitedTokens(value: string): string[] {
  return value
    .split(/[,:]/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function resolveChosenActionId(
  legalActions: LegalAction[],
  chosenActionId: string | null
): string | null {
  if (!chosenActionId) {
    return null;
  }

  const directMatch = legalActions.find((action) => action.actionId === chosenActionId);
  if (directMatch) {
    return directMatch.actionId;
  }

  const normalizedCandidate = normalizeDelimitedTokens(chosenActionId);
  if (normalizedCandidate.length === 0) {
    return null;
  }

  const canonicalMatch = legalActions.find((action) => {
    const normalizedAction = normalizeDelimitedTokens(action.actionId);
    if (normalizedAction.length !== normalizedCandidate.length) {
      return false;
    }
    return normalizedAction.every((token, index) => token === normalizedCandidate[index]);
  });

  return canonicalMatch?.actionId ?? null;
}

export function buildAiTurnPayload(state: GameState, playerId: string): AiTurnPayload {
  const legalActions = getLegalActions(state, playerId);
  return serializeGameStateForAi(state, playerId, legalActions);
}

function chooseLocalDecision(payload: AiTurnPayload): AiDecisionResponse {
  const fallbackAction = pickBestAction(payload);
  if (!fallbackAction) {
    return {
      chosenActionId: null,
      reason: "Aucune action legale disponible pour ce tour.",
    };
  }

  const scored = scoreAction(payload, fallbackAction);

  return {
    chosenActionId: fallbackAction.actionId,
    reason: `Strategie locale: ${scored.reason}.`,
  };
}

export function chooseLocalAiTurn(state: GameState, playerId: string): AiTurnResolution {
  const payload = buildAiTurnPayload(state, playerId);
  const decision = chooseLocalDecision(payload);
  const action = resolveAiDecision(payload, decision);
  return { payload, decision, action };
}

function buildOpenAiSystemPrompt(): string {
  return [
    "You are the tactical controller for an AI opponent in a turn-based card battle.",
    "You must obey the game rules indirectly by choosing exactly one action from legalActions.",
    "Reason about visible information only: hidden enemy cards are unknown and must not be treated as known threats.",
    "Understand card identities: GOD is a swing card, DRAGON is strongest when it hits multiple targets, GUERRIER should snipe the most coherent visible target, MONSTRE trades well, CUTIE is low damage but high survival/support value.",
    "Use survival logic: if a valuable card risks dying next turn, protecting or repositioning it can be stronger than attacking.",
    "Use board logic: if a move or defense helps build or preserve a line of 5 allied living cards, value it highly. If the opponent is close to a line of 5, disrupt that plan.",
    "Turns now have two phases: first a main action, then an optional special action. If no visible special card improves your position, survival, or win chance, choose SKIP_SPECIAL.",
    "Prioritize kills, high-threat visible enemies, and coherent setup over random damage.",
    "Never invent a rule, target, card, or action.",
    "Return only compact JSON with this shape:",
    '{"chosenActionId":"<action-id-or-null>","reason":"short explanation"}',
    "If no action is legal, return chosenActionId as null.",
  ].join(" ");
}

function parseAiDecisionResponse(raw: string): AiDecisionResponse {
  const trimmed = raw.trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  const candidate = firstBrace >= 0 && lastBrace > firstBrace
    ? trimmed.slice(firstBrace, lastBrace + 1)
    : trimmed;

  const parsed = JSON.parse(candidate) as Partial<AiDecisionResponse>;
  const chosenActionId =
    parsed.chosenActionId === null || typeof parsed.chosenActionId === "string"
      ? parsed.chosenActionId
      : null;
  const reason =
    typeof parsed.reason === "string" && parsed.reason.trim().length > 0
      ? parsed.reason.trim()
      : "OpenAI decision response parsed without explanation.";

  return { chosenActionId, reason };
}

async function requestOpenAiDecision(payload: AiTurnPayload): Promise<AiDecisionResponse> {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is missing.");
  }

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: OPENAI_DECISION_MODEL,
      temperature: 0.1,
      messages: [
        {
          role: "system",
          content: buildOpenAiSystemPrompt(),
        },
        {
          role: "user",
          content: JSON.stringify(payload),
        },
      ],
    }),
  });

  const data = (await response.json()) as OpenAiChatCompletionsResponse;
  if (!response.ok) {
    throw new Error(data?.error?.message || "OpenAI decision request failed.");
  }

  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Empty OpenAI decision response.");
  }

  return parseAiDecisionResponse(content);
}

export async function chooseAiDecision(payload: AiTurnPayload): Promise<AiDecisionResponse> {
  try {
    const openAiDecision = await requestOpenAiDecision(payload);
    const resolvedActionId = resolveChosenActionId(payload.legalActions, openAiDecision.chosenActionId);
    const isKnownAction = openAiDecision.chosenActionId === null || resolvedActionId !== null;

    if (!isKnownAction) {
      throw new Error(`Unknown actionId returned by OpenAI: ${openAiDecision.chosenActionId}`);
    }

    return {
      ...openAiDecision,
      chosenActionId: resolvedActionId,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown AI provider error.";
    const fallback = chooseLocalDecision(payload);
    return {
      ...fallback,
      reason: `${fallback.reason} Fallback local active: ${message}`,
    };
  }
}

export function resolveAiDecision(
  payload: AiTurnPayload,
  decision: AiDecisionResponse
): LegalAction | null {
  const resolvedActionId = resolveChosenActionId(payload.legalActions, decision.chosenActionId);
  if (!resolvedActionId) {
    return null;
  }

  return payload.legalActions.find((action) => action.actionId === resolvedActionId) ?? null;
}

export interface AiTurnResolution {
  payload: AiTurnPayload;
  decision: AiDecisionResponse;
  action: LegalAction | null;
}

export async function chooseAiTurn(state: GameState, playerId: string): Promise<AiTurnResolution> {
  const payload = buildAiTurnPayload(state, playerId);
  const decision = await chooseAiDecision(payload);
  const action = resolveAiDecision(payload, decision);
  return { payload, decision, action };
}

export async function chooseAiAction(state: GameState, playerId: string): Promise<LegalAction | null> {
  const resolution = await chooseAiTurn(state, playerId);
  return resolution.action;
}

export function toPlayerActionPayload(action: LegalAction, gameId: string): PlayerActionPayload {
  return {
    gameId,
    cardId: action.cardId,
    type: action.type,
    targetIds: action.targetIds,
    specialCardId: action.specialCardId,
  };
}
