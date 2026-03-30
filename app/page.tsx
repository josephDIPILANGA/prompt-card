"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  Gamepad2,
  Palette,
  RefreshCw,
  Rocket,
  Sparkles,
  Sun,
  Trophy,
  Smartphone,
  Apple,
  PlayCircle
} from "lucide-react";

// ... (Garder FeatureCard, FeatureCardProps, FloatingModule et FloatingModuleProps inchangés)

type FeatureCardProps = {
  icon: React.ReactNode;
  title: string;
  description: string;
  image: string;
};

function FeatureCard({ icon, title, description, image }: FeatureCardProps) {
  return (
    <motion.article
      whileHover={{ y: -6 }}
      className="group relative overflow-visible rounded-xl border border-white/10 bg-black/35 p-5 backdrop-blur-md"
    >
      <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-cyan-400/15 blur-2xl" />
      <div className="mb-4 flex items-center gap-2 text-cyan-300">
        {icon}
        <h3 className="text-xs font-black uppercase tracking-[0.25em]">{title}</h3>
      </div>
      <p className="text-sm text-slate-300 leading-relaxed">{description}</p>
      <div className="pointer-events-none absolute -bottom-8 -right-4">
        <div className="relative h-24 w-24 md:h-32 md:w-32">
          <Image
            src={image}
            alt={title}
            fill
            className="object-contain drop-shadow-[0_0_18px_rgba(56,189,248,0.45)] transition-transform duration-500 group-hover:scale-125"
          />
        </div>
      </div>
    </motion.article>
  );
}

type FloatingModuleProps = {
  label: string;
  className: string;
  delay?: number;
  icon: React.ReactNode;
};

