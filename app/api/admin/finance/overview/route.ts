import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { AiGenerationStatus } from "@/app/generated/prisma";
import { authOptions } from "@/lib/authoptions";
import { isAdminEmail } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

const DEFAULT_DAYS = 30;
const MAX_DAYS = 90;

function clampDays(raw: string | null): number {
  const value = Number.parseInt(raw ?? String(DEFAULT_DAYS), 10);
  if (!Number.isFinite(value)) return DEFAULT_DAYS;
  return Math.min(MAX_DAYS, Math.max(1, value));
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email ?? null;

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
    if (!isAdminEmail(email)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const days = clampDays(request.nextUrl.searchParams.get("days"));
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [billingRows, aiRows, recentTransactions, recentAiLogs] = await Promise.all([
      prisma.billingTransaction.findMany({
        where: {
          createdAt: { gte: from },
        },
        select: {
          userId: true,
          grossAmountCents: true,
          feeAmountCents: true,
          netAmountCents: true,
          createdAt: true,
        },
      }),
      prisma.aiGenerationLog.findMany({
        where: {
          createdAt: { gte: from },
          status: AiGenerationStatus.SUCCESS,
        },
        select: {
          userId: true,
          estimatedCostCents: true,
          creditsSpent: true,
          createdAt: true,
        },
      }),
      prisma.billingTransaction.findMany({
        where: {
          createdAt: { gte: from },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          kind: true,
          packId: true,
          grossAmountCents: true,
          feeAmountCents: true,
          netAmountCents: true,
          status: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              username: true,
              email: true,
            },
          },
        },
      }),
      prisma.aiGenerationLog.findMany({
        where: {
          createdAt: { gte: from },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          route: true,
          action: true,
          status: true,
          model: true,
          creditsSpent: true,
          estimatedCostCents: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              username: true,
              email: true,
            },
          },
        },
      }),
    ]);

    const daysMap = new Map<
      string,
      {
        date: string;
        grossRevenueCents: number;
        feeCents: number;
        netRevenueCents: number;
        aiCostCents: number;
        marginCents: number;
        activeUsers: Set<string>;
        arpuCents: number;
        aiCreditsSpent: number;
      }
    >();

    const ensure = (date: Date) => {
      const key = dayKey(date);
      if (!daysMap.has(key)) {
        daysMap.set(key, {
          date: key,
          grossRevenueCents: 0,
          feeCents: 0,
          netRevenueCents: 0,
          aiCostCents: 0,
          marginCents: 0,
          activeUsers: new Set<string>(),
          arpuCents: 0,
          aiCreditsSpent: 0,
        });
      }
      return daysMap.get(key)!;
    };

    for (const row of billingRows) {
      const bucket = ensure(row.createdAt);
      bucket.grossRevenueCents += row.grossAmountCents;
      bucket.feeCents += row.feeAmountCents;
      bucket.netRevenueCents += row.netAmountCents;
      if (row.userId) bucket.activeUsers.add(row.userId);
    }

    for (const row of aiRows) {
      const bucket = ensure(row.createdAt);
      bucket.aiCostCents += row.estimatedCostCents;
      bucket.aiCreditsSpent += row.creditsSpent;
      if (row.userId) bucket.activeUsers.add(row.userId);
    }

    const daily = Array.from(daysMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((item) => {
        const activeUsers = item.activeUsers.size;
        const marginCents = item.netRevenueCents - item.aiCostCents;
        const arpuCents = activeUsers > 0 ? Math.floor(item.netRevenueCents / activeUsers) : 0;

        return {
          date: item.date,
          grossRevenueCents: item.grossRevenueCents,
          feeCents: item.feeCents,
          netRevenueCents: item.netRevenueCents,
          aiCostCents: item.aiCostCents,
          aiCreditsSpent: item.aiCreditsSpent,
          marginCents,
          activeUsers,
          arpuCents,
        };
      });

    const uniquePayingUsers = new Set(
      billingRows
        .map((row) => row.userId)
        .filter((userId): userId is string => Boolean(userId))
    ).size;
    const uniqueAiUsers = new Set(
      aiRows
        .map((row) => row.userId)
        .filter((userId): userId is string => Boolean(userId))
    ).size;

    const ordersCount = billingRows.length;
    const aiSuccessCount = aiRows.length;

    const packBreakdownMap = new Map<
      string,
      {
        kind: string;
        packId: string;
        purchases: number;
        grossRevenueCents: number;
        netRevenueCents: number;
      }
    >();

    for (const row of billingRows) {
      const key = `${row.kind}:${row.packId ?? "UNKNOWN"}`;
      if (!packBreakdownMap.has(key)) {
        packBreakdownMap.set(key, {
          kind: row.kind,
          packId: row.packId ?? "UNKNOWN",
          purchases: 0,
          grossRevenueCents: 0,
          netRevenueCents: 0,
        });
      }
      const bucket = packBreakdownMap.get(key)!;
      bucket.purchases += 1;
      bucket.grossRevenueCents += row.grossAmountCents;
      bucket.netRevenueCents += row.netAmountCents;
    }

    const actionBreakdownMap = new Map<
      string,
      {
        action: string;
        count: number;
        creditsSpent: number;
        estimatedCostCents: number;
      }
    >();

    for (const row of aiRows) {
      if (!actionBreakdownMap.has(row.action)) {
        actionBreakdownMap.set(row.action, {
          action: row.action,
          count: 0,
          creditsSpent: 0,
          estimatedCostCents: 0,
        });
      }
      const bucket = actionBreakdownMap.get(row.action)!;
      bucket.count += 1;
      bucket.creditsSpent += row.creditsSpent;
      bucket.estimatedCostCents += row.estimatedCostCents;
    }

    const totals = daily.reduce(
      (acc, row) => {
        acc.grossRevenueCents += row.grossRevenueCents;
        acc.feeCents += row.feeCents;
        acc.netRevenueCents += row.netRevenueCents;
        acc.aiCostCents += row.aiCostCents;
        acc.aiCreditsSpent += row.aiCreditsSpent;
        return acc;
      },
      {
        grossRevenueCents: 0,
        feeCents: 0,
        netRevenueCents: 0,
        aiCostCents: 0,
        aiCreditsSpent: 0,
      }
    );

    const marginCents = totals.netRevenueCents - totals.aiCostCents;
    const marginRate = totals.netRevenueCents > 0
      ? Number(((marginCents / totals.netRevenueCents) * 100).toFixed(2))
      : 0;
    const conversionRatePayingVsAiUsers = uniqueAiUsers > 0
      ? Number(((uniquePayingUsers / uniqueAiUsers) * 100).toFixed(2))
      : 0;
    const averageOrderValueCents = ordersCount > 0
      ? Math.floor(totals.grossRevenueCents / ordersCount)
      : 0;
    const averageAiCostPerSuccessCents = aiSuccessCount > 0
      ? Math.floor(totals.aiCostCents / aiSuccessCount)
      : 0;

    return NextResponse.json(
      {
        period: {
          days,
          from: from.toISOString(),
          to: new Date().toISOString(),
        },
        totals: {
          ...totals,
          marginCents,
          marginRate,
          ordersCount,
          aiSuccessCount,
          uniquePayingUsers,
          uniqueAiUsers,
          conversionRatePayingVsAiUsers,
          averageOrderValueCents,
          averageAiCostPerSuccessCents,
        },
        daily,
        packBreakdown: Array.from(packBreakdownMap.values()).sort((a, b) => b.purchases - a.purchases),
        actionBreakdown: Array.from(actionBreakdownMap.values()).sort((a, b) => b.count - a.count),
        recentTransactions,
        recentAiLogs,
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load finance overview.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
