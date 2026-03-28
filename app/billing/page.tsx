"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Coins, Gem, Loader2, Sparkles, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// --- Types (Identiques) ---
type BillingKind = "REWARD_PACK" | "AI_CREDIT_PACK";
type RewardAssetType = "GOLD" | "ESSENCE" | "DIAMOND";
type PackId = "STARTER" | "PRO" | "ELITE";

type RewardPack = { kind: "REWARD_PACK"; id: PackId; label: string; description: string; priceCents: number; currency: "eur"; assets: Record<RewardAssetType, number> };
type AiCreditPack = { kind: "AI_CREDIT_PACK"; id: PackId; label: string; description: string; priceCents: number; currency: "eur"; aiCredits: number };
type DisplayPack = RewardPack | AiCreditPack;

const ASSET_IMAGE_BY_TYPE: Record<RewardAssetType, string> = { GOLD: "/reward/gold.png", ESSENCE: "/reward/gold.png", DIAMOND: "/reward/gold.png" };
const PACK_ART_BY_ID: Record<PackId, string> = { STARTER: "/reward/bronze.png", PRO: "/reward/trophy-gold.png", ELITE: "/reward/white_diamond.png" };
const AI_CREDIT_ART_BY_ID: Record<PackId, string> = { STARTER: "/reward/bronze.png", PRO: "/reward/gold.png", ELITE: "/reward/trophy-gold.png" };

function formatPrice(priceCents: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: currency.toUpperCase() }).format(priceCents / 100);
}

// --- Sous-composant pour les Cartes ---
const PackCard = ({
  pack,
  onBuy,
  isBuying,
  icon: Icon,
}: {
  pack: DisplayPack;
  onBuy: (kind: BillingKind, packId: PackId) => void;
  isBuying: boolean;
  icon: LucideIcon;
}) => {
  const isPro = pack.id === "PRO";
  
  return (
    <motion.article
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -5 }}
      className={cn(
        "relative group flex flex-col p-6 rounded-3xl transition-all duration-300",
        "bg-slate-900/40 backdrop-blur-xl border",
        isPro ? "border-cyan-500/50 shadow-[0_0_40px_-10px_rgba(6,182,212,0.3)]" : "border-white/10 hover:border-white/20"
      )}
    >
      {isPro && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-cyan-500 rounded-full text-[10px] font-bold text-slate-950 uppercase tracking-tighter z-20">
          Populaire
        </div>
      )}

      <div className="relative h-32 w-full mb-6 flex items-center justify-center">
        <div className={cn(
          "absolute inset-0 blur-3xl opacity-20 transition-opacity group-hover:opacity-40",
          isPro ? "bg-cyan-500" : "bg-slate-400"
        )} />
        <Image 
          src={pack.kind === "REWARD_PACK" ? PACK_ART_BY_ID[pack.id as PackId] : AI_CREDIT_ART_BY_ID[pack.id as PackId]} 
          alt={pack.label} 
          width={120} height={120} 
          className="relative z-10 object-contain drop-shadow-2xl transition-transform duration-500 group-hover:scale-110"
        />
      </div>

      <div className="mb-4">
        <h3 className="text-xl font-bold text-white mb-1 flex items-center gap-2">
          {pack.label}
          {isPro && <Sparkles className="w-4 h-4 text-cyan-400" />}
        </h3>
        <p className="text-sm text-slate-400 leading-relaxed line-clamp-2">{pack.description}</p>
      </div>

      <div className="text-3xl font-black text-white mb-6">
        {formatPrice(pack.priceCents, pack.currency)}
      </div>

      <div className="flex-1 space-y-2 mb-8">
        {pack.aiCredits ? (
          <div className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/5">
             <div className="flex items-center gap-2 text-xs font-medium text-cyan-400 uppercase">
                <Zap size={14} fill="currentColor" />
                <span>Credits IA</span>
             </div>
             <span className="text-lg font-bold text-white">+{pack.aiCredits}</span>
          </div>
        ) : (
          Object.entries(pack.assets)
            .filter(([, val]) => Number(val) > 0)
            .map(([key, val]) => (
            <div key={key} className="flex items-center justify-between p-2 rounded-xl bg-white/5 border border-white/5">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <div className="w-6 h-6 relative">
                   <Image src={ASSET_IMAGE_BY_TYPE[key as RewardAssetType]} alt={key} fill className="object-contain" />
                </div>
                {key}
              </div>
              <span className="font-bold text-white">+{val as number}</span>
            </div>
          ))
        )}
      </div>

      <button
        onClick={() => onBuy(pack.kind, pack.id)}
        disabled={isBuying}
        className={cn(
          "w-full py-4 rounded-2xl font-bold text-sm uppercase tracking-widest transition-all flex items-center justify-center gap-3",
          isPro 
            ? "bg-cyan-500 text-slate-950 hover:bg-cyan-400 hover:shadow-[0_0_20px_rgba(6,182,212,0.4)]" 
            : "bg-white/10 text-white hover:bg-white/20"
        )}
      >
        {isBuying ? <Loader2 className="animate-spin" /> : <Icon size={18} />}
        {isBuying ? "Chargement..." : "Acheter Maintenant"}
      </button>
    </motion.article>
  );
};

