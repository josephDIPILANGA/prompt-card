"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSocket } from '@/hooks/useSocket';
import { GameState, CardInstance, CardType, JoinGamePayload, MatchType, PlayerDeckCard, SpecialCard } from "@/shared/types";
import { Shield, Star, Sword, MoveRight, UserRound, MessageSquareText, X } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useRouter, useSearchParams } from 'next/navigation';
import { cn } from "@/lib/utils";
import AttackSpeedLines from "@/app/component/AttackSpeedLines";
import type { AttackBackgroundEffectConfig } from "@/app/component/AttackSpeedLines";

type DamagePopup = {
  id: string;
  cardId: string;
  value: number;
  isCritical?: boolean;
};

type HealPopup = {
  id: string;
  cardId: string;
  value: number;
};

type XpPopup = {
  id: string;
  cardId: string;
  value: number;
};

type LevelUpPopup = {
  id: string;
  cardId: string;
  newLevel: number;
};

const DEFAULT_SPECIAL_BACKGROUND_EFFECT: AttackBackgroundEffectConfig = {
  style: "radial_impact_lines",
  totalDuration: 980,
  enterMs: 110,
  peakMs: 360,
  exitMs: 420,
  opacity: 0.66,
  intensity: 0.96,
  density: 26,
  thickness: 1.65,
  blur: 1.4,
  drift: { x: 0, y: 0 },
  supportEffects: [
    { type: "flash", intensity: 0.2, enterMs: 40, peakMs: 100, exitMs: 130 },
    { type: "vignette", intensity: 0.16, enterMs: 90, peakMs: 260, exitMs: 320 },
  ],
};

function getSpecialCinematicTheme(specialCard: SpecialCard | null) {
  switch (specialCard?.name) {
    case "Phoenix":
      return {
        accentText: "text-orange-200",
        accentBorder: "border-orange-300/35",
        accentBg: "bg-orange-500/10",
        titleGradient: "from-orange-300 via-amber-300 to-red-500",
        glow: "bg-orange-400/18",
        label: "Rebirth Protocol",
      };
    case "Immunité":
      return {
        accentText: "text-cyan-200",
        accentBorder: "border-cyan-300/35",
        accentBg: "bg-cyan-500/10",
        titleGradient: "from-cyan-200 via-sky-300 to-blue-500",
        glow: "bg-cyan-400/18",
        label: "Shield Matrix",
      };
    case "Potion":
    case "Potion Plus":
      return {
        accentText: "text-emerald-200",
        accentBorder: "border-emerald-300/35",
        accentBg: "bg-emerald-500/10",
        titleGradient: "from-emerald-200 via-lime-300 to-green-500",
        glow: "bg-emerald-400/18",
        label: "Recovery Pulse",
      };
    case "Changement de place":
      return {
        accentText: "text-fuchsia-200",
        accentBorder: "border-fuchsia-300/35",
        accentBg: "bg-fuchsia-500/10",
        titleGradient: "from-fuchsia-200 via-violet-300 to-purple-500",
        glow: "bg-fuchsia-400/18",
        label: "Swap Vector",
      };
    case "Mélange (Chaos)":
      return {
        accentText: "text-rose-200",
        accentBorder: "border-rose-300/35",
        accentBg: "bg-rose-500/10",
        titleGradient: "from-rose-200 via-pink-300 to-fuchsia-500",
        glow: "bg-rose-400/18",
        label: "Chaos Field",
      };
    default:
      return {
        accentText: "text-cyan-200",
        accentBorder: "border-cyan-300/35",
        accentBg: "bg-cyan-500/10",
        titleGradient: "from-cyan-300 via-cyan-400 to-blue-600",
        glow: "bg-cyan-400/18",
        label: "Special Card",
      };
  }
}

function getReactionMessages(state: GameState, action: NonNullable<GameState["lastAction"]>): string[] {
  const messages: string[] = [];

  for (const event of action.damageEvents ?? []) {
    const source = state.arena.find((card) => card.id === event.sourceCardId);
    const target = state.arena.find((card) => card.id === event.targetCardId);
    messages.push(
      `${source?.type ?? "MONSTRE"} CONTRE-ATTAQUE${target ? ` ${target.type}` : ""} · -${event.amount} HP`
    );
  }

  for (const event of action.healEvents ?? []) {
    const source = state.arena.find((card) => card.id === event.sourceCardId);
    const target = state.arena.find((card) => card.id === event.targetCardId);
    messages.push(
      `${source?.type ?? "CUTIE"} SOIGNE${target ? ` ${target.type}` : ""} · +${event.amount} HP`
    );
  }

  return messages;
}

type MatchChatSpeaker = "me" | "ai" | "opponent" | "system";
type MatchChatKind = "turn" | "action" | "reason" | "reaction" | "system" | "thinking";

type MatchChatMessage = {
  id: string;
  speaker: MatchChatSpeaker;
  kind: MatchChatKind;
  label: string;
  text: string;
  timestamp: number;
};

function humanizeCombatLabel(text: string): string {
  return text
    .replaceAll("_", " ")
    .replace("FORTIFY MODE ENGAGED", "used Fortify")
    .replace("STRIKE", "strike")
    .trim();
}

function buildMatchChatMessage(log: { id: string; text: string; timestamp: number }, myRealId: string): MatchChatMessage {
  const raw = log.text.trim();

  if (raw === "CHATGPT::THINKING") {
    return {
      id: log.id,
      speaker: "ai",
      kind: "thinking",
      label: "ChatGPT",
      text: "Thinking...",
      timestamp: log.timestamp,
    };
  }

  if (raw.startsWith("CHATGPT::")) {
    return {
      id: log.id,
      speaker: "ai",
      kind: "reason",
      label: "ChatGPT",
      text: raw.replace("CHATGPT::", "").trim(),
      timestamp: log.timestamp,
    };
  }

  if (raw === "COMMAND::YOUR_TURN") {
    return {
      id: log.id,
      speaker: "me",
      kind: "turn",
      label: "Turn",
      text: "Your turn",
      timestamp: log.timestamp,
    };
  }

  if (raw === "SCAN::ENEMY_TURN") {
    return {
      id: log.id,
      speaker: "opponent",
      kind: "turn",
      label: "Turn",
      text: "Opponent turn",
      timestamp: log.timestamp,
    };
  }

  if (raw.startsWith("YOU::")) {
    return {
      id: log.id,
      speaker: "me",
      kind: "action",
      label: "You",
      text: humanizeCombatLabel(raw.replace("YOU::", "")),
      timestamp: log.timestamp,
    };
  }

  if (raw.startsWith("OPPONENT::")) {
    return {
      id: log.id,
      speaker: "opponent",
      kind: "action",
      label: "Opponent",
      text: humanizeCombatLabel(raw.replace("OPPONENT::", "")),
      timestamp: log.timestamp,
    };
  }

  if (raw.startsWith("REACTION::")) {
    return {
      id: log.id,
      speaker: "system",
      kind: "reaction",
      label: "Reaction",
      text: raw.replace("REACTION::", "").replaceAll("_", " ").trim(),
      timestamp: log.timestamp,
    };
  }

  if (raw === "CRITICAL::SIGNAL_LOST") {
    return {
      id: log.id,
      speaker: "system",
      kind: "system",
      label: "System",
      text: "Defeat",
      timestamp: log.timestamp,
    };
  }

  if (raw === "VICTORY::GRID_SECURED") {
    return {
      id: log.id,
      speaker: "system",
      kind: "system",
      label: "System",
      text: "Victory",
      timestamp: log.timestamp,
    };
  }

  return {
    id: log.id,
    speaker: myRealId && raw.includes(myRealId) ? "me" : "system",
    kind: "system",
    label: "System",
    text: raw.replaceAll("::", " ").replaceAll("_", " ").trim(),
    timestamp: log.timestamp,
  };
}

// --- Heal Particles Effect ---
function HealParticles({ iKey }: { iKey: string }) {
  return (
    <div key={iKey} className="absolute inset-0 pointer-events-none overflow-hidden flex items-center justify-center z-[100]">
      {Array.from({ length: 8 }).map((_, i) => (
        <motion.div
          key={i}
          initial={{
            opacity: 0,
            scale: 0.5,
            y: 40,
            x: (Math.random() - 0.5) * 60
          }}
          animate={{
            opacity: [0, 1, 0],
            scale: [0.5, 1.5, 1],
            y: -60,
          }}
          transition={{
            duration: 2,
            repeat: Infinity,
            delay: i * 0.25,
            ease: "easeOut"
          }}
          className="absolute font-black text-emerald-400 text-3xl drop-shadow-[0_0_15px_rgba(52,211,153,0.9)] z-[110]"
        >
          +
        </motion.div>
      ))}
    </div>
  );
}

// --- Resurrection Effect ---
function ResurrectionEffect({ iKey }: { iKey: string }) {
  return (
    <motion.div
      key={iKey}
      initial={{ scale: 0, opacity: 0 }}
      animate={{
        scale: [0, 1.3, 1],
        opacity: [0, 1, 0],
        filter: ["brightness(1)", "brightness(2.5)", "brightness(1)"]
      }}
      transition={{ duration: 1.5, ease: "easeOut" }}
      className="absolute inset-0 bg-amber-500/30 blur-2xl rounded-xl z-[150] pointer-events-none"
    />
  );
}

// --- Chaos Effect Overlay ---
function ChaosEffect({ iKey }: { iKey: string }) {
  return (
    <motion.div
      key={iKey}
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 0.8, 0] }}
      transition={{ duration: 1.2, ease: 'easeInOut' }}
      className="fixed inset-0 z-[9999] pointer-events-none flex items-center justify-center"
    >
      {/* Full-screen vortex blur */}
      <motion.div
        animate={{ rotate: [0, 360], scale: [0.5, 2, 1.5] }}
        transition={{ duration: 1.2, ease: 'easeInOut' }}
        className="absolute inset-0 bg-gradient-radial from-violet-600/60 via-purple-900/40 to-transparent blur-3xl"
      />
      {/* Center icon */}
      <motion.div
        animate={{ scale: [0, 1.5, 0], rotate: [0, 720] }}
        transition={{ duration: 1.2, ease: 'backOut' }}
        className="relative text-8xl drop-shadow-[0_0_30px_rgba(167,139,250,0.9)] select-none"
      >
        🌀
      </motion.div>
      {/* Text */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: [0, 1, 0], y: [20, 0, -20] }}
        transition={{ duration: 1.2 }}
        className="absolute bottom-1/3 font-black text-violet-200 text-xl tracking-[0.5em] uppercase italic drop-shadow-[0_0_10px_rgba(167,139,250,0.8)]"
      >
        CHAOS DÉPLOYÉ
      </motion.div>
    </motion.div>
  );
}

// --- Immunity Block Effect ---
function ImmunityBlockEffect({ iKey }: { iKey: string }) {
  return (
    <div key={iKey} className="absolute inset-0 z-[200] flex items-center justify-center pointer-events-none">
      <motion.div
        initial={{ scale: 0, opacity: 0, rotate: -45 }}
        animate={{
          scale: [0, 1.2, 1],
          opacity: [0, 1, 0],
          rotate: [0, 0, 0]
        }}
        transition={{ duration: 0.8, ease: "backOut" }}
        className="relative w-32 h-32 flex items-center justify-center"
      >
        {/* Hexagonal Shield SVG */}
        <svg viewBox="0 0 100 100" className="w-full h-full text-sky-400 drop-shadow-[0_0_15px_rgba(56,189,248,0.8)] fill-sky-500/10">
          <path
            d="M50 5 L90 25 L90 75 L50 95 L10 75 L10 25 Z"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d="M50 15 L80 30 L80 70 L50 85 L20 70 L20 30 Z"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="4 2"
            className="opacity-50"
          />
        </svg>
        <motion.div
          animate={{ scale: [1, 1.1, 1], opacity: [0.5, 0.8, 0.5] }}
          transition={{ duration: 0.4, repeat: 2 }}
          className="absolute font-black text-sky-200 text-xs tracking-widest uppercase italic bg-sky-900/80 px-2 py-0.5 rounded border border-sky-400/50"
        >
          IMMUNE
        </motion.div>
      </motion.div>
    </div>
  );
}

// --- Constants & Stats ---
const CARD_STATS = {
  GOD: { atk: 10, hp: 15, range: 3 },
  DRAGON: { atk: 8, hp: 12, range: 2 },
  MONSTRE: { atk: 6, hp: 10, range: 1 },
  GUERRIER: { atk: 4, hp: 8, range: 1 },
  CUTIE: { atk: 2, hp: 6, range: 1 },
};

const DEFAULT_CHAMPION_IMAGE_BY_TYPE: Record<CardType, string> = {
  GOD: "/heros/champions/god/god-pose.png",
  DRAGON: "/heros/champions/dragon/dragon-pose.png",
  MONSTRE: "/heros/champions/monster/monster-pose.png",
  GUERRIER: "/heros/champions/guerrier/guerrier-pose.png",
  CUTIE: "/heros/champions/cutie/cutie-pose.png",
};

function getDefaultChampionImage(type: CardType): string {
  return DEFAULT_CHAMPION_IMAGE_BY_TYPE[type] ?? "/heros/champions/cutie/cutie-pose.png";
}

function getAttackFrameUrls(
  card: Pick<CardInstance, "imageAttackFrameUrls" | "imageAttackUrl">
): string[] {
  const frameUrls = Array.isArray(card.imageAttackFrameUrls)
    ? card.imageAttackFrameUrls.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
    : [];

  if (frameUrls.length > 0) {
    return frameUrls;
  }

  return card.imageAttackUrl ? [card.imageAttackUrl] : [];
}

function getCardImage(
  card: Pick<CardInstance, "type" | "imageIdleUrl" | "imageAttackUrl" | "imageAttackFrameUrls" | "imageDefenseUrl">,
  pose: "idle" | "attack" | "defense" = "idle",
  attackFrameIndex = 0
): string {
  if (pose === "attack") {
    const attackFrames = getAttackFrameUrls(card);
    const frame = attackFrames[Math.max(0, Math.min(attackFrameIndex, attackFrames.length - 1))];
    return frame || card.imageAttackUrl || card.imageIdleUrl || getDefaultChampionImage(card.type);
  }
  if (pose === "defense") {
    return card.imageDefenseUrl || card.imageIdleUrl || card.imageAttackUrl || getDefaultChampionImage(card.type);
  }
  return card.imageIdleUrl || card.imageAttackUrl || card.imageDefenseUrl || getDefaultChampionImage(card.type);
}

