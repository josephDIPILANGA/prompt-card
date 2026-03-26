import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/authoptions";

const confirmSchema = z.object({
  imageUrl: z.string().trim().url(),
  prompt: z.string().trim().min(5).max(600),
});

type PrismaUserLooseWriter = {
  user: {
    update: (args: unknown) => Promise<{
      id: string;
      username: string;
      avatarUrl: string | null;
      avatarPrompt?: string | null;
    }>;
  };
};

function isAvatarPromptFieldUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  return (
    lower.includes("unknown argument `avatarprompt`") ||
    lower.includes("unknown field `avatarprompt`") ||
    lower.includes("unknown argument avatarprompt")
  );
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const parsed = confirmSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
    }

    const prismaAny = prisma as unknown as PrismaUserLooseWriter;
    let updated: {
      id: string;
      username: string;
      avatarUrl: string | null;
      avatarPrompt?: string | null;
    };
    try {
      updated = await prismaAny.user.update({
        where: { id: userId },
        data: {
          avatarUrl: parsed.data.imageUrl,
          avatarPrompt: parsed.data.prompt,
        },
        select: {
          id: true,
          username: true,
          avatarUrl: true,
          avatarPrompt: true,
        },
      });
    } catch (error) {
      if (!isAvatarPromptFieldUnavailable(error)) throw error;
      updated = await prismaAny.user.update({
        where: { id: userId },
        data: {
          avatarUrl: parsed.data.imageUrl,
        },
        select: {
          id: true,
          username: true,
          avatarUrl: true,
        },
      });
    }

    return NextResponse.json({ profile: updated }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to save profile avatar.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
