"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import LoginForm from "./component/LoginForm";

export default function LoginPage() {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0b1020] px-4 py-16 text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(14,165,233,0.16),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(251,113,133,0.14),transparent_42%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-25 [background:linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] [background-size:32px_32px]" />

      {/* Left Fighter */}
      <motion.div
        initial={{ x: -120, opacity: 0 }}
        animate={{ x: 0, opacity: 1, y: [0, -8, 0] }}
        transition={{ opacity: { duration: 0.6 }, x: { duration: 0.6 }, y: { duration: 3.2, repeat: Infinity, ease: "easeInOut" } }}
        className="pointer-events-none absolute left-0 top-1/2 z-10 hidden -translate-y-1/2 lg:block"
      >
        <div className="relative h-[360px] w-[260px]">
          <div className="absolute inset-0 rounded-full bg-cyan-400/30 blur-3xl" />
          <Image
            src="/special-cards/phoenix.png"
            alt="fighter-left"
            fill
            className="object-contain drop-shadow-[0_0_35px_rgba(56,189,248,0.5)]"
            priority
          />
        </div>
      </motion.div>

      {/* Right Fighter */}
      <motion.div
        initial={{ x: 120, opacity: 0 }}
        animate={{ x: 0, opacity: 1, y: [0, 10, 0] }}
        transition={{ opacity: { duration: 0.6 }, x: { duration: 0.6 }, y: { duration: 3.4, repeat: Infinity, ease: "easeInOut" } }}
        className="pointer-events-none absolute right-0 top-1/2 z-10 hidden -translate-y-1/2 lg:block"
      >
        <div className="relative h-[360px] w-[260px]">
          <div className="absolute inset-0 rounded-full bg-rose-400/30 blur-3xl" />
          <Image
            src="/special-cards/chaos.png"
            alt="fighter-right"
            fill
            className="object-contain drop-shadow-[0_0_35px_rgba(251,113,133,0.45)]"
            priority
          />
        </div>
      </motion.div>

      <div className="relative z-20 mx-auto w-full max-w-[1100px]">
        <div className="mx-auto w-full max-w-[520px] rounded-2xl border border-white/10 bg-slate-950/70 p-6 shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:p-8">
          <div className="mb-8 text-center">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[10px] font-mono uppercase tracking-[0.28em] text-cyan-300">
              Arena Access
            </div>
            <h1 className="text-4xl font-black italic tracking-tight text-white sm:text-5xl">
              SIGN_IN
            </h1>
            <p className="mt-2 text-[11px] font-mono uppercase tracking-[0.2em] text-slate-400">
              Reconnect your command center
            </p>
          </div>

          <LoginForm />

          <div className="mt-7 text-center text-[11px] font-mono uppercase tracking-[0.2em] text-slate-400">
            No account yet?{" "}
            <Link
              href="/signup"
              className="font-bold text-cyan-300 underline decoration-cyan-400/40 underline-offset-4 hover:text-cyan-200"
            >
              Create one
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

