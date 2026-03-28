// server/socket/gameHandlers.ts
import { Server, Socket } from "socket.io";
import {
  initGame,
  addPlayer,
  processAction,
  nextTurn,
  filterGameStateForPlayer,
} from "../game/engine";
import { chooseAiTurn, chooseLocalAiTurn, toPlayerActionPayload } from "../game/aiController";
import { GameState, JoinGamePayload, LobbyRoomSummary } from "../../shared/types";
import { AssetSource, AssetType, ChampionOrigin, GameRoomStatus } from "../../app/generated/prisma";
import { prisma } from "../../lib/prisma";
import { applyChampionXp } from "../../lib/champion-progression";
import { computeRecoveryDurationSec } from "../../lib/champion-recovery";
import { getPendingUpgradeTier, getUpgradeLevelForTier } from "../../lib/champion-upgrade";
import { Prisma } from "../../app/generated/prisma";
import { buildScaledAiDeckForMatch, ensureUserHasAiChampions } from "../../lib/ai-profile";

const MIN_PLAYERS_TO_START = 2;
const MAX_PLAYERS = 10;
const DEFAULT_GAME_ID = "match_001";
const LOBBY_ROOMS_UPDATE_EVENT = "lobby_rooms_update";
const ROOM_TTL_HOURS = 24;
const AI_PLAYER_ID = "player_ai_chatgpt";
const AI_PLAYER_AVATAR = "/arbitre/ChatGPT Image 4 mars 2026 à 14_18_15.png";
const AI_PLAYER_NAME = "ChatGPT";
const AI_DECISION_TIMEOUT_MS = 45_000;

function clampMaxPlayers(value?: number): number {
  if (!value || Number.isNaN(value)) return MIN_PLAYERS_TO_START;
  return Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS_TO_START, Math.floor(value)));
}

function normalizeRoomCode(value?: string): string {
  return (value || "").trim().replace(/\s+/g, "_");
}

function inferUserIdFromPlayerId(playerId: string): string | null {
  if (!playerId || playerId.startsWith("player_")) return null;
  return playerId;
}

function getRoomStatusFromState(state: GameState): GameRoomStatus {
  if (state.winnerId) return GameRoomStatus.CLOSED;
  if (state.phase === "action") return GameRoomStatus.IN_PROGRESS;
  return GameRoomStatus.WAITING;
}

function getHumanPlayersCount(state: GameState): number {
  return state.players.filter((player) => player.controller !== "AI").length;
}

function getOccupiedSlotsCount(state: GameState): number {
  return state.players.length;
}

function shouldIncludeAi(payload: Pick<JoinGamePayload, "includeAi" | "matchType">): boolean {
  return Boolean(payload.includeAi) || payload.matchType === "VS_AI";
}

async function ensureAiOpponent(
  state: GameState,
  aiOwnerUserId: string | null,
  humanDeck?: JoinGamePayload["selectedChampions"]
): Promise<GameState> {
  if (state.players.some((player) => player.playerId === AI_PLAYER_ID)) {
    return state;
  }

  let aiDeck = undefined;
  if (aiOwnerUserId) {
    try {
      const { champions } = await ensureUserHasAiChampions(prisma, aiOwnerUserId);
      aiDeck = buildScaledAiDeckForMatch(champions, humanDeck ?? []);
    } catch (error) {
      console.error("[AI_PROFILE] Failed to prepare persisted AI deck, falling back to random AI deck.", error);
    }
  }

  return addPlayer(state, AI_PLAYER_ID, aiDeck, {
    controller: "AI",
    displayName: AI_PLAYER_NAME,
    avatar: AI_PLAYER_AVATAR,
  });
}

// Stockage en mémoire des parties actives et mapping socket -> playerId
const localGames = new Map<string, GameState>();
const socketToPlayerId = new Map<string, string>();
const socketToGameId = new Map<string, string>();
const lastProcessedXpActionByGame = new Map<string, number>();
const lastProcessedKillRewardsActionByGame = new Map<string, number>();
const rewardedWinnerByGame = new Set<string>();

type AssetGrant = {
  userId: string;
  source: AssetSource;
  matchId?: string;
  rewards: Partial<Record<AssetType, number>>;
};

type RewardWallet = {
  GOLD: number;
  ESSENCE: number;
  DIAMOND: number;
};

const KILL_GOLD_BY_RARITY: Record<string, number> = {
  VERY_COMMON: 3,
  COMMON: 4,
  UNCOMMON: 6,
  RARE: 9,
  ULTRA_RARE: 14,
};

