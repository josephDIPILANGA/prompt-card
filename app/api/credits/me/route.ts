import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authoptions";
import { getUserAiCredits } from "@/lib/credits";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const balance = await getUserAiCredits(userId);
    return NextResponse.json({ balance }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load AI credits.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
