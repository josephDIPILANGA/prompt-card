"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, BadgeEuro, BarChart3, CreditCard, Loader2, Percent, ShieldAlert, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

type FinanceDailyRow = {
  date: string;
  grossRevenueCents: number;
  feeCents: number;
  netRevenueCents: number;
  aiCostCents: number;
  aiCreditsSpent: number;
  marginCents: number;
  activeUsers: number;
  arpuCents: number;
};

type FinanceOverview = {
  period: {
    days: number;
    from: string;
    to: string;
  };
  totals: {
    grossRevenueCents: number;
    feeCents: number;
    netRevenueCents: number;
    aiCostCents: number;
    aiCreditsSpent: number;
    marginCents: number;
    marginRate: number;
    ordersCount: number;
    aiSuccessCount: number;
    uniquePayingUsers: number;
    uniqueAiUsers: number;
    conversionRatePayingVsAiUsers: number;
    averageOrderValueCents: number;
    averageAiCostPerSuccessCents: number;
  };
  daily: FinanceDailyRow[];
  packBreakdown: Array<{
    kind: string;
    packId: string;
    purchases: number;
    grossRevenueCents: number;
    netRevenueCents: number;
  }>;
  actionBreakdown: Array<{
    action: string;
    count: number;
    creditsSpent: number;
    estimatedCostCents: number;
  }>;
  recentTransactions: Array<{
    id: string;
    kind: string;
    packId: string | null;
    grossAmountCents: number;
    feeAmountCents: number;
    netAmountCents: number;
    status: string;
    createdAt: string;
    user: { id: string; username: string; email: string } | null;
  }>;
  recentAiLogs: Array<{
    id: string;
    route: string;
    action: string;
    status: string;
    model: string | null;
    creditsSpent: number;
    estimatedCostCents: number;
    createdAt: string;
    user: { id: string; username: string; email: string } | null;
  }>;
};