export default function BillingPage() {
  const [rewardPacks, setRewardPacks] = useState<RewardPack[]>([]);
  const [aiCreditPacks, setAiCreditPacks] = useState<AiCreditPack[]>([]);
  const [activeTab, setActiveTab] = useState<BillingKind>("REWARD_PACK");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [buyingKey, setBuyingKey] = useState<string | null>(null);

  useEffect(() => {
    const loadPacks = async () => {
      try {
        const res = await fetch("/api/billing/checkout", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) {
          setError((data as { error?: string })?.error ?? "Impossible de charger les offres.");
          return;
        }
        setRewardPacks(data.rewardPacks || []);
        setAiCreditPacks(data.aiCreditPacks || []);
        setError(null);
      } catch (e) {
        console.error(e);
        setError("Impossible de charger les offres.");
      } finally {
        setLoading(false);
      }
    };
    loadPacks();
  }, []);

  const handleBuyPack = async (kind: BillingKind, packId: PackId) => {
    const key = `${kind}:${packId}`;
    try {
      setBuyingKey(key);
      setError(null);
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, packId }),
      });
      const data = (await res.json()) as { checkoutUrl?: string; error?: string };
      if (!res.ok || !data.checkoutUrl) {
        setError(data.error ?? "Impossible de lancer Stripe Checkout.");
        return;
      }
      window.location.href = data.checkoutUrl;
    } catch (e) {
      console.error(e);
      setError("Connexion Stripe indisponible.");
    } finally {
      setBuyingKey(null);
    }
  };

  return (
    <main className="min-h-screen bg-[#050810] text-slate-200 p-4 md:p-12 relative overflow-hidden">
      {/* Background Decor */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none" />

      <div className="max-w-6xl mx-auto relative z-10">
        
        {/* Header Hero */}
        <header className="text-center mb-16">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 mb-6"
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
            </span>
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-400">Système de recharge sécurisé</span>
          </motion.div>
          
          <h1 className="text-5xl md:text-7xl font-black tracking-tighter text-white mb-6">
            BOOST TA <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-indigo-400">PROGRESSION</span>
          </h1>
          
          {/* Custom Tabs Navigation */}
          <div className="inline-flex p-1.5 bg-slate-900/80 backdrop-blur-md border border-white/10 rounded-2xl">
            {(["REWARD_PACK", "AI_CREDIT_PACK"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={cn(
                  "px-8 py-3 rounded-xl text-sm font-bold transition-all duration-300",
                  activeTab === tab ? "bg-cyan-500 text-slate-950 shadow-lg" : "text-slate-400 hover:text-white"
                )}
              >
                {tab === "REWARD_PACK" ? "Récompenses" : "Crédits IA"}
              </button>
            ))}
          </div>
          
        </header>

        {/* Content Section */}
        {error && (
          <div className="mb-8 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-40 gap-4">
            <Loader2 className="w-10 h-10 animate-spin text-cyan-500" />
            <p className="text-slate-500 font-mono text-xs animate-pulse">Initialisation du shop...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <AnimatePresence mode="wait">
              {(activeTab === "REWARD_PACK" ? rewardPacks : aiCreditPacks).map((pack) => (
                <PackCard 
                  key={pack.id} 
                  pack={pack} 
                  isBuying={buyingKey === `${pack.kind}:${pack.id}`}
                  onBuy={handleBuyPack}
                  icon={activeTab === "REWARD_PACK" ? Gem : Coins}
                />
              ))}
            </AnimatePresence>
          </div>
        )}

        <footer className="mt-20 text-center border-t border-white/5 pt-10">
          <p className="text-slate-600 text-xs">Paiements sécurisés via Stripe. Besoin d&apos;aide ? Contactez le support.</p>
        </footer>
      </div>
    </main>
  );
}
