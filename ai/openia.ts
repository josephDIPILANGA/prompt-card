import { type ChampionAnimationQuality, getChampionAnimationPreset } from "@/lib/champion-animation";

const OPENAI_IMAGE_MODEL = "gpt-image-1";

type ChampionImageStates = {
  idle: string;
  attackFrames: string[];
  injured: string;
};

interface OpenAIImageResponse {
  data?: Array<{ url?: string; b64_json?: string }>;
  error?: { message?: string };
}

function getApiKey(): string {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is missing.");
  }
  return apiKey;
}

function extractImageSource(data: OpenAIImageResponse, context: string): string {
  const item = data?.data?.[0];
  const url = item?.url;
  if (url) return url;

  const b64 = item?.b64_json;
  if (b64) return `data:image/png;base64,${b64}`;

  throw new Error(`OpenAI did not return an image payload (${context}).`);
}

async function createImage(prompt: string): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getApiKey()}`,
    },
    body: JSON.stringify({
      model: OPENAI_IMAGE_MODEL,
      prompt,
      size: "1024x1024",
      quality: "high",
      background: "transparent",
      output_format: "png",
    }),
  });

  const data = (await response.json()) as OpenAIImageResponse;
  if (!response.ok) {
    const reason = data?.error?.message || "OpenAI image generation failed.";
    throw new Error(reason);
  }

  return extractImageSource(data, "generation");
}

async function editFromReference(referenceUrl: string, prompt: string): Promise<string> {
  const referenceResponse = await fetch(referenceUrl);
  if (!referenceResponse.ok) {
    throw new Error("Failed to fetch idle reference image.");
  }

  const imageBuffer = await referenceResponse.arrayBuffer();
  const imageBlob = new Blob([imageBuffer], { type: "image/png" });

  const formData = new FormData();
  formData.append("model", OPENAI_IMAGE_MODEL);
  formData.append("prompt", prompt);
  formData.append("size", "1024x1024");
  formData.append("quality", "high");
  formData.append("background", "transparent");
  formData.append("output_format", "png");
  formData.append("image", imageBlob, "idle-reference.png");

  const response = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
    },
    body: formData,
  });

  const data = (await response.json()) as OpenAIImageResponse;
  if (!response.ok) {
    const reason = data?.error?.message || "OpenAI image edit failed.";
    throw new Error(reason);
  }

  return extractImageSource(data, "edit");
}

function buildStatePrompt(basePrompt: string, state: "idle" | "injured"): string {
  const common = [
    "Create a full-body game character sprite.",
    "Transparent background, no shadow, no floor, no props, no text.",
    "Single centered character, same character identity and outfit consistency.",
    "Keep same camera angle, framing and art style across all states.",
    "Output must be PNG with alpha transparency."
  ].join(" ");

  if (state === "idle") {
    return `${basePrompt}. ${common} State: idle neutral combat-ready stance.`;
  }

  return `${basePrompt}. ${common} State: severely injured, exhausted and unable to fight. Visual cues: bandages, crutch, lying down, hospital bed, bruises, damaged armor, painful expression.`;
}

function buildAttackFramePrompt(basePrompt: string, index: number, total: number): string {
  const common = [
    "Create a full-body game character sprite.",
    "Transparent background, no shadow, no floor, no props, no text.",
    "Single centered character, same character identity and outfit consistency.",
    "Keep same camera angle, framing and art style across all states.",
    "Output must be PNG with alpha transparency.",
    `Attack animation frame ${index + 1} of ${total}.`,
  ].join(" ");

  if (index === 0) {
    return `${basePrompt}. ${common} State: attack anticipation pose, character preparing to strike, readable silhouette, tension before impact.`;
  }

  if (index === total - 1) {
    return `${basePrompt}. ${common} State: attack follow-through pose, momentum finishing after impact, body still engaged in motion.`;
  }

  if (index === Math.floor(total / 2)) {
    return `${basePrompt}. ${common} State: strongest impact pose, strike connecting with maximum energy, most dynamic offensive frame.`;
  }

  return `${basePrompt}. ${common} State: mid-attack transition pose, forward movement between anticipation and impact, dynamic offensive motion.`;
}

export async function generateChampionStates(
  basePrompt: string,
  animationQuality: ChampionAnimationQuality,
  sourceReferenceUrl?: string | null
): Promise<ChampionImageStates> {
  const animationPreset = getChampionAnimationPreset(animationQuality);
  const idlePrompt = buildStatePrompt(basePrompt, "idle");
  const referenceUrl = typeof sourceReferenceUrl === "string" && sourceReferenceUrl.trim().length > 0
    ? sourceReferenceUrl.trim()
    : null;
  const idle = referenceUrl ? await editFromReference(referenceUrl, idlePrompt) : await createImage(idlePrompt);

  const injuredPrompt = buildStatePrompt(basePrompt, "injured");
  const attackPrompts = Array.from({ length: animationPreset.attackFrameCount }, (_, index) =>
    buildAttackFramePrompt(basePrompt, index, animationPreset.attackFrameCount)
  );

  const [attackFrames, injured] = await Promise.all([
    Promise.all(attackPrompts.map((prompt) => editFromReference(idle, prompt))),
    editFromReference(idle, injuredPrompt),
  ]);

  return { idle, attackFrames, injured };
}

export { OPENAI_IMAGE_MODEL };
