"use client";

import { motion } from "framer-motion";

export type AttackBackgroundStyle =
  | "vertical_speed_lines"
  | "horizontal_speed_lines"
  | "diagonal_speed_lines"
  | "radial_impact_lines"
  | "none";

export type AttackSupportEffectType =
  | "flash"
  | "zoom"
  | "darken"
  | "vignette"
  | "blur"
  | "shake"
  | "none";

export type AttackSupportEffectConfig = {
  type: AttackSupportEffectType;
  intensity: number;
  enterMs?: number;
  peakMs?: number;
  exitMs?: number;
};

export type AttackBackgroundEffectConfig = {
  style: AttackBackgroundStyle;
  totalDuration: number;
  enterMs: number;
  peakMs: number;
  exitMs: number;
  opacity: number;
  intensity: number;
  density: number;
  thickness: number;
  blur: number;
  drift?: {
    x?: number;
    y?: number;
  };
  supportEffects?: AttackSupportEffectConfig[];
};

type AttackSpeedLinesProps = {
  active: boolean;
  frameIndex?: number;
  frameCount?: number;
  effect?: AttackBackgroundEffectConfig;
  startDelayMs?: number;
  className?: string;
};

type SpeedLine = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
};

const DEFAULT_ATTACK_BACKGROUND_EFFECT: AttackBackgroundEffectConfig = {
  style: "vertical_speed_lines",
  totalDuration: 260,
  enterMs: 40,
  peakMs: 90,
  exitMs: 130,
  opacity: 0.42,
  intensity: 0.78,
  density: 18,
  thickness: 2,
  blur: 1.2,
  drift: { x: 0, y: 10 },
  supportEffects: [
    { type: "flash", intensity: 0.18, enterMs: 20, peakMs: 40, exitMs: 60 },
    { type: "vignette", intensity: 0.12, enterMs: 30, peakMs: 90, exitMs: 110 },
  ],
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function getTimelineTimes(effect: AttackBackgroundEffectConfig) {
  const enter = effect.enterMs;
  const peak = effect.enterMs + effect.peakMs;
  const total = Math.max(effect.totalDuration, enter + effect.peakMs + effect.exitMs);

  return [
    0,
    clamp(enter / total, 0, 1),
    clamp(peak / total, 0, 1),
    1,
  ];
}

function lineWeight(index: number, thickness: number, intensity: number) {
  const wave = ((index * 7) % 5) / 4;
  return clamp(thickness * (0.7 + wave * 0.55) * (0.9 + intensity * 0.2), 1, 8);
}

function createVerticalLines(density: number, thickness: number, intensity: number): SpeedLine[] {
  return Array.from({ length: density }, (_, index) => {
    const ratio = density <= 1 ? 0.5 : index / (density - 1);
    const jitter = ((index * 13) % 9) - 4;
    const x = clamp(4 + ratio * 92 + jitter * 0.35, 2, 98);
    const topTrim = (index * 17) % 12;
    const bottomTrim = (index * 11) % 10;

    return {
      x1: x,
      y1: topTrim,
      x2: x,
      y2: 100 - bottomTrim,
      w: lineWeight(index, thickness, intensity),
    };
  });
}

function createHorizontalLines(density: number, thickness: number, intensity: number): SpeedLine[] {
  return Array.from({ length: density }, (_, index) => {
    const ratio = density <= 1 ? 0.5 : index / (density - 1);
    const jitter = ((index * 13) % 9) - 4;
    const y = clamp(4 + ratio * 92 + jitter * 0.35, 2, 98);
    const leftTrim = (index * 17) % 12;
    const rightTrim = (index * 11) % 10;

    return {
      x1: leftTrim,
      y1: y,
      x2: 100 - rightTrim,
      y2: y,
      w: lineWeight(index, thickness, intensity),
    };
  });
}

function createDiagonalLines(density: number, thickness: number, intensity: number): SpeedLine[] {
  return Array.from({ length: density }, (_, index) => {
    const ratio = density <= 1 ? 0.5 : index / (density - 1);
    const baseY = clamp(6 + ratio * 88, 4, 96);
    const startX = -8 + ((index * 5) % 14);
    const endX = 92 + ((index * 9) % 14);
    const lift = 10 + ((index * 7) % 18);

    return {
      x1: startX,
      y1: clamp(baseY + lift * 0.4, 0, 100),
      x2: endX,
      y2: clamp(baseY - lift, 0, 100),
      w: lineWeight(index, thickness, intensity),
    };
  });
}

function createRadialLines(density: number, thickness: number, intensity: number): SpeedLine[] {
  return Array.from({ length: density }, (_, index) => {
    const angle = (Math.PI * 2 * index) / density;
    const innerRadius = 14 + ((index * 3) % 9);
    const outerRadius = 42 + ((index * 11) % 12);
    const centerX = 50;
    const centerY = 50;

    return {
      x1: centerX + Math.cos(angle) * innerRadius,
      y1: centerY + Math.sin(angle) * innerRadius,
      x2: centerX + Math.cos(angle) * outerRadius,
      y2: centerY + Math.sin(angle) * outerRadius,
      w: lineWeight(index, thickness, intensity),
    };
  });
}

function createLines(effect: AttackBackgroundEffectConfig): SpeedLine[] {
  const density = clamp(Math.round(effect.density), 6, 40);
  const thickness = clamp(effect.thickness, 1, 8);
  const intensity = clamp(effect.intensity, 0.2, 1);

  if (effect.style === "diagonal_speed_lines") {
    return createDiagonalLines(density, thickness, intensity);
  }
  if (effect.style === "radial_impact_lines") {
    return createRadialLines(density, thickness, intensity);
  }
  if (effect.style === "horizontal_speed_lines") {
    return createHorizontalLines(density, thickness, intensity);
  }
  if (effect.style === "none") {
    return [];
  }
  return createVerticalLines(density, thickness, intensity);
}

function renderSupportEffect(
  effect: AttackSupportEffectConfig,
  totalDurationSec: number,
  startDelaySec: number,
  key: string
) {
  const enter = effect.enterMs ?? 20;
  const peak = effect.peakMs ?? 50;
  const exit = effect.exitMs ?? 60;
  const total = Math.max(enter + peak + exit, 1);
  const times = [0, clamp(enter / total, 0, 1), clamp((enter + peak) / total, 0, 1), 1];

  if (effect.type === "none") return null;

  if (effect.type === "flash") {
    return (
      <motion.div
        key={key}
        className="absolute inset-0 bg-white"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, effect.intensity, effect.intensity * 0.35, 0] }}
        transition={{ duration: totalDurationSec, delay: startDelaySec, times }}
      />
    );
  }

  if (effect.type === "darken") {
    return (
      <motion.div
        key={key}
        className="absolute inset-0 bg-black"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, effect.intensity, effect.intensity, 0] }}
        transition={{ duration: totalDurationSec, delay: startDelaySec, times }}
      />
    );
  }

  if (effect.type === "vignette") {
    return (
      <motion.div
        key={key}
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at center, rgba(0,0,0,0) 42%, rgba(0,0,0,0.55) 100%)",
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, effect.intensity, effect.intensity, 0] }}
        transition={{ duration: totalDurationSec, delay: startDelaySec, times }}
      />
    );
  }

  if (effect.type === "blur") {
    return (
      <motion.div
        key={key}
        className="absolute inset-0 bg-white/5"
        initial={{ opacity: 0, filter: "blur(0px)" }}
        animate={{
          opacity: [0, effect.intensity * 0.45, effect.intensity * 0.22, 0],
          filter: ["blur(0px)", `blur(${effect.intensity * 6}px)`, `blur(${effect.intensity * 3}px)`, "blur(0px)"],
        }}
        transition={{ duration: totalDurationSec, delay: startDelaySec, times }}
      />
    );
  }

  return null;
}

