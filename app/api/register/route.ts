import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sendVerificationEmail } from "@/lib/mailer";
import { AssetSource, AssetType, ChampionType } from "@/app/generated/prisma";
import { ensureUserHasStarterChampions, isStarterSchemaMissingError } from "@/lib/champion-starters";

const STARTER_ASSETS: Record<AssetType, number> = {
  GOLD: 1200,
  ESSENCE: 0,
  DIAMOND: 0,
};

const FREE_CRAFT_TYPES: ChampionType[] = ["CUTIE", "GUERRIER", "MONSTRE", "DRAGON", "GOD"];

const registerSchema = z
  .object({
    email: z.string().email(),
    username: z.string().min(3).max(40),
    password: z
      .string()
      .min(8)
      .regex(/[a-z]/, "Missing lowercase character")
      .regex(/[A-Z]/, "Missing uppercase character")
      .regex(/[0-9]/, "Missing numeric character"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export async function POST(request: Request) {
  try {
    const json = await request.json();
    const parsed = registerSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid payload.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { email, username, password } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedUsername = username.trim();
    const existingEmailUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, isVerified: true },
    });

    if (existingEmailUser?.isVerified) {
      return NextResponse.json({ error: "Cet email est déjà utilisé." }, { status: 409 });
    }

    const existingUsernameUser = await prisma.user.findUnique({
      where: { username: normalizedUsername },
      select: { id: true },
    });
    if (existingUsernameUser && existingUsernameUser.id !== existingEmailUser?.id) {
      return NextResponse.json({ error: "Ce nom d'utilisateur est déjà utilisé." }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const verifyToken = crypto.randomBytes(32).toString("hex");

    const user = existingEmailUser
      ? await prisma.user.update({
          where: { id: existingEmailUser.id },
          data: {
            username: normalizedUsername,
            passwordHash,
            verifyToken,
            isVerified: false,
          },
          select: {
            id: true,
            email: true,
            username: true,
            createdAt: true,
            isVerified: true,
          },
        })
      : await prisma.user.create({
          data: {
            email: normalizedEmail,
            username: normalizedUsername,
            passwordHash,
            verifyToken,
            isVerified: false,
          },
          select: {
            id: true,
            email: true,
            username: true,
            createdAt: true,
            isVerified: true,
          },
        });

    await prisma.$transaction(async (tx) => {
      for (const [type, amount] of Object.entries(STARTER_ASSETS) as Array<[AssetType, number]>) {
        const existingAsset = await tx.userAsset.findUnique({
          where: {
            userId_type: {
              userId: user.id,
              type,
            },
          },
          select: { id: true },
        });

        if (existingAsset) continue;

        await tx.userAsset.create({
          data: {
            userId: user.id,
            type,
            amount,
          },
        });

        await tx.assetLedger.create({
          data: {
            userId: user.id,
            type,
            delta: amount,
            source: AssetSource.ADMIN,
          },
        });
      }

      for (const championType of FREE_CRAFT_TYPES) {
        await tx.userFreeCraft.upsert({
          where: {
            userId_type: {
              userId: user.id,
              type: championType,
            },
          },
          update: {},
          create: {
            userId: user.id,
            type: championType,
            remaining: 1,
          },
        });
      }

    });

    try {
      await ensureUserHasStarterChampions(prisma, user.id, { autoElectIfEmpty: true });
    } catch (error) {
      if (!isStarterSchemaMissingError(error)) {
        throw error;
      }
    }

    await sendVerificationEmail({
      email: normalizedEmail,
      token: verifyToken,
      username: normalizedUsername,
    });

    return NextResponse.json(
      {
        message: "Inscription réussie. Vérifie ton email pour activer ton compte.",
        user,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.log("erreur: ", error);
    const prismaCode = (error as { code?: string })?.code;

    if (prismaCode === "P2002") {
      return NextResponse.json(
        { error: "Email or username already used." },
        { status: 409 }
      );
    }

    const message = error instanceof Error ? error.message : "Registration failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