function isMissingColumnError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2022") {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return message.toLowerCase().includes("does not exist");
}

function normalizeRewards(input: Partial<Record<AssetType, number>>): Partial<Record<AssetType, number>> {
  const output: Partial<Record<AssetType, number>> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!value || !Number.isFinite(value)) continue;
    const safeValue = Math.max(0, Math.floor(value));
    if (safeValue <= 0) continue;
    output[key as AssetType] = safeValue;
  }
  return output;
}

function getEmptyRewardWallet(): RewardWallet {
  return { GOLD: 0, ESSENCE: 0, DIAMOND: 0 };
}

function applyGrantToMatchRewardSummary(state: GameState, grant: AssetGrant) {
  const normalized = normalizeRewards(grant.rewards);
  if (Object.keys(normalized).length === 0) return;
  if (!state.matchRewardsByPlayer) {
    state.matchRewardsByPlayer = {};
  }
  const current = state.matchRewardsByPlayer[grant.userId] ?? getEmptyRewardWallet();
  state.matchRewardsByPlayer[grant.userId] = {
    GOLD: current.GOLD + (normalized.GOLD ?? 0),
    ESSENCE: current.ESSENCE + (normalized.ESSENCE ?? 0),
    DIAMOND: current.DIAMOND + (normalized.DIAMOND ?? 0),
  };
}

async function persistAssetGrants(grants: AssetGrant[]): Promise<AssetGrant[]> {
  const sanitized = grants
    .map((grant) => ({
      ...grant,
      rewards: normalizeRewards(grant.rewards),
    }))
    .filter((grant) => grant.userId && Object.keys(grant.rewards).length > 0);

  if (!sanitized.length) return [];

  await prisma.$transaction(async (tx) => {
    for (const grant of sanitized) {
      const entries = Object.entries(grant.rewards) as Array<[AssetType, number]>;
      for (const [type, amount] of entries) {
        await tx.userAsset.upsert({
          where: {
            userId_type: {
              userId: grant.userId,
              type,
            },
          },
          create: {
            userId: grant.userId,
            type,
            amount,
          },
          update: {
            amount: { increment: amount },
          },
        });

        await tx.assetLedger.create({
          data: {
            userId: grant.userId,
            type,
            delta: amount,
            source: grant.source,
            matchId: grant.matchId,
          },
        });
      }
    }
  });
  return sanitized;
}

function buildKillRewardGrantFromAction(state: GameState): AssetGrant | null {
  const action = state.lastAction;
  if (!action || action.type !== "ATTACK") return null;

  const attacker = state.arena.find((card) => card.id === action.attackerId);
  if (!attacker) return null;

  const userId = inferUserIdFromPlayerId(attacker.ownerId);
  if (!userId) return null;

  const killedTargets = action.targetIds
    .map((targetId) => state.arena.find((card) => card.id === targetId))
    .filter((card): card is NonNullable<typeof card> => Boolean(card))
    .filter((card) => card.status === "tombstone");

  if (!killedTargets.length) return null;

  let gold = 0;
  for (const target of killedTargets) {
    const rarityGold = KILL_GOLD_BY_RARITY[target.rarity] ?? 3;
    const levelBonus = Math.max(0, Math.floor((target.level ?? 0) * 0.5));
    gold += rarityGold + levelBonus;
  }
  if (killedTargets.length >= 2) {
    gold += (killedTargets.length - 1) * 3;
  }
  if (killedTargets.length >= 3) {
    gold += 20;
  }

  return {
    userId,
    source: AssetSource.KILL,
    matchId: state.gameId,
    rewards: {
      [AssetType.GOLD]: gold,
    },
  };
}

function buildWinnerRewardGrant(state: GameState): AssetGrant | null {
  if (!state.winnerId || state.winnerId === "DRAW") return null;
  const winnerUserId = inferUserIdFromPlayerId(state.winnerId);
  if (!winnerUserId) return null;

  const turnBonus = Math.max(0, Math.floor((state.turnCount ?? 0) / 8));
  const playerCountBonus = state.maxPlayers >= 4 ? 40 : 0;
  return {
    userId: winnerUserId,
    source: AssetSource.MATCH_WIN,
    matchId: state.gameId,
    rewards: {
      [AssetType.GOLD]: 220 + (turnBonus * 4) + playerCountBonus,
    },
  };
}

