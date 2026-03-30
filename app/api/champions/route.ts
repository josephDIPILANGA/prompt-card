import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { AiCreditSource, AiGenerationAction, AiGenerationStatus } from "@/app/generated/prisma";
import { generateChampionStates, OPENAI_IMAGE_MODEL } from "@/ai/openia";
import { AiRateLimitError, enforceAiRateLimit, extractClientIp } from "@/lib/ai-rate-limit";
import { authOptions } from "@/lib/authoptions";
import {
  DEFAULT_CHAMPION_ANIMATION_QUALITY,
  getChampionAnimationPreset,
  isChampionAnimationQuality,
  type ChampionAnimationQuality,
} from "@/lib/champion-animation";
import { creditAiCredits, debitAiCredits, InsufficientAiCreditsError } from "@/lib/credits";
import { logAiGenerationAction } from "@/lib/finance-tracking";

const CLOUDINARY_FOLDER = "challenges";
const CLOUDINARY_FORMAT = "png";

type ChampionImageStates = {
  idle: string;
  attackFrames: string[];
  injured: string;
};

interface CloudinaryUploadResponse {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
}

function buildCloudinaryEndpoint(cloudName: string): string {
  return `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;
}

function buildSignature(params: Record<string, string | number>, apiSecret: string): string {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return crypto.createHash("sha1").update(`${payload}${apiSecret}`).digest("hex");
}

async function uploadToCloudinary(imageUrl: string): Promise<{ url: string; publicId: string }> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName) {
    throw new Error("CLOUDINARY_CLOUD_NAME is missing.");
  }

  const endpoint = buildCloudinaryEndpoint(cloudName);
  const formData = new FormData();
  formData.append("file", imageUrl);
  formData.append("folder", CLOUDINARY_FOLDER);
  formData.append("format", CLOUDINARY_FORMAT);

  if (uploadPreset) {
    // Unsigned upload flow
    formData.append("upload_preset", uploadPreset);
  } else {
    // Signed upload flow
    if (!apiKey || !apiSecret) {
      throw new Error(
        "Cloudinary credentials are incomplete. Provide CLOUDINARY_UPLOAD_PRESET or CLOUDINARY_API_KEY/CLOUDINARY_API_SECRET."
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = buildSignature(
      { folder: CLOUDINARY_FOLDER, format: CLOUDINARY_FORMAT, timestamp },
      apiSecret
    );
    formData.append("timestamp", String(timestamp));
    formData.append("api_key", apiKey);
    formData.append("signature", signature);
  }

  const response = await fetch(endpoint, {
    method: "POST",
    body: formData,
  });

  const data = (await response.json()) as CloudinaryUploadResponse;

  if (!response.ok) {
    const reason = data?.error?.message || "Cloudinary upload failed.";
    throw new Error(reason);
  }

  if (!data.secure_url || !data.public_id) {
    throw new Error("Cloudinary did not return secure_url/public_id.");
  }

  return {
    url: data.secure_url,
    publicId: data.public_id,
  };
}

export async function POST(request: NextRequest) {
  let debitContext: { userId: string; requestId: string; amount: number } | null = null;

  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: "Vous devez être connecté pour générer un champion." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const rawSourceReferenceUrl =
      typeof body?.sourceReferenceUrl === "string" && body.sourceReferenceUrl.trim().length > 0
        ? body.sourceReferenceUrl.trim()
        : null;
    const sourceReferenceUrl = rawSourceReferenceUrl
      ? new URL(rawSourceReferenceUrl, request.nextUrl.origin).toString()
      : null;
    const rawAnimationQuality = typeof body?.animationQuality === "string" ? body.animationQuality.trim().toUpperCase() : "";
    const animationQuality: ChampionAnimationQuality = isChampionAnimationQuality(rawAnimationQuality)
      ? rawAnimationQuality
      : DEFAULT_CHAMPION_ANIMATION_QUALITY;
    const animationPreset = getChampionAnimationPreset(animationQuality);

    if (!prompt || prompt.length < 5) {
      console.log('error prompt');
      return NextResponse.json(
        { error: "Prompt too short. Minimum is 5 characters." },
        { status: 400 }
      );
    }

    try {
      await enforceAiRateLimit({
        userId,
        ip: extractClientIp(request.headers),
        route: "/api/champions",
        action: AiGenerationAction.CHAMPION_STATES,
      });
    } catch (error) {
      if (error instanceof AiRateLimitError) {
        return NextResponse.json(
          {
            error: "Too many generation requests. Please retry later.",
            code: "RATE_LIMITED",
            retryAfterSec: error.retryAfterSec,
          },
          { status: 429, headers: { "Retry-After": String(error.retryAfterSec) } }
        );
      }
      throw error;
    }

    const requestId = `ai-champion:${userId}:${Date.now()}`;
    const cost = animationPreset.aiCreditCost;

    try {
      await debitAiCredits({
        userId,
        amount: cost,
        source: AiCreditSource.GENERATION,
        reference: requestId,
      });
      debitContext = { userId, requestId, amount: cost };
    } catch (error) {
      if (error instanceof InsufficientAiCreditsError) {
        return NextResponse.json(
          {
            error: "Credits IA insuffisants pour generer ce champion.",
            requiredCredits: cost,
            currentCredits: error.current,
            missingCredits: error.missing,
          },
          { status: 402 }
        );
      }
      throw error;
    }

    const states = await generateChampionStates(prompt, animationQuality, sourceReferenceUrl);
    const [idleUploaded, injuredUploaded, attackFrameUploads] = await Promise.all([
      uploadToCloudinary(states.idle),
      uploadToCloudinary(states.injured),
      Promise.all(states.attackFrames.map((frameUrl) => uploadToCloudinary(frameUrl))),
    ]);

    const imageStates: ChampionImageStates = {
      idle: idleUploaded.url,
      attackFrames: attackFrameUploads.map((upload) => upload.url),
      injured: injuredUploaded.url,
    };

    const publicIds = {
      idle: idleUploaded.publicId,
      attackFrames: attackFrameUploads.map((upload) => upload.publicId),
      injured: injuredUploaded.publicId,
    };

    if (debitContext) {
      await logAiGenerationAction({
        userId: debitContext.userId,
        route: "/api/champions",
        action: AiGenerationAction.CHAMPION_STATES,
        status: AiGenerationStatus.SUCCESS,
        creditsSpent: debitContext.amount,
        reference: debitContext.requestId,
        model: OPENAI_IMAGE_MODEL,
        promptLength: prompt.length,
        imageCount: animationPreset.totalImageCount,
      }).catch(() => null);
    }

    return NextResponse.json(
      {
        imageStates,
        publicIds,
        animationQuality,
        attackFrameCount: animationPreset.attackFrameCount,
        aiCreditCost: cost,
        provider: "openai",
        modelVersion: OPENAI_IMAGE_MODEL,
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Champion generation failed.";

    if (debitContext) {
      await logAiGenerationAction({
        userId: debitContext.userId,
        route: "/api/champions",
        action: AiGenerationAction.CHAMPION_STATES,
        status: AiGenerationStatus.REFUNDED,
        creditsSpent: debitContext.amount,
        reference: debitContext.requestId,
        model: OPENAI_IMAGE_MODEL,
        promptLength: null,
        imageCount: 0,
        errorMessage: message,
      }).catch(() => null);
    }

    if (debitContext) {
      await creditAiCredits({
        userId: debitContext.userId,
        amount: debitContext.amount,
        source: AiCreditSource.REFUND,
        reference: `${debitContext.requestId}:refund`,
      }).catch(() => null);
    }
    console.log("error server: ", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
