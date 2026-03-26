import type Stripe from "stripe";
import {
  AiGenerationAction,
  AiGenerationStatus,
  BillingKind,
  BillingTransactionStatus,
  Prisma,
} from "@/app/generated/prisma";
import { AI_CREDIT_PACKS } from "@/lib/ai-credit-config";
import { BILLING_PACKS } from "@/lib/billing-packs";
import { prisma } from "@/lib/prisma";

const DEFAULT_STRIPE_FEE_PERCENT = 0.029;
const DEFAULT_STRIPE_FEE_FIXED_CENTS = 30;

const AI_ESTIMATED_COST_CENTS_BY_ACTION: Record<AiGenerationAction, number> = {
  CHAMPION_STATES: Number.parseInt(process.env.FINANCE_COST_CENTS_CHAMPION_STATES ?? "42", 10),
  PROFILE_AVATAR: Number.parseInt(process.env.FINANCE_COST_CENTS_PROFILE_AVATAR ?? "16", 10),
  PROMPT_ENHANCE: Number.parseInt(process.env.FINANCE_COST_CENTS_PROMPT_ENHANCE ?? "2", 10),
};

function toSafeInt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

function estimateStripeFeeCents(grossAmountCents: number): number {
  const percent = Number.parseFloat(process.env.STRIPE_FEE_PERCENT ?? String(DEFAULT_STRIPE_FEE_PERCENT));
  const fixed = Number.parseInt(process.env.STRIPE_FEE_FIXED_CENTS ?? String(DEFAULT_STRIPE_FEE_FIXED_CENTS), 10);
  const fee = grossAmountCents * (Number.isFinite(percent) ? percent : DEFAULT_STRIPE_FEE_PERCENT) + (Number.isFinite(fixed) ? fixed : DEFAULT_STRIPE_FEE_FIXED_CENTS);
  return toSafeInt(fee);
}

export function estimateAiCostCents(action: AiGenerationAction): number {
  return toSafeInt(AI_ESTIMATED_COST_CENTS_BY_ACTION[action] ?? 0);
}

function fallbackPackPriceCents(kind: BillingKind, packId: string | null | undefined): number {
  if (!packId) return 0;
  if (kind === "REWARD_PACK") {
    return toSafeInt(BILLING_PACKS[packId as keyof typeof BILLING_PACKS]?.priceCents ?? 0);
  }
  return toSafeInt(AI_CREDIT_PACKS[packId as keyof typeof AI_CREDIT_PACKS]?.priceCents ?? 0);
}

export async function logBillingTransaction(params: {
  session: Stripe.Checkout.Session;
  userId?: string | null;
  kind: BillingKind;
  status?: BillingTransactionStatus;
}) {
  const { session, userId, kind } = params;
  const status = params.status ?? BillingTransactionStatus.PAID;
  const packId = session.metadata?.packId ?? null;
  const grossAmountCents = toSafeInt(session.amount_total ?? fallbackPackPriceCents(kind, packId));
  const feeAmountCents = estimateStripeFeeCents(grossAmountCents);
  const netAmountCents = toSafeInt(Math.max(0, grossAmountCents - feeAmountCents));

  await prisma.billingTransaction.upsert({
    where: {
      stripeSessionId: session.id,
    },
    update: {
      userId: userId ?? null,
      kind,
      packId,
      currency: (session.currency ?? "eur").toLowerCase(),
      grossAmountCents,
      feeAmountCents,
      netAmountCents,
      status,
      metadata: (session.metadata ?? Prisma.JsonNull) as unknown as Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput,
      paidAt: new Date(),
    },
    create: {
      userId: userId ?? null,
      kind,
      packId,
      stripeSessionId: session.id,
      currency: (session.currency ?? "eur").toLowerCase(),
      grossAmountCents,
      feeAmountCents,
      netAmountCents,
      status,
      metadata: (session.metadata ?? Prisma.JsonNull) as unknown as Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput,
      paidAt: new Date(),
    },
  });
}

export async function logAiGenerationAction(params: {
  userId: string;
  route: string;
  action: AiGenerationAction;
  status: AiGenerationStatus;
  creditsSpent: number;
  reference?: string | null;
  model?: string | null;
  promptLength?: number | null;
  imageCount?: number | null;
  errorMessage?: string | null;
}) {
  const estimated = params.status === AiGenerationStatus.SUCCESS
    ? estimateAiCostCents(params.action)
    : 0;

  await prisma.aiGenerationLog.create({
    data: {
      userId: params.userId,
      route: params.route,
      action: params.action,
      status: params.status,
      creditsSpent: toSafeInt(params.creditsSpent),
      estimatedCostCents: estimated,
      reference: params.reference ?? null,
      model: params.model ?? null,
      promptLength: params.promptLength ?? null,
      imageCount: toSafeInt(params.imageCount ?? 0),
      errorMessage: params.errorMessage ?? null,
    },
  });
}
