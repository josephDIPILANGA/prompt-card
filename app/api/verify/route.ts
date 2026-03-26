import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function getBaseUrl() {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.NEXTAUTH_URL) return process.env.NEXTAUTH_URL;
  return "http://localhost:3000";
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token")?.trim();
  const signinUrl = new URL("/signin", getBaseUrl());

  if (!token) {
    signinUrl.searchParams.set("verified", "0");
    signinUrl.searchParams.set("reason", "token_missing");
    return NextResponse.redirect(signinUrl);
  }

  const user = await prisma.user.findFirst({
    where: { verifyToken: token },
    select: { id: true, isVerified: true },
  });

  if (!user) {
    signinUrl.searchParams.set("verified", "0");
    signinUrl.searchParams.set("reason", "token_invalid");
    return NextResponse.redirect(signinUrl);
  }

  if (!user.isVerified) {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        isVerified: true,
        verifyToken: null,
      },
    });
  }

  signinUrl.searchParams.set("verified", "1");
  return NextResponse.redirect(signinUrl);
}