async function fetchOpenLobbyRoomsFromDb(): Promise<LobbyRoomSummary[]> {
  const cutoff = new Date(Date.now() - ROOM_TTL_HOURS * 60 * 60 * 1000);

  const rooms = await prisma.gameRoom.findMany({
    where: {
      status: GameRoomStatus.WAITING,
      OR: [{ createdAt: { gte: cutoff } }, { currentPlayers: { gt: 0 } }],
    },
    orderBy: [{ currentPlayers: "desc" }, { createdAt: "asc" }],
    select: {
      code: true,
      maxPlayers: true,
      currentPlayers: true,
      includeAi: true,
      status: true,
      createdAt: true,
    },
    take: 100,
  });

  return rooms
    .filter((room) => room.currentPlayers < room.maxPlayers)
    .map((room) => ({
      gameId: room.code,
      maxPlayers: room.maxPlayers,
      currentPlayers: room.currentPlayers,
      includeAi: room.includeAi,
      phase: room.status === GameRoomStatus.WAITING ? "waiting" : "action",
      createdAt: room.createdAt.getTime(),
    }));
}

async function emitLobbyRooms(io: Server, socket?: Socket) {
  try {
    const dbRooms = await fetchOpenLobbyRoomsFromDb();
    const localWaitingRooms: LobbyRoomSummary[] = Array.from(localGames.values())
      .filter((state) => state.phase === "waiting" && !state.winnerId)
      .map((state) => ({
        gameId: state.gameId,
        maxPlayers: state.maxPlayers,
        currentPlayers: getHumanPlayersCount(state),
        includeAi: state.matchType === "VS_AI",
        phase: state.phase,
        createdAt: Date.now(),
      }));

    const roomsById = new Map<string, LobbyRoomSummary>();
    for (const room of dbRooms) {
      roomsById.set(room.gameId, room);
    }
    for (const room of localWaitingRooms) {
      roomsById.set(room.gameId, room);
    }
    const rooms = Array.from(roomsById.values())
      .filter((room) => (room.currentPlayers + (room.includeAi ? 1 : 0)) < room.maxPlayers)
      .sort((left, right) => right.currentPlayers - left.currentPlayers || left.createdAt - right.createdAt);

    if (socket) {
      socket.emit(LOBBY_ROOMS_UPDATE_EVENT, rooms);
    } else {
      io.emit(LOBBY_ROOMS_UPDATE_EVENT, rooms);
    }
  } catch (error) {
    console.error("[LOBBY] Failed to emit rooms:", error);
  }
}

async function ensureRoomRecord(
  gameId: string,
  maxPlayers: number,
  createdById?: string | null,
  options?: { includeAi?: boolean; aiOwnerUserId?: string | null }
) {
  const existing = await prisma.gameRoom.findUnique({
    where: { code: gameId },
    select: {
      id: true,
      code: true,
      maxPlayers: true,
      status: true,
      includeAi: true,
      aiOwnerUserId: true,
      createdById: true,
    },
  });
  if (existing) return existing;

  return prisma.gameRoom.create({
    data: {
      code: gameId,
      maxPlayers,
      currentPlayers: 0,
      status: GameRoomStatus.WAITING,
      createdById: createdById ?? null,
      includeAi: Boolean(options?.includeAi),
      aiOwnerUserId: options?.includeAi ? (options?.aiOwnerUserId ?? createdById ?? null) : null,
    },
    select: {
      id: true,
      code: true,
      maxPlayers: true,
      status: true,
      includeAi: true,
      aiOwnerUserId: true,
      createdById: true,
    },
  });
}

async function syncRoomStateToDb(state: GameState) {
  const status = getRoomStatusFromState(state);
  await prisma.gameRoom.update({
    where: { code: state.gameId },
    data: {
      status,
      maxPlayers: state.maxPlayers,
      currentPlayers: getHumanPlayersCount(state),
      startedAt: status === GameRoomStatus.IN_PROGRESS ? new Date() : null,
      closedAt: status === GameRoomStatus.CLOSED ? new Date() : null,
    },
  });
}

async function markParticipantConnected(gameId: string, playerId: string) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: gameId },
    select: { id: true },
  });
  if (!room) return;

  await prisma.gameRoomParticipant.upsert({
    where: {
      roomId_playerId: {
        roomId: room.id,
        playerId,
      },
    },
    create: {
      roomId: room.id,
      playerId,
      userId: inferUserIdFromPlayerId(playerId),
      isConnected: true,
      leftAt: null,
    },
    update: {
      isConnected: true,
      leftAt: null,
      userId: inferUserIdFromPlayerId(playerId),
    },
  });
}

