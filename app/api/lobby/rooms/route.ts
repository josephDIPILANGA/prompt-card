import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { GameRoomStatus } from "@/app/generated/prisma";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/authoptions";

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 10;
const ROOM_TTL_HOURS = 24;

function clampMaxPlayers(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return MIN_PLAYERS;
  return Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.floor(parsed)));
}

function normalizeRoomCode(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, "_");
}

function parseIncludeAi(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return ["1", "true", "yes", "on"].includes(normalized);
  }
  return false;
}

export async function GET() {
  try {
    const cutoff = new Date(Date.now() - ROOM_TTL_HOURS * 60 * 60 * 1000);

    const rooms = await prisma.gameRoom.findMany({
      where: {
        status: GameRoomStatus.WAITING,
        OR: [{ createdAt: { gte: cutoff } }, { currentPlayers: { gt: 0 } }],
      },
      orderBy: [{ currentPlayers: "desc" }, { createdAt: "asc" }],
      select: {
        code: true,
        maxPlayers: true,
        currentPlayers: true,
        includeAi: true,
        status: true,
        createdAt: true,
      },
      take: 100,
    });

    return NextResponse.json(
      {
        rooms: rooms
          .filter((room) => room.currentPlayers < room.maxPlayers)
          .map((room) => ({
            gameId: room.code,
            maxPlayers: room.maxPlayers,
            currentPlayers: room.currentPlayers,
            includeAi: room.includeAi,
            phase: room.status === GameRoomStatus.WAITING ? "waiting" : "action",
            createdAt: room.createdAt.getTime(),
          })),
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load lobby rooms.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const body = (await request.json()) as { gameId?: unknown; maxPlayers?: unknown; includeAi?: unknown };
    const gameId = normalizeRoomCode(body?.gameId);
    const maxPlayers = clampMaxPlayers(body?.maxPlayers);
    const includeAi = parseIncludeAi(body?.includeAi);

    if (gameId.length < 3) {
      return NextResponse.json({ error: "Room ID must contain at least 3 characters." }, { status: 400 });
    }

    const existing = await prisma.gameRoom.findUnique({
      where: { code: gameId },
      select: {
        id: true,
        code: true,
        maxPlayers: true,
        currentPlayers: true,
        includeAi: true,
        aiOwnerUserId: true,
        status: true,
        createdAt: true,
      },
    });

    if (existing?.status === GameRoomStatus.IN_PROGRESS) {
      return NextResponse.json({ error: "This room is already in progress." }, { status: 409 });
    }

    const room = existing
      ? await prisma.gameRoom.update({
          where: { id: existing.id },
          data: {
            ...(existing.status === GameRoomStatus.CLOSED
              ? {
                  status: GameRoomStatus.WAITING,
                  currentPlayers: 0,
                  startedAt: null,
                  closedAt: null,
                }
              : {}),
            maxPlayers,
            includeAi,
            aiOwnerUserId: includeAi ? (session?.user?.id ?? null) : null,
          },
          select: {
            code: true,
            maxPlayers: true,
            currentPlayers: true,
            includeAi: true,
            status: true,
            createdAt: true,
          },
        })
      : await prisma.gameRoom.create({
          data: {
            code: gameId,
            maxPlayers,
            includeAi,
            createdById: session?.user?.id ?? null,
            aiOwnerUserId: includeAi ? (session?.user?.id ?? null) : null,
          },
          select: {
            code: true,
            maxPlayers: true,
            currentPlayers: true,
            includeAi: true,
            status: true,
            createdAt: true,
          },
        });

    return NextResponse.json(
      {
        room: {
          gameId: room.code,
          maxPlayers: room.maxPlayers,
          currentPlayers: room.currentPlayers,
          includeAi: room.includeAi,
          phase: room.status === GameRoomStatus.WAITING ? "waiting" : "action",
          createdAt: room.createdAt.getTime(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create room.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