export default function AttackSpeedLines({
  active,
  frameIndex = 0,
  frameCount = 1,
  effect = DEFAULT_ATTACK_BACKGROUND_EFFECT,
  startDelayMs = 0,
  className = "",
}: AttackSpeedLinesProps) {
  if (!active || effect.style === "none") return null;

  const timeline = getTimelineTimes(effect);
  const totalDurationSec = effect.totalDuration / 1000;
  const startDelaySec = startDelayMs / 1000;
  const frameProgress = frameCount <= 1 ? 1 : frameIndex / (frameCount - 1);
  const motionBoost = 0.92 + frameProgress * 0.08;
  const opacity = clamp(effect.opacity * motionBoost, 0.15, 0.75);
  const blur = clamp(effect.blur, 0, 4);
  const lines = createLines(effect);
  const driftX = effect.drift?.x ?? 0;
  const driftY = effect.drift?.y ?? 0;
  const supportEffects = (effect.supportEffects ?? []).filter((item) => item.type !== "none").slice(0, 2);
  const stroke = effect.style === "radial_impact_lines" ? "url(#manga-radial-fade)" : "rgba(255,255,255,0.95)";
  const glowOpacity = clamp(effect.intensity * 0.18, 0, 0.28);
  const backdropOpacity = clamp(opacity * 0.2, 0.08, 0.18);

  return (
    <div className={`absolute inset-0 pointer-events-none overflow-hidden ${className}`}>
      {supportEffects.map((supportEffect, index) =>
        renderSupportEffect(supportEffect, totalDurationSec, startDelaySec, `${supportEffect.type}-${index}`)
      )}

      <motion.div
        className="absolute inset-0"
        initial={{ opacity: 0, scale: 1 }}
        animate={{
          opacity: [0, opacity * 0.9, opacity, 0],
          scale: [1, 1.01, 1.015, 1],
        }}
        transition={{ duration: totalDurationSec, delay: startDelaySec, times: timeline, ease: "easeOut" }}
      >
        <motion.div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.16) 48%, rgba(255,255,255,0.03) 100%)",
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, backdropOpacity * 0.65, backdropOpacity, 0] }}
          transition={{ duration: totalDurationSec, times: timeline, ease: "easeOut" }}
        />

        <motion.div
          className="absolute inset-0"
          initial={{ x: 0, y: 0 }}
          animate={{
            x: [0, driftX * 0.35, driftX, driftX * 0.2],
            y: [0, driftY * 0.35, driftY, driftY * 0.1],
          }}
          transition={{ duration: totalDurationSec, delay: startDelaySec, times: timeline, ease: "easeOut" }}
        >
          <motion.div
            className="absolute inset-0"
            initial={{ filter: "blur(0px)" }}
            animate={{
              filter: [
                "blur(0px)",
                `blur(${blur * 0.4}px)`,
                `blur(${blur}px)`,
                "blur(0px)",
              ],
            }}
            transition={{ duration: totalDurationSec, delay: startDelaySec, times: timeline, ease: "easeOut" }}
          >
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
              style={{ filter: "drop-shadow(0 0 8px rgba(255,255,255,0.3))" }}
            >
              <defs>
                <linearGradient id="manga-radial-fade" x1="50%" y1="50%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="rgba(255,255,255,0.98)" />
                  <stop offset="72%" stopColor="rgba(255,255,255,0.82)" />
                  <stop offset="100%" stopColor="rgba(255,255,255,0)" />
                </linearGradient>
              </defs>

              {lines.map((line, index) => (
                <line
                  key={`${effect.style}-${index}`}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke={stroke}
                  strokeWidth={line.w}
                  strokeLinecap="round"
                />
              ))}

              {effect.style === "radial_impact_lines" ? (
                <motion.circle
                  cx="50"
                  cy="50"
                  r="15"
                  fill="none"
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth="1.4"
                  initial={{ opacity: 0, scale: 0.86, transformOrigin: "50px 50px" }}
                  animate={{ opacity: [0, glowOpacity, glowOpacity * 0.6, 0], scale: [0.86, 1, 1.05, 1.08] }}
                  transition={{ duration: totalDurationSec, times: timeline, ease: "easeOut" }}
                />
              ) : null}
            </svg>
          </motion.div>
        </motion.div>
      </motion.div>
    </div>
  );
}