async function markParticipantDisconnected(gameId: string, playerId: string) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: gameId },
    select: { id: true },
  });
  if (!room) return;

  await prisma.gameRoomParticipant.updateMany({
    where: {
      roomId: room.id,
      playerId,
      isConnected: true,
    },
    data: {
      isConnected: false,
      leftAt: new Date(),
    },
  });
}

const broadcastGameState = (io: Server, gameId: string, state: GameState) => {
  const room = io.sockets.adapter.rooms.get(gameId);
  if (!room) return;

  for (const socketId of room) {
    const socket = io.sockets.sockets.get(socketId);
    const playerId = socketToPlayerId.get(socketId);
    if (socket && playerId) {
      const filteredState = filterGameStateForPlayer(state, playerId);
      socket.emit("game_state_update", filteredState);
    }
  }
};

async function persistChampionXpFromLastAction(state: GameState): Promise<
  { championId: string; attackerCardId: string; newLevel: number }[]
> {
  const xpEvents = state.lastAction?.xpEvents ?? [];
  if (!xpEvents.length) return [];

  const aggregated = new Map<string, { xp: number; kills: number }>();
  for (const event of xpEvents) {
    if (!event?.championId || event.xpGained <= 0) continue;
    const previous = aggregated.get(event.championId) ?? { xp: 0, kills: 0 };
    aggregated.set(event.championId, {
      xp: previous.xp + Math.max(0, Math.floor(event.xpGained)),
      kills: previous.kills + 1,
    });
  }
  if (aggregated.size === 0) return [];
  console.log(
    `[XP] ${state.gameId} action=${state.lastAction?.timestamp} champions=${aggregated.size} events=${xpEvents.length}`
  );

  const championIds = Array.from(aggregated.keys());
  const attackerCardByChampion = new Map<string, string>();
  for (const event of xpEvents) {
    if (!event?.championId || !event?.attackerCardId) continue;
    if (!attackerCardByChampion.has(event.championId)) {
      attackerCardByChampion.set(event.championId, event.attackerCardId);
    }
  }
  let champions: Array<{
    id: string;
    level: number;
    xp: number;
    totalXp: number;
    origin?: ChampionOrigin;
    templateId?: string | null;
    kills?: number;
    appearanceUnlocked?: boolean;
    appearancePromptUnlockedAt?: Date | null;
    resolvedUpgradeTier?: number;
    pendingUpgradeTier?: number | null;
    pendingUpgradeLevel?: number | null;
    isPlayable?: boolean;
  }> = [];
  let supportsExtendedProgressionColumns = true;

  try {
    champions = await prisma.champion.findMany({
      where: { id: { in: championIds } },
      select: {
        id: true,
        level: true,
        xp: true,
        totalXp: true,
        origin: true,
        templateId: true,
        kills: true,
        appearanceUnlocked: true,
        appearancePromptUnlockedAt: true,
        resolvedUpgradeTier: true,
        pendingUpgradeTier: true,
        pendingUpgradeLevel: true,
        isPlayable: true,
      },
    });
  } catch (error) {
    if (!isMissingColumnError(error)) throw error;
    supportsExtendedProgressionColumns = false;
    champions = await prisma.champion.findMany({
      where: { id: { in: championIds } },
      select: {
        id: true,
        level: true,
        xp: true,
        totalXp: true,
      },
    });
    console.warn(
      "[XP] Missing DB progression columns (P2022). Falling back to legacy XP persistence."
    );
  }

  const levelUps: { championId: string; attackerCardId: string; newLevel: number }[] = [];
  await prisma.$transaction(async (tx) => {
    for (const champion of champions) {
      const gains = aggregated.get(champion.id);
      if (!gains) continue;

      const progression = applyChampionXp(
        champion.level,
        champion.xp,
        champion.totalXp,
        gains.xp
      );
      const didLevelUp = progression.level > champion.level;

      const shouldSetUnlockDate =
        !champion.appearanceUnlocked &&
        progression.appearanceUnlocked &&
        !champion.appearancePromptUnlockedAt;
      const shouldDetachFromTemplate =
        champion.origin === ChampionOrigin.TEMPLATE && progression.level >= 2;
      const nextPendingUpgradeTier = getPendingUpgradeTier({
        level: progression.level,
        resolvedUpgradeTier: champion.resolvedUpgradeTier ?? 0,
        pendingUpgradeTier: champion.pendingUpgradeTier ?? null,
      });
      const fullUpdateData = {
        level: progression.level,
        xp: progression.xp,
        totalXp: progression.totalXp,
        xpToNextLevel: progression.xpToNextLevel,
        kills: (champion.kills ?? 0) + gains.kills,
        appearanceUnlocked: progression.appearanceUnlocked,
        ...(shouldDetachFromTemplate
          ? { origin: ChampionOrigin.PERSONAL, templateId: null }
          : {}),
        ...(shouldSetUnlockDate
          ? { appearancePromptUnlockedAt: new Date() }
          : {}),
        pendingUpgradeTier: nextPendingUpgradeTier,
        pendingUpgradeLevel:
          nextPendingUpgradeTier && nextPendingUpgradeTier !== (champion.pendingUpgradeTier ?? null)
            ? getUpgradeLevelForTier(nextPendingUpgradeTier)
            : champion.pendingUpgradeLevel ?? null,
        isPlayable: nextPendingUpgradeTier ? false : true,
      };
      const legacyUpdateData = {
        level: progression.level,
        xp: progression.xp,
        totalXp: progression.totalXp,
      };

      try {
        await tx.champion.update({
          where: { id: champion.id },
          data: supportsExtendedProgressionColumns ? fullUpdateData : legacyUpdateData,
        });
      } catch (error) {
        if (!isMissingColumnError(error)) throw error;
        await tx.champion.update({
          where: { id: champion.id },
          data: legacyUpdateData,
        });
        supportsExtendedProgressionColumns = false;
      }
      console.log(
        `[XP] champion=${champion.id} +xp=${gains.xp} +kills=${gains.kills} => lvl=${progression.level} xp=${progression.xp}/${progression.xpToNextLevel}`
      );

      if (didLevelUp) {
        const attackerCardId = attackerCardByChampion.get(champion.id);
        if (attackerCardId) {
          levelUps.push({
            championId: champion.id,
            attackerCardId,
            newLevel: progression.level,
          });
        }
      }
    }
  });

  return levelUps;
}

