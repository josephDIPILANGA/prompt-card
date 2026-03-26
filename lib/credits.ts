import { AiCreditSource } from "@/app/generated/prisma";
import { prisma } from "@/lib/prisma";

export class InsufficientAiCreditsError extends Error {
  required: number;
  current: number;
  missing: number;

  constructor(required: number, current: number) {
    super("Insufficient AI credits.");
    this.name = "InsufficientAiCreditsError";
    this.required = required;
    this.current = current;
    this.missing = Math.max(0, required - current);
  }
}

function normalizeAmount(raw: number): number {
  const amount = Math.floor(Number(raw) || 0);
  return amount > 0 ? amount : 0;
}

function normalizeSource(source?: AiCreditSource): AiCreditSource {
  return source ?? AiCreditSource.ADMIN;
}

export async function getUserAiCredits(userId: string): Promise<number> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { aiCredits: true },
  });
  return Math.max(0, user?.aiCredits ?? 0);
}

export async function debitAiCredits(params: {
  userId: string;
  amount: number;
  source?: AiCreditSource;
  reference?: string | null;
}) {
  const amount = normalizeAmount(params.amount);
  if (amount <= 0) {
    return { debited: 0, balanceAfter: await getUserAiCredits(params.userId) };
  }

  const source = normalizeSource(params.source);
  const reference = params.reference ?? null;

  return prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({
      where: { id: params.userId },
      select: { aiCredits: true },
    });
    const currentBalance = Math.max(0, current?.aiCredits ?? 0);

    const updated = await tx.user.updateMany({
      where: {
        id: params.userId,
        aiCredits: { gte: amount },
      },
      data: {
        aiCredits: { decrement: amount },
      },
    });

    if (updated.count === 0) {
      throw new InsufficientAiCreditsError(amount, currentBalance);
    }

    await tx.aiCreditLedger.create({
      data: {
        userId: params.userId,
        delta: -amount,
        source,
        reference,
      },
    });

    const refreshed = await tx.user.findUnique({
      where: { id: params.userId },
      select: { aiCredits: true },
    });

    return {
      debited: amount,
      balanceAfter: Math.max(0, refreshed?.aiCredits ?? 0),
    };
  });
}

export async function creditAiCredits(params: {
  userId: string;
  amount: number;
  source?: AiCreditSource;
  reference?: string | null;
}) {
  const amount = normalizeAmount(params.amount);
  if (amount <= 0) {
    return { credited: 0, balanceAfter: await getUserAiCredits(params.userId) };
  }

  const source = normalizeSource(params.source);
  const reference = params.reference ?? null;

  return prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: params.userId },
      data: {
        aiCredits: { increment: amount },
      },
    });

    await tx.aiCreditLedger.create({
      data: {
        userId: params.userId,
        delta: amount,
        source,
        reference,
      },
    });

    const refreshed = await tx.user.findUnique({
      where: { id: params.userId },
      select: { aiCredits: true },
    });

    return {
      credited: amount,
      balanceAfter: Math.max(0, refreshed?.aiCredits ?? 0),
    };
  });
}
