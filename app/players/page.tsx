"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Crown, Swords, Users, Shield, Target, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

// --- Types (Identiques) ---
type PlayerRow = {
  id: string;
  username: string;
  avatarUrl: string;
  championCount: number;
  level: number;
  wins: number;
};

export default function PlayersPage() {
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadPlayers = async () => {
      try {
        setLoading(true);
        const response = await fetch("/api/players", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || "Unable to load players.");
        if (mounted) setPlayers(Array.isArray(data?.players) ? data.players : []);
      } catch (err) {
        if (mounted) setError(err instanceof Error ? err.message : "Error");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    loadPlayers();
    return () => { mounted = false; };
  }, []);

  return (
    <main className="min-h-screen bg-[#020617] p-4 md:p-10 text-slate-100 selection:bg-cyan-500/30">
      {/* Background Decor */}
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_-20%,#1e293b,transparent)] pointer-events-none" />
      
      <div className="max-w-7xl mx-auto relative z-10">
        {/* --- Header Section --- */}
        <header className="relative mb-16 group">
          <div className="absolute -inset-1 bg-gradient-to-r from-cyan-500 to-blue-600 rounded-3xl blur opacity-20 group-hover:opacity-30 transition duration-1000"></div>
          
          <div className="relative overflow-hidden rounded-3xl bg-slate-900/50 border border-white/10 backdrop-blur-xl p-8 md:p-12 flex flex-col md:flex-row items-center gap-8">
            {/* Trophy Icon avec Animation */}
            <motion.div 
              initial={{ rotate: -10, scale: 0.9 }}
              animate={{ rotate: 0, scale: 1 }}
              className="relative w-32 h-32 md:w-44 md:h-44 flex-shrink-0"
            >
              <div className="absolute inset-0 bg-amber-400/20 blur-3xl rounded-full" />
              <Image src="/reward/trophy-gold.png" alt="Trophy" fill className="object-contain drop-shadow-[0_0_30px_rgba(251,191,36,0.4)]" priority />
            </motion.div>

            <div className="text-center md:text-left space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-xs font-bold uppercase tracking-widest">
                <Users size={14} /> Global Leaderboard
              </div>
              <h1 className="text-5xl md:text-7xl font-[1000] italic tracking-tighter uppercase leading-none">
                <span className="text-white">Hall of</span>
                <span className="block text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">Legends</span>
              </h1>
              <p className="text-slate-400 font-mono text-xs md:text-sm tracking-widest uppercase opacity-70">
                Explorez le bestiaire des meilleurs tacticiens
              </p>
            </div>
          </div>
        </header>

        {/* --- Grid Section --- */}
        {error && (
          <div className="mb-8 p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 font-mono text-sm text-center">
            [SYSTEM_ERROR]: {error}
          </div>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-8">
          <AnimatePresence>
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-64 rounded-3xl bg-slate-900/50 border border-white/5 animate-pulse flex items-center justify-center">
                   <Loader2 className="w-8 h-8 text-slate-700 animate-spin" />
                </div>
              ))
            ) : (
              players.map((player, index) => (
                <motion.div
                  key={player.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                >
                  <Link href={`/champions/${encodeURIComponent(player.username)}`} className="group block relative">
                    {/* Card Body */}
                    <article className="relative rounded-[2rem] bg-slate-900/40 border border-white/10 p-6 pt-12 transition-all duration-500 group-hover:border-cyan-500/50 group-hover:bg-slate-900/60 backdrop-blur-md">
                      
                      {/* Avatar avec bague de progression */}
                      <div className="absolute -top-10 left-1/2 -translate-x-1/2 group-hover:scale-110 transition-transform duration-500">
                        <div className="relative w-24 h-24 rounded-3xl rotate-12 overflow-hidden border-2 border-slate-800 shadow-2xl transition-all group-hover:rotate-0">
                          <div className="absolute inset-0 bg-gradient-to-tr from-cyan-500/20 to-transparent" />
                          <Image src={player.avatarUrl} alt={player.username} fill className="object-cover" />
                        </div>
                        {/* Level Badge */}
                        <div className="absolute -bottom-2 -right-2 bg-amber-500 text-slate-950 text-[10px] font-black px-2 py-1 rounded-lg shadow-xl border-2 border-slate-900">
                          LVL {player.level}
                        </div>
                      </div>

                      {/* Header Infos */}
                      <div className="text-center mt-6 mb-6">
                        <h2 className="text-2xl font-black text-white group-hover:text-cyan-400 transition-colors uppercase tracking-tight">
                          {player.username}
                        </h2>
                        <div className="flex justify-center gap-1 mt-2">
                          {Array.from({ length: 3 }).map((_, i) => (
                            <div key={i} className={cn("h-1 w-4 rounded-full", i === 0 ? "bg-cyan-500" : "bg-slate-700")} />
                          ))}
                        </div>
                      </div>

                      {/* Stats Grid */}
                      <div className="grid grid-cols-2 gap-3 mb-6">
                        <div className="bg-white/5 rounded-2xl p-3 border border-white/5 group-hover:border-cyan-500/10 transition-colors">
                          <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1 mb-1">
                            <Shield size={12} className="text-cyan-500" /> Champions
                          </div>
                          <div className="text-xl font-black text-white">{player.championCount}</div>
                        </div>
                        <div className="bg-white/5 rounded-2xl p-3 border border-white/5 group-hover:border-emerald-500/10 transition-colors">
                          <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1 mb-1">
                            <Target size={12} className="text-emerald-500" /> Victoires
                          </div>
                          <div className="text-xl font-black text-white">{player.wins}</div>
                        </div>
                      </div>

                      {/* Action Hint */}
                      <div className="relative flex items-center justify-center py-3 px-4 rounded-xl bg-slate-950/50 group-hover:bg-cyan-500 transition-all duration-300">
                        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-400 group-hover:text-slate-950 flex items-center gap-2">
                          <Swords size={14} />
                          Voir le Bestiaire
                        </span>
                        
                        {/* Effet de scanline au hover */}
                        <div className="absolute inset-0 overflow-hidden pointer-events-none rounded-xl">
                          <div className="w-full h-[1px] bg-white/20 absolute -top-full group-hover:animate-[scan_2s_linear_infinite]" />
                        </div>
                      </div>
                    </article>

                    {/* Glow effect au hover */}
                    <div className="absolute -inset-2 bg-cyan-500/0 group-hover:bg-cyan-500/5 rounded-[2.5rem] -z-10 transition-all duration-500 blur-xl" />
                  </Link>
                </motion.div>
              ))
            )}
          </AnimatePresence>
        </section>
      </div>

      <style jsx global>{`
        @keyframes scan {
          from { top: -100%; }
          to { top: 200%; }
        }
      `}</style>
    </main>
  );
}