function euro(cents: number): string {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format((cents || 0) / 100);
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function shortDateTime(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const DAY_OPTIONS = [7, 30, 60, 90] as const;

export default function AdminFinancePage() {
  const [days, setDays] = useState<number>(30);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<FinanceOverview | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch(`/api/admin/finance/overview?days=${days}`, { cache: "no-store" });
        const json = (await res.json()) as FinanceOverview & { error?: string };
        if (!res.ok) {
          throw new Error(json.error || "Impossible de charger les métriques.");
        }
        setData(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erreur chargement dashboard.");
        setData(null);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [days]);

  const lastMarginRows = useMemo(() => (data?.daily ?? []).slice(-14), [data?.daily]);

  return (
    <main className="min-h-screen bg-[#0b1020] text-slate-100 p-6 md:p-8">
      <section className="max-w-7xl mx-auto space-y-6">
        <header className="rounded-2xl border border-cyan-400/20 bg-[#10192f] p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-300">Admin Observability</div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight">Finance & AI Cost Dashboard</h1>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 p-1">
              {DAY_OPTIONS.map((option) => (
                <button
                  key={option}
                  onClick={() => setDays(option)}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-xs font-mono uppercase tracking-[0.14em] transition-colors",
                    days === option
                      ? "bg-cyan-500 text-slate-950"
                      : "text-slate-300 hover:text-white hover:bg-white/10"
                  )}
                >
                  {option}j
                </button>
              ))}
            </div>
          </div>
        </header>

        {loading && (
          <div className="rounded-2xl border border-white/10 bg-[#10192f] p-10 flex items-center justify-center gap-3">
            <Loader2 className="animate-spin" />
            <span className="font-mono text-sm text-slate-300">Chargement des métriques...</span>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-rose-200 flex items-center gap-3">
            <ShieldAlert size={18} />
            <span className="font-mono text-sm">{error}</span>
          </div>
        )}

        {!loading && !error && data && (
          <>
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricCard icon={BadgeEuro} label="Revenu Net" value={euro(data.totals.netRevenueCents)} />
              <MetricCard icon={Wallet} label="Marge" value={`${euro(data.totals.marginCents)} (${data.totals.marginRate}%)`} />
              <MetricCard icon={CreditCard} label="AOV" value={euro(data.totals.averageOrderValueCents)} />
              <MetricCard icon={Activity} label="Coût IA moyen" value={euro(data.totals.averageAiCostPerSuccessCents)} />
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricCard icon={BarChart3} label="Achats" value={String(data.totals.ordersCount)} />
              <MetricCard icon={Activity} label="Générations IA" value={String(data.totals.aiSuccessCount)} />
              <MetricCard icon={Percent} label="Conversion" value={`${data.totals.conversionRatePayingVsAiUsers}%`} />
              <MetricCard icon={Wallet} label="Crédits IA dépensés" value={String(data.totals.aiCreditsSpent)} />
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#10192f] p-4 md:p-5">
              <h2 className="text-sm font-mono uppercase tracking-[0.2em] text-cyan-200 mb-3">Marge / jour (14 derniers jours)</h2>
              <div className="space-y-2">
                {lastMarginRows.length === 0 && <div className="text-sm text-slate-400">Aucune donnée journalière.</div>}
                {lastMarginRows.map((row) => (
                  <div key={row.date} className="grid grid-cols-[80px_1fr_120px] items-center gap-3">
                    <span className="text-xs font-mono text-slate-400">{shortDate(row.date)}</span>
                    <div className="h-2 rounded-full bg-black/40 overflow-hidden">
                      <div
                        className={cn("h-full", row.marginCents >= 0 ? "bg-emerald-400" : "bg-rose-400")}
                        style={{
                          width: `${Math.min(100, Math.max(4, Math.abs(row.marginCents) / Math.max(1, Math.abs(data.totals.marginCents || 1)) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className={cn("text-xs font-mono text-right", row.marginCents >= 0 ? "text-emerald-300" : "text-rose-300")}>
                      {euro(row.marginCents)}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <DataTable
                title="Top Packs (revenu)"
                headers={["Pack", "Achats", "Brut", "Net"]}
                rows={data.packBreakdown.slice(0, 10).map((row) => [
                  `${row.kind} / ${row.packId}`,
                  String(row.purchases),
                  euro(row.grossRevenueCents),
                  euro(row.netRevenueCents),
                ])}
              />
              <DataTable
                title="Top Actions IA"
                headers={["Action", "Count", "Credits", "Coût estimé"]}
                rows={data.actionBreakdown.slice(0, 10).map((row) => [
                  row.action,
                  String(row.count),
                  String(row.creditsSpent),
                  euro(row.estimatedCostCents),
                ])}
              />
            </section>

            <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <DataTable
                title="Transactions récentes"
                headers={["Date", "User", "Pack", "Net"]}
                rows={data.recentTransactions.map((row) => [
                  shortDateTime(row.createdAt),
                  row.user?.username || row.user?.email || "Guest",
                  `${row.kind}/${row.packId ?? "-"}`,
                  euro(row.netAmountCents),
                ])}
              />
              <DataTable
                title="Générations IA récentes"
                headers={["Date", "User", "Action", "Coût"]}
                rows={data.recentAiLogs.map((row) => [
                  shortDateTime(row.createdAt),
                  row.user?.username || row.user?.email || "-",
                  row.action,
                  euro(row.estimatedCostCents),
                ])}
              />
            </section>
          </>
        )}
      </section>
    </main>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <article className="rounded-xl border border-white/10 bg-[#10192f] p-4">
      <div className="flex items-center gap-2 text-cyan-300 text-[11px] font-mono uppercase tracking-[0.16em]">
        <Icon size={14} />
        {label}
      </div>
      <div className="mt-2 text-xl font-black">{value}</div>
    </article>
  );
}

function DataTable({
  title,
  headers,
  rows,
}: {
  title: string;
  headers: string[];
  rows: string[][];
}) {
  return (
    <article className="rounded-xl border border-white/10 bg-[#10192f] p-4">
      <h3 className="text-sm font-mono uppercase tracking-[0.16em] text-cyan-200 mb-3">{title}</h3>
      <div className="overflow-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 font-mono uppercase tracking-[0.12em] border-b border-white/10">
              {headers.map((header) => (
                <th key={header} className="text-left py-2 pr-3 font-normal whitespace-nowrap">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={headers.length} className="py-4 text-slate-500">
                  Aucune donnée.
                </td>
              </tr>
            )}
            {rows.map((row, idx) => (
              <tr key={`${title}-${idx}`} className="border-b border-white/5 last:border-b-0">
                {row.map((cell, cellIdx) => (
                  <td key={`${title}-${idx}-${cellIdx}`} className="py-2 pr-3 whitespace-nowrap text-slate-200">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
