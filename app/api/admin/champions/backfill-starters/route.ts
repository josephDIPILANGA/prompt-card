import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authoptions";
import { isAdminEmail } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { ensureUserHasStarterChampions, isStarterSchemaMissingError } from "@/lib/champion-starters";

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email ?? null;

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
    if (!isAdminEmail(email)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const limitRaw = Number.parseInt(request.nextUrl.searchParams.get("limit") ?? "200", 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(2000, Math.max(1, limitRaw)) : 200;

    const users = await prisma.user.findMany({
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: limit,
    });

    let createdChampions = 0;
    let processedUsers = 0;

    for (const user of users) {
      try {
        const result = await ensureUserHasStarterChampions(prisma, user.id, { autoElectIfEmpty: true });
        processedUsers += 1;
        createdChampions += result.createdChampions;
      } catch (error) {
        if (isStarterSchemaMissingError(error)) {
          return NextResponse.json(
            { error: "Starter schema missing. Run migrations first." },
            { status: 409 }
          );
        }
        throw error;
      }
    }

    return NextResponse.json(
      {
        message: "Starter champions backfill completed.",
        processedUsers,
        createdChampions,
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to backfill starter champions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