async function applyRecoveryForDefeatedChampions(state: GameState) {
  if (!state.winnerId) return;

  const knockedChampionCards = state.arena.filter(
    (card) => card.status === "tombstone" && card.championId
  );
  if (!knockedChampionCards.length) return;

  const now = new Date();
  const updates = new Map<
    string,
    { recoveryEndsAt: Date; recoveryDurationSec: number }
  >();

  for (const card of knockedChampionCards) {
    const championId = card.championId as string;
    const durationSec = computeRecoveryDurationSec({
      level: card.level ?? 0,
      attack: card.base?.attack,
      maxLife: card.base?.maxLife,
      rarity: card.rarity,
    });
    const recoveryEndsAt = new Date(now.getTime() + durationSec * 1000);
    const existing = updates.get(championId);
    if (!existing || existing.recoveryEndsAt < recoveryEndsAt) {
      updates.set(championId, {
        recoveryEndsAt,
        recoveryDurationSec: durationSec,
      });
    }
  }

  if (!updates.size) return;

  await prisma.$transaction(
    Array.from(updates.entries()).map(([championId, data]) =>
      prisma.champion.updateMany({
        where: { id: championId },
        data: {
          isRecovering: true,
          recoveryStartedAt: now,
          recoveryEndsAt: data.recoveryEndsAt,
          recoveryDurationSec: data.recoveryDurationSec,
          lastKnockedAt: now,
        },
      })
    )
  );
}

async function finalizeStateAfterAction(
  io: Server,
  gameId: string,
  state: GameState
): Promise<GameState> {
  localGames.set(gameId, state);

  const lastAction = state.lastAction;
  const actionTs = lastAction?.timestamp ?? 0;
  const alreadyProcessedTs = lastProcessedXpActionByGame.get(gameId) ?? 0;
  const hasXpEvents = (lastAction?.xpEvents?.length ?? 0) > 0;
  const shouldPersistXp =
    lastAction?.type === "ATTACK" && hasXpEvents && actionTs > alreadyProcessedTs;
  const alreadyProcessedRewardsTs = lastProcessedKillRewardsActionByGame.get(gameId) ?? 0;
  const shouldDispatchKillRewards =
    lastAction?.type === "ATTACK" && actionTs > alreadyProcessedRewardsTs;

  if (shouldPersistXp) {
    const levelUps = await persistChampionXpFromLastAction(state);
    lastProcessedXpActionByGame.set(gameId, actionTs);
    if (levelUps.length > 0 && state.lastAction) {
      state.lastAction.levelUps = levelUps;
    }
  }

  if (shouldDispatchKillRewards) {
    const killGrant = buildKillRewardGrantFromAction(state);
    if (killGrant) {
      const persisted = await persistAssetGrants([killGrant]);
      persisted.forEach((grant) => applyGrantToMatchRewardSummary(state, grant));
      console.log(
        `[REWARD] kill user=${killGrant.userId} rewards=${JSON.stringify(killGrant.rewards)}`
      );
    }
    lastProcessedKillRewardsActionByGame.set(gameId, actionTs);
  }

  if (state.winnerId) {
    if (!rewardedWinnerByGame.has(gameId)) {
      const winnerGrant = buildWinnerRewardGrant(state);
      if (winnerGrant) {
        const persisted = await persistAssetGrants([winnerGrant]);
        persisted.forEach((grant) => applyGrantToMatchRewardSummary(state, grant));
        console.log(
          `[REWARD] win user=${winnerGrant.userId} rewards=${JSON.stringify(winnerGrant.rewards)}`
        );
      }
      rewardedWinnerByGame.add(gameId);
    }
    await applyRecoveryForDefeatedChampions(state);
  }

  startOrResetTimer(io, gameId);
  broadcastGameState(io, gameId, state);
  await syncRoomStateToDb(state);
  if (state.winnerId) {
    await emitLobbyRooms(io);
  }

  return state;
}

