"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Crown, Flame, Ghost, Shield, Sparkles, Swords, ChevronLeft } from "lucide-react";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";

type ChampionType = "GOD" | "DRAGON" | "MONSTRE" | "GUERRIER" | "CUTIE";
type ChampionCategory = "all" | ChampionType;

type Champion = {
  id: string;
  name: string;
  level: number;
  xp: number;
  xpToNextLevel: number;
  attack: number;
  maxLife: number;
  range: number;
  imageIdleUrl: string;
  imageAttackUrl: string;
  imageDefenseUrl: string;
  archetype: {
    type: ChampionType;
    rarity: "ULTRA_RARE" | "RARE" | "UNCOMMON" | "COMMON" | "VERY_COMMON";
  };
};

type PlayerProfile = {
  id: string;
  username: string;
  avatarUrl: string | null;
};

const rarityStyles: Record<Champion["archetype"]["rarity"], string> = {
  ULTRA_RARE: "border-amber-400/70 text-amber-300 bg-amber-500/20 shadow-[0_0_15px_rgba(251,191,36,0.2)]",
  RARE: "border-sky-400/70 text-sky-300 bg-sky-500/20",
  UNCOMMON: "border-emerald-400/70 text-emerald-300 bg-emerald-500/20",
  COMMON: "border-slate-400/60 text-slate-300 bg-slate-500/20",
  VERY_COMMON: "border-zinc-500/50 text-zinc-400 bg-zinc-500/20",
};

const typeGlowStyles: Record<ChampionType, string> = {
  GOD: "bg-amber-300/20",
  DRAGON: "bg-orange-500/20",
  MONSTRE: "bg-violet-500/20",
  GUERRIER: "bg-cyan-500/20",
  CUTIE: "bg-pink-400/20",
};

const CATEGORIES: Record<ChampionType, { icon: React.ComponentType<{ size?: number; className?: string }> }> = {
  GOD: { icon: Crown },
  DRAGON: { icon: Flame },
  MONSTRE: { icon: Ghost },
  GUERRIER: { icon: Swords },
  CUTIE: { icon: Shield },
};

function getXpPercent(champion: Champion): number {
  const target = Number(champion.xpToNextLevel);
  const current = Number(champion.xp);
  if (!Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, Math.min(100, (current / target) * 100));
}

