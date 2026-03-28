import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authoptions";
import { prisma } from "@/lib/prisma";
import { getAiProfileStatus, getUserAiChampions } from "@/lib/ai-profile";
import { getUserAiCredits } from "@/lib/credits";

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;

  if (!userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const [champions, aiCredits] = await Promise.all([
    getUserAiChampions(prisma, userId),
    getUserAiCredits(userId),
  ]);

  return NextResponse.json({
    status: getAiProfileStatus(champions),
    aiCredits,
    mode: "starter",
    champions: champions.map((champion) => ({
      id: champion.id,
      type: champion.archetype.type,
      name: champion.name,
      imageIdleUrl: champion.imageIdleUrl,
      imageAttackUrl: champion.imageAttackUrl,
      imageDefenseUrl: champion.imageDefenseUrl,
      imageInjuredUrl: champion.imageInjuredUrl,
      attack: champion.attack,
      maxLife: champion.maxLife,
      range: champion.range,
      level: champion.level,
    })),
  });
}
