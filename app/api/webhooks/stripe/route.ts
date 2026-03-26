import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type Stripe from "stripe";
import stripe from "@/utils/stripe";
import { prisma } from "@/lib/prisma";
import { AiCreditSource, AssetSource } from "@/app/generated/prisma";
import { creditAssets } from "@/lib/billing";
import { creditAiCredits } from "@/lib/credits";
import { logBillingTransaction } from "@/lib/finance-tracking";

export async function POST(req: Request) {
  const body = await req.text();
  const signature = (await headers()).get("Stripe-Signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing Stripe-Signature header." }, { status: 400 });
  }
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET as string
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Invalid webhook signature.";
    return NextResponse.json({ error: `Webhook Error: ${message}` }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const stripeSessionId = session.id;
    const baseReference = `stripe:${stripeSessionId}`;
    const userId = session.metadata?.userId?.trim();
    const kindRaw = session.metadata?.kind?.trim().toUpperCase();
    const kind = kindRaw === "REWARD_PACK" ? "REWARD_PACK" : "AI_CREDIT_PACK";

    if (!userId) {
      return NextResponse.json({ error: "Invalid metadata" }, { status: 400 });
    }

    try {
      if (kind === "REWARD_PACK") {
        const matchId = `${baseReference}:rewards`;
        const alreadyProcessed = await prisma.assetLedger.findFirst({
          where: {
            matchId,
            source: AssetSource.ADMIN,
          },
          select: { id: true },
        });

        if (alreadyProcessed) {
          console.log(`⚠️ Stripe session ${stripeSessionId} reward pack already processed.`);
          return NextResponse.json({ received: true, alreadyProcessed: true });
        }

        const gold = Number.parseInt(session.metadata?.gold ?? "0", 10);
        const essence = Number.parseInt(session.metadata?.essence ?? "0", 10);
        const diamond = Number.parseInt(session.metadata?.diamond ?? "0", 10);

        if (gold <= 0 && essence <= 0 && diamond <= 0) {
          return NextResponse.json({ error: "No reward amounts found in metadata." }, { status: 400 });
        }

        await creditAssets({
          userId,
          amounts: {
            GOLD: Math.max(0, gold),
            ESSENCE: Math.max(0, essence),
            DIAMOND: Math.max(0, diamond),
          },
          source: AssetSource.ADMIN,
          matchId,
        });

        await logBillingTransaction({
          session,
          userId,
          kind: "REWARD_PACK",
        });

        console.log(`✅ Rewards credited for user ${userId} (session ${stripeSessionId}).`);
        return NextResponse.json({ received: true });
      }

      const reference = `${baseReference}:ai-credits`;
      const alreadyProcessed = await prisma.aiCreditLedger.findFirst({
        where: {
          reference,
          source: AiCreditSource.PURCHASE,
        },
        select: { id: true },
      });

      if (alreadyProcessed) {
        console.log(`⚠️ Stripe session ${stripeSessionId} AI credits already processed.`);
        return NextResponse.json({ received: true, alreadyProcessed: true });
      }

      // Mapping metadata -> credits IA.
      const aiCredits = Number.parseInt(
        session.metadata?.aiCredits ?? session.metadata?.creditAmount ?? "0",
        10
      );

      if (aiCredits <= 0) {
        return NextResponse.json({ error: "No aiCredits amount found in metadata." }, { status: 400 });
      }

      await creditAiCredits({
        userId,
        amount: aiCredits,
        source: AiCreditSource.PURCHASE,
        reference,
      });

      await logBillingTransaction({
        session,
        userId,
        kind: "AI_CREDIT_PACK",
      });

      console.log(`✅ AI credits credited for user ${userId} (session ${stripeSessionId}).`);
    } catch (dbError) {
      console.error("❌ Stripe webhook credit error:", dbError);
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }
  }

  return NextResponse.json({ received: true });
}