// --- ArenaCard (Voxel Block) ---
function ArenaCard({
  card,
  isActive,
  isMyTurn,
  myId,
  onAction,
  activeAction, // Pass activeAction to ArenaCard
  isAttacking,
  attackFrameIndex = 0,
  showTurnFocus = true,
  denseMode = false,
  spaciousMode = false,
  isSelectedForSwap
}: {
  card: CardInstance & { tempReveal?: boolean },
  isActive: boolean,
  isMyTurn: boolean,
  myId: string,
  onAction: () => void,
  activeAction: GameState['lastAction'] | null, // Add activeAction prop
  isAttacking?: boolean,
  attackFrameIndex?: number,
  showTurnFocus?: boolean,
  denseMode?: boolean,
  spaciousMode?: boolean,
  isSelectedForSwap?: boolean
}) {
  const isMine = card.ownerId === myId;
  const isDead = card.status === 'tombstone';
  const isGodEmpowered = Boolean(card.modifiers?.godEmpowered) && !isDead;
  const shouldShowFront = isMine || card.status === 'revealed' || card.tempReveal;
  const displayImage = getCardImage(card, isAttacking ? "attack" : "idle", attackFrameIndex);
  const isTurnFocus = showTurnFocus && isActive && !isDead;
  const isEnemyTurnFocus = isTurnFocus && !isMyTurn;

  return (
    <motion.div
      layout
      onClick={() => {
        // En mode Phoenix, on peut cliquer sur un mort (tombstone)
        const canClick = !isDead || (activeAction === null && isMyTurn); // Logic simplified: allow click, handleAction will validate
        if (isMyTurn) onAction();
      }}
      initial={{ scale: 0.8, opacity: 0 }}

      animate={{
        scale: isActive ? (denseMode ? 1.01 : 1.03) : 1, // Réduit de 1.08 à 1.03
        opacity: isDead ? 0.75 : 1,
        z: isActive ? 20 : 0, // Réduit de 40 à 20 pour moins de "profondeur"
        y: isActive ? (denseMode ? -2 : -5) : 0 // Réduit de -10 à -5
      }}

      whileHover={!isDead ? { y: denseMode ? -4 : -10, scale: denseMode ? 1.015 : 1.03 } : {}}
      className={`relative w-full h-full ${isActive ? `z-30 ${denseMode ? '' : 'floating-active'}` : 'z-10'} ${!isDead && isMyTurn ? 'cursor-pointer' : 'cursor-default'}`}
    >
      {isTurnFocus && (
        <>
          <motion.div
            animate={{ opacity: [0.2, 0.5, 0.2], scale: [0.95, 1.05, 0.95] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
            className={`absolute ${denseMode ? '-inset-5' : '-inset-8'} rounded-full blur-3xl pointer-events-none z-0 ${
              isEnemyTurnFocus ? "bg-rose-400/20" : "bg-sky-400/20"
            }`}
          />
          <motion.div
            animate={{ opacity: [0.5, 1, 0.5], scale: [1, 1.03, 1] }}
            transition={{ duration: 1.1, repeat: Infinity }}
            className={`absolute ${denseMode ? '-inset-1.5' : '-inset-3'} rounded-2xl border pointer-events-none z-40 ${
              isEnemyTurnFocus
                ? "border-rose-300/70 shadow-[0_0_28px_rgba(251,113,133,0.55)]"
                : "border-sky-300/70 shadow-[0_0_28px_rgba(56,189,248,0.55)]"
            }`}
          />
          <div
            className={`absolute -top-4 left-1/2 -translate-x-1/2 z-50 px-2 py-0.5 rounded-full border text-[8px] font-black tracking-[0.25em] ${
              isEnemyTurnFocus
                ? "border-rose-300/60 bg-rose-900/80 text-rose-100"
                : "border-sky-300/60 bg-sky-900/80 text-sky-100"
            }`}
          >
            {isEnemyTurnFocus ? "ENEMY" : "READY"}
          </div>
        </>
      )}

      {isGodEmpowered && (
        <>
          <motion.div
            animate={{ opacity: [0.25, 0.6, 0.25], scale: [0.96, 1.06, 0.96] }}
            transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -inset-5 rounded-full bg-amber-300/25 blur-2xl pointer-events-none z-0"
          />
          <motion.div
            animate={{ opacity: [0.55, 1, 0.55] }}
            transition={{ duration: 1.05, repeat: Infinity }}
            className="absolute -top-4 right-0 z-50 rounded-full border border-amber-300/80 bg-amber-500/35 px-2 py-0.5 text-[8px] font-black tracking-[0.2em] text-amber-100"
          >
              <span className="inline-flex items-center gap-1">
                <Star size={10} />
                GOD MODE
              </span>
            </motion.div>
          </>
      )}

      {/* swapFirstTargetId indicator */}
      {isSelectedForSwap && (
        <motion.div
          animate={{ opacity: [1, 0.5, 1], scale: [1, 1.05, 1] }}
          transition={{ repeat: Infinity, duration: 1 }}
          className="absolute -inset-4 border-2 border-amber-400 z-50 pointer-events-none soft-glow-amber shadow-[0_0_20px_rgba(251,191,36,0.5)]"
        />
      )}

      <div
        className={`relative h-full w-full rounded-xl border overflow-visible flex flex-col items-center justify-center ${
          spaciousMode ? "p-3.5 lg:p-4" : "p-2.5"
        } ${isMine ? "border-sky-400/30 bg-sky-950/20" : "border-rose-400/30 bg-rose-950/20"} ${
          isActive ? (isMine ? "soft-glow-sky" : "soft-glow-coral") : ""
        } ${isSelectedForSwap ? "border-amber-400/60 bg-amber-400/10" : ""} ${
          isGodEmpowered ? "border-amber-300/80 bg-amber-500/10 shadow-[0_0_26px_rgba(251,191,36,0.35)]" : ""
        }`}
      >
        {isDead ? (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm">
            <img
              src="/avatar/death-row.png"
              alt="Champion tombstone"
              className="h-[72%] w-[72%] object-contain opacity-50 drop-shadow-[0_0_18px_rgba(248,250,252,0.25)]"
            />
            <div className="absolute inset-0 bg-gradient-to-tr from-black/40 via-transparent to-white/5" />
          </div>
        ) : !shouldShowFront ? (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-800/90 backdrop-blur-sm">
            <span className="text-4xl font-black text-white/5 select-none drop-shadow-lg">?</span>
            <div className="absolute inset-0 bg-gradient-to-tr from-white/5 to-transparent" />
          </div>
        ) : (

          <>
            {isMine && !isDead && (
              <div className="absolute top-2 left-2 z-50">
                <div className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
              </div>
            )}
            <div className={`${spaciousMode ? "text-[10px] md:text-[11px] lg:text-[12px] mb-1.5" : "text-[8px] sm:text-[9px] md:text-[10px] mb-1"} font-bold uppercase tracking-[0.16em] sm:tracking-[0.2em] text-white/30`}>{card.type}</div>

              <div className={`relative w-full ${spaciousMode ? "h-[62%] min-h-[96px] mb-2.5" : "h-20 sm:h-20 md:h-24 mb-1 sm:mb-1.5"} flex items-center justify-center overflow-visible rounded-md`}>
                <div
                  className={`absolute inset-0 rounded-full blur-2xl ${
                    isMine ? "bg-sky-400/25" : "bg-rose-400/25"
                  }`}
                />
                <img
                  src={displayImage}
                  alt={`${card.type}`}
                  className={`relative z-10 h-full w-full object-contain scale-[1.4] -translate-y-[8%] transition-transform duration-300 hover:scale-[1.5] hover:-translate-y-[12%] drop-shadow-[0_0_18px_rgba(255,255,255,0.55)] ${isAttacking ? "animate-pulse" : ""}`}
                />
              </div>
              {/* Range Indicator */}

              {/*
              <div className={`${spaciousMode ? "text-[9px] md:text-[10px] mb-2.5" : "text-[7px] sm:text-[8px] md:text-[9px] mb-1 sm:mb-2"} text-sky-300 font-bold tracking-wide opacity-60`}>
                RANGE::{CARD_STATS[card.type as keyof typeof CARD_STATS]?.range || 1}
              </div> */}


            {/* ATK/HP Text */}
            <div className={`flex justify-between w-full ${spaciousMode ? "mt-2.5 px-1.5" : "mt-1.5 sm:mt-2 px-1"} relative z-20`}>
              <span className={`${spaciousMode ? "text-[9px] md:text-[10px]" : "text-[7px] sm:text-[8px] md:text-[9px]"} font-black text-white/40`}>ATK {card.base?.attack}</span>
              <span className={`${spaciousMode ? "text-[9px] md:text-[10px]" : "text-[7px] sm:text-[8px] md:text-[9px]"} font-black text-white/40`}>HP {Math.round(card.currentLife)}/{card.base?.maxLife}</span>
            </div>

            {/* Healing Effect (Moved inside front face) */}
            {(() => {
              const aa = activeAction as any;
              const isHealed = aa?.type === 'SPECIAL' &&
                aa.targetIds.includes(card.id) &&
                (aa.specialCardName === 'Potion' || aa.specialCardName === 'Potion Plus');
              const isReactionHealed = Array.isArray(aa?.healEvents) &&
                aa.healEvents.some((event: { targetCardId: string; amount: number }) => event.targetCardId === card.id && event.amount > 0);
              return isHealed || isReactionHealed ? <HealParticles iKey={`${card.id}-${aa.timestamp}`} /> : null;
            })()}
            {(() => {
              const aa = activeAction as any;
              const isResurrected = aa?.type === 'SPECIAL' &&
                aa.targetIds.includes(card.id) &&
                aa.specialCardName === 'Phoenix' &&
                card.status !== 'tombstone';
              return isResurrected ? <ResurrectionEffect iKey={`${card.id}-res-${aa.timestamp}`} /> : null;
            })()}
            {(() => {
              const aa = activeAction as any;
              const isBlocked = aa?.type === 'BLOCK_IMMUNITY' && aa.targetIds.includes(card.id);
              return isBlocked ? <ImmunityBlockEffect iKey={`${card.id}-block-${aa.timestamp}`} /> : null;
            })()}
          </>
          
        )}

        {/* HP Bar Overlay (always visible above image content) */}
        {!isDead && shouldShowFront && (
          <div className={`absolute left-2 right-2 ${spaciousMode ? "bottom-6 md:bottom-7" : "bottom-5 sm:bottom-6"} z-30`}>
            <div className={`w-full ${spaciousMode ? "h-1.5 md:h-2" : "h-1"} bg-black/40 rounded-full overflow-hidden border border-white/15 shadow-inner`}>
              <motion.div
                initial={false}
                animate={{
                  width: `${(() => {
                    const maxLife = Number(card.base?.maxLife ?? 10);
                    const safeMax = Number.isFinite(maxLife) && maxLife > 0 ? maxLife : 10;
                    const currentLife = Number(card.currentLife ?? safeMax);
                    const rawPercent = (currentLife / safeMax) * 100;
                    const safePercent = Number.isFinite(rawPercent) ? rawPercent : 100;
                    return Math.max(0, Math.min(100, safePercent));
                  })()}%`
                }}
                transition={{ type: "spring", stiffness: 260, damping: 28 }}
                className="h-full rounded-full bg-green-500"
                style={{ minWidth: card.currentLife > 0 ? "2px" : "0px" }}
              />
            </div>
          </div>
        )}
        
      </div>

      {/* Atmospheric Halo */}
      {isActive && (
        <motion.div
          animate={{ opacity: [0.1, 0.3, 0.1], scale: [1, 1.1, 1] }}
          transition={{ duration: 3, repeat: Infinity }}
          className={`absolute -inset-6 rounded-full blur-2xl pointer-events-none z-neg-1 ${isMine ? 'bg-sky-500/20' : 'bg-rose-500/20'}`}
        />
      )}

      {/* Animated Shield Stacks */}
      {(() => {
        const fortifiedEffect = card.activeEffects.find(e => e.effect === 'FORTIFIED');
        if (!fortifiedEffect) return null;
        const stacks = fortifiedEffect.stacks || 1;
        return (
          <div className="absolute top-5 left-1/2 -translate-x-1/2 z-[999] pointer-events-none flex gap-1 justify-center items-center" style={{ transformStyle: 'preserve-3d' }}>
            {Array.from({ length: stacks }).map((_, i) => (
              <motion.div key={i} initial={{ opacity: 0, scale: 0, y: -20, z: 120 }} animate={{ opacity: 1, scale: 1, y: 0, z: 120 }} transition={{ type: 'spring', damping: 15, stiffness: 200, delay: i * 0.05 }}>
                <div className="relative">
                  <motion.div animate={{ scale: [1, 1.2, 1], opacity: [0.2, 0.5, 0.2] }} transition={{ duration: 2, repeat: Infinity, delay: i * 0.3 }} className="absolute inset-0 blur-lg bg-sky-400/40 rounded-full" />
                  <Shield className="relative w-5 h-5 text-sky-400 fill-sky-400/30 drop-shadow-[0_0_8px_rgba(56,189,248,0.5)]" strokeWidth={2.5} />
                </div>
              </motion.div>
            ))}
          </div>
        );
      })()}

      {/* Immunity Shield Icon (Only for Owner) */}
      {(() => {
        const immunityEffect = card.activeEffects.find(e => e.effect === 'IMMUNITY');
        if (!immunityEffect || !isMine) return null;
        return (
          <div
            className="absolute top-1 right-1 z-[9999] pointer-events-none"
            style={{ transform: 'translateZ(60px)' }}
          >
            <motion.div
              initial={{ scale: 0, rotate: -20 }}
              animate={{ scale: 1, rotate: 0, y: [0, -2, 0] }}
              transition={{ y: { duration: 2, repeat: Infinity, ease: 'easeInOut' } }}
              className="relative p-1 bg-sky-500 rounded-lg border-2 border-white shadow-[0_0_12px_rgba(125,211,252,0.9)]"
            >
              <Shield className="w-3.5 h-3.5 text-white" fill="white" />
              <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 bg-sky-900 text-sky-200 text-[7px] font-black px-1 py-0.5 rounded border border-sky-400 whitespace-nowrap">
                {immunityEffect.duration}T
              </div>
            </motion.div>
          </div>
        );
      })()}
      
    </motion.div>
  );
}

// --- Special Card Item ---
function SpecialCardItem({ card, onSelect }: { card: SpecialCard, onSelect?: (card: SpecialCard) => void }) {
  const rarityColors = {
    COMMON: 'border-slate-500/30 bg-slate-800/20 text-slate-400',
    UNCOMMON: 'border-emerald-500/40 bg-emerald-900/15 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.22)]',
    RARE: 'border-sky-500/50 bg-sky-900/20 text-sky-400 shadow-[0_0_15px_rgba(14,165,233,0.2)]',
    EPIC: 'border-fuchsia-500/50 bg-fuchsia-900/20 text-fuchsia-300 shadow-[0_0_16px_rgba(217,70,239,0.25)]',
    LEGENDARY: 'border-amber-500/60 bg-amber-900/20 text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.3)] animate-pulse-slow',
  };

  return (
    <motion.div
      layout
      onClick={() => onSelect?.(card)}
      initial={{ opacity: 0, scale: 0.8, x: 50 }}
      animate={{ opacity: 1, scale: 1, x: 0 }}
      exit={{ opacity: 0, scale: 0.8, x: -50 }}
      // J'ai ajouté un léger déplacement vertical au survol pour accentuer l'effet "pop"
      whileHover={{ y: -10, scale: 1.05, filter: 'brightness(1.2)' }}
      className={`relative flex flex-col items-center justify-center pt-8 sm:pt-10 md:pt-11 pb-1.5 sm:pb-2 px-1.5 sm:px-2 rounded-lg sm:rounded-xl border-2 transition-all cursor-pointer group h-full overflow-visible bg-slate-900/20 ${rarityColors[card.rarity] || rarityColors.COMMON}`}
    >
      {/* L'image est maintenant positionnée en absolu pour sortir du cadre */}
      <div className="absolute -top-1.5 sm:-top-2 left-1/2 -translate-x-1/2 w-14 h-14 sm:w-20 sm:h-20 md:w-24 md:h-24 z-10 transition-transform duration-300 group-hover:scale-110 drop-shadow-[0_10px_5px_rgba(0,0,0,0.4)]">
        <img src={card.image} alt={card.name} className="w-full h-full object-contain" />
      </div>

      {/* Le nom est poussé un peu plus bas pour laisser la place à l'image */}
      <div className="mt-4 sm:mt-6 text-[6px] sm:text-[7px] md:text-[8px] font-black uppercase tracking-tighter text-center leading-tight opacity-60">
        {card.name}
      </div>

      {/* Rarity Tag */}
      <div className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1 sm:px-1.5 py-0.5 rounded-full text-[5px] sm:text-[6px] font-black border z-20 ${
        card.rarity === 'LEGENDARY'
          ? 'bg-amber-500 text-slate-900 border-amber-300'
          : card.rarity === 'EPIC'
            ? 'bg-fuchsia-500 text-white border-fuchsia-300'
            : card.rarity === 'RARE'
              ? 'bg-sky-500 text-white border-sky-300'
              : card.rarity === 'UNCOMMON'
                ? 'bg-emerald-500 text-white border-emerald-300'
                : 'bg-slate-700 text-slate-300 border-slate-500'
      }`}>
        {card.rarity}
      </div>

      {/* Decorative corners */}
      <div className="absolute top-0 left-0 w-1 h-1 border-t border-l border-current opacity-40" />
      <div className="absolute top-0 right-0 w-1 h-1 border-t border-r border-current opacity-40" />
      <div className="absolute bottom-0 left-0 w-1 h-1 border-b border-l border-current opacity-40" />
      <div className="absolute bottom-0 right-0 w-1 h-1 border-b border-r border-current opacity-40" />
    </motion.div>
  );
}

// --- Special Cards Carousel ---
function SpecialCardsCarousel({
  cards,
  onSelect,
  disabled = false,
}: {
  cards: SpecialCard[],
  onSelect?: (card: SpecialCard) => void,
  disabled?: boolean,
}) {
  return (
    <div className={cn("flex gap-1.5 sm:gap-2.5 items-end justify-start overflow-x-auto overflow-y-hidden py-1.5 sm:py-2 px-0.5 sm:px-1 h-[84px] sm:h-24 md:h-28 min-w-0", disabled ? "opacity-45 pointer-events-none" : "")}>
      <AnimatePresence mode="popLayout" initial={false}>
        {cards.map((card) => (
          <div key={card.id} className="w-14 h-[74px] sm:w-16 sm:h-20 md:w-20 md:h-24 shrink-0">
            <SpecialCardItem card={card} onSelect={onSelect} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export default function ArenaPage() {
  const MIN_PLAYERS_TO_START = 2;
  const MAX_PLAYERS = 10;
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedGameId = (searchParams.get("gameId") || "").trim();
  const requestedMaxPlayersRaw = Number(searchParams.get("maxPlayers"));
  const requestedIncludeAi = ["1", "true", "yes", "on"].includes((searchParams.get("includeAi") || "").trim().toLowerCase());
  const requestedModeParam = (searchParams.get("mode") || searchParams.get("matchType") || "").trim().toLowerCase();
  const requestedMatchType: MatchType = requestedIncludeAi || requestedModeParam === "vs-ai" || requestedModeParam === "ai"
    ? "VS_AI"
    : "PVP";
  const requestedMaxPlayers = Number.isFinite(requestedMaxPlayersRaw)
    ? Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS_TO_START, Math.floor(requestedMaxPlayersRaw)))
    : MIN_PLAYERS_TO_START;
  const roomGameId = requestedGameId;
  const socket = useSocket(process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myRealId, setMyRealId] = useState<string>('');
  const [myProfileName, setMyProfileName] = useState<string>('COMMANDER');
  const [myProfileImage, setMyProfileImage] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<GameState['lastAction'] | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [targetingRange, setTargetingRange] = useState<number | null>(null);
  const [gameLogs, setGameLogs] = useState<{ id: string, text: string, type: 'info' | 'action' | 'system' | 'timer', timestamp: number }[]>([]);
  const [showMatchRecap, setShowMatchRecap] = useState(false);
  // Pour savoir quelle carte spéciale est en attente d'être utilisée
  const [specialCardPending, setSpecialCardPending] = useState<SpecialCard | null>(null);
  const [swapFirstTargetId, setSwapFirstTargetId] = useState<string | null>(null);
  const [movePending, setMovePending] = useState(false);
  const [warriorTargeting, setWarriorTargeting] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [attackingCardId, setAttackingCardId] = useState<string | null>(null);
  const [attackFrameIndex, setAttackFrameIndex] = useState(0);
  const [actionChoiceMadeThisTurn, setActionChoiceMadeThisTurn] = useState(false);
  const [cinematicPoseMode, setCinematicPoseMode] = useState<'attack' | 'idle'>('attack');
  const [showMyTurnBlink, setShowMyTurnBlink] = useState(false);
  const [damagePopups, setDamagePopups] = useState<DamagePopup[]>([]);
  const [healPopups, setHealPopups] = useState<HealPopup[]>([]);
  const [xpPopups, setXpPopups] = useState<XpPopup[]>([]);
  const [levelUpPopups, setLevelUpPopups] = useState<LevelUpPopup[]>([]);
  const [injuredElectedCount, setInjuredElectedCount] = useState<number>(0);
  const [isCheckingElectedStatus, setIsCheckingElectedStatus] = useState(false);
  const arenaGridRef = useRef<HTMLDivElement | null>(null);
  const attackBannerContainerRef = useRef<HTMLDivElement | null>(null);
  const attackBannerMeasureRef = useRef<HTMLHeadingElement | null>(null);
  const [arenaGridSize, setArenaGridSize] = useState({ width: 0, height: 0 });
  const [attackBannerScale, setAttackBannerScale] = useState(1);

  const lastActionRef = useRef<number>(0);
  const lastAiStateRef = useRef<number>(0);
  const lastTurnIndexRef = useRef<number>(-1);
  const lastCardIndexRef = useRef<number>(-1);
  const lastTurnActionStepRef = useRef<number>(-1);
  const attackImageTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attackFrameTimeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const actionAnimationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cinematicPoseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const myTurnBlinkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousLifeByCardRef = useRef<Map<string, number>>(new Map());

  const cinematicDisplayCard = useMemo(() => {
    if (!gameState?.arena?.length) {
      return null;
    }
    if (isAnimating && activeAction) {
      return gameState.arena.find((c) => c.id === activeAction.attackerId) ?? null;
    }
    if (selectedCardId) {
      return gameState.arena.find((card) => card.id === selectedCardId) ?? gameState.arena[gameState.currentPlayerCardIndex] ?? null;
    }
    return gameState.arena[gameState.currentPlayerCardIndex] ?? null;
  }, [activeAction, gameState, isAnimating, selectedCardId]);

  const cinematicAttackBannerText = cinematicDisplayCard ? `${cinematicDisplayCard.type} Attack` : "";

  useEffect(() => {
    const hasGameId = Boolean(requestedGameId);
    if (!hasGameId) {
      router.replace("/arena/lobby");
    }
  }, [requestedGameId, router]);

  useEffect(() => {
    const winnerShown = Boolean(gameState?.winnerId);
    const hasRealUser = Boolean(myRealId) && !myRealId.startsWith("player_");

    if (!winnerShown || !hasRealUser) {
      setInjuredElectedCount(0);
      setIsCheckingElectedStatus(false);
      return;
    }

    let cancelled = false;
    const checkElectedStatus = async () => {
      try {
        setIsCheckingElectedStatus(true);
        const response = await fetch("/api/champions/elected", { cache: "no-store" });
        if (!response.ok) {
          if (!cancelled) setInjuredElectedCount(0);
          return;
        }
        const data = await response.json();
        const elected = Array.isArray(data?.elected) ? data.elected : [];
        const injuredCount = elected.filter(
          (entry: { champion?: { isReady?: boolean } }) => entry?.champion?.isReady === false
        ).length;
        if (!cancelled) {
          setInjuredElectedCount(injuredCount);
        }
      } catch {
        if (!cancelled) setInjuredElectedCount(0);
      } finally {
        if (!cancelled) setIsCheckingElectedStatus(false);
      }
    };

    void checkElectedStatus();
    return () => {
      cancelled = true;
    };
  }, [gameState?.winnerId, myRealId]);

  useEffect(() => {
    const element = arenaGridRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;

    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      setArenaGridSize({
        width: Math.max(0, Math.floor(rect.width)),
        height: Math.max(0, Math.floor(rect.height)),
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const isAttackBannerActive = Boolean(isAnimating && activeAction && cinematicPoseMode === "attack" && cinematicAttackBannerText);
    if (!isAttackBannerActive) {
      setAttackBannerScale(1);
      return;
    }

    const updateScale = () => {
      const container = attackBannerContainerRef.current;
      const measure = attackBannerMeasureRef.current;
      if (!container || !measure) return;

      const availableWidth = Math.max(0, container.clientWidth * 0.96);
      const measuredWidth = measure.scrollWidth;
      if (!measuredWidth) {
        setAttackBannerScale(1);
        return;
      }

      setAttackBannerScale(Math.min(1, availableWidth / measuredWidth));
    };

    updateScale();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateScale);
      return () => window.removeEventListener("resize", updateScale);
    }

    const observer = new ResizeObserver(() => updateScale());
    if (attackBannerContainerRef.current) observer.observe(attackBannerContainerRef.current);
    if (attackBannerMeasureRef.current) observer.observe(attackBannerMeasureRef.current);
    return () => observer.disconnect();
  }, [activeAction, cinematicAttackBannerText, cinematicPoseMode, isAnimating]);

  const addLog = useCallback((text: string, type: 'info' | 'action' | 'system' | 'timer' = 'info') => {
    setGameLogs(prev => {
      const newLogs = [{ id: Math.random().toString(36).substr(2, 9), text, type, timestamp: Date.now() }, ...prev,];
      return newLogs.slice(0, 20); // Garder les 20 derniers à droite
    });
  }, []);

  const matchRecapMessages = useMemo<MatchChatMessage[]>(() => {
    return [...gameLogs]
      .reverse()
      .map((log) => buildMatchChatMessage(log, myRealId));
  }, [gameLogs, myRealId]);

  const clearAttackFrameAnimation = useCallback(() => {
    attackFrameTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    attackFrameTimeoutsRef.current = [];
    setAttackFrameIndex(0);
  }, []);

  useEffect(() => {
    if (!socket || !roomGameId) return;
    let cancelled = false;
    let resolvedPlayerId = "";

    const resolvePlayerAndDeck = async (): Promise<{ playerId: string; selectedChampions: PlayerDeckCard[]; profileName?: string; profileImage?: string | null }> => {
      
      let playerId = "";
      let selectedChampions: PlayerDeckCard[] = [];
      let profileName: string | undefined;
      let profileImage: string | null | undefined;

      try {
        const sessionResponse = await fetch('/api/auth/session');
        const sessionData = await sessionResponse.json();
        if (sessionResponse.ok && sessionData?.user?.id) {
          playerId = sessionData.user.id;
          profileName = typeof sessionData?.user?.name === "string" ? sessionData.user.name : undefined;
          profileImage = typeof sessionData?.user?.image === "string" ? sessionData.user.image : null;
        }
      } catch (error) {
        console.error("Impossible de charger la session:", error);
      }

      if (playerId && !playerId.startsWith("player_")) {
        try {
          const profileResponse = await fetch("/api/profile/me");
          const profileData = await profileResponse.json();
          if (profileResponse.ok && profileData?.profile) {
            const profile = profileData.profile;
            if (typeof profile?.username === "string" && profile.username.trim()) {
              profileName = profile.username.trim();
            }
            if (typeof profile?.avatarUrl === "string" && profile.avatarUrl.trim()) {
              profileImage = profile.avatarUrl.trim();
            }
          }
        } catch (error) {
          console.error("Impossible de charger le profil détaillé:", error);
        }
      }

      if (!playerId) {
        const storedId = localStorage.getItem('playerId') || `player_${Math.random().toString(36).substr(2, 9)}`;
        if (!localStorage.getItem('playerId')) localStorage.setItem('playerId', storedId);
        playerId = storedId;
      }

      try {
        const electedResponse = await fetch('/api/champions/elected');
        const electedData = await electedResponse.json();

        console.log("elected champions here bro------------------------", electedData);

        if (electedResponse.ok && Array.isArray(electedData?.elected)) {
          selectedChampions = electedData.elected
            .sort((a: any, b: any) => a.slot - b.slot)
            .map((entry: any) => {
              const champion = entry?.champion;
              const type = champion?.archetype?.type;
              if (!type) return null;
              return {
                championId: champion.id,
                type,
                level: champion.level,
                attack: champion.attack,
                maxLife: champion.maxLife,
                rarity: champion.archetype?.rarity,
                imageIdleUrl: champion.imageIdleUrl,
                imageAttackUrl: champion.imageAttackUrl,
                imageAttackFrameUrls: Array.isArray(champion.imageAttackFrameUrls)
                  ? champion.imageAttackFrameUrls
                  : undefined,
                attackFrameCount: champion.attackFrameCount,
                animationQuality: champion.animationQuality,
                imageDefenseUrl: champion.imageInjuredUrl || champion.imageDefenseUrl,
                imageInjuredUrl: champion.imageInjuredUrl || champion.imageDefenseUrl,
              } satisfies PlayerDeckCard;
            })
            .filter(Boolean) as PlayerDeckCard[];
        }
      } catch (error) {
        console.error("Impossible de charger les champions élus:", error);
      }

      return { playerId, selectedChampions, profileName, profileImage };
    };

    // D'abord on écoute
    const onGameStateUpdate = (state: GameState) => {
      console.log("💎 RECU game_state_update pour:", state.gameId, "Nb Joueurs:", state.players.length);

      // Log simple pour le début de partie
      //if (!gameState && state.phase === 'action') {
      //addLog("SYSTEM::ARENA_GRID_ACTIVE", 'system');
      //}

      setGameState(state);

      if (state.aiState && state.aiState.updatedAt !== lastAiStateRef.current) {
        lastAiStateRef.current = state.aiState.updatedAt;
        if (state.aiState.status === "thinking") {
          addLog("CHATGPT::THINKING", 'system');
        } else if (state.aiState.message) {
          addLog(`CHATGPT::${state.aiState.message}`, 'info');
        }
      }

      // Détecter une nouvelle action
      if (state.lastAction && state.lastAction.timestamp !== lastActionRef.current) {
        lastActionRef.current = state.lastAction.timestamp;
        setActiveAction(state.lastAction);
        setIsAnimating(true);
        let actionVisualDurationMs = 3000;
        if (state.lastAction.type === 'ATTACK') {
          const attacker = state.arena.find((card) => card.id === state.lastAction?.attackerId);
          const attackFrames = attacker ? getAttackFrameUrls(attacker) : [];
          const attackTravelDurationMs = 1400;
          const poseCenterHoldMs = 500;
          const reactionMessages = getReactionMessages(state, state.lastAction);
          const frameStepMs = attackFrames.length > 1
            ? attackTravelDurationMs / (attackFrames.length - 1)
            : attackTravelDurationMs;
          actionVisualDurationMs = attackTravelDurationMs + poseCenterHoldMs + (reactionMessages.length > 0 ? 1100 : 0);
          setAttackingCardId(state.lastAction.attackerId);
          setCinematicPoseMode('attack');
          clearAttackFrameAnimation();
          setAttackFrameIndex(0);

          if (attackFrames.length > 1) {
            attackFrames.forEach((_, index) => {
              const timeoutId = setTimeout(() => {
                setAttackFrameIndex(index);
              }, index * frameStepMs);
              attackFrameTimeoutsRef.current.push(timeoutId);
            });
          }

          if (cinematicPoseTimeoutRef.current) {
            clearTimeout(cinematicPoseTimeoutRef.current);
          }
          cinematicPoseTimeoutRef.current = setTimeout(() => {
            setCinematicPoseMode('idle');
          }, attackTravelDurationMs);
          if (attackImageTimeoutRef.current) {
            clearTimeout(attackImageTimeoutRef.current);
          }
          attackImageTimeoutRef.current = setTimeout(() => {
            setAttackingCardId(null);
            clearAttackFrameAnimation();
          }, actionVisualDurationMs);

          const newPopups: DamagePopup[] = [];
          state.lastAction.targetIds.forEach((targetId) => {
            const target = state.arena.find((c) => c.id === targetId);
            if (!target) return;
            const previousLife = previousLifeByCardRef.current.get(targetId);
            if (typeof previousLife !== 'number') return;
            const delta = Math.max(0, Math.round(previousLife - target.currentLife));
            if (delta <= 0) return;
            newPopups.push({
              id: `${targetId}-${state.lastAction?.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
              cardId: targetId,
              value: delta,
              isCritical: delta >= 4,
            });
          });

          if (newPopups.length > 0) {
            setDamagePopups((prev) => [...prev, ...newPopups]);
            newPopups.forEach((popup) => {
              setTimeout(() => {
                setDamagePopups((prev) => prev.filter((p) => p.id !== popup.id));
              }, 1150);
            });
          }

          const reactionDamageEvents = state.lastAction.damageEvents ?? [];
          const reactionDamagePopups: DamagePopup[] = reactionDamageEvents
            .filter((event) => event.amount > 0)
            .map((event) => ({
              id: `${event.targetCardId}-reaction-dmg-${state.lastAction?.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
              cardId: event.targetCardId,
              value: event.amount,
              isCritical: event.amount >= 4,
            }));

          if (reactionDamagePopups.length > 0) {
            setDamagePopups((prev) => [...prev, ...reactionDamagePopups]);
            reactionDamagePopups.forEach((popup) => {
              setTimeout(() => {
                setDamagePopups((prev) => prev.filter((p) => p.id !== popup.id));
              }, 1150);
            });
          }

          const healEvents = state.lastAction.healEvents ?? [];
          const newHealPopups: HealPopup[] = healEvents
            .filter((event) => event.amount > 0)
            .map((event) => ({
              id: `${event.targetCardId}-heal-${state.lastAction?.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
              cardId: event.targetCardId,
              value: event.amount,
            }));

          if (newHealPopups.length > 0) {
            setHealPopups((prev) => [...prev, ...newHealPopups]);
            newHealPopups.forEach((popup) => {
              setTimeout(() => {
                setHealPopups((prev) => prev.filter((p) => p.id !== popup.id));
              }, 1300);
            });
          }

          reactionMessages.forEach((message) => {
            addLog(`REACTION::${message}`, 'action');
          });

          const xpEvents = state.lastAction.xpEvents ?? [];
          if (xpEvents.length > 0) {
            const xpByCard = new Map<string, number>();
            for (const event of xpEvents) {
              if (!event?.attackerCardId || event.xpGained <= 0) continue;
              xpByCard.set(event.attackerCardId, (xpByCard.get(event.attackerCardId) ?? 0) + event.xpGained);
            }

            const newXpPopups: XpPopup[] = Array.from(xpByCard.entries()).map(([cardId, value]) => ({
              id: `${cardId}-xp-${state.lastAction?.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
              cardId,
              value,
            }));

            if (newXpPopups.length > 0) {
              setXpPopups((prev) => [...prev, ...newXpPopups]);
              newXpPopups.forEach((popup) => {
                setTimeout(() => {
                  setXpPopups((prev) => prev.filter((p) => p.id !== popup.id));
                }, 1500);
              });
            }
          }

          const levelUps = state.lastAction.levelUps ?? [];
          if (levelUps.length > 0) {
            const newLevelPopups: LevelUpPopup[] = levelUps.map((entry) => ({
              id: `${entry.attackerCardId}-lvl-${state.lastAction?.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
              cardId: entry.attackerCardId,
              newLevel: entry.newLevel,
            }));

            setLevelUpPopups((prev) => [...prev, ...newLevelPopups]);
            newLevelPopups.forEach((popup) => {
              setTimeout(() => {
                setLevelUpPopups((prev) => prev.filter((p) => p.id !== popup.id));
              }, 2000);
            });
          }
        }
        if (state.lastAction.type !== 'ATTACK') {
          setCinematicPoseMode('idle');
        }

        const attacker = state.arena.find(c => c.id === state.lastAction?.attackerId);
        const aa = state.lastAction as any;
        const isChaos = aa?.type === 'SPECIAL' && aa?.specialCardName === 'Mélange (Chaos)';
        if (isChaos) {
          addLog('CHAOS::MATRIX_SCRAMBLED. ALL_POSITIONS_RESET.', 'system');
        } else if (attacker) {
          const isMe = attacker.ownerId === resolvedPlayerId;
          const actionText = state.lastAction?.type === 'BLOCK_IMMUNITY'
            ? `${isMe ? 'ENEMY' : 'YOUR'}_ATTACK::BLOCKED_BY_IMMUNITY`
            : state.lastAction?.type === 'DEFEND'
              ? `${isMe ? 'YOU' : 'OPPONENT'}::FORTIFY_MODE_ENGAGED`
              : `${isMe ? 'YOU' : 'OPPONENT'}::${attacker.type}_STRIKE`;
          addLog(actionText, (state.lastAction?.type === 'DEFEND' || state.lastAction?.type === 'BLOCK_IMMUNITY') ? 'info' : 'action');
        }

        if (actionAnimationTimeoutRef.current) {
          clearTimeout(actionAnimationTimeoutRef.current);
        }
        actionAnimationTimeoutRef.current = setTimeout(() => {
          setIsAnimating(false);
          setActiveAction(null);
        }, actionVisualDurationMs);
      }

      previousLifeByCardRef.current = new Map(
        state.arena.map((card) => [card.id, card.currentLife])
      );

      // Détecter changement de tour
      if (state.phase === 'action' && (state.turnIndex !== lastTurnIndexRef.current || state.currentPlayerCardIndex !== lastCardIndexRef.current || state.turnActionStep !== lastTurnActionStepRef.current)) {
        const currentPlayer = state.players[state.turnIndex];
        const isMyTurn = currentPlayer.playerId === resolvedPlayerId;
        const isNewTurnOwner = state.turnIndex !== lastTurnIndexRef.current;

        if (isNewTurnOwner) {
          addLog(isMyTurn ? "COMMAND::YOUR_TURN" : "SCAN::ENEMY_TURN", isMyTurn ? 'info' : 'system');
        }
        if (isMyTurn) {
          setShowMyTurnBlink(true);
          if (myTurnBlinkTimeoutRef.current) {
            clearTimeout(myTurnBlinkTimeoutRef.current);
          }
          myTurnBlinkTimeoutRef.current = setTimeout(() => {
            setShowMyTurnBlink(false);
          }, 3000);
        }

        lastTurnIndexRef.current = state.turnIndex;
        lastCardIndexRef.current = state.currentPlayerCardIndex;
        lastTurnActionStepRef.current = state.turnActionStep;
        if (isNewTurnOwner || state.turnActionStep === 0) {
          setActionChoiceMadeThisTurn(false);
          setSpecialCardPending(null);
          setSwapFirstTargetId(null);
          setMovePending(false);
          setWarriorTargeting(false);
          setTargetingRange(null);
          setSelectedCardId(null);
        } else if (state.turnActionStep === 1) {
          setActionChoiceMadeThisTurn(true);
          setSpecialCardPending(null);
          setSwapFirstTargetId(null);
          setMovePending(false);
          setWarriorTargeting(false);
          setTargetingRange(null);
          setSelectedCardId(null);
        }
      }

      // Détecter Victoire
      if (state.winnerId && !gameState?.winnerId) {
        const isMe = state.winnerId === resolvedPlayerId;
        addLog(isMe ? "VICTORY::GRID_SECURED" : "CRITICAL::SIGNAL_LOST", isMe ? 'info' : 'system');
      }
    };

    const onConnectError = (err: any) => {
      console.error("🚨 socket connect_error:", err);
    };
    const onJoinError = (payload: { message?: string }) => {
      toast.error(payload?.message || "ROOM_FULL");
    };

    socket.on('game_state_update', onGameStateUpdate);
    socket.on('connect_error', onConnectError);
    socket.on('join_error', onJoinError);

    resolvePlayerAndDeck().then(({ playerId, selectedChampions, profileName, profileImage }) => {
      if (cancelled) return;

      resolvedPlayerId = playerId;
      setMyRealId(playerId);
      if (profileName && profileName.trim()) {
        setMyProfileName(profileName.trim());
      }
      setMyProfileImage(profileImage ?? null);

      const payload: JoinGamePayload = {
        gameId: roomGameId,
        maxPlayers: requestedMaxPlayers,
        matchType: requestedMatchType,
        includeAi: requestedIncludeAi || requestedMatchType === "VS_AI",
        playerId,
        selectedChampions,
      };
      console.log("📡 EMIT join_game:", payload);
      socket.emit('join_game', payload);
    });

    return () => {
      cancelled = true;
      if (attackImageTimeoutRef.current) {
        clearTimeout(attackImageTimeoutRef.current);
        attackImageTimeoutRef.current = null;
      }
      if (actionAnimationTimeoutRef.current) {
        clearTimeout(actionAnimationTimeoutRef.current);
        actionAnimationTimeoutRef.current = null;
      }
      clearAttackFrameAnimation();
      if (cinematicPoseTimeoutRef.current) {
        clearTimeout(cinematicPoseTimeoutRef.current);
        cinematicPoseTimeoutRef.current = null;
      }
      if (myTurnBlinkTimeoutRef.current) {
        clearTimeout(myTurnBlinkTimeoutRef.current);
        myTurnBlinkTimeoutRef.current = null;
      }
      socket.off('game_state_update', onGameStateUpdate);
      socket.off('connect_error', onConnectError);
      socket.off('join_error', onJoinError);
    };
  }, [socket, addLog, roomGameId, requestedMaxPlayers, clearAttackFrameAnimation]);

  useEffect(() => {
    if (!selectedCardId || !gameState) return;
    const selectedCard = gameState.arena.find((card) => card.id === selectedCardId);
    const myLivingCards = gameState.arena.filter((card) => card.ownerId === myRealId && card.status !== 'tombstone');
    const playedCardIdsThisCycle = new Set(gameState.playedCardIdsByPlayer?.[myRealId] ?? []);
    const selectedCardLocked = myLivingCards.length > 1 && playedCardIdsThisCycle.has(selectedCardId);
    if (!selectedCard || selectedCard.ownerId !== myRealId || selectedCard.status === 'tombstone' || selectedCardLocked) {
      setSelectedCardId(null);
    }
  }, [gameState, myRealId, selectedCardId]);

  const handleSelectSpecialCard = (card: SpecialCard) => {
    if (!isSpecialActionPhase) {
      toast.info("SPECIAL_LOCKED", {
        description: "COMPLETE_YOUR_MAIN_ACTION_FIRST",
      });
      return;
    }

    const selectedCard = selectedCardId
      ? gameState?.arena.find((entry) => entry.id === selectedCardId)
      : null;
    const actionSourceCard = selectedCard && selectedCard.ownerId === myRealId && selectedCard.status !== 'tombstone'
      ? selectedCard
      : gameState?.arena.find((entry) => entry.ownerId === myRealId && entry.status !== 'tombstone') ?? null;
    const eligibleSourceCard = actionSourceCard;

    if (!eligibleSourceCard) {
      toast.info("NO_AVAILABLE_CARD", {
        description: "NO_ELIGIBLE_CARD_AVAILABLE_FOR_THIS_TURN",
      });
      return;
    }

    if (movePending) {
      setMovePending(false);
    }
    if (warriorTargeting) {
      setWarriorTargeting(false);
    }
    if (card.name !== 'Potion' && card.name !== 'Potion Plus' && card.name !== 'Phoenix' && card.name !== 'Changement de place' && card.name !== 'Immunité' && card.name !== 'Mélange (Chaos)') {
      toast.error(`SYSTEM_ERROR`, {
        description: `FUNCTION_NOT_YET_CALIBRATED_FOR_${card.name.toUpperCase()}`,
      });
      return;
    }

    // Reset swap state if we were in the middle of a swap
    setSwapFirstTargetId(null);

    if (card.name === 'Potion Plus') {
      setActionChoiceMadeThisTurn(true);
      // Potion Plus est une action IMMÉDIATE et GLOBALE
      socket?.emit('player_action', {
        gameId: gameState?.gameId || roomGameId,
        cardId: eligibleSourceCard.id,
        type: 'SPECIAL',
        specialCardId: card.id
      });

      toast.success("SYSTEM::NANOBOT_HEAL_DEPLOYED", {
        description: "GLOBAL_REPAIR_SEQUENCE_INITIATED",
        duration: 5000,
      });
      return;
    }

    if (card.name === 'Mélange (Chaos)') {
      setActionChoiceMadeThisTurn(true);
      // Mélange (Chaos) est une action IMMÉDIATE et GLOBALE
      socket?.emit('player_action', {
        gameId: gameState?.gameId || roomGameId,
        cardId: eligibleSourceCard.id,
        type: 'SPECIAL',
        specialCardId: card.id
      });

      toast.error("🌀  CHAOS::MATRIX_SCRAMBLE_INITIATED", {
        description: "ALL_UNITS_REPOSITIONED. FOG_OF_WAR_RESTORED.",
        duration: 5000,
      });
      return;
    }

    // On active le mode ciblage (Potion, Phoenix, Swap, Immunity)
    setActionChoiceMadeThisTurn(true);
    setSpecialCardPending(card);
    let desc = `SELECT_TARGET_FOR_${card.name.toUpperCase()}`;
    if (card.name === 'Phoenix') desc = "SELECT_FRIENDLY_TOMBSTONE_TO_ASCEND";
    if (card.name === 'Changement de place') desc = "SELECT_FIRST_UNIT_TO_SWAP";
    if (card.name === 'Immunité') desc = "SELECT_FRIENDLY_UNIT_TO_SHIELD";

    toast.info(`${card.name.toUpperCase()}_UNIT_LOCKED`, {
      description: desc,
      duration: 5000,
    });
  };

  const arenaCardCount = gameState?.arena?.length ?? 0;
  const layout = useMemo(() => {
    const count = Math.max(1, arenaCardCount);
    const width = arenaGridSize.width;
    const height = arenaGridSize.height;
    const columns = width > 0 ? (width < 500 ? 2 : width < 768 ? 3 : 5) : 5;
    const rows = Math.max(1, Math.ceil(count / columns));
    const gap = count >= 40 ? 2 : count >= 24 ? 3 : 4;

    if (!width || !height) {
      return {
        columns,
        rows,
        gap,
        cardWidth: 300,
        cardHeight: 200,
        cellWidth: 60,
        cellHeight: 75,
      };
    }
    const availableWidth = width - (columns - 1) * gap;
    const availableHeight = height - (rows - 1) * gap;
    const cellWidth = Math.max(0, availableWidth / columns);
    const cellHeight = Math.max(0, availableHeight / rows);
    const cardWidth = Math.min(cellWidth, cellHeight * 0.8);
    const cardHeight = cardWidth / 0.8;

    return {
      columns,
      rows,
      gap,
      cardWidth: Math.max(22, cardWidth),
      cardHeight: Math.max(28, cardHeight),
      cellWidth,
      cellHeight,
    };
  }, [arenaCardCount, arenaGridSize.height, arenaGridSize.width]);

  const isDenseArena = arenaCardCount > 20;
  const isSpaciousArena = arenaCardCount <= 20;

  const safePlayers = gameState?.players ?? [];
  const opponents = safePlayers.filter((player) => player.playerId !== myRealId);
  const aiOpponent = opponents.find((player) => player.controller === "AI");
  const aiPresence = gameState?.aiState && aiOpponent && gameState.aiState.playerId === aiOpponent.playerId
    ? gameState.aiState
    : null;
  const waitingSlots = gameState
    ? Array.from({ length: gameState.maxPlayers }, (_, index) => gameState.players[index] ?? null)
    : [];
  const isMyTurn = gameState?.players?.[gameState.turnIndex]?.playerId === myRealId;
  const isMainActionPhase = isMyTurn && gameState?.turnActionStep === 0;
  const isSpecialActionPhase = isMyTurn && gameState?.turnActionStep === 1;
  const myLivingCardIds = gameState
    ? gameState.arena.filter((card) => card.ownerId === myRealId && card.status !== 'tombstone').map((card) => card.id)
    : [];
  const blockedCardIds = isMyTurn && myLivingCardIds.length > 1
    ? gameState?.playedCardIdsByPlayer?.[myRealId] ?? []
    : [];
  const blockedCardIdSet = new Set(blockedCardIds);

  const handleSkipSpecial = useCallback(() => {
    if (!gameState || !isSpecialActionPhase) return;
    const actionSourceCard = gameState.arena.find((entry) => entry.ownerId === myRealId && entry.status !== 'tombstone');
    if (!actionSourceCard) return;

    socket?.emit('player_action', {
      gameId: gameState.gameId,
      cardId: actionSourceCard.id,
      type: 'SKIP_SPECIAL',
    });

    setSpecialCardPending(null);
    setSwapFirstTargetId(null);
  }, [gameState, isSpecialActionPhase, myRealId, socket]);

  const getSmartTargetsList = (cardId: string, range: number): string[] => {
    if (!gameState) return [];

    const targetIds: string[] = [];
    const currentIndex = gameState.arena.findIndex((card) => card.id === cardId);
    if (currentIndex < 0) return [];
    const total = gameState.arena.length;
    const attacker = gameState.arena[currentIndex];
    if (!attacker) return [];

    // On cherche vers la droite (circulaire)
    for (let i = 1; i < total && targetIds.length < range; i++) {
      const idx = (currentIndex + i) % total;
      const card = gameState.arena[idx];

      // Sauter les morts et les alliés
      if (card.status !== 'tombstone' && card.ownerId !== attacker.ownerId) {
        targetIds.push(card.id);
      }
    }
    return targetIds;
  };

  const telegraphTargetIds = useMemo(() => {
    if (!gameState || !myRealId) return [] as string[];
    const currentPlayer = gameState.players[gameState.turnIndex];
    if (!currentPlayer || currentPlayer.playerId !== myRealId) return [] as string[];
    if (gameState.phase !== 'action' || gameState.winnerId) return [] as string[];
    if (specialCardPending || actionChoiceMadeThisTurn) return [] as string[];

    if (!selectedCardId) return [] as string[];

    const activeCard = gameState.arena.find((card) => card.id === selectedCardId);
    if (!activeCard || activeCard.ownerId !== myRealId || activeCard.status === 'tombstone') return [] as string[];

    const rangeToPreview = targetingRange && targetingRange > 0 ? targetingRange : 1;
    return getSmartTargetsList(activeCard.id, rangeToPreview);
  }, [
    gameState,
    myRealId,
    selectedCardId,
    specialCardPending,
    activeAction,
    isAnimating,
    actionChoiceMadeThisTurn,
    targetingRange
  ]);

  const telegraphPaths = useMemo(() => {
    if (!gameState || telegraphTargetIds.length === 0 || layout.cellWidth <= 0 || layout.cellHeight <= 0) {
      return [] as Array<{ targetId: string; d: string; fromX: number; fromY: number; toX: number; toY: number }>;
    }

    const attacker = selectedCardId
      ? gameState.arena.find((card) => card.id === selectedCardId)
      : null;
    if (!attacker) return [] as Array<{ targetId: string; d: string; fromX: number; fromY: number; toX: number; toY: number }>;
    const attackerIndex = gameState.arena.findIndex((card) => card.id === attacker.id);
    if (attackerIndex < 0) return [] as Array<{ targetId: string; d: string; fromX: number; fromY: number; toX: number; toY: number }>;

    const getCenter = (index: number) => {
      const row = Math.floor(index / layout.columns);
      const col = index % layout.columns;
      return {
        x: col * (layout.cellWidth + layout.gap) + layout.cellWidth / 2,
        y: row * (layout.cellHeight + layout.gap) + layout.cellHeight / 2,
      };
    };

    const from = getCenter(attackerIndex);
    return telegraphTargetIds
      .map((targetId) => {
        const targetIndex = gameState.arena.findIndex((card) => card.id === targetId);
        if (targetIndex < 0) return null;
        const to = getCenter(targetIndex);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const cx1 = from.x + dx * 0.35;
        const cy1 = from.y + Math.max(-120, Math.min(120, dy * 0.12 - 26));
        const cx2 = from.x + dx * 0.75;
        const cy2 = to.y - Math.max(-120, Math.min(120, dy * 0.12 - 26));
        const d = `M ${from.x} ${from.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${to.x} ${to.y}`;
        return { targetId, d, fromX: from.x, fromY: from.y, toX: to.x, toY: to.y };
      })
      .filter((path): path is { targetId: string; d: string; fromX: number; fromY: number; toX: number; toY: number } => Boolean(path));
  }, [gameState, telegraphTargetIds, layout.columns, layout.cellWidth, layout.cellHeight, layout.gap]);

  const telegraphViewport = useMemo(() => {
    const fallbackWidth = Math.max(1, layout.columns * layout.cellWidth + Math.max(0, layout.columns - 1) * layout.gap);
    const fallbackHeight = Math.max(1, layout.rows * layout.cellHeight + Math.max(0, layout.rows - 1) * layout.gap);
    return {
      width: arenaGridSize.width > 0 ? arenaGridSize.width : fallbackWidth,
      height: arenaGridSize.height > 0 ? arenaGridSize.height : fallbackHeight,
    };
  }, [arenaGridSize.width, arenaGridSize.height, layout.columns, layout.rows, layout.cellWidth, layout.cellHeight, layout.gap]);

  if (!roomGameId) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-900 text-white font-mono">
        <div className="text-sky-400 font-bold tracking-widest animate-pulse">REDIRECTING_TO_LOBBY...</div>
      </div>
    );
  }

  if (!gameState) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-900 text-white font-mono">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
          <div className="text-sky-400 font-bold tracking-widest animate-pulse">ESTABLISHING_LINK...</div>
        </div>
      </div>
    );
  }

  if (gameState.phase === 'waiting') {
    return (
      <div className="h-screen  w-full flex flex-col items-center justify-center bg-[#010105] text-white vortex-container overflow-hidden">
        <div className="vortex-bg opacity-40" />
        <div className="scanlines" />

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative z-50 flex flex-col items-center gap-10"
        >
          <div className="relative">
            <motion.div
              animate={{ scale: [1, 1.4, 1], opacity: [0.2, 0.5, 0.2] }}
              transition={{ duration: 3, repeat: Infinity }}
              className="w-48 h-48 bg-sky-500/10 rounded-full blur-3xl"
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-24 h-24 border-2 border-sky-500/20 rounded-full border-t-sky-400 animate-spin" />
            </div>
          </div>

          <div className="flex flex-col items-center gap-4 text-center">
            <h1 className="text-4xl font-black italic tracking-tighter text-sky-400">WAITING_FOR_PLAYERS</h1>
            <p className="text-white/40 font-mono text-sm tracking-[0.2em] uppercase">Sector_Secure | Scanning_For_Hostiles</p>
          </div>

          <div className="flex gap-4 items-center">
            <div className="px-6 py-2 bg-slate-800/40 border border-white/10 rounded-xl backdrop-blur-xl">
              <span className="text-xs font-black text-sky-200">PLAYERS_CONNECTED: {gameState.players.length}/{gameState.maxPlayers}</span>
            </div>
          </div>

          <div className="text-[10px] text-white/30 font-mono tracking-[0.2em] uppercase">
            START_WHEN_FULL_{gameState.maxPlayers}
          </div>

          <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-slate-900/30 p-4 backdrop-blur-xl">
            <div className="text-[10px] font-black uppercase tracking-[0.3em] text-sky-200 mb-3">
              Opponents_List
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {waitingSlots.map((player, index) => {
                const isMe = player?.playerId === myRealId;
                return (
                  <div
                    key={`wait-slot-${index}`}
                    className={`h-10 rounded-lg border px-3 flex items-center gap-2 ${
                      player ? "border-white/20 bg-white/5" : "border-white/10 bg-black/20"
                    }`}
                  >
                    <span className="text-[10px] font-mono text-white/50">#{index + 1}</span>
                    {player ? (
                      <>
                        <span className={`text-[10px] font-black uppercase tracking-[0.12em] ${isMe ? "text-sky-300" : "text-rose-300"}`}>
                          {isMe ? "YOU" : "OPPONENT"}
                        </span>
                        <span className="text-[10px] font-mono text-white/60 truncate">{player.playerId.slice(0, 12)}</span>
                      </>
                    ) : (
                      <span className="text-[10px] font-mono text-white/40">WAITING...</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-10 text-[10px] text-white/10 font-black tracking-[0.5em] uppercase italic animate-pulse">
            Establishing_Link_To_Arena_Grid...
          </div>
        </motion.div>
      </div>
    );
  }

  const handleAction = (cardId: string, type: 'ATTACK' | 'MOVE' | 'DEFEND' | 'SPECIAL', range?: number) => {
    const selectedCard = selectedCardId
      ? gameState.arena.find((entry) => entry.id === selectedCardId)
      : null;
    const actionSourceCard = selectedCard && selectedCard.ownerId === myRealId && selectedCard.status !== 'tombstone'
      ? selectedCard
      : gameState.arena.find((entry) => entry.ownerId === myRealId && entry.status !== 'tombstone') ?? null;
    const isBlockedSelectedCard = Boolean(selectedCard && blockedCardIdSet.has(selectedCard.id));

    // --- NOUVEAU : Si on est en mode "Utilisation de Carte Spéciale" (Potion, Phoenix, etc.) ---
    if (specialCardPending) {
      const targetCard = gameState.arena.find(c => c.id === cardId);
      if (!actionSourceCard) {
        addLog("SYSTEM::NO_AVAILABLE_CARD_FOR_SPECIAL", 'info');
        return;
      }

      // Changement de place : Requiert 2 cibles
      if (specialCardPending.name === 'Changement de place') {
        if (!swapFirstTargetId) {
          setSwapFirstTargetId(cardId);
          toast.info("POSITION_SWAP::FIRST_READY", {
            description: "PLEASE_SELECT_TARGET_UNIT_FOR_SWITCH",
            duration: 5000,
          });
          return;
        }

        if (swapFirstTargetId === cardId) {
          toast.error("SYSTEM::CALIBRATION_ERROR", {
            description: "UNIT_CANNOT_SWAP_WITH_ITS_OWN_VECTOR",
          });
          return;
        }

        socket?.emit('player_action', {
          gameId: gameState.gameId,
          cardId: actionSourceCard.id,
          type: 'SPECIAL',
          specialCardId: specialCardPending.id,
          targetIds: [swapFirstTargetId, cardId]
        });

        setActionChoiceMadeThisTurn(true);
        setSpecialCardPending(null);
        setSwapFirstTargetId(null);
        return;
      }

      // RÈGLE Phoenix : Uniquement tombstones alliés
      if (specialCardPending.name === 'Phoenix') {
        if (targetCard?.ownerId !== myRealId || targetCard?.status !== 'tombstone') {
          addLog(`SYSTEM::TARGET_INVALID_FRIENDLY_TOMBSTONE_REQUIRED`, 'info');
          return;
        }
      }
      // RÈGLE Potion / Immunité : uniquement unités alliées vivantes
      else if (specialCardPending.name === 'Potion' || specialCardPending.name === 'Immunité') {
        if (targetCard?.ownerId !== myRealId || targetCard?.status === 'tombstone') {
          addLog(`SYSTEM::TARGET_INVALID_OWN_UNIT_REQUIRED`, 'info');
          return;
        }
      }

      socket?.emit('player_action', {
        gameId: gameState.gameId,
        cardId: actionSourceCard.id,
        type: 'SPECIAL',
        specialCardId: specialCardPending.id,
        targetIds: [cardId] // On vise la carte cliquée
      });

      // On réinitialise l'état
      setActionChoiceMadeThisTurn(true);
      setSpecialCardPending(null);
      return;
    }

    if (gameState.players[gameState.turnIndex].playerId !== myRealId) return;
    const card = gameState.arena.find(c => c.id === cardId);
    if (!card) return;
    if (isBlockedSelectedCard) {
      toast.info("CARD_LOCKED_THIS_TURN", {
        description: "THIS_CARD_MUST_WAIT_UNTIL_THE_OTHER_LIVING_CARDS_FINISH_THEIR_CYCLE",
      });
      return;
    }

    if (type === 'MOVE') {
      if (warriorTargeting) {
        setWarriorTargeting(false);
      }
      if (!selectedCard || selectedCard.ownerId !== myRealId || selectedCard.status === 'tombstone') {
        return;
      }

      if (!movePending) {
        const hasTombstoneSlot = gameState.arena.some((c) => c.status === 'tombstone');
        if (!hasTombstoneSlot) {
          toast.info("MOVE_UNAVAILABLE", {
            description: "NO_TOMBSTONE_SLOT_AVAILABLE_FOR_SWITCH",
          });
          return;
        }

        setActionChoiceMadeThisTurn(true);
        setTargetingRange(null);
        setSpecialCardPending(null);
        setSwapFirstTargetId(null);
        setMovePending(true);
        toast.info("MOVE_MODE_ENABLED", {
          description: "SELECT_A_TOMBSTONE_SLOT_TO_SWITCH_POSITION",
        });
        return;
      }

      if (card.status !== 'tombstone') {
        toast.info("MOVE_TARGET_INVALID", {
          description: "TARGET_MUST_BE_A_TOMBSTONE_SLOT",
        });
        return;
      }

      socket?.emit('player_action', {
        gameId: gameState.gameId,
        cardId: selectedCard.id,
        type: 'MOVE',
        targetIds: [card.id]
      });
      setMovePending(false);
      return;
    } else if (type === 'ATTACK') {
      if (movePending) {
        setMovePending(false);
      }
      if (!selectedCard || selectedCard.ownerId !== myRealId || selectedCard.status === 'tombstone') {
        return;
      }

      if (selectedCard.type === 'GUERRIER') {
        if (!warriorTargeting) {
          setActionChoiceMadeThisTurn(true);
          setTargetingRange(null);
          setSpecialCardPending(null);
          setSwapFirstTargetId(null);
          setWarriorTargeting(true);
          toast.info("WARRIOR_TARGET_MODE", {
            description: "SELECT_ANY_LIVING_ENEMY_CARD",
          });
          return;
        }

        if (card.ownerId === myRealId || card.status === 'tombstone') {
          toast.info("WARRIOR_TARGET_INVALID", {
            description: "TARGET_MUST_BE_A_LIVING_ENEMY",
          });
          return;
        }

        socket?.emit('player_action', {
          gameId: gameState.gameId,
          cardId: selectedCard.id,
          type: 'ATTACK',
          targetIds: [card.id]
        });
        setWarriorTargeting(false);
        return;
      }

      const stats = CARD_STATS[selectedCard.type as keyof typeof CARD_STATS];
      if (stats.range > 1 && !range) {
        setActionChoiceMadeThisTurn(true);
        setTargetingRange(stats.range);
        return;
      }
      
      const targetIds = getSmartTargetsList(selectedCard.id, range || stats.range);
      if (targetIds.length > 0) {
        setActionChoiceMadeThisTurn(true);
        socket?.emit('player_action', {
          gameId: gameState.gameId,
          cardId: selectedCard.id,
          type: 'ATTACK',
          targetIds
        });
        setTargetingRange(null);
      }
    } else if (type === 'DEFEND') {
      if (movePending) {
        setMovePending(false);
      }
      if (warriorTargeting) {
        setWarriorTargeting(false);
      }
      setActionChoiceMadeThisTurn(true);
      socket?.emit('player_action', {
        gameId: gameState.gameId,
        cardId: selectedCard?.id ?? cardId,
        type: 'DEFEND'
      });
      setTargetingRange(null);
    }
  };

  const myMatchRewards = gameState.matchRewardsByPlayer?.[myRealId] ?? { GOLD: 0, ESSENCE: 0, DIAMOND: 0 };
  const hasAnyMatchReward = myMatchRewards.GOLD > 0;
  const myGodLinkActive = Boolean(gameState.godLineByPlayer?.[myRealId]?.active);
  const enemyGodLinkActive = gameState.players.some(
    (player) => player.playerId !== myRealId && Boolean(gameState.godLineByPlayer?.[player.playerId]?.active)
  );

  return (
    <div className="h-screen w-full flex flex-col text-white vortex-container relative font-sans selection:bg-sky-500/30">
      <div className="vortex-bg opacity-40" />
      <div className="scanlines" />

      {/* Chaos Overlay */}
      <AnimatePresence>
        {(() => {
          const aa = activeAction as any;
          if (aa?.type === 'SPECIAL' && aa?.specialCardName === 'Mélange (Chaos)') {
            return <ChaosEffect iKey={`chaos-${aa.timestamp}`} />;
          }
          return null;
        })()}
      </AnimatePresence>

      {/* --- HEADER (Opponents & Timer) --- */}
      <header className="h-[var(--header-height)] min-h-[52px] border-b border-white/5 bg-slate-900/20 backdrop-blur-xl flex items-center px-6 md:px-8 z-50">
        <div className="flex items-center gap-6 flex-1">
          <div className="flex items-center gap-4">
            {opponents.map((opp, idx) => (
              <div key={idx} className="w-11 h-11 rounded-xl bg-slate-800/40 border border-white/10 flex items-center justify-center overflow-hidden shadow-xl ring-2 ring-rose-500/20">
                <img src={opp.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${opp.playerId}`} alt="Opponent" className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
          <div className="flex flex-col border-l border-white/10 pl-6 justify-center">
            <span className="text-[10px] text-rose-300 font-black tracking-[0.2em] uppercase opacity-70">Sector_Opposition | TURN_{gameState.turnCount}</span>
            <span className="text-[11px] text-white/30 font-mono tracking-tighter italic">#{gameState.gameId.slice(0, 8)}</span>
            <span className="text-[10px] text-white/40 font-mono">
              {opponents.length > 0
                ? opponents.map((opp, idx) => `ENEMY_${idx + 1}:${opp.playerId.slice(0, 6)}`).join(" | ")
                : "NO_OPPONENT"}
            </span>
            {aiPresence && (
              <div className="mt-1.5 flex items-center gap-2">
                <span className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.18em] ${
                  aiPresence.status === "thinking"
                    ? "border-amber-300/60 bg-amber-400/10 text-amber-200"
                    : "border-cyan-300/50 bg-cyan-400/10 text-cyan-200"
                }`}>
                  {aiPresence.status === "thinking" ? "ChatGPT Thinking" : "ChatGPT Decision"}
                </span>
                {aiPresence.status === "thinking" ? (
                  <span className="text-[10px] text-amber-100/80 font-mono italic">
                    Analyse du plateau...
                  </span>
                ) : aiPresence.message ? (
                  <span className="text-[10px] text-white/55 font-mono italic truncate max-w-[34rem]">
                    {aiPresence.message}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* TIMER BLOCK */}
        <div className="flex flex-col items-center gap-1.5 mx-8">
          <div className="text-2xl font-black italic tracking-tighter text-sky-100 tabular-nums">00:{gameState.timeline.toString().padStart(2, '0')}</div>
          <div className="w-56 h-1.5 bg-slate-950/40 border border-white/5 rounded-full overflow-hidden shadow-inner">
            <motion.div
              animate={{ width: `${(gameState.timeline / 25) * 100}%` }}
              className="h-full bg-gradient-to-r from-sky-400 to-sky-600 rounded-full"
            />
          </div>
        </div>

        <div className="flex-1 flex justify-end items-center gap-4">
          <div className="flex items-center gap-2">
            {myGodLinkActive && (
              <motion.div
                animate={{ opacity: [0.55, 1, 0.55] }}
                transition={{ duration: 1, repeat: Infinity }}
                className="rounded-full border border-amber-300/75 bg-amber-500/25 px-3 py-1 text-[9px] font-black uppercase tracking-[0.2em] text-amber-100"
              >
                YOUR GOD MODE
              </motion.div>
            )}
            {enemyGodLinkActive && (
              <motion.div
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 1, repeat: Infinity, delay: 0.12 }}
                className="rounded-full border border-rose-300/75 bg-rose-500/25 px-3 py-1 text-[9px] font-black uppercase tracking-[0.2em] text-rose-100"
              >
                ENEMY GOD MODE
              </motion.div>
            )}
          </div>
          <div className="px-5 py-2 bg-white/5 border border-white/10 rounded-lg backdrop-blur-md">
            <span className="text-[12px] font-black uppercase text-sky-400 tracking-widest">{gameState?.phase || 'STANDING_BY'}</span>
          </div>
        </div>

      </header>

      {/* --- TACTICAL TICKER BAR --- */}
      <div className="h-6 min-h-[24px] bg-slate-900/40 border-b border-white/5 flex items-center overflow-hidden z-40 px-6 md:px-8">
        <div className="shrink-0 flex items-center gap-2 mr-6 border-r border-white/10 pr-6 h-full">
          <div className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
          <span className="text-[9px] font-black text-white/30 tracking-[0.3em] uppercase">Tactical_Feed</span>
        </div>
        <div className="flex-1 flex items-center gap-6 overflow-x-auto scrollbar-hide">
          <AnimatePresence mode="popLayout">
            {gameLogs.map((log) => (
              <motion.div
                key={log.id}
                initial={{ opacity: 0, x: -20, scale: 0.95 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ type: 'spring', damping: 20, stiffness: 100 }}
                className={`flex items-center gap-2 whitespace-nowrap px-3 py-1 rounded-full border text-[9px] font-bold tracking-tight transition-colors
                  ${log.type === 'action' ? 'border-sky-500/30 bg-sky-500/5 text-sky-300' :
                    log.type === 'system' ? 'border-rose-500/30 bg-rose-500/5 text-rose-300' :
                      'border-white/5 bg-white/5 text-white/50'}`}
              >
                <span className="opacity-30">[{new Date(log.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}]</span>
                {log.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>


      {/* --- ARENA (The Grid) --- */}
      <main className="flex-1 min-h-0 p-1 sm:p-1.5 md:p-2 lg:p-2.5 pt-1 sm:pt-1.5 md:pt-2 flex w-full relative z-20 overflow-hidden gap-1 sm:gap-1.5 md:gap-2">

        {/* Cinematic Zone (30%) */}
        <div className="hidden md:flex w-[25%] h-full flex-col min-w-[320px]">
          <div className="flex-1 bg-slate-800/10 border border-white/5 rounded-3xl flex flex-col items-center justify-center p-4 sm:p-5 md:p-6 backdrop-blur-2xl relative overflow-hidden group shadow-2xl">
            <div className="absolute inset-0 bg-radial-gradient from-sky-500/5 to-transparent pointer-events-none" />
            {(() => {
              const cinematicCard = cinematicDisplayCard;
              if (!cinematicCard && !specialCardPending) return null;
              const backgroundLabel = isAnimating && activeAction && cinematicPoseMode === "attack"
                ? `${cinematicCard?.type ?? "CARD"} ATTACK`
                : `${cinematicCard?.type ?? "CARD"} READY`;
              const specialTheme = getSpecialCinematicTheme(specialCardPending);

              return (
                <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(90,163,203,0.12),transparent_58%)]" />
                  {specialCardPending ? (
                    <div className="absolute inset-0">
                      <motion.div
                        animate={{ x: ["-28%", "0%"] }}
                        transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
                        className="absolute top-[10%] left-0 flex gap-16 whitespace-nowrap opacity-[0.14]"
                      >
                        {Array.from({ length: 3 }).map((_, index) => (
                          <h1
                            key={`special-top-${specialCardPending.id}-${index}`}
                            className="text-6xl xl:text-7xl font-[1000] tracking-tighter italic text-white leading-none uppercase"
                          >
                            {specialCardPending.name}{" "}
                            <span className={cn("text-transparent bg-clip-text bg-gradient-to-b", specialTheme.titleGradient)}>
                              Ready
                            </span>
                          </h1>
                        ))}
                      </motion.div>
                      <motion.div
                        animate={{ x: ["0%", "24%"] }}
                        transition={{ duration: 10, repeat: Infinity, ease: "linear" }}
                        className="absolute bottom-[14%] left-[-10%] flex gap-16 whitespace-nowrap opacity-[0.09]"
                      >
                        {Array.from({ length: 3 }).map((_, index) => (
                          <h1
                            key={`special-bottom-${specialCardPending.id}-${index}`}
                            className="text-6xl xl:text-7xl font-[1000] tracking-tighter italic text-white leading-none uppercase"
                          >
                            {specialCardPending.name}{" "}
                            <span className={cn("text-transparent bg-clip-text bg-gradient-to-b", specialTheme.titleGradient)}>
                              Ready
                            </span>
                          </h1>
                        ))}
                      </motion.div>
                    </div>
                  ) : isAnimating && activeAction && cinematicPoseMode === "attack" ? (
                    <div ref={attackBannerContainerRef} className="absolute inset-0 overflow-hidden">
                      <motion.div
                        key={`attack-flash-${backgroundLabel}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: [0, 0.45, 0] }}
                        transition={{ duration: 0.28, ease: "easeOut" }}
                        className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.32),transparent_62%)]"
                      />
                      <h1
                        ref={attackBannerMeasureRef}
                        className="absolute top-[9%] left-0 whitespace-nowrap text-[5.2rem] xl:text-[6.4rem] font-[1000] tracking-tighter italic text-white leading-none uppercase opacity-0"
                      >
                        {cinematicAttackBannerText}
                      </h1>
                      <motion.div
                        key={`attack-echo-${backgroundLabel}`}
                        initial={{ x: "-128%", opacity: 0 }}
                        animate={{ x: "3.5%", opacity: 0.34 }}
                        transition={{ duration: 0.5, ease: "easeOut" }}
                        className="absolute top-[9%] left-0"
                      >
                        <h1
                          className="whitespace-nowrap text-[5.2rem] xl:text-[6.4rem] font-[1000] tracking-tighter italic text-cyan-200 leading-none uppercase blur-[1.5px]"
                          style={{ transform: `scale(${attackBannerScale})`, transformOrigin: "left top" }}
                        >
                          {cinematicAttackBannerText}
                        </h1>
                      </motion.div>
                      <motion.div
                        key={`attack-banner-${backgroundLabel}`}
                        initial={{ x: "-120%", opacity: 0 }}
                        animate={{ x: "2%", opacity: 1 }}
                        transition={{ duration: 0.42, ease: "easeOut" }}
                        className="absolute top-[9%] left-0"
                      >
                        <h1
                          className="whitespace-nowrap text-[5.2rem] xl:text-[6.4rem] font-[1000] tracking-tighter italic text-white leading-none uppercase"
                          style={{ transform: `scale(${attackBannerScale})`, transformOrigin: "left top" }}
                        >
                          {cinematicCard.type}{" "}
                          <span className="text-transparent bg-clip-text bg-gradient-to-b from-cyan-300 via-cyan-400 to-blue-600">
                            Attack
                          </span>
                        </h1>
                      </motion.div>
                    </div>
                  ) : (
                    <>
                      <motion.div
                        animate={{ x: ["-28%", "0%"] }}
                        transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
                        className="absolute top-[10%] left-0 flex gap-16 whitespace-nowrap opacity-[0.14]"
                      >
                        {Array.from({ length: 3 }).map((_, index) => (
                          <h1
                            key={`cinematic-top-${backgroundLabel}-${index}`}
                            className="text-6xl xl:text-7xl font-[1000] tracking-tighter italic text-white leading-none uppercase"
                          >
                            {cinematicCard.type}{" "}
                            <span className="text-transparent bg-clip-text bg-gradient-to-b from-cyan-400 to-blue-600">
                              Ready
                            </span>
                          </h1>
                        ))}
                      </motion.div>
                      <motion.div
                        animate={{ x: ["0%", "24%"] }}
                        transition={{ duration: 10, repeat: Infinity, ease: "linear" }}
                        className="absolute bottom-[14%] left-[-10%] flex gap-16 whitespace-nowrap opacity-[0.09]"
                      >
                        {Array.from({ length: 3 }).map((_, index) => (
                          <h1
                            key={`cinematic-bottom-${backgroundLabel}-${index}`}
                            className="text-6xl xl:text-7xl font-[1000] tracking-tighter italic text-white leading-none uppercase"
                          >
                            {cinematicCard.type}{" "}
                            <span className="text-transparent bg-clip-text bg-gradient-to-b from-cyan-400 to-blue-600">
                              Ready
                            </span>
                          </h1>
                        ))}
                      </motion.div>
                    </>
                  )}
                </div>
              );
            })()}

            <AnimatePresence mode="wait">
              {specialCardPending ? (
                <motion.div
                  key={`special-cinematic-${specialCardPending.id}`}
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, x: 80 }}
                  className="flex flex-col items-center justify-center w-full"
                >
                  {(() => {
                    const specialTheme = getSpecialCinematicTheme(specialCardPending);
                    return (
                      <>
                        <div className={cn("text-[10px] font-bold tracking-[0.4em] mb-6 uppercase opacity-90", specialTheme.accentText)}>
                          {specialTheme.label}
                        </div>
                        <motion.div
                          initial={{ y: 12, opacity: 0.4, scale: 0.96 }}
                          animate={{ y: [12, 0, 2], opacity: [0.4, 1, 1], scale: [0.96, 1, 1] }}
                          transition={{ duration: 0.55, ease: "easeOut" }}
                          className="w-[18rem] aspect-[3/4] relative z-20"
                        >
                          <div className={cn("absolute inset-0 -z-10 blur-3xl rounded-full", specialTheme.glow)} />
                          <div className={cn("absolute inset-0 rounded-[2rem] border backdrop-blur-sm", specialTheme.accentBorder, specialTheme.accentBg)} />
                          <AttackSpeedLines
                            key={`special-lines-${specialCardPending.id}`}
                            active
                            frameIndex={0}
                            frameCount={1}
                            effect={DEFAULT_SPECIAL_BACKGROUND_EFFECT}
                            startDelayMs={40}
                            className="z-10"
                          />
                          {specialCardPending.image ? (
                            <img
                              src={specialCardPending.image}
                              alt={specialCardPending.name}
                              className="absolute inset-0 z-20 h-full w-full object-contain p-5 drop-shadow-[0_0_24px_rgba(255,255,255,0.35)]"
                            />
                          ) : null}
                        </motion.div>

                        <div className="mt-8 flex flex-col items-center gap-2">
                          <div className="h-px w-40 bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                          <span className={cn("text-xl font-black tracking-[0.2em] text-white/95 italic uppercase", specialTheme.accentText)}>
                            {specialCardPending.name}
                          </span>
                          <div className={cn("rounded-full border px-4 py-1.5 text-[11px] font-black uppercase tracking-[0.16em] shadow-[0_0_20px_rgba(255,255,255,0.08)]", specialTheme.accentBorder, specialTheme.accentBg, specialTheme.accentText)}>
                            Select Target
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </motion.div>
              ) : isAnimating && activeAction && !specialCardPending ? (
                <motion.div
                  key="cinematic-content"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, x: 80 }}
                  className="flex flex-col items-center justify-center w-full"
                >
                  <div className="text-[10px] text-sky-400 font-bold tracking-[0.4em] mb-6 uppercase opacity-80">Volumetric_Resolved_Strike</div>
	                  {(() => {
	                    const attacker = gameState.arena.find(c => c.id === activeAction.attackerId);
	                    if (!attacker) return null;
	                    const reactionMessages = getReactionMessages(gameState, activeAction);
	                    const primaryReactionMessage = reactionMessages[0] ?? null;

	                    const attackText =
	                      attacker.ownerId === myRealId
	                        ? `${attacker.type} ATTAQUE`
                        : "L'ENNEMI ATTAQUE";
                    const attackImageSrc = getCardImage(attacker, "attack", attackFrameIndex);
                    const idleImageSrc = getCardImage(attacker, "idle");

                    return (
                      <>
                        <motion.div
                          initial={{ x: 0, opacity: 0, rotate: -2, scale: 0.92 }}
                          animate={cinematicPoseMode === 'attack'
                            ? { x: [0, 18, 42], opacity: [0, 1, 1], rotate: [-2, 1, 3], scale: [0.92, 1.01, 1] }
                            : { x: 0, opacity: 1, rotate: 0, scale: 1 }}
                          exit={{ x: 240, opacity: 0, rotate: 12, scale: 1.08 }}
                          transition={{
                            duration: cinematicPoseMode === 'attack' ? 2 : 0.5,
                            ease: "easeOut",
                          }}
                          className={`w-[25rem] aspect-[4/5] relative ${specialCardPending ? 'z-[60]' : 'z-20'}`}
                        >
                          <div className="absolute inset-0 -z-10 bg-sky-400/20 blur-2xl rounded-full" />
                          <div className="h-full w-full flex items-center justify-center p-2 relative">
                            <>
                              <motion.img
                                src={attackImageSrc}
                                alt={`${attacker.type}-attack`}
                                animate={{ opacity: cinematicPoseMode === 'attack' ? 1 : 0 }}
                                transition={{ duration: 0.28, ease: "easeOut" }}
                                className="absolute inset-0 z-10 h-full w-full object-contain drop-shadow-[0_0_20px_rgba(255,255,255,0.55)]"
                              />
                              <motion.img
                                src={idleImageSrc}
                                alt={`${attacker.type}-idle`}
                                animate={{ opacity: cinematicPoseMode === 'idle' ? 1 : 0 }}
                                transition={{ duration: 0.28, ease: "easeOut" }}
                                className="absolute inset-0 z-10 h-full w-full object-contain drop-shadow-[0_0_20px_rgba(255,255,255,0.48)]"
                              />
                            </>
                          </div>
                        </motion.div>

	                        <div className="mt-8 flex flex-col items-center gap-2">
	                          <div className="h-px w-40 bg-gradient-to-r from-transparent via-sky-400/50 to-transparent" />
	                          <span className="text-xl font-black tracking-[0.2em] text-white/90 italic">{attackText}</span>
	                          {primaryReactionMessage ? (
	                            <motion.div
	                              initial={{ opacity: 0, y: 10, scale: 0.96 }}
	                              animate={{ opacity: [0, 1, 1], y: [10, 0, 0], scale: [0.96, 1, 1] }}
	                              transition={{ duration: 0.45, delay: 0.9, ease: "easeOut" }}
	                              className="mt-2 rounded-full border border-emerald-300/35 bg-emerald-500/10 px-4 py-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-emerald-200 shadow-[0_0_20px_rgba(52,211,153,0.18)]"
	                            >
	                              {primaryReactionMessage}
	                            </motion.div>
	                          ) : null}
	                        </div>
	                      </>
	                    );
	                  })()}
                </motion.div>
              ) : (
                <motion.div
                  key="standby-content"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex flex-col items-center justify-center w-full"
                >
                  {(() => {
                    const activeCard = selectedCardId
                      ? gameState.arena.find((card) => card.id === selectedCardId) ?? gameState.arena[gameState.currentPlayerCardIndex]
                      : gameState.arena[gameState.currentPlayerCardIndex];
                    if (!activeCard) return null;
                    const idleImageSrc = getCardImage(activeCard, "idle");
                    const idleText = activeCard.ownerId === myRealId ? `${activeCard.type} READY` : `${activeCard.type} STANDBY`;
                    return (
                      <>
                        <motion.div
                          animate={{ y: [0, -8, 0], scale: [1, 1.02, 1] }}
                          transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
                          className={`w-[18rem] aspect-[4/5] relative ${specialCardPending ? 'z-[60]' : 'z-20'}`}
                        >
                          <div className="absolute inset-0 -z-10 bg-sky-400/20 blur-2xl rounded-full" />
                          <div className="h-full w-full flex items-center justify-center p-2 relative">
                            <img
                              src={idleImageSrc}
                              alt={`${activeCard.type}-idle`}
                              className="absolute inset-0 h-full w-full object-contain drop-shadow-[0_0_18px_rgba(255,255,255,0.5)]"
                            />
                          </div>
                        </motion.div>
                        <div className="mt-6 text-[11px] font-black tracking-[0.18em] uppercase text-white/70 italic">{idleText}</div>
                      </>
                    );
                  })()}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Atmosphere Rays */}
            <div className="absolute inset-0 pointer-events-none opacity-20">
              <div className="absolute -top-1/4 -left-1/4 w-full h-full bg-gradient-to-br from-white/10 to-transparent blur-3xl rounded-full" />
            </div>
          </div>
        </div>

        {/* Arena Grid (70%) */}
        <div ref={arenaGridRef} className="relative flex-1 overflow-hidden h-full flex items-center min-w-0">
          <AnimatePresence>
            {telegraphPaths.length > 0 && (
              <motion.svg
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-[140] pointer-events-none"
                viewBox={`0 0 ${Math.max(1, telegraphViewport.width)} ${Math.max(1, telegraphViewport.height)}`}
                preserveAspectRatio="xMidYMid slice"
              >
                {telegraphPaths.map((path, index) => (
                  <g key={`telegraph-${path.targetId}-${index}`}>
                    <motion.path
                      d={path.d}
                      fill="none"
                      stroke="rgba(56,189,248,0.32)"
                      strokeWidth={12}
                      strokeLinecap="round"
                    />
                    <motion.path
                      d={path.d}
                      fill="none"
                      stroke="rgba(255,255,255,0.95)"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeDasharray="12 10"
                      animate={{ strokeDashoffset: [0, -30] }}
                      transition={{ duration: 0.6, repeat: Infinity, ease: "linear" }}
                    />
                    <motion.circle
                      cx={path.fromX}
                      cy={path.fromY}
                      r={7}
                      fill="rgba(56,189,248,0.95)"
                      animate={{ scale: [1, 1.35, 1], opacity: [0.7, 1, 0.7] }}
                      transition={{ duration: 0.7, repeat: Infinity }}
                    />
                    <motion.circle
                      cx={path.toX}
                      cy={path.toY}
                      r={6}
                      fill="rgba(251,191,36,0.95)"
                      animate={{ scale: [1, 1.25, 1], opacity: [0.7, 1, 0.7] }}
                      transition={{ duration: 0.7, repeat: Infinity, delay: 0.12 }}
                    />
                  </g>
                ))}
              </motion.svg>
            )}
          </AnimatePresence>
          <div
            className="grid w-full h-full"
            style={{
              gap: `${layout.gap}px`,
              gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
            }}
          >
            {gameState?.arena?.map((card, idx) => {
              const isTargeted = Boolean(
                selectedCardId &&
                targetingRange &&
                getSmartTargetsList(selectedCardId, targetingRange).includes(card.id)
              );
              const isBeingHit = activeAction && activeAction.targetIds.includes(card.id);
              const isMoveTarget = movePending &&
                gameState.players[gameState.turnIndex].playerId === myRealId &&
                card.status === 'tombstone';
              const isWarriorTarget = warriorTargeting &&
                gameState.players[gameState.turnIndex].playerId === myRealId &&
                card.ownerId !== myRealId &&
                card.status !== 'tombstone';
              const cardDamagePopups = damagePopups.filter((popup) => popup.cardId === card.id);
              const cardHealPopups = healPopups.filter((popup) => popup.cardId === card.id);
              const cardXpPopups = xpPopups.filter((popup) => popup.cardId === card.id);
              const cardLevelUps = levelUpPopups.filter((popup) => popup.cardId === card.id);
              return (
                <div key={card.id || idx} className={`relative w-full h-full flex items-center justify-center ${specialCardPending ? 'z-[40]' : ''}`}>
                  
                  <div
                    className="max-w-full max-h-full flex items-center justify-center"
                    style={{
                      width: `${layout.cardWidth}px`,
                      height: `${layout.cardHeight}px`,
                    }}
                  >
                    <motion.div
                      animate={isBeingHit ? {
                        x: [0, -5, 5, -5, 5, 0],
                        rotateZ: [0, -1, 1, -1, 1, 0],
                        filter: ['brightness(1)', 'brightness(2)', 'brightness(1)']
                      } : {}}
                      className="w-full h-full"
                    >
                      <ArenaCard
                        card={card}
                        isActive={selectedCardId === card.id}
                        isMyTurn={gameState.players[gameState.turnIndex].playerId === myRealId}
                        myId={myRealId}
                        activeAction={activeAction}
                        isAttacking={attackingCardId === card.id}
                        attackFrameIndex={attackingCardId === card.id ? attackFrameIndex : 0}
                        denseMode={isDenseArena}
                        spaciousMode={isSpaciousArena}
                        isSelectedForSwap={swapFirstTargetId === card.id}
                        onAction={() => {
                          // Si on a sélectionné une carte spéciale, on déclenche le mode spécial sur la cible cliquée
                          if (specialCardPending) {
                            handleAction(card.id, 'SPECIAL');
                          }
                          else if (movePending) {
                            handleAction(card.id, 'MOVE');
                          }
                          else if (warriorTargeting) {
                            handleAction(card.id, 'ATTACK');
                          }
                          else if (
                            gameState.players[gameState.turnIndex].playerId === myRealId &&
                            card.ownerId === myRealId &&
                            card.status !== 'tombstone'
                          ) {
                            setSelectedCardId(card.id);
                            setTargetingRange(null);
                            setMovePending(false);
                            setWarriorTargeting(false);
                          }
                        }}
                      />
                    </motion.div>
                  </div>

                  {/* Floating Sword Icon for Targets */}
                  {isTargeted && (
                    <motion.div
                      initial={{ opacity: 0, y: -18, scale: 0.85 }}
                      animate={{
                        opacity: [0.35, 1, 0.45, 1],
                        scale: [0.9, 1.08, 1],
                        y: [-22, 14, -6, 18],
                        rotate: [-10, 0, -6, 0]
                      }}
                      transition={{ duration: 0.95, repeat: Infinity, ease: "easeInOut" }}
                      className="absolute top-1 left-1/2 -translate-x-1/2 z-40 pointer-events-none"
                    >
                      <div className="relative flex items-center justify-center">
                        <div className="absolute inset-0 rounded-full bg-cyan-300/30 blur-lg" />
                        <Sword className="relative w-7 h-7 md:w-8 md:h-8 text-cyan-200 drop-shadow-[0_0_12px_rgba(125,211,252,0.85)]" strokeWidth={2.5} />
                      </div>
                    </motion.div>
                  )}

                  {isMoveTarget && (
                    <motion.div
                      initial={{ opacity: 0.4, scale: 0.95 }}
                      animate={{ opacity: [0.4, 1, 0.4], scale: [0.95, 1.03, 0.95] }}
                      transition={{ duration: 1.1, repeat: Infinity }}
                      className="absolute inset-1 rounded-xl border-2 border-emerald-300/80 bg-emerald-400/10 z-30 pointer-events-none"
                    />
                  )}

                  {isWarriorTarget && (
                    <motion.div
                      initial={{ opacity: 0.35, scale: 0.96 }}
                      animate={{ opacity: [0.35, 1, 0.35], scale: [0.96, 1.03, 0.96] }}
                      transition={{ duration: 1, repeat: Infinity }}
                      className="absolute inset-1 rounded-xl border-2 border-rose-300/85 bg-rose-400/10 z-30 pointer-events-none"
                    />
                  )}

                  {/* Impact Effect */}
                  <AnimatePresence>
                    {isAnimating && isBeingHit && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{
                          opacity: [0, 1, 0],
                          scale: [0.8, 1.5, 2],
                          backgroundColor: ['rgba(255,255,255,0)', 'rgba(255,255,255,0.4)', 'rgba(255,255,255,0)']
                        }}
                        transition={{ duration: 0.6 }}
                        className="absolute inset-0 z-50 pointer-events-none rounded-3xl"
                      />
                    )}
                  </AnimatePresence>

                  <AnimatePresence>
                    {cardDamagePopups.map((popup) => (
                      <motion.div
                        key={popup.id}
                        initial={{ opacity: 0, y: 8, scale: 0.9 }}
                        animate={{ opacity: [0, 1, 1, 0], y: [8, -10, -24, -34], scale: [0.9, 1.1, 1, 0.95] }}
                        exit={{ opacity: 0, y: -40, scale: 0.9 }}
                        transition={{ duration: 1.1, ease: "easeOut" }}
                        className="absolute z-[80] pointer-events-none top-2 left-1/2 -translate-x-1/2"
                      >
                        <div
                          className={`px-2 py-1 rounded-md border font-black text-[11px] md:text-xs tracking-wide shadow-2xl ${
                            popup.isCritical
                              ? "bg-rose-500/25 border-rose-300/70 text-rose-100"
                              : "bg-rose-400/20 border-rose-200/60 text-rose-50"
                          }`}
                        >
                          -{popup.value}
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>

                  <AnimatePresence>
                    {cardHealPopups.map((popup) => (
                      <motion.div
                        key={popup.id}
                        initial={{ opacity: 0, y: 14, scale: 0.88 }}
                        animate={{ opacity: [0, 1, 1, 0], y: [14, -2, -16, -28], scale: [0.88, 1.08, 1, 0.96] }}
                        exit={{ opacity: 0, y: -30, scale: 0.9 }}
                        transition={{ duration: 1.25, ease: "easeOut" }}
                        className="absolute z-[81] pointer-events-none top-10 left-1/2 -translate-x-1/2"
                      >
                        <div className="px-2 py-1 rounded-md border border-emerald-300/75 bg-emerald-500/20 text-emerald-100 font-black text-[10px] md:text-xs tracking-wide shadow-[0_0_18px_rgba(52,211,153,0.35)]">
                          +{popup.value} HP
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>

                  <AnimatePresence>
                    {cardXpPopups.map((popup) => (
                      <motion.div
                        key={popup.id}
                        initial={{ opacity: 0, y: 10, scale: 0.9 }}
                        animate={{ opacity: [0, 1, 1, 0], y: [10, -8, -18, -30], scale: [0.9, 1.05, 1, 0.95] }}
                        exit={{ opacity: 0, y: -32, scale: 0.9 }}
                        transition={{ duration: 1.4, ease: "easeOut" }}
                        className="absolute z-[82] pointer-events-none top-8 left-1/2 -translate-x-1/2"
                      >
                        <div className="px-2 py-1 rounded-md border border-emerald-300/70 bg-emerald-500/20 text-emerald-100 font-black text-[10px] md:text-xs tracking-wide shadow-2xl">
                          +{popup.value} XP
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>

                  <AnimatePresence>
                    {cardLevelUps.map((popup) => (
                      <motion.div
                        key={popup.id}
                        initial={{ opacity: 0, y: 18, scale: 0.75 }}
                        animate={{ opacity: [0, 1, 1, 0], y: [18, -4, -12, -22], scale: [0.75, 1.08, 1.02, 0.96] }}
                        exit={{ opacity: 0, y: -24, scale: 0.9 }}
                        transition={{ duration: 1.9, ease: "easeOut" }}
                        className="absolute z-[85] pointer-events-none top-16 left-1/2 -translate-x-1/2"
                      >
                        <div className="px-2.5 py-1.5 rounded-md border border-amber-300/80 bg-amber-500/25 text-amber-100 font-black text-[10px] md:text-xs tracking-[0.08em] shadow-[0_0_18px_rgba(251,191,36,0.45)]">
                          LEVEL UP · LVL {popup.newLevel}
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>

                </div>
              );})}
          </div>
        </div>

        {/* Mobile: keep strike animation without dedicated cinematic column */}
        <div className="md:hidden pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 w-[42%] min-w-[150px] max-w-[260px] z-30">
          <AnimatePresence mode="wait">
            {isAnimating && activeAction ? (
              <motion.div
                key="mobile-cinematic-content"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, x: 40 }}
                className="w-full"
              >
	                {(() => {
	                  const attacker = gameState.arena.find((c) => c.id === activeAction.attackerId);
	                  if (!attacker) return null;
	                  const mobileAttackImageSrc = getCardImage(attacker, "attack", attackFrameIndex);
	                  const reactionMessages = getReactionMessages(gameState, activeAction);
	                  const primaryReactionMessage = reactionMessages[0] ?? null;
	                  const attackText =
	                    attacker.ownerId === myRealId
	                      ? `${attacker.type} ATTAQUE`
	                      : "L'ENNEMI ATTAQUE";

                  return (
	                    <div className="w-full flex flex-col items-center">
                      <motion.div
                        initial={{ x: 0, opacity: 0, rotate: -2, scale: 0.92 }}
                        animate={cinematicPoseMode === 'attack'
                          ? { x: [0, 10, 24], opacity: [0, 1, 1], rotate: [-2, 1, 3], scale: [0.92, 1.01, 1] }
                          : { x: 0, opacity: 1, rotate: 0, scale: 1 }}
                        exit={{ x: 120, opacity: 0, rotate: 8, scale: 1.05 }}
                        transition={{ duration: cinematicPoseMode === 'attack' ? 2 : 0.5, ease: "easeOut" }}
                        className="w-full aspect-[4/5] relative"
                      >
                        <div className="absolute inset-0 -z-10 bg-sky-400/20 blur-xl rounded-full" />
                        <div className="h-full w-full flex items-center justify-center p-0.5 relative">
                          <motion.img
                            src={mobileAttackImageSrc}
                            alt={`${attacker.type}-mobile-attack`}
                            className="absolute inset-0 h-full w-full object-contain scale-[1.18] drop-shadow-[0_0_16px_rgba(255,255,255,0.5)]"
                          />
                        </div>
                      </motion.div>
	                      <span className="mt-1 text-[9px] font-black tracking-[0.14em] text-white/85 italic whitespace-nowrap">{attackText}</span>
	                      {primaryReactionMessage ? (
	                        <motion.div
	                          initial={{ opacity: 0, y: 8, scale: 0.96 }}
	                          animate={{ opacity: [0, 1, 1], y: [8, 0, 0], scale: [0.96, 1, 1] }}
	                          transition={{ duration: 0.4, delay: 0.9, ease: "easeOut" }}
	                          className="mt-2 rounded-full border border-emerald-300/35 bg-emerald-500/10 px-3 py-1 text-center text-[8px] font-black uppercase tracking-[0.1em] text-emerald-200"
	                        >
	                          {primaryReactionMessage}
	                        </motion.div>
	                      ) : null}
	                    </div>
	                  );
	                })()}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
        
      </main>

      {/* --- FOOTER (Tactical Console) --- */}
      <footer className="h-[var(--footer-height)] w-full bg-slate-900/30 border-t border-white/5 backdrop-blur-2xl flex z-50"> 
        {/* Left: Action Zone */}
        <div className="w-[27%] sm:w-[25%] md:w-[28%] border-r border-white/5 p-1.5 sm:p-2 md:p-3 flex flex-col gap-1.5 sm:gap-2 min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 md:w-12 md:h-12 bg-sky-950/30 border border-sky-400/20 rounded-xl overflow-hidden shadow-xl ring-2 ring-sky-500/10 shrink-0">
              <img
                src={myProfileImage || `https://api.dicebear.com/7.x/avataaars/svg?seed=${myRealId}`}
                alt={myProfileName}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="text-[8px] sm:text-[9px] md:text-[10px] text-sky-400 font-bold uppercase tracking-[0.2em] opacity-60 truncate">
                STRATEGIC_COMMAND
              </div>
              <div className="hidden sm:flex text-sm md:text-base lg:text-lg font-black tracking-tight items-center gap-2 truncate">
                <span className="truncate">{myProfileName.toUpperCase()}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
              </div>
            </div>
          </div>
	          <div className="grid grid-cols-2 md:grid-cols-2 gap-1.5 sm:gap-2">
            {!selectedCardId && isMainActionPhase ? (
              <div className="col-span-2 rounded-lg border border-sky-300/20 bg-sky-400/[0.10] px-2 py-3 text-center text-[8px] sm:text-[9px] md:text-[10px] font-black uppercase tracking-[0.16em] text-sky-50 shadow-[0_0_18px_rgba(56,189,248,0.12)] animate-pulse">
                YOUR TURN 0/2
              </div>
            ) : null}
            {isSpecialActionPhase ? (
              <div className="col-span-2 rounded-lg border border-amber-300/20 bg-amber-400/[0.10] px-2 py-3 text-center text-[8px] sm:text-[9px] md:text-[10px] font-black uppercase tracking-[0.16em] text-amber-50 shadow-[0_0_18px_rgba(251,191,36,0.12)] animate-pulse">
                YOUR TURN 1/2 · CHOOSE SPECIAL CARD
              </div>
            ) : null}
	            {targetingRange ? (
	              <div className="col-span-3 md:col-span-2 flex flex-col gap-1.5 sm:gap-2">
	                <div className="flex gap-1.5 sm:gap-2">
	                  {Array.from({ length: targetingRange }, (_, i) => i + 1).map(r => (
	                    <button
	                      key={r}
	                      onClick={() => selectedCardId && handleAction(selectedCardId, 'ATTACK', r)}
	                      className="flex-1 h-8 sm:h-9 md:h-10 border border-sky-400/40 bg-sky-400/10 hover:bg-sky-400/30 text-[9px] sm:text-[10px] md:text-[11px] font-black rounded-lg transition-all"
	                    >
	                      TARGETS_{r}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setTargetingRange(null)}
                  className="h-6 sm:h-7 text-[7px] sm:text-[8px] uppercase tracking-[0.2em] sm:tracking-[0.3em] font-black text-white/30 hover:text-sky-400 transition-colors"
                >
                  [ ABORT_STRIKE_PATTERN ]
                </button>
              </div>
            ) : (
	              <>
	                <button
	                  onClick={() => selectedCardId && handleAction(selectedCardId, 'ATTACK')}
	                  disabled={!selectedCardId || !isMainActionPhase || !!specialCardPending || movePending || !!gameState.winnerId}
	                  aria-label="Attack"
                  className={cn(
                    "h-8 sm:h-9 md:h-10 rounded-lg border transition-all text-[11px] font-black uppercase tracking-widest disabled:opacity-20 shadow-lg flex items-center justify-center gap-1",
                    warriorTargeting
                      ? "border-rose-300/70 bg-rose-500/20 text-rose-100 shadow-rose-500/20"
                      : "border-sky-400/30 bg-sky-400/10 hover:bg-sky-400 hover:text-slate-900 shadow-sky-500/10"
                  )}
                >
                  <Sword size={20} className="sm:w-4 sm:h-4" />
                  <span className="hidden md:inline">{warriorTargeting ? "Select Target" : "Attack"}</span>
                </button>

	                <button
	                  onClick={() => selectedCardId && handleAction(selectedCardId, 'DEFEND')}
	                  disabled={!selectedCardId || !isMainActionPhase || !!specialCardPending || movePending || !!gameState.winnerId}
	                  aria-label="Fortify"
                  className="h-8 sm:h-9 md:h-10 rounded-lg border border-white/5 bg-white/5 hover:bg-white/10 transition-all text-[11px] font-black uppercase tracking-widest disabled:opacity-20 flex items-center justify-center gap-1"
                >
                  <Shield size={20} className="sm:w-4 sm:h-4" />
                  <span className="hidden md:inline">Fortify</span>
                </button>
	                <button
	                  onClick={() => selectedCardId && handleAction(selectedCardId, 'MOVE')}
	                  disabled={!selectedCardId || !isMainActionPhase || !!specialCardPending || warriorTargeting || !!gameState.winnerId}
	                  aria-label="Move"
                  className={cn(
                    "h-8 sm:h-9 md:h-10 col-span-2 rounded-lg border transition-all text-[11px] font-black uppercase tracking-widest disabled:opacity-20 flex items-center justify-center gap-1",
                    movePending
                      ? "border-emerald-300/80 bg-emerald-500/20 text-emerald-100"
                      : "border-emerald-300/35 bg-emerald-500/10 hover:bg-emerald-400/20 text-emerald-200"
                  )}
                >
                  <MoveRight size={20} className="sm:w-4 sm:h-4" />
	                  <span className="hidden md:inline">{movePending ? "Select Tombstone" : "Move"}</span>
	                </button>
                  {isSpecialActionPhase ? (
                    <button
                      onClick={handleSkipSpecial}
                      className="h-8 sm:h-9 md:h-10 col-span-2 rounded-lg border border-amber-300/35 bg-amber-500/10 hover:bg-amber-400/20 text-amber-100 transition-all text-[11px] font-black uppercase tracking-widest flex items-center justify-center gap-1"
                    >
                      <span className="hidden md:inline">Skip Special</span>
                      <span className="md:hidden">Skip</span>
                    </button>
                  ) : null}
              </>
            )}
          </div>
        </div>

        {/* Center: Main Deck (Footer Cards) */}
        <div className="flex-1 border-r border-white/5 p-1.5 sm:p-2 md:p-3 flex flex-col gap-1.5 sm:gap-2 min-w-0 overflow-hidden">
          <div className="text-[8px] sm:text-[9px] md:text-[10px] text-white/20 font-black uppercase tracking-[0.2em] sm:tracking-[0.3em] md:tracking-[0.4em] flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="truncate">Orbital_Deployment_Grid</span>
            <div className="flex-1 h-px bg-gradient-to-r from-white/10 to-transparent" />
          </div>
          <div className="grid grid-cols-5 gap-1 sm:gap-2 md:gap-3 h-full items-center">
            {gameState.arena.filter(c => c.ownerId === myRealId).map((card) => {
              const isActiveInLoop = selectedCardId === card.id;
              const isGodEmpowered = Boolean(card.modifiers?.godEmpowered) && card.status !== 'tombstone';
              const isBlockedForTurn = isMyTurn && blockedCardIdSet.has(card.id);
              return (
                <div key={card.id} className="w-full h-full flex items-center justify-center min-w-0">
                  <motion.div
                    onClick={() => {
                      if (specialCardPending?.name === 'Phoenix' && card.status === 'tombstone') {
                        handleAction(card.id, 'SPECIAL');
                      } else if (specialCardPending?.name === 'Changement de place') {
                        handleAction(card.id, 'SPECIAL');
                      } else if (
                        isMainActionPhase &&
                        card.status !== 'tombstone' &&
                        !isBlockedForTurn
                      ) {
                        setSelectedCardId(card.id);
                        setTargetingRange(null);
                        setMovePending(false);
                        setWarriorTargeting(false);
                      }
                    }}
                    animate={{
                      y: isActiveInLoop ? -8 : 0,
                      scale: isActiveInLoop ? 1.06 : 1,
                      borderColor: isBlockedForTurn
                        ? 'rgba(248,113,113,0.55)'
                        : isActiveInLoop
                          ? 'rgba(125,211,252,0.6)'
                          : (swapFirstTargetId === card.id ? '#fbbf24' : 'rgba(255,255,255,0.05)')
                    }}
                    className={`w-full max-w-[78px] sm:max-w-[92px] md:max-w-[104px] lg:max-w-[116px] aspect-[3/4] bg-slate-800/40 border rounded-lg sm:rounded-xl flex flex-col items-center justify-center relative overflow-hidden group shadow-xl ${card.status === 'tombstone' ? 'grayscale opacity-30' : ''} ${specialCardPending ? 'cursor-pointer hover:border-amber-400/50' : isBlockedForTurn ? 'cursor-not-allowed opacity-55' : 'cursor-default'} ${swapFirstTargetId === card.id ? 'border-amber-400 bg-amber-400/10' : ''} ${isGodEmpowered ? 'border-amber-300/80 bg-amber-500/15 shadow-[0_0_20px_rgba(251,191,36,0.35)]' : ''} ${isBlockedForTurn ? 'bg-rose-500/10' : ''}`}
                  >
                    {isBlockedForTurn && (
                      <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/45 pointer-events-none">
                        <span className="rounded border border-rose-300/50 bg-rose-500/20 px-1.5 py-0.5 text-[7px] font-black uppercase tracking-[0.16em] text-rose-100">
                          LOCKED
                        </span>
                      </div>
                    )}
                    {isGodEmpowered && (
                      <motion.div
                        animate={{ opacity: [0.45, 1, 0.45] }}
                        transition={{ duration: 1.1, repeat: Infinity }}
                        className="absolute top-0.5 right-0.5 z-20 rounded border border-amber-300/80 bg-amber-500/35 px-1 py-0.5 text-[7px] font-black uppercase tracking-[0.14em] text-amber-100"
                      >
                        GOD
                      </motion.div>
                    )}
                    {/* swapFirstTargetId indicator in footer */}
                    {swapFirstTargetId === card.id && (
                      <motion.div
                        animate={{ opacity: [0.5, 1, 0.5] }}
                        transition={{ repeat: Infinity, duration: 1.5 }}
                        className="absolute inset-0 bg-amber-400/20 pointer-events-none"
                      />
                    )}

                    <div className="text-[8px] sm:text-[9px] text-white/40 font-mono absolute top-1.5 sm:top-2">
                      {card.type.slice(0, 3)}
                    </div>

                    <div className="relative w-full h-full flex items-center justify-center px-1 pt-4 sm:pt-5 pb-1.5 sm:pb-2">
                      <>
                        <div className="absolute inset-1.5 sm:inset-2 rounded-full bg-sky-400/15 blur-lg sm:blur-xl" />
                        <img
                          src={getCardImage(card, "idle")}
                          alt={`${card.type}-footer`}
                          className="relative z-10 h-full w-full object-contain drop-shadow-[0_0_10px_rgba(255,255,255,0.35)]"
                        />
                      </>
                    </div>

                    {isActiveInLoop && (
                      <motion.div
                        animate={{ opacity: [0, 1, 0] }}
                        transition={{ repeat: Infinity, duration: 1.5 }}
                        className="absolute inset-0 bg-sky-400/10 pointer-events-none"
                      />
                    )}

                  </motion.div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Tactical Modules */}
        <div className="w-[33%] sm:w-[30%] md:w-[28%] p-1.5 sm:p-2 md:p-3 flex flex-col gap-1.5 sm:gap-2 min-w-0">
          <div className="text-[8px] sm:text-[9px] md:text-[10px] text-white/20 font-black uppercase tracking-[0.2em] sm:tracking-[0.3em] md:tracking-[0.4em] flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="flex-1 h-px bg-gradient-to-l from-white/10 to-transparent" />
            <span className="truncate">Strategic_Overlay</span>
          </div>
          <div className="relative overflow-x-auto overflow-y-hidden min-w-0">
            <SpecialCardsCarousel cards={gameState.specialCardsPool || []} onSelect={handleSelectSpecialCard} disabled={!isSpecialActionPhase} />
            {!isSpecialActionPhase ? (
              <div className="mt-2 text-center text-[8px] sm:text-[9px] font-black uppercase tracking-[0.14em] text-white/25">
                Special phase unlocks after your main action
              </div>
            ) : null}
          </div>
        </div>
      </footer>

      {/* Win/Loss Popups */}
      <AnimatePresence>
        {gameState.winnerId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.8, y: 50 }}
              animate={{ scale: 1, y: 0 }}
              className={`p-10 rounded-3xl border-2 flex flex-col items-center gap-6 ${gameState.winnerId === myRealId ? 'border-sky-500 bg-sky-900/20 shadow-[0_0_50px_rgba(14,165,233,0.3)]' : 'border-rose-500 bg-rose-900/20 shadow-[0_0_50px_rgba(244,63,94,0.3)]'}`}
            >
              <div className="text-[10px] font-black tracking-[0.6em] uppercase text-white/40">Transmission_Received</div>
              <h2 className={`text-6xl font-black italic tracking-tighter ${gameState.winnerId === myRealId ? 'text-sky-400' : 'text-rose-400'}`}>
                {gameState.winnerId === myRealId ? 'VICTORY_CONFIRMED' : 'DEFEAT_IMMINENT'}
              </h2>
              <p className="text-white/60 font-mono text-sm max-w-xs text-center">
                {gameState.winnerId === myRealId ? 'Sector secured. Enemy forces neutralized.' : 'All tactical assets lost. Retreating to orbit...'}
              </p>
              {hasAnyMatchReward && (
                <div className="w-full max-w-sm rounded-xl border border-white/15 bg-black/35 p-3">
                  <div className="text-[9px] font-black uppercase tracking-[0.25em] text-white/50 mb-2 text-center">
                    MATCH_REWARDS
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <div className="rounded-lg border border-amber-300/30 bg-amber-500/10 px-2 py-2 text-center">
                      <div className="text-[9px] font-mono uppercase text-amber-200/80">Gold</div>
                      <div className="text-lg font-black text-amber-300">+{myMatchRewards.GOLD}</div>
                    </div>
                  </div>
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                {injuredElectedCount > 0 ? (
                  <button
                    onClick={() => router.push("/champions")}
                    className="px-8 py-3 rounded-full font-black text-sm uppercase tracking-widest transition-all border border-amber-300/45 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30"
                  >
                    {`YOU HAVE ${injuredElectedCount} INJURED CHAMPION${injuredElectedCount > 1 ? "S" : ""}`}
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      try {
                        const response = await fetch("/api/champions/elected", { cache: "no-store" });

                        // Si non connecté / impossible de vérifier, on force vers profil.
                        if (!response.ok) {
                          toast.info("Sélection des champions requise avant de relancer.");
                          router.push("/champions");
                          return;
                        }

                        const data = await response.json();
                        const elected = Array.isArray(data?.elected) ? data.elected : [];
                        const allReady =
                          elected.length === 5 &&
                          elected.every((entry: { champion?: { isReady?: boolean } }) => entry?.champion?.isReady === true);

                        if (!allReady) {
                          toast.info("Tes champions élus ne sont pas prêts. Retour au profil.");
                          router.push("/champions");
                          return;
                        }
                      } catch {
                        toast.info("Vérification impossible. Retour au profil.");
                        router.push("/champions");
                        return;
                      }

                      // Relance uniquement si les 5 élus sont prêts.
                      socket?.emit("reset_game", gameState.gameId, () => {
                        console.log("Serveur a confirmé le reset, rechargement...");
                        window.location.reload();
                      });
                    }}
                    disabled={isCheckingElectedStatus}
                    className={`px-8 py-3 rounded-full font-black text-sm uppercase tracking-widest transition-all disabled:opacity-60 ${gameState.winnerId === myRealId ? 'bg-sky-500 hover:bg-sky-400 text-slate-900' : 'bg-rose-500 hover:bg-rose-400 text-white'}`}
                  >
                    {isCheckingElectedStatus ? "CHECKING SQUAD..." : "RE-ESTABLISH LINK"}
                  </button>
                )}
                <button
                  onClick={() => setShowMatchRecap(true)}
                  className="px-6 py-3 rounded-full font-black text-sm uppercase tracking-widest transition-all border border-cyan-300/35 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25 inline-flex items-center gap-2"
                >
                  <MessageSquareText size={16} />
                  MATCH CHAT
                </button>
                <button
                  onClick={() => router.push("/champions")}
                  className="px-6 py-3 rounded-full font-black text-sm uppercase tracking-widest transition-all border border-white/25 bg-white/10 text-white hover:bg-white/20 inline-flex items-center gap-2"
                >
                  <UserRound size={16} />
                  PROFILE
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showMatchRecap && gameState?.winnerId ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          >
            <motion.div
              initial={{ scale: 0.96, y: 24 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 24 }}
              className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950 shadow-[0_0_60px_rgba(15,23,42,0.65)]"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-6 py-5">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-[0.35em] text-cyan-300/70">Match Recap</div>
                  <div className="mt-1 text-2xl font-black italic tracking-tight text-white">Battle Conversation</div>
                </div>
                <button
                  onClick={() => setShowMatchRecap(false)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="max-h-[calc(85vh-88px)] overflow-y-auto px-4 py-5 sm:px-6">
                <div className="space-y-3">
                  {matchRecapMessages.length > 0 ? (
                    matchRecapMessages.map((message) => {
                      const isMine = message.speaker === "me";
                      const isAi = message.speaker === "ai";
                      const isOpponent = message.speaker === "opponent";
                      const isSystem = message.speaker === "system";
                      const isTurnMarker = message.kind === "turn";
                      const alignment = isMine ? "items-end" : isSystem ? "items-center" : "items-start";
                      const bubbleStyle = isMine
                        ? "bg-sky-500/20 border-sky-300/30 text-sky-50"
                        : isAi
                          ? "bg-emerald-500/15 border-emerald-300/25 text-emerald-50"
                          : isOpponent
                            ? "bg-rose-500/15 border-rose-300/25 text-rose-50"
                            : "bg-white/5 border-white/10 text-white/80";
                      const speakerLabel = message.label;

                      return (
                        <div key={message.id} className={cn("flex flex-col", alignment)}>
                          {isTurnMarker ? (
                            <div className="mx-auto rounded-full border border-cyan-300/20 bg-cyan-500/10 px-4 py-2 text-[11px] font-black uppercase tracking-[0.18em] text-cyan-100">
                              {message.text}
                            </div>
                          ) : (
                            <>
                              <div className="mb-1 px-1 text-[10px] font-black uppercase tracking-[0.16em] text-white/35">
                                {speakerLabel} · {new Date(message.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                              </div>
                              <div
                                className={cn(
                                  "max-w-[85%] rounded-[1.4rem] border px-4 py-3 text-sm leading-relaxed shadow-lg",
                                  bubbleStyle,
                                  message.kind === "reason" ? "italic font-medium" : "font-semibold",
                                  message.kind === "reaction" ? "border-amber-300/30 bg-amber-500/10 text-amber-50" : "",
                                  message.kind === "thinking" ? "border-emerald-300/20 bg-emerald-500/8 text-emerald-100 opacity-85" : ""
                                )}
                              >
                                {message.text}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-white/60">
                      No battle messages recorded for this match.
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <Toaster richColors position="top-center" theme="dark" />
    </div>
  );
}