async function syncAndBroadcastState(
  io: Server,
  gameId: string,
  state: GameState
): Promise<void> {
  localGames.set(gameId, state);
  startOrResetTimer(io, gameId);
  broadcastGameState(io, gameId, state);
  await syncRoomStateToDb(state);
  if (state.winnerId) {
    await emitLobbyRooms(io);
  }
}

function setAiState(
  state: GameState,
  playerId: string,
  status: "idle" | "thinking",
  message?: string
): void {
  state.aiState = {
    playerId,
    status,
    message,
    updatedAt: Date.now(),
  };
}

async function chooseAiTurnWithTimeout(state: GameState, playerId: string) {
  let timeoutHandle: NodeJS.Timeout | null = null;

  try {
    return await Promise.race([
      chooseAiTurn(state, playerId),
      new Promise<Awaited<ReturnType<typeof chooseAiTurn>>>((resolve) => {
        timeoutHandle = setTimeout(() => {
          const fallback = chooseLocalAiTurn(state, playerId);
          resolve({
            ...fallback,
            decision: {
              ...fallback.decision,
              reason: `${fallback.decision.reason} Timeout safeguard: OpenAI exceeded ${AI_DECISION_TIMEOUT_MS}ms.`,
            },
          });
        }, AI_DECISION_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  }
}

async function runAiTurns(io: Server, gameId: string): Promise<void> {
  const maxConsecutiveAiTurns = 20;

  for (let step = 0; step < maxConsecutiveAiTurns; step++) {
    const state = localGames.get(gameId);
    if (!state || state.phase !== "action" || state.winnerId) {
      return;
    }

    const activePlayer = state.players[state.turnIndex];
    if (!activePlayer || activePlayer.controller !== "AI") {
      return;
    }

    setAiState(state, activePlayer.playerId, "thinking", "Analyse tactique en cours...");
    await syncAndBroadcastState(io, gameId, state);

    const resolution = await chooseAiTurnWithTimeout(state, activePlayer.playerId);
    const chosenAction = resolution.action;
    setAiState(state, activePlayer.playerId, "idle", resolution.decision.reason);
    await syncAndBroadcastState(io, gameId, state);

    if (!chosenAction) {
      console.warn(`[AI] No legal action found for ${activePlayer.playerId} in ${gameId}. Skipping turn.`);
      state.lastAction = undefined;
      nextTurn(state);
      await syncAndBroadcastState(io, gameId, state);
      continue;
    }

    console.log(
      `[AI] ${activePlayer.playerId} -> ${chosenAction.type} (${chosenAction.actionId}) in ${gameId}`
    );

    const nextState = processAction(state, toPlayerActionPayload(chosenAction, gameId));
    await finalizeStateAfterAction(io, gameId, nextState);
  }

  console.warn(`[AI] Stopped after ${maxConsecutiveAiTurns} consecutive AI turns in ${gameId}.`);
}

// Gestion des timers par partie
const gameTimers = new Map<string, NodeJS.Timeout>();

function stopGameTimer(gameId: string) {
  const timer = gameTimers.get(gameId);
  if (timer) {
    clearInterval(timer);
    gameTimers.delete(gameId);
  }
}

function startOrResetTimer(io: Server, gameId: string) {
  stopGameTimer(gameId);

  const timer = setInterval(async () => {
    const state = localGames.get(gameId);
    if (!state || state.phase !== "action" || state.winnerId) {
      stopGameTimer(gameId);
      return;
    }

    const activePlayer = state.players[state.turnIndex];
    if (activePlayer?.controller === "AI") {
      if (state.timeline !== 25) {
        state.timeline = 25;
        broadcastGameState(io, gameId, state);
      }
      return;
    }

    state.timeline -= 1;

    if (state.timeline <= 0) {
      console.log(`[TIMEOUT] Tour automatique pour ${gameId}`);
      state.lastAction = undefined;
      nextTurn(state);
      try {
        await syncAndBroadcastState(io, gameId, state);
        await runAiTurns(io, gameId);
      } catch (error) {
        console.error("[ROOM_SYNC] Timer sync failed:", error);
      }
    } else {
      broadcastGameState(io, gameId, state);
    }
  }, 1000);

  gameTimers.set(gameId, timer);
}

export function registerGameHandlers(io: Server, socket: Socket) {
  void emitLobbyRooms(io, socket);

  socket.on(
    "create_lobby_room",
    async (
      payload: { gameId?: string; maxPlayers?: number; createdById?: string },
      ack?: (response: { ok: boolean; gameId?: string; error?: string }) => void
    ) => {
      try {
        const activeGameId = normalizeRoomCode(payload?.gameId);
        if (!activeGameId) {
          if (typeof ack === "function") ack({ ok: false, error: "Missing gameId." });
          return;
        }

        const requestedMaxPlayers = clampMaxPlayers(payload?.maxPlayers);
        const room = await ensureRoomRecord(activeGameId, requestedMaxPlayers, payload?.createdById ?? null, {
          includeAi: false,
          aiOwnerUserId: null,
        });
        if (room.status === GameRoomStatus.IN_PROGRESS) {
          if (typeof ack === "function") ack({ ok: false, error: "Room already in progress." });
          return;
        }

        if (typeof ack === "function") ack({ ok: true, gameId: activeGameId });
        await emitLobbyRooms(io);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to create room.";
        if (typeof ack === "function") ack({ ok: false, error: message });
      }
    }
  );

  socket.on("join_game", async ({ gameId, playerId, maxPlayers, matchType, includeAi, selectedChampions }: JoinGamePayload) => {
    try {
      const activeGameId = normalizeRoomCode(gameId) || DEFAULT_GAME_ID;
      const requestedMaxPlayers = clampMaxPlayers(maxPlayers);
      const wantsAi = shouldIncludeAi({ includeAi, matchType });
      const creatorUserId = inferUserIdFromPlayerId(playerId);

      let state = localGames.get(activeGameId);
      const roomRecord = await ensureRoomRecord(activeGameId, requestedMaxPlayers, creatorUserId, {
        includeAi: wantsAi,
        aiOwnerUserId: wantsAi ? creatorUserId : null,
      });
      const roomIncludesAi = roomRecord.includeAi;
      const roomAiOwnerUserId = roomRecord.aiOwnerUserId ?? roomRecord.createdById ?? null;
      const requestedMatchType = roomIncludesAi ? "VS_AI" : "PVP";

      if (!state) {
        if (roomRecord.status === GameRoomStatus.IN_PROGRESS) {
          socket.emit("join_error", { message: "Room is already in progress." });
          return;
        }
        state = initGame(activeGameId, [], roomRecord.maxPlayers, requestedMatchType);
        state = addPlayer(state, playerId, selectedChampions);
        if (state.matchType === "VS_AI") {
          state = await ensureAiOpponent(state, roomAiOwnerUserId, selectedChampions);
        }
      } else {
        if (requestedMatchType === "VS_AI" && state.matchType !== "VS_AI") {
          socket.emit("join_error", { message: "This room is not configured for VS_AI." });
          return;
        }
        const isAlreadyInGame = state.players.some((player) => player.playerId === playerId);
        if (!isAlreadyInGame && getOccupiedSlotsCount(state) >= state.maxPlayers) {
          socket.emit("join_error", { message: `Room is full (${state.maxPlayers}/${state.maxPlayers}).` });
          return;
        }
        state = addPlayer(state, playerId, selectedChampions);
        if (state.matchType === "VS_AI") {
          state = await ensureAiOpponent(state, roomAiOwnerUserId, selectedChampions);
        }
      }

      socket.join(activeGameId);
      socketToPlayerId.set(socket.id, playerId);
      socketToGameId.set(socket.id, activeGameId);

      if (getOccupiedSlotsCount(state) >= state.maxPlayers && state.phase === "waiting") {
        console.log(
          `[START] Partie ${activeGameId} complète (${getOccupiedSlotsCount(state)}/${state.maxPlayers}). Transition vers 'action'.`
        );
        state.phase = "action";
      }

      localGames.set(activeGameId, state);

      await markParticipantConnected(activeGameId, playerId);
      await syncRoomStateToDb(state);

      socket.emit("game_state_update", filterGameStateForPlayer(state, playerId));
      broadcastGameState(io, activeGameId, state);
      startOrResetTimer(io, activeGameId);
      await runAiTurns(io, activeGameId);
      await emitLobbyRooms(io);
    } catch (error) {
      console.error("Erreur lors du join_game:", error);
      socket.emit("join_error", { message: "Unable to join the room right now." });
    }
  });

  socket.on("reset_game", async (gameId: string, ack: () => void) => {
    try {
      if (localGames.has(gameId)) {
        console.log(`[RESET] Suppression de la partie terminée: ${gameId}`);
        localGames.delete(gameId);
        stopGameTimer(gameId);
        lastProcessedXpActionByGame.delete(gameId);
        lastProcessedKillRewardsActionByGame.delete(gameId);
        rewardedWinnerByGame.delete(gameId);
      }

      await prisma.gameRoom.updateMany({
        where: { code: gameId },
        data: {
          status: GameRoomStatus.CLOSED,
          currentPlayers: 0,
          closedAt: new Date(),
        },
      });

      await prisma.gameRoomParticipant.updateMany({
        where: {
          room: { code: gameId },
          isConnected: true,
        },
        data: {
          isConnected: false,
          leftAt: new Date(),
        },
      });

      await emitLobbyRooms(io);
    } catch (error) {
      console.error("Erreur lors du reset_game:", error);
    } finally {
      if (typeof ack === "function") ack();
    }
  });

  socket.on("player_action", async (data: any) => {
    const { gameId } = data;
    const state = localGames.get(gameId);

    if (!state) {
      console.error(`Action reçue pour une partie inexistante: ${gameId}`);
      return;
    }

    if (state.phase === "waiting") {
      console.warn("Tentative d'action alors que la partie est en attente.");
      return;
    }

    const playerId = socketToPlayerId.get(socket.id);
    if (!playerId) {
      console.error(`Action reçue d'un socket non identifié: ${socket.id}`);
      return;
    }

    const currentPlayerId = state.players[state.turnIndex].playerId;
    if (playerId !== currentPlayerId) {
      console.warn(
        `Tentative d'action hors tour par ${playerId} (socket: ${socket.id}). Tour de: ${currentPlayerId}`
      );
      return;
    }

    try {
      const newState = processAction(state, data);
      await finalizeStateAfterAction(io, gameId, newState);
      await runAiTurns(io, gameId);
    } catch (error) {
      console.error("Erreur lors du traitement de l'action:", error);
    }
  });

  socket.on("disconnect", async () => {
    const playerId = socketToPlayerId.get(socket.id);
    const gameId = socketToGameId.get(socket.id);

    try {
      if (playerId && gameId) {
        await markParticipantDisconnected(gameId, playerId);

        const state = localGames.get(gameId);
        if (state && state.phase === "waiting") {
          state.players = state.players.filter((player) => player.playerId !== playerId);
          state.arena = state.arena.filter((card) => card.ownerId !== playerId);

          if (state.matchType === "VS_AI") {
            const hasHumanPlayers = state.players.some((player) => player.controller !== "AI");
            if (!hasHumanPlayers) {
              state.players = state.players.filter((player) => player.controller !== "AI");
              state.arena = state.arena.filter((card) => card.ownerId !== AI_PLAYER_ID);
            }
          }

          if (state.players.length === 0) {
            localGames.delete(gameId);
            stopGameTimer(gameId);
            lastProcessedXpActionByGame.delete(gameId);
            lastProcessedKillRewardsActionByGame.delete(gameId);
            rewardedWinnerByGame.delete(gameId);
            await prisma.gameRoom.updateMany({
              where: { code: gameId },
              data: {
                status: GameRoomStatus.CLOSED,
                currentPlayers: 0,
                closedAt: new Date(),
              },
            });
          } else {
            localGames.set(gameId, state);
            await syncRoomStateToDb(state);
            broadcastGameState(io, gameId, state);
          }
        }
      }
    } catch (error) {
      console.error("Erreur lors du disconnect:", error);
    } finally {
      socketToPlayerId.delete(socket.id);
      socketToGameId.delete(socket.id);
      await emitLobbyRooms(io);
    }
  });
}