function FloatingModule({ label, className, delay = 0, icon }: FloatingModuleProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5 }}
      className={`absolute ${className} rounded border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-[10px] uppercase tracking-[0.2em] text-cyan-100 font-mono flex items-center gap-2`}
    >
      {icon}
      <span>{label}</span>
    </motion.div>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#020203] text-white relative overflow-hidden">
      {/* BACKGROUND EFFECTS */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_18%,rgba(56,189,248,0.14),transparent_38%),radial-gradient(circle_at_84%_70%,rgba(37,99,235,0.12),transparent_36%)]" />
      <div className="absolute inset-0 opacity-20 [background:linear-gradient(to_right,rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.05)_1px,transparent_1px)] [background-size:34px_34px]" />

      {/* HERO SECTION */}
      <section className="relative z-10 pt-20 pb-20 px-6 max-w-7xl mx-auto text-center min-h-[80vh] flex flex-col justify-center">
        <motion.div
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 1, delay: 0.2 }}
          className="absolute left-[-16%] sm:left-[-10%] md:left-[-5%] lg:left-[0%] xl:left-[1%] top-1/2 -translate-y-1/2 w-[180px] sm:w-[230px] md:w-[290px] lg:w-[350px] xl:w-[420px] pointer-events-none"
        >
          <Image src="/heros/dragon-killer.png" alt="Art Left" width={420} height={420} className="object-contain opacity-60 sm:opacity-70 lg:opacity-85 transition-opacity duration-700 filter drop-shadow-[0_0_24px_rgba(90,163,203,0.45)]" priority />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 1, delay: 0.4 }}
          className="absolute right-[-18%] sm:right-[-11%] md:right-[-6%] lg:right-[-1%] xl:right-[-2%] top-1/2 -translate-y-1/2 w-[180px] sm:w-[230px] md:w-[290px] lg:w-[350px] xl:w-[420px] pointer-events-none"
        >
          <Image src="/heros/orc-savage.png" alt="Art Right" width={420} height={420} className="object-contain opacity-60 sm:opacity-70 lg:opacity-85 transition-opacity duration-700 filter drop-shadow-[0_0_24px_rgba(90,163,203,0.45)]" priority />
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }} className="relative z-20">
          <div className="mb-6 inline-flex items-center rounded border border-[#5AA3CB]/50 bg-[#5AA3CB]/20 px-4 py-1 text-[11px] uppercase tracking-[0.2em] text-[#5AA3CB] font-mono">
            Creative Protocol v1.0 Active
          </div>
          <h1 className="text-5xl md:text-8xl font-black italic tracking-tighter uppercase leading-none mb-6">
            EXPLORE<br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-blue-500 to-[#5AA3CB]">YOUR IMAGINATION</span>
          </h1>
          <p className="max-w-2xl mx-auto text-gray-400 text-lg md:text-xl mb-10 leading-relaxed">
            Discover, create and deploy AI champions in a competitive turn-based battle arena.
            Build your collection, join the lobby, and dominate the grid.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
            <Link href="/players">
              <button className="bg-[#5AA3CB] cursor-pointer hover:bg-[#4a8eb3] text-black font-black italic px-8 h-14 text-lg rounded-none [clip-path:polygon(0_0,100%_0,100%_70%,85%_100%,0_100%)] inline-flex items-center">
                PLAYERS <ArrowRight className="ml-2" size={18} />
              </button>
            </Link>
            <Link href="/arena/lobby">
              <button className="bg-[#5AA3CB] cursor-pointer hover:bg-[#4a8eb3] text-black font-black italic px-8 h-14 text-lg rounded-none [clip-path:polygon(0_0,100%_0,100%_70%,85%_100%,0_100%)] inline-flex items-center">
                PLAY <Gamepad2 className="ml-2" size={18} />
              </button>
            </Link>
          </div>
        </motion.div>
      </section>

      {/* AI OPPONENT SECTION */}
      <section className="py-24 px-6 relative overflow-hidden border-t border-[#5AA3CB]/10 bg-gradient-to-b from-[#04070c] to-black">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_30%,rgba(90,163,203,0.12),transparent_32%),radial-gradient(circle_at_80%_70%,rgba(56,189,248,0.08),transparent_30%)]" />
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-14 items-center relative z-10">
          <div className="space-y-7">
            <div className="inline-flex items-center gap-3 rounded-none border border-[#5AA3CB]/30 bg-[#5AA3CB]/10 px-4 py-1 text-[10px] uppercase tracking-[0.32em] text-[#5AA3CB] font-mono">
              <RefreshCw size={12} />
              AI Opponent Online
            </div>

            <h2 className="text-4xl md:text-6xl font-black italic uppercase leading-[0.92] tracking-tighter">
              FACE A <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-[#5AA3CB] to-blue-600">SMARTER RIVAL</span>
            </h2>

            <p className="max-w-xl text-gray-400 text-base md:text-lg leading-relaxed">
              Enter the arena against artificial intelligence. Players can now fight AI-controlled opponents that attack,
              defend, reposition, use special cards, and adapt to the board in real time.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div className="text-[10px] font-mono uppercase tracking-[0.24em] text-[#5AA3CB] mb-2">Reactive</div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  The AI targets visible threats and reacts to the board state instead of playing random turns.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div className="text-[10px] font-mono uppercase tracking-[0.24em] text-[#5AA3CB] mb-2">Strategic</div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  It can chain main actions with special cards to survive longer and push for the win.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div className="text-[10px] font-mono uppercase tracking-[0.24em] text-[#5AA3CB] mb-2">Personal</div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Some rooms can feature the room creator&apos;s own AI deck, making each encounter feel different.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5 pt-2">
              <Link href="/arena/lobby">
                <button className="bg-[#5AA3CB] cursor-pointer hover:bg-[#4a8eb3] text-black font-black italic px-8 h-14 text-lg rounded-none [clip-path:polygon(0_0,100%_0,100%_70%,85%_100%,0_100%)] inline-flex items-center">
                  CHALLENGE AI <ArrowRight className="ml-2" size={18} />
                </button>
              </Link>
              <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-gray-500">
                Join a room and see how long your champions can hold the grid.
              </div>
            </div>
          </div>

          <div className="relative min-h-[420px] flex items-center justify-center">
            <div className="absolute inset-8 rounded-[32px] border border-[#5AA3CB]/20 bg-[#07111a]/70 backdrop-blur-sm" />
            <div className="absolute inset-y-10 right-6 hidden md:block w-[180px] pointer-events-none opacity-70">
              <Image
                src="/heros/champions/god/god-pose.png"
                alt="AI Champion"
                fill
                className="object-contain drop-shadow-[0_0_26px_rgba(90,163,203,0.35)]"
              />
            </div>
            <div className="absolute top-12 left-8 rounded-full border border-[#5AA3CB]/20 bg-[#5AA3CB]/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.22em] text-[#5AA3CB]">
              AI Reads The Board
            </div>
            <div className="absolute bottom-14 right-8 rounded-full border border-[#5AA3CB]/20 bg-[#5AA3CB]/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.22em] text-[#5AA3CB]">
              Special Cards Enabled
            </div>

            <motion.div
              initial={{ opacity: 0, scale: 0.92, rotate: -5 }}
              whileInView={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={{ duration: 0.7 }}
              className="relative z-10 w-[280px] sm:w-[340px] aspect-[4/5]"
            >
              <div className="absolute -inset-6 bg-[#5AA3CB]/10 blur-3xl rounded-full" />
              <div className="relative h-full w-full overflow-hidden rounded-[28px] border border-[#5AA3CB]/35 bg-black/80 shadow-[0_0_40px_rgba(90,163,203,0.18)]">
                <div className="absolute inset-x-0 top-0 h-12 border-b border-white/10 bg-white/[0.03] flex items-center justify-between px-4">
                  <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#5AA3CB]">Arena Feed</span>
                  <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/55">Live Tactics</span>
                </div>

                <div className="absolute inset-x-0 top-12 bottom-0 p-4 flex flex-col justify-center gap-3">
                  <div className="ml-auto max-w-[82%] rounded-2xl rounded-br-sm border border-white/10 bg-white/[0.05] px-4 py-3">
                    <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/45 mb-1">You</div>
                    <div className="text-sm text-white">DRAGON strike</div>
                  </div>

                  <div className="max-w-[86%] rounded-2xl rounded-bl-sm border border-[#5AA3CB]/30 bg-[#5AA3CB]/10 px-4 py-3">
                    <div className="mb-1 flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.18em] text-[#5AA3CB]">
                      <Gamepad2 size={12} />
                      ChatGPT
                    </div>
                    <div className="text-sm text-white leading-relaxed">
                      Attacking the DRAGON reduces the highest visible threat and keeps control of the arena.
                    </div>
                  </div>

                  <div className="max-w-[86%] rounded-2xl rounded-bl-sm border border-[#5AA3CB]/20 bg-white/[0.03] px-4 py-3">
                    <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#5AA3CB] mb-1">Opponent</div>
                    <div className="text-sm text-white">GOD strike + Potion</div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* FEATURES SECTION */}
      <section className="py-24 bg-white/[0.06] border-y border-white/5 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-3 gap-12">
          <FeatureCard icon={<Sparkles className="text-cyan-400" size={20} />} title="DISCOVER" description="Explore champion concepts, rare cards and tactical visual combinations." image="/special-cards/phoenix.png" />
          <FeatureCard icon={<Rocket className="text-blue-400" size={20} />} title="PLAY" description="Join multiplayer rooms and fight in turn-based tactical battle royale matches." image="/special-cards/shield.png" />
          <FeatureCard icon={<Trophy className="text-amber-400" size={20} />} title="EVOLVE" description="Win rewards, level up your champions, and unlock visual upgrade potential." image="/reward/trophy-gold.png" />
        </div>
      </section>

      {/* MOBILE APP SECTION (NEW) */}
      <section className="py-24 px-6 relative overflow-hidden bg-black">
        <div className="max-w-7xl mx-auto flex flex-col items-center text-center relative z-10">
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            className="flex items-center gap-2 mb-4 text-[#5AA3CB] font-mono text-[10px] tracking-[0.4em] uppercase"
          >
            <Smartphone size={14} />
            <span>Deployment Phase: Incoming</span>
          </motion.div>
          
          <h2 className="text-4xl md:text-6xl font-black italic uppercase tracking-tighter mb-8 text-white">
            POCKET <span className="text-[#5AA3CB]">ARENA</span>
          </h2>
          
          <p className="max-w-xl text-gray-500 mb-12 text-sm md:text-base">
            Take your champions anywhere. The tactical grid is coming to your pocket with full cross-play support.
          </p>

          <div className="flex flex-wrap justify-center gap-4">
             {/* iOS Badge */}
             <div className="group relative transition-all duration-300 hover:scale-105">
                <div className="absolute -inset-1 bg-gradient-to-r from-[#5AA3CB]/50 to-blue-600/50 rounded-none opacity-20 group-hover:opacity-60 blur-sm transition duration-500" />
                <div className="relative flex items-center gap-3 bg-white/5 border border-white/10 px-6 py-3 [clip-path:polygon(0_0,100%_0,100%_70%,90%_100%,0_100%)]">
                  <Apple className="text-white" size={24} />
                  <div className="text-left">
                    <p className="text-[9px] text-gray-400 uppercase font-mono">Coming soon on</p>
                    <p className="text-sm font-black italic text-white uppercase tracking-wider">App Store</p>
                  </div>
                </div>
             </div>

             {/* Android Badge */}
             <div className="group relative transition-all duration-300 hover:scale-105">
                <div className="absolute -inset-1 bg-gradient-to-r from-emerald-500/30 to-[#5AA3CB]/30 rounded-none opacity-20 group-hover:opacity-60 blur-sm transition duration-500" />
                <div className="relative flex items-center gap-3 bg-white/5 border border-white/10 px-6 py-3 [clip-path:polygon(0_0,100%_0,100%_70%,90%_100%,0_100%)]">
                  <PlayCircle className="text-white" size={24} />
                  <div className="text-left">
                    <p className="text-[9px] text-gray-400 uppercase font-mono">Coming soon on</p>
                    <p className="text-sm font-black italic text-white uppercase tracking-wider">Google Play</p>
                  </div>
                </div>
             </div>
          </div>
        </div>

        {/* Decorative elements for mobile section */}
        <div className="absolute top-1/2 left-0 w-1/4 h-px bg-gradient-to-r from-transparent via-[#5AA3CB]/20 to-transparent" />
        <div className="absolute top-1/2 right-0 w-1/4 h-px bg-gradient-to-l from-transparent via-[#5AA3CB]/20 to-transparent" />
      </section>

      {/* LAB SECTION */}
      <section className="py-32 px-6 relative overflow-hidden border-t border-white/5 bg-gradient-to-b from-transparent to-[#5AA3CB]/5">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-[#5AA3CB]/10 blur-[120px] rounded-full pointer-events-none" />
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-center justify-between gap-12 relative z-10">
          <div className="flex-1 text-center lg:text-left">
            <div className="mb-4 inline-flex rounded-none border border-[#5AA3CB]/30 bg-white/5 px-4 py-1 text-[10px] uppercase tracking-[0.3em] text-[#5AA3CB] font-mono">
              Access Granted
            </div>
            <h2 className="text-4xl md:text-6xl font-black italic uppercase leading-[0.9] tracking-tighter">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-[#5AA3CB] to-blue-600">
                Ready to enter<br />the Lab?
              </span>
            </h2>
            <p className="text-gray-400 mb-10 max-w-xl mx-auto lg:mx-0 text-lg">
              No technical setup required. Build your champions and start battling instantly.
            </p>
            <Link href="/create-champions">
              <button className="bg-white cursor-pointer text-black hover:bg-[#5AA3CB] hover:text-white font-black italic px-10 h-16 text-lg transition-all duration-300 rounded-none [clip-path:polygon(0_0,100%_0,100%_70%,85%_100%,0_100%)]">
                START CREATING
              </button>
            </Link>
          </div>
          <motion.div initial={{ opacity: 0, scale: 0.8, rotate: 5 }} whileInView={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.8 }} className="flex-1 flex justify-center lg:justify-end relative">
            <div className="absolute inset-0 border border-[#5AA3CB]/20 translate-x-4 translate-y-4 rounded-xl -z-10" />
            <div className="relative group">
              <Image src="/heros/samurai-savage.png" alt="Reward Trophy" width={320} height={320} className="object-contain drop-shadow-[0_0_30px_rgba(90,163,203,0.4)] group-hover:scale-105 transition-transform duration-500" />
            </div>
          </motion.div>
        </div>
      </section>

      {/* PROMPT SYSTEM SECTION */}
      <section className="py-24 px-6 relative overflow-hidden border-t border-[#5AA3CB]/10 bg-white/[0.06]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16 items-center relative z-10">
          <div className="space-y-8 order-2 lg:order-1">
            <div className="inline-flex items-center gap-3 px-3 py-1 bg-[#5AA3CB]/10 border border-[#5AA3CB]/30">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#5AA3CB] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#5AA3CB]" />
              </span>
              <span className="text-[10px] font-mono font-bold text-[#5AA3CB] uppercase tracking-[0.3em]">
                Prompt System v2.0
              </span>
            </div>
            <h2 className="text-4xl md:text-6xl font-black italic uppercase leading-[0.9] tracking-tighter">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-[#5AA3CB] to-blue-600">
                DISCOVER THE NEW STANDARD
              </span>
            </h2>
            <p className="text-gray-400 text-lg leading-relaxed max-w-xl">
              Assemble prompt modules, control visual consistency, and generate tactical champions with stronger direction.
            </p>
            <div className="pt-2">
              <Link href="/create-champions">
                <button className="bg-white cursor-pointer text-black hover:bg-[#5AA3CB] hover:text-white font-black italic px-10 h-16 text-lg transition-all duration-300 rounded-none [clip-path:polygon(0_0,100%_0,100%_70%,85%_100%,0_100%)]">
                  Launch Creation Lab
                </button>
              </Link>
              <div className="mt-4 flex items-center gap-4 text-[10px] font-mono text-gray-500 uppercase tracking-widest">
                <span className="flex items-center gap-1"><Check size={12} className="text-[#5AA3CB]" /> Modular Workflow</span>
                <span className="flex items-center gap-1"><Check size={12} className="text-[#5AA3CB]" /> Battle Ready Output</span>
              </div>
            </div>
          </div>

          <div className="order-1 lg:order-2 relative h-[520px] flex items-center justify-center scale-95 lg:scale-100 overflow-visible">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(90,163,203,0.1)_0%,transparent_70%)]" />
            <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} className="relative z-10 w-80 h-[28rem] lg:w-[22rem] lg:h-[30rem] border border-[#5AA3CB]/40 bg-black p-2 shadow-2xl">
              <div className="relative w-full h-full overflow-hidden">
                <Image src="/heros/dragon-king.png" alt="Creation result" fill className="object-contain p-2 scale-125 opacity-90" />
                <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.1)_50%)] bg-[length:100%_4px]" />
              </div>
              <div className="absolute -top-2 -left-2 w-6 h-6 border-t-2 border-l-2 border-[#5AA3CB]" />
              <div className="absolute -bottom-2 -right-2 w-6 h-6 border-b-2 border-r-2 border-[#5AA3CB]" />
            </motion.div>
            <FloatingModule label="MODEL: GPT_IMAGE_1" className="-top-6 right-0" delay={0.4} icon={<RefreshCw size={12} />} />
            <FloatingModule label="STYLE: CINEMATIC" className="top-24 -left-16" delay={0.6} icon={<Palette size={12} />} />
            <FloatingModule label="LIGHT: VOLUMETRIC" className="bottom-32 -right-20" delay={0.8} icon={<Sun size={12} />} />
          </div>
        </div>
      </section>
    </div>
  );
}
