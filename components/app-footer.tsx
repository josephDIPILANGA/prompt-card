"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { ChevronUp } from "lucide-react";

export default function AppFooter() {
  const pathname = usePathname();
  const currentYear = new Date().getFullYear();

  const hideFooter = useMemo(() => pathname === "/arena", [pathname]);
  if (hideFooter) return null;

  return (
    <footer className="w-full mt-16 border-t border-cyan-300/20 bg-[#0f1422]/85 backdrop-blur-xl px-4 md:px-6 lg:px-8 py-10 md:py-12 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-px bg-gradient-to-r from-transparent via-cyan-300/50 to-transparent" />

      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10 relative z-10">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-1 h-4 bg-cyan-300" />
            <h3 className="text-cyan-200 text-lg md:text-xl font-black italic tracking-tight">ARENA_CARDVERSE</h3>
          </div>
          <div className="relative p-4 border border-white/10 bg-white/[0.03] rounded-sm">
            <p className="text-slate-300 text-[11px] leading-relaxed uppercase tracking-[0.1em] font-mono">
              Plateforme communautaire pour créer, collectionner et faire combattre des champions IA.
            </p>
            <div className="absolute top-0 right-0 w-2 h-2 border-t border-r border-cyan-300/40" />
          </div>
        </div>

        <div className="space-y-4">
          <h4 className="text-white/70 text-[10px] font-bold tracking-[0.35em] uppercase">Navigation</h4>
          <ul className="space-y-2.5 text-[11px] font-mono uppercase tracking-[0.08em]">
            <li>
              <button
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                className="text-slate-300 hover:text-cyan-200 inline-flex items-center gap-2 transition-all"
              >
                <ChevronUp size={14} />
                Retour sommet
              </button>
            </li>
            <li>
              <Link href="/" className="text-slate-300 hover:text-cyan-200 inline-flex items-center gap-2 transition-all">
                Accueil
              </Link>
            </li>
            <li>
              <Link href="/arena/lobby" className="text-slate-300 hover:text-cyan-200 inline-flex items-center gap-2 transition-all">
                Jouer
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-4">
          <h4 className="text-white/70 text-[10px] font-bold tracking-[0.35em] uppercase">Assistance</h4>
          <div className="p-4 border-l-2 border-cyan-300/40 bg-cyan-500/5 rounded-r-sm">
            <p className="text-slate-300 text-[11px] font-mono uppercase tracking-[0.08em]">
              Bug, suggestion ou partenariat
            </p>
            <p className="text-cyan-200 font-mono text-xs mt-2 font-bold select-all break-all">
              j.dipilanga@gmail.com
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-[10px] font-mono tracking-[0.14em] text-slate-400">
        <div className="flex items-center gap-3 text-center sm:text-left">
          <span className="uppercase">© {currentYear} Arena_Cardverse</span>
          <span className="hidden sm:inline text-white/20">|</span>
          <span className="hidden sm:inline">Version 1.0.0-Beta</span>
        </div>
        <div className="flex items-center gap-2 text-cyan-300/70">
          <span className="animate-pulse">●</span>
          <span className="italic">SYSTEM_ONLINE</span>
        </div>
      </div>
    </footer>
  );
}

