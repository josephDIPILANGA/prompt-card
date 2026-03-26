"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import RegisterForm from "./component/RegisterForm";

export default function SignUpPage() {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0b1020] px-4 py-16 text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(14,165,233,0.16),transparent_45%),radial-gradient(circle_at_78%_72%,rgba(250,204,21,0.15),transparent_44%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-25 [background:linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] [background-size:32px_32px]" />

      <motion.div
        initial={{ x: -120, opacity: 0 }}
        animate={{ x: 0, opacity: 1, y: [0, -8, 0] }}
        transition={{ opacity: { duration: 0.6 }, x: { duration: 0.6 }, y: { duration: 3.2, repeat: Infinity, ease: "easeInOut" } }}
        className="pointer-events-none absolute left-0 top-1/2 z-10 hidden -translate-y-1/2 lg:block"
      >
        <div className="relative h-[360px] w-[260px]">
          <div className="absolute inset-0 rounded-full bg-cyan-400/30 blur-3xl" />
          <Image
            src="/special-cards/shield.png"
            alt="guardian-left"
            fill
            className="object-contain drop-shadow-[0_0_35px_rgba(56,189,248,0.5)]"
            priority
          />
        </div>
      </motion.div>

      <motion.div
        initial={{ x: 120, opacity: 0 }}
        animate={{ x: 0, opacity: 1, y: [0, 10, 0] }}
        transition={{ opacity: { duration: 0.6 }, x: { duration: 0.6 }, y: { duration: 3.4, repeat: Infinity, ease: "easeInOut" } }}
        className="pointer-events-none absolute right-0 top-1/2 z-10 hidden -translate-y-1/2 lg:block"
      >
        <div className="relative h-[360px] w-[260px]">
          <div className="absolute inset-0 rounded-full bg-amber-400/30 blur-3xl" />
          <Image
            src="/special-cards/ChatGPT_Image_5_mars_2026_à_13_18_06-removebg-preview.png"
            alt="guardian-right"
            fill
            className="object-contain drop-shadow-[0_0_35px_rgba(251,191,36,0.45)]"
            priority
          />
        </div>
      </motion.div>

      <div className="relative z-20 mx-auto w-full max-w-[1100px]">
        <div className="mx-auto w-full max-w-[560px] rounded-2xl border border-white/10 bg-slate-950/70 p-6 shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:p-8">
          <div className="mb-8 text-center">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-[10px] font-mono uppercase tracking-[0.28em] text-amber-200">
              New Commander
            </div>
            <h1 className="text-4xl font-black italic tracking-tight text-white sm:text-5xl">
              SIGN_UP
            </h1>
            <p className="mt-2 text-[11px] font-mono uppercase tracking-[0.2em] text-slate-400">
              Build your squad and enter the arena
            </p>
          </div>

          <RegisterForm />

          <div className="mt-7 text-center text-[11px] font-mono uppercase tracking-[0.2em] text-slate-400">
            Already registered?{" "}
            <Link
              href="/signin"
              className="font-bold text-cyan-300 underline decoration-cyan-400/40 underline-offset-4 hover:text-cyan-200"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

