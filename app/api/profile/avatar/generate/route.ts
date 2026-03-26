import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { AiCreditSource, AiGenerationAction, AiGenerationStatus } from "@/app/generated/prisma";
import { AI_CREDIT_COSTS } from "@/lib/ai-credit-config";
import { AiRateLimitError, enforceAiRateLimit, extractClientIp } from "@/lib/ai-rate-limit";
import { authOptions } from "@/lib/authoptions";
import { creditAiCredits, debitAiCredits, InsufficientAiCreditsError } from "@/lib/credits";
import { logAiGenerationAction } from "@/lib/finance-tracking";

const OPENAI_IMAGE_MODEL = "gpt-image-1";
const CLOUDINARY_FOLDER = "avatars";
const CLOUDINARY_FORMAT = "png";

interface CloudinaryUploadResponse {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
}

interface OpenAIImageResponse {
  data?: Array<{ url?: string; b64_json?: string }>;
  error?: { message?: string };
}

function getApiKey(): string {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is missing.");
  return apiKey;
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

  if (!cloudName) throw new Error("CLOUDINARY_CLOUD_NAME is missing.");

  const endpoint = buildCloudinaryEndpoint(cloudName);
  const formData = new FormData();
  formData.append("file", imageUrl);
  formData.append("folder", CLOUDINARY_FOLDER);
  formData.append("format", CLOUDINARY_FORMAT);

  if (uploadPreset) {
    formData.append("upload_preset", uploadPreset);
  } else {
    if (!apiKey || !apiSecret) {
      throw new Error("Cloudinary credentials are incomplete.");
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
  return { url: data.secure_url, publicId: data.public_id };
}

function extractImageSource(data: OpenAIImageResponse): string {
  const item = data?.data?.[0];
  const url = item?.url;
  if (url) return url;
  const b64 = item?.b64_json;
  if (b64) return `data:image/png;base64,${b64}`;
  throw new Error("OpenAI did not return an image payload.");
}

function buildAvatarPrompt(userPrompt: string): string {
  return [
    "Create a stylized game profile avatar portrait of one character.",
    "Transparent background only (alpha channel).",
    "No scene background, no gradient background, no floor, no decorative frame.",
    "High readability at small size, clean silhouette, centered subject.",
    "Consistent face details, expressive but not grotesque.",
    "Output must be a PNG with transparent background.",
    `User direction: ${userPrompt}`,
  ].join(" ");
}

const generateSchema = z.object({
  prompt: z.string().trim().min(5).max(600),
});

export async function POST(request: NextRequest) {
  let debitContext: { userId: string; requestId: string; amount: number } | null = null;

  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const parsed = generateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid prompt." }, { status: 400 });
    }

    try {
      await enforceAiRateLimit({
        userId,
        ip: extractClientIp(request.headers),
        route: "/api/profile/avatar/generate",
        action: AiGenerationAction.PROFILE_AVATAR,
      });
    } catch (error) {
      if (error instanceof AiRateLimitError) {
        return NextResponse.json(
          {
            error: "Too many avatar generation requests. Please retry later.",
            code: "RATE_LIMITED",
            retryAfterSec: error.retryAfterSec,
          },
          { status: 429, headers: { "Retry-After": String(error.retryAfterSec) } }
        );
      }
      throw error;
    }

    const requestId = `ai-avatar:${userId}:${Date.now()}`;
    const cost = AI_CREDIT_COSTS.GENERATE_PROFILE_AVATAR;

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
            error: "Credits IA insuffisants pour generer un avatar.",
            requiredCredits: cost,
            currentCredits: error.current,
            missingCredits: error.missing,
          },
          { status: 402 }
        );
      }
      throw error;
    }

    const response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getApiKey()}`,
      },
      body: JSON.stringify({
        model: OPENAI_IMAGE_MODEL,
        prompt: buildAvatarPrompt(parsed.data.prompt),
        size: "1024x1024",
        quality: "high",
        n: 1,
        background: "transparent",
        output_format: "png",
      }),
    });

    const data = (await response.json()) as OpenAIImageResponse;
    if (!response.ok) {
      const reason = data?.error?.message || "OpenAI avatar generation failed.";
      throw new Error(reason);
    }

    const imageSource = extractImageSource(data);
    const uploaded = await uploadToCloudinary(imageSource);

    if (debitContext) {
      await logAiGenerationAction({
        userId: debitContext.userId,
        route: "/api/profile/avatar/generate",
        action: AiGenerationAction.PROFILE_AVATAR,
        status: AiGenerationStatus.SUCCESS,
        creditsSpent: debitContext.amount,
        reference: debitContext.requestId,
        model: OPENAI_IMAGE_MODEL,
        promptLength: parsed.data.prompt.length,
        imageCount: 1,
      }).catch(() => null);
    }

    return NextResponse.json(
      {
        preview: {
          url: uploaded.url,
          publicId: uploaded.publicId,
          prompt: parsed.data.prompt,
        },
        aiCreditCost: cost,
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Avatar generation failed.";

    if (debitContext) {
      await logAiGenerationAction({
        userId: debitContext.userId,
        route: "/api/profile/avatar/generate",
        action: AiGenerationAction.PROFILE_AVATAR,
        status: AiGenerationStatus.REFUNDED,
        creditsSpent: debitContext.amount,
        reference: debitContext.requestId,
        model: OPENAI_IMAGE_MODEL,
        promptLength: null,
        imageCount: 1,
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
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
