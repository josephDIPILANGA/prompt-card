import { AiGenerationAction, RateWindowType } from "@/app/generated/prisma";
import { prisma } from "@/lib/prisma";

type RateLimitConfig = {
  userMinute: number;
  userDay: number;
  ipMinute: number;
  ipDay: number;
};

export class AiRateLimitError extends Error {
  retryAfterSec: number;
  limits: RateLimitConfig;
  action: AiGenerationAction;

  constructor(message: string, retryAfterSec: number, action: AiGenerationAction, limits: RateLimitConfig) {
    super(message);
    this.name = "AiRateLimitError";
    this.retryAfterSec = Math.max(1, Math.floor(retryAfterSec));
    this.action = action;
    this.limits = limits;
  }
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getLimits(action: AiGenerationAction): RateLimitConfig {
  switch (action) {
    case AiGenerationAction.CHAMPION_STATES:
      return {
        userMinute: envInt("AI_RL_CHAMPION_USER_MINUTE", 4),
        userDay: envInt("AI_RL_CHAMPION_USER_DAY", 80),
        ipMinute: envInt("AI_RL_CHAMPION_IP_MINUTE", 12),
        ipDay: envInt("AI_RL_CHAMPION_IP_DAY", 250),
      };
    case AiGenerationAction.PROFILE_AVATAR:
      return {
        userMinute: envInt("AI_RL_AVATAR_USER_MINUTE", 5),
        userDay: envInt("AI_RL_AVATAR_USER_DAY", 100),
        ipMinute: envInt("AI_RL_AVATAR_IP_MINUTE", 15),
        ipDay: envInt("AI_RL_AVATAR_IP_DAY", 300),
      };
    case AiGenerationAction.PROMPT_ENHANCE:
      return {
        userMinute: envInt("AI_RL_PROMPT_USER_MINUTE", 10),
        userDay: envInt("AI_RL_PROMPT_USER_DAY", 250),
        ipMinute: envInt("AI_RL_PROMPT_IP_MINUTE", 25),
        ipDay: envInt("AI_RL_PROMPT_IP_DAY", 600),
      };
    default:
      return {
        userMinute: 5,
        userDay: 100,
        ipMinute: 15,
        ipDay: 300,
      };
  }
}

function minuteStart(now: Date): Date {
  return new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    now.getUTCHours(),
    now.getUTCMinutes(),
    0,
    0
  ));
}

function dayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = headers.get("x-real-ip");
  if (real?.trim()) return real.trim();
  const cloudflare = headers.get("cf-connecting-ip");
  if (cloudflare?.trim()) return cloudflare.trim();
  return "unknown";
}

async function incrementCounter(params: {
  key: string;
  route: string;
  action: AiGenerationAction;
  windowType: RateWindowType;
  windowStart: Date;
}) {
  const row = await prisma.aiRateLimitCounter.upsert({
    where: {
      key_route_action_windowType_windowStart: {
        key: params.key,
        route: params.route,
        action: params.action,
        windowType: params.windowType,
        windowStart: params.windowStart,
      },
    },
    update: {
      count: { increment: 1 },
    },
    create: {
      key: params.key,
      route: params.route,
      action: params.action,
      windowType: params.windowType,
      windowStart: params.windowStart,
      count: 1,
    },
    select: { count: true },
  });
  return row.count;
}

export async function enforceAiRateLimit(params: {
  userId: string;
  ip: string;
  route: string;
  action: AiGenerationAction;
}) {
  const { userId, ip, route, action } = params;
  const limits = getLimits(action);
  const now = new Date();
  const minute = minuteStart(now);
  const day = dayStart(now);

  const [userMinuteCount, userDayCount, ipMinuteCount, ipDayCount] = await Promise.all([
    incrementCounter({
      key: `user:${userId}`,
      route,
      action,
      windowType: RateWindowType.MINUTE,
      windowStart: minute,
    }),
    incrementCounter({
      key: `user:${userId}`,
      route,
      action,
      windowType: RateWindowType.DAY,
      windowStart: day,
    }),
    incrementCounter({
      key: `ip:${ip}`,
      route,
      action,
      windowType: RateWindowType.MINUTE,
      windowStart: minute,
    }),
    incrementCounter({
      key: `ip:${ip}`,
      route,
      action,
      windowType: RateWindowType.DAY,
      windowStart: day,
    }),
  ]);

  if (userMinuteCount > limits.userMinute || ipMinuteCount > limits.ipMinute) {
    const nextMinute = new Date(minute.getTime() + 60_000);
    const retryAfterSec = Math.ceil((nextMinute.getTime() - now.getTime()) / 1000);
    throw new AiRateLimitError(
      "Rate limit per minute reached.",
      retryAfterSec,
      action,
      limits
    );
  }

  if (userDayCount > limits.userDay || ipDayCount > limits.ipDay) {
    const nextDay = new Date(day.getTime() + 24 * 60 * 60 * 1000);
    const retryAfterSec = Math.ceil((nextDay.getTime() - now.getTime()) / 1000);
    throw new AiRateLimitError(
      "Daily limit reached.",
      retryAfterSec,
      action,
      limits
    );
  }
}
