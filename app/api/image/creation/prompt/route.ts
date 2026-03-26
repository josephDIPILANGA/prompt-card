import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { AiCreditSource, AiGenerationAction, AiGenerationStatus } from "@/app/generated/prisma";
import { AiRateLimitError, enforceAiRateLimit, extractClientIp } from "@/lib/ai-rate-limit";
import { authOptions } from "@/lib/authoptions";
import { AI_CREDIT_COSTS } from "@/lib/ai-credit-config";
import { creditAiCredits, debitAiCredits, InsufficientAiCreditsError } from "@/lib/credits";
import { logAiGenerationAction } from "@/lib/finance-tracking";

type PromptSettings = {
  fidelity?: number;
  imagination?: number;
  length?: "short" | "medium" | "long" | string;
};

const ENHANCE_PROMPT_COST = AI_CREDIT_COSTS.ENHANCE_PROMPT;

function getApiKey(): string {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is missing.");
  }
  return apiKey;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sanitizeSettings(input: PromptSettings | undefined) {
  const fidelity = clamp(Number(input?.fidelity ?? 0.7), 0, 1);
  const imagination = clamp(Number(input?.imagination ?? 0.5), 0, 1);
  const lengthRaw = String(input?.length ?? "medium").toLowerCase();
  const length = lengthRaw === "short" || lengthRaw === "long" ? lengthRaw : "medium";
  return { fidelity, imagination, length };
}

function buildSystemPrompt(settings: { fidelity: number; imagination: number; length: "short" | "medium" | "long" }) {
  const fidelityPercent = Math.round(settings.fidelity * 100);
  const imaginationPercent = Math.round(settings.imagination * 100);

  const targetLengthInstruction =
    settings.length === "short"
      ? "Target concise output (around 50-90 words)."
      : settings.length === "long"
        ? "Target rich output (around 170-260 words)."
        : "Target balanced output (around 100-160 words).";

  return [
    "You are an elite prompt engineer for fantasy card character generation.",
    "Rewrite the user's draft into one single production-ready visual prompt for image generation.",
    "Return only the final prompt text with no title, no bullet list, no JSON.",
    "Keep the intent and key details from the draft.",
    `Fidelity to draft intent: ${fidelityPercent}%.`,
    `Creative expansion freedom: ${imaginationPercent}%.`,
    targetLengthInstruction,
    "Must include: full-body character, transparent background, cohesive style, readable silhouette.",
    "Avoid mentioning artist names, copyrighted IP, or banned/sensitive instructions.",
  ].join(" ");
}

async function enhancePromptWithOpenAI(draftText: string, settings: { fidelity: number; imagination: number; length: "short" | "medium" | "long" }) {
  const systemPrompt = buildSystemPrompt(settings);

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getApiKey()}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: clamp(0.2 + settings.imagination * 0.8, 0.2, 1),
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: draftText },
      ],
    }),
  });

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
    error?: { message?: string };
  };

  if (!response.ok) {
    throw new Error(data?.error?.message || "Prompt enhancement failed.");
  }

  const enhancedPrompt = data?.choices?.[0]?.message?.content?.trim();
  if (!enhancedPrompt) {
    throw new Error("Empty enhanced prompt received.");
  }

  return enhancedPrompt;
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;

  if (!userId) {
    return NextResponse.json(
      { error: "Vous devez être connecté pour utiliser l'amélioration IA." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const draftText = typeof body?.draftText === "string" ? body.draftText.trim() : "";
    const settings = sanitizeSettings(body?.settings as PromptSettings | undefined);

    if (!draftText || draftText.length < 10) {
      return NextResponse.json(
        { error: "Draft trop court. Ajoutez plus de détails avant l'amélioration IA." },
        { status: 400 }
      );
    }

    try {
      await enforceAiRateLimit({
        userId,
        ip: extractClientIp(request.headers),
        route: "/api/image/creation/prompt",
        action: AiGenerationAction.PROMPT_ENHANCE,
      });
    } catch (error) {
      if (error instanceof AiRateLimitError) {
        return NextResponse.json(
          {
            error: "Too many prompt enhancement requests. Please retry later.",
            code: "RATE_LIMITED",
            retryAfterSec: error.retryAfterSec,
          },
          { status: 429, headers: { "Retry-After": String(error.retryAfterSec) } }
        );
      }
      throw error;
    }

    const requestId = `ai-prompt:${userId}:${Date.now()}`;

    try {
      await debitAiCredits({
        userId,
        amount: ENHANCE_PROMPT_COST,
        source: AiCreditSource.GENERATION,
        reference: requestId,
      });
    } catch (error) {
      if (error instanceof InsufficientAiCreditsError) {
        return NextResponse.json(
          {
            error: "Credits IA insuffisants pour l'amelioration IA.",
            requiredCredits: ENHANCE_PROMPT_COST,
            currentCredits: error.current,
            missingCredits: error.missing,
          },
          { status: 402 }
        );
      }
      throw error;
    }

    try {
      const enhancedPrompt = await enhancePromptWithOpenAI(draftText, settings);
      await logAiGenerationAction({
        userId,
        route: "/api/image/creation/prompt",
        action: AiGenerationAction.PROMPT_ENHANCE,
        status: AiGenerationStatus.SUCCESS,
        creditsSpent: ENHANCE_PROMPT_COST,
        reference: requestId,
        model: "gpt-4o-mini",
        promptLength: draftText.length,
        imageCount: 0,
      }).catch(() => null);
      return NextResponse.json(
        {
          enhancedPrompt,
          costPaid: ENHANCE_PROMPT_COST,
        },
        { status: 200 }
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Prompt enhancement failed.";

      await logAiGenerationAction({
        userId,
        route: "/api/image/creation/prompt",
        action: AiGenerationAction.PROMPT_ENHANCE,
        status: AiGenerationStatus.REFUNDED,
        creditsSpent: ENHANCE_PROMPT_COST,
        reference: requestId,
        model: "gpt-4o-mini",
        promptLength: draftText.length,
        imageCount: 0,
        errorMessage: message,
      }).catch(() => null);

      // Remboursement si l'appel IA échoue après débit.
      await creditAiCredits({
        userId,
        amount: ENHANCE_PROMPT_COST,
        source: AiCreditSource.REFUND,
        reference: `${requestId}:refund`,
      });

      return NextResponse.json({ error: message }, { status: 500 });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid request payload.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