export default function PlayerChampionsClient({ username }: { username: string }) {
  const { data: session } = useSession();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [champions, setChampions] = useState<Champion[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<ChampionCategory>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`/api/champions/by-username/${encodeURIComponent(username)}`, {
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || "Unable to load player bestiary.");
        if (!mounted) return;
        setProfile(data?.player ?? null);
        setChampions(Array.isArray(data?.champions) ? data.champions : []);
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "An error occurred.");
      } finally {
        if (!mounted) return;
        setLoading(false);
      }
    };
    if (username) void loadData();
    return () => { mounted = false; };
  }, [username]);

  const filteredChampions = selectedCategory === "all"
    ? champions
    : champions.filter((c) => c.archetype.type === selectedCategory);

  const isOwner = session?.user?.name?.toLowerCase() === profile?.username?.toLowerCase();

  return (
    <main className="min-h-screen p-4 md:p-8 pb-20 max-w-7xl mx-auto text-slate-100 bg-[#0f1422] selection:bg-cyan-500/30">
      
      {/* HEADER SECTION */}
      <header className="relative w-full mb-16 pt-12 md:pt-0">
        <div className="absolute -top-6 -left-4 z-40 transition-transform hover:scale-105 duration-500 hidden md:block">
            <Image
              alt="player-avatar"
              src={profile?.avatarUrl || "/avatar/ecrant-paint.png"}
              width={220}
              height={220}
              className="drop-shadow-[0_10px_30px_rgba(0,0,0,0.5)] rounded-full border-4 border-amber-200/20"
              priority
            />
        </div>

        <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-amber-400 via-amber-200 to-amber-50 w-full min-h-[180px] flex flex-col justify-center shadow-2xl border border-white/30">
          <div className="absolute -right-10 top-0 w-64 h-64 rounded-full bg-sky-400/30 blur-[80px]" />
          
          <div className="relative z-10 py-8 px-6 md:pl-[240px]">
            <h1 className="text-4xl md:text-6xl lg:text-7xl font-black italic tracking-tighter text-slate-900/80 uppercase mb-2">
              {profile?.username || "BESTIARY"}
            </h1>

            <div className="flex items-center gap-3 mb-6 text-[10px] font-bold tracking-[0.3em] text-slate-800/60 uppercase">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-600 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
              </span>
              <span>Public Archive // Rank: Explorer</span>
            </div>

            {/* CATEGORY FILTERS */}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setSelectedCategory("all")}
                className={cn(
                  "px-4 py-1.5 transition-all text-[11px] font-mono tracking-tighter rounded-md border",
                  selectedCategory === "all"
                    ? "bg-slate-900 text-amber-200 border-slate-900 shadow-lg"
                    : "bg-white/20 text-slate-800 border-transparent hover:bg-white/40"
                )}
              >
                ALL_UNITS
              </button>

              {(Object.keys(CATEGORIES) as ChampionType[]).map((name) => {
                const Icon = CATEGORIES[name].icon;
                return (
                  <button
                    key={name}
                    onClick={() => setSelectedCategory(name)}
                    className={cn(
                      "px-4 py-1.5 transition-all text-[11px] font-mono flex items-center gap-2 rounded-md border",
                      selectedCategory === name
                        ? "bg-slate-900 text-amber-200 border-slate-900 shadow-lg"
                        : "bg-white/20 text-slate-800 border-transparent hover:bg-white/40"
                    )}
                  >
                    <Icon size={14} />
                    {name}
                  </button>
                );
              })}

              {isOwner && (
                <Link
                  href="/champions"
                  className="px-4 py-1.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-500 transition-all font-mono text-[11px] flex items-center gap-2 ml-auto"
                >
                  <Sparkles size={14} />
                  ADMIN_PANEL
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ERROR STATE */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/50 p-6 rounded-lg text-red-400 text-center font-mono my-10 animate-pulse">
          &gt; [SYSTEM_ERROR]: {error}
        </div>
      )}

      {/* GRID SECTION */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {loading ? (
          Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-[3/4] rounded-xl border border-white/5 bg-white/5 animate-pulse" />
          ))
        ) : (
          filteredChampions.map((champion) => (
            <article
              key={champion.id}
              className={cn(
                "group relative overflow-hidden rounded-xl border transition-all duration-500 hover:-translate-y-2",
                "bg-slate-900/50 backdrop-blur-md border-white/10 hover:border-white/40",
                "shadow-[0_4px_20px_rgba(0,0,0,0.4)] hover:shadow-cyan-500/10"
              )}
            >
              {/* Background Glow */}
              <div className={cn("absolute -top-20 -left-20 w-40 h-40 blur-[60px] opacity-40 transition-opacity group-hover:opacity-70", typeGlowStyles[champion.archetype.type])} />

              {/* Champion Image */}
              <div className="relative aspect-[3/4] w-full overflow-hidden">
                <Image
                  src={champion.imageIdleUrl || "/vercel.svg"}
                  alt={champion.name}
                  fill
                  className="object-cover transition-transform duration-1000 group-hover:scale-110"
                />
                
                {/* Rarity Tag */}
                <div className={cn(
                  "absolute top-3 left-3 z-20 px-2 py-0.5 rounded text-[8px] font-black tracking-widest uppercase border backdrop-blur-md",
                  rarityStyles[champion.archetype.rarity]
                )}>
                  {champion.archetype.rarity.replace('_', ' ')}
                </div>

                <div className="absolute top-3 right-3 z-20 bg-black/80 backdrop-blur-sm border border-white/20 px-2 py-0.5 rounded text-[10px] font-mono text-amber-400">
                  Lvl.{champion.level}
                </div>

                {/* Info Overlay on Hover */}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-6">
                   <h3 className="text-2xl font-black italic text-white mb-1 tracking-tighter">
                    {champion.name}
                   </h3>
                   <p className="text-[10px] text-cyan-400 font-mono mb-4 uppercase tracking-widest">
                     {champion.archetype.type} Unit
                   </p>
                </div>
              </div>

              {/* Stats Bar */}
              <div className="p-4 bg-black/40 border-t border-white/5">
                <div className="flex justify-between items-center mb-3">
                  <span className="text-[9px] font-mono text-slate-400 uppercase tracking-tighter">Experience Points</span>
                  <span className="text-[9px] font-mono text-emerald-400">{Math.round(getXpPercent(champion))}%</span>
                </div>
                
                <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden mb-4">
                  <div 
                    className="h-full bg-gradient-to-r from-emerald-600 to-cyan-400 transition-all duration-1000 ease-out"
                    style={{ width: `${getXpPercent(champion)}%` }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <StatBox label="ATK" value={champion.attack} color="text-red-400" />
                  <StatBox label="HP" value={champion.maxLife} color="text-green-400" />
                  <StatBox label="RNG" value={champion.range} color="text-sky-400" />
                </div>
              </div>
            </article>
          ))
        )}
      </section>

      {/* EMPTY STATE */}
      {!loading && filteredChampions.length === 0 && (
        <div className="mt-20 flex flex-col items-center justify-center p-12 border-2 border-dashed border-white/5 rounded-3xl bg-white/[0.02]">
          <Ghost size={48} className="text-slate-700 mb-4" />
          <p className="text-slate-500 font-mono text-sm mb-6 uppercase tracking-[0.2em]">Void detected: No units found</p>
          <Link href="/players" className="group flex items-center gap-2 text-cyan-400 font-mono text-xs hover:text-cyan-300 transition-colors">
            <ChevronLeft size={14} className="group-hover:-translate-x-1 transition-transform" />
            RETURN_TO_DATABASE
          </Link>
        </div>
      )}
    </main>
  );
}

// Composant interne pour les stats
function StatBox({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-white/5 rounded p-1.5 flex flex-col items-center border border-white/5">
      <span className="text-[7px] text-slate-500 font-bold uppercase">{label}</span>
      <span className={cn("text-[11px] font-black font-mono", color)}>{value}</span>
    </div>
  );
}