import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authoptions";
import stripe from "@/utils/stripe";
import { BILLING_PACKS, getBillingPackById } from "@/lib/billing-packs";
import { AI_CREDIT_PACKS, getAiCreditPackById } from "@/lib/ai-credit-config";

type BillingKind = "REWARD_PACK" | "AI_CREDIT_PACK";

function getBaseUrl(request: NextRequest): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL;
  if (envUrl && envUrl.trim().length > 0) return envUrl.replace(/\/$/, "");
  return request.nextUrl.origin;
}

function parsePackId(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase();
}

function parseKind(raw: unknown): BillingKind {
  const value = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (value === "REWARD_PACK") return "REWARD_PACK";
  return "AI_CREDIT_PACK";
}

function getPriceIdFromEnv(pack: { stripePriceEnvKey?: string }): string | null {
  if (!pack.stripePriceEnvKey) return null;
  const value = process.env[pack.stripePriceEnvKey];
  if (!value || value.trim().length === 0) return null;
  return value.trim();
}

export async function GET() {
  return NextResponse.json(
    {
      rewardPacks: Object.values(BILLING_PACKS).map((pack) => ({
        kind: "REWARD_PACK" as const,
        ...pack,
      })),
      aiCreditPacks: Object.values(AI_CREDIT_PACKS).map((pack) => ({
        kind: "AI_CREDIT_PACK" as const,
        ...pack,
      })),
    },
    { status: 200 }
  );
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const packId = parsePackId((body as { packId?: unknown })?.packId);
    const kind = parseKind((body as { kind?: unknown })?.kind);
    const pack = kind === "REWARD_PACK" ? getBillingPackById(packId) : getAiCreditPackById(packId);

    if (!pack) {
      return NextResponse.json({ error: "Invalid packId." }, { status: 400 });
    }

    const baseUrl = getBaseUrl(request);
    const successUrl = `${baseUrl}/create-champions?billing=success&pack=${pack.id}`;
    const cancelUrl = `${baseUrl}/create-champions?billing=cancel&pack=${pack.id}`;

    const metadata: Record<string, string> = {
      userId,
      kind,
      packId: pack.id,
    };

    if (kind === "REWARD_PACK") {
      metadata.gold = String(pack.assets.GOLD ?? 0);
      metadata.essence = String(pack.assets.ESSENCE ?? 0);
      metadata.diamond = String(pack.assets.DIAMOND ?? 0);
    } else {
      metadata.aiCredits = String(pack.aiCredits ?? 0);
    }

    const priceId = getPriceIdFromEnv(pack);

    const checkoutParams: Stripe.Checkout.SessionCreateParams = {
      mode: "payment",
      success_url: successUrl,
      cancel_url: cancelUrl,
      payment_method_types: ["card"],
      client_reference_id: userId,
      metadata,
      allow_promotion_codes: true,
    };

    if (session.user?.email) {
      checkoutParams.customer_email = session.user.email;
    }

    if (priceId) {
      checkoutParams.line_items = [
        {
          price: priceId,
          quantity: 1,
        },
      ];
    } else {
      checkoutParams.line_items = [
        {
          quantity: 1,
          price_data: {
            currency: pack.currency,
            unit_amount: pack.priceCents,
            product_data: {
              name: pack.label,
              description: pack.description,
            },
          },
        },
      ];
    }

    const checkoutSession = await stripe.checkout.sessions.create(checkoutParams);

    return NextResponse.json(
      {
        sessionId: checkoutSession.id,
        checkoutUrl: checkoutSession.url,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to create Stripe checkout session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
