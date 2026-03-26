"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useMemo, useState } from "react";
import {
  Menu,
  X,
  Home,
  Swords,
  Sparkles,
  Users,
  LogIn,
  UserPlus,
  LogOut,
  ShieldAlert,
  ChevronDown,
  User,
  ScrollText,
  CreditCard,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
};

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Accueil", icon: Home },
  { href: "/arena/lobby", label: "Jouer", icon: Swords },
  { href: "/create-champions", label: "Create", icon: Sparkles },
  { href: "/players", label: "Players", icon: Users },
];

const DEFAULT_AVATAR = "/avatar/ecrant-paint.png";

function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const list = (process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  return list.includes(normalized);
}

function NavLinks({ onClick, isAdmin = false }: { onClick?: () => void; isAdmin?: boolean }) {
  const pathname = usePathname();
  const navItems = isAdmin
    ? [...NAV_ITEMS, { href: "/admin/finance", label: "Admin", icon: ShieldAlert }]
    : NAV_ITEMS;

  return (
    <div className="flex flex-col lg:flex-row gap-2 lg:gap-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onClick}
            className={cn(
              "group inline-flex items-center gap-2 rounded-sm px-3 py-2 text-[11px] font-mono uppercase tracking-[0.12em] transition-all",
              isActive
                ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/40"
                : "text-slate-300 hover:text-cyan-200 hover:bg-white/5 border border-transparent"
            )}
          >
            <Icon size={14} className="transition-transform duration-300 group-hover:scale-110 group-hover:-translate-y-[1px]" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

export default function AppNav() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [open, setOpen] = useState(false);
  const [aiCredits, setAiCredits] = useState<number | null>(null);
  const [isLoadingCredits, setIsLoadingCredits] = useState(false);

  const hideNav = useMemo(() => pathname === "/arena", [pathname]);

  const isAdmin = isAdminEmail(session?.user?.email);
  const profileName = session?.user?.name || "COMMANDER";
  const profileImage = session?.user?.image || DEFAULT_AVATAR;
  const profileHref = session?.user?.name
    ? `/champions/${encodeURIComponent(session.user.name)}`
    : "/champions";

  useEffect(() => {
    if (status !== "authenticated") {
      setAiCredits(null);
      setIsLoadingCredits(false);
      return;
    }

    let mounted = true;
    const controller = new AbortController();

    const loadCredits = async () => {
      try {
        setIsLoadingCredits(true);
        const response = await fetch("/api/credits/me", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        if (!mounted) return;
        if (!response.ok) {
          setAiCredits(0);
          return;
        }
        setAiCredits(typeof data?.balance === "number" ? data.balance : 0);
      } catch {
        if (mounted) setAiCredits(0);
      } finally {
        if (mounted) setIsLoadingCredits(false);
      }
    };

    void loadCredits();

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [status]);

  if (hideNav) return null;

  return (
    <>
      <header className="fixed top-0 inset-x-0 z-[200] border-b border-white/10 bg-[#0f1422]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 md:px-4 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 min-w-0">
            <div className="relative w-8 h-8 rounded-sm overflow-hidden border border-cyan-300/30 bg-cyan-500/10">
              <Image src="/reward/white_diamond.png" alt="logo" fill className="object-contain p-1" />
            </div>
            <span className="text-[12px] md:text-[13px] font-black tracking-[0.15em] text-cyan-200 uppercase truncate">
              CARDS_ARENA
            </span>
          </Link>

          <div className="hidden lg:flex items-center gap-2">
            <NavLinks isAdmin={isAdmin} />
          </div>

          <div className="hidden md:flex items-center gap-2">
            {status === "authenticated" ? (
              <>
                <Link
                  href="/billing"
                  className="inline-flex items-center gap-1.5 rounded-sm border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-[0.12em] text-cyan-200 hover:bg-cyan-500/20 transition-all"
                >
                  <Zap size={13} />
                  <span>{isLoadingCredits ? "..." : aiCredits ?? 0}</span>
                </Link>

                <Popover>
                  <PopoverTrigger asChild>
                    <button className="flex items-center gap-2 rounded-sm border border-white/10 bg-white/5 px-2 py-1.5 hover:bg-white/10 transition-all">
                      <div className="relative w-7 h-7 rounded-full overflow-hidden border border-cyan-300/30">
                        <Image src={profileImage} alt={profileName} fill className="object-cover" />
                      </div>
                      <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-slate-200 max-w-[140px] truncate">
                        {profileName}
                      </span>
                      <ChevronDown size={14} className="text-slate-400" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-56 border-white/10 bg-[#0f1422]/95 p-2 backdrop-blur-xl">
                    <div className="px-2 py-1.5 text-[10px] font-mono uppercase tracking-[0.12em] text-slate-400">
                      Espace personnel
                    </div>
                    <div className="space-y-1">
                      <Link
                        href={profileHref}
                        className="flex items-center gap-2 rounded-sm px-2 py-2 text-[11px] font-mono uppercase tracking-[0.1em] text-slate-200 hover:bg-white/10 transition-all"
                      >
                        <User size={14} className="text-cyan-300" />
                        Profile
                      </Link>
                      <Link
                        href="/champions"
                        className="flex items-center gap-2 rounded-sm px-2 py-2 text-[11px] font-mono uppercase tracking-[0.1em] text-slate-200 hover:bg-white/10 transition-all"
                      >
                        <ScrollText size={14} className="text-cyan-300" />
                        Bestiaire
                      </Link>
                      <Link
                        href="/billing"
                        className="flex items-center justify-between rounded-sm px-2 py-2 text-[11px] font-mono uppercase tracking-[0.1em] text-slate-200 hover:bg-white/10 transition-all"
                      >
                        <span className="inline-flex items-center gap-2">
                          <CreditCard size={14} className="text-cyan-300" />
                          Billing
                        </span>
                        <span className="text-cyan-300">{isLoadingCredits ? "..." : aiCredits ?? 0}</span>
                      </Link>
                    </div>
                    <div className="mt-2 pt-2 border-t border-white/10">
                      <button
                        onClick={() => void signOut({ callbackUrl: "/" })}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-sm border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-rose-200 hover:bg-rose-500/20 transition-all"
                      >
                        <LogOut size={14} />
                        Déconnecter
                      </button>
                    </div>
                  </PopoverContent>
                </Popover>
              </>
            ) : (
              <>
                <Link
                  href="/signin"
                  className="group inline-flex items-center gap-2 rounded-sm border border-cyan-400/40 bg-cyan-500/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-cyan-200 hover:bg-cyan-500/20 transition-all"
                >
                  <LogIn size={14} className="transition-transform duration-300 group-hover:scale-110" />
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="group inline-flex items-center gap-2 rounded-sm border border-amber-300/40 bg-amber-400/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-amber-200 hover:bg-amber-400/20 transition-all"
                >
                  <UserPlus size={14} className="transition-transform duration-300 group-hover:scale-110" />
                  Sign up
                </Link>
              </>
            )}
          </div>

          <button
            onClick={() => setOpen((v) => !v)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-sm border border-white/10 bg-white/5 text-slate-200"
            aria-label="Toggle navigation"
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {open && (
          <div className="md:hidden border-t border-white/10 bg-[#0f1422]/95 px-3 py-3 space-y-3">
            <NavLinks onClick={() => setOpen(false)} isAdmin={isAdmin} />
            <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
              {status === "authenticated" ? (
                <>
                  <div className="flex items-center gap-2 rounded-sm border border-white/10 bg-white/5 px-2 py-2">
                    <div className="relative w-8 h-8 rounded-full overflow-hidden border border-cyan-300/30">
                      <Image src={profileImage} alt={profileName} fill className="object-cover" />
                    </div>
                    <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-slate-200 truncate">
                      {profileName}
                    </span>
                    <Link
                      href="/billing"
                      onClick={() => setOpen(false)}
                      className="ml-auto inline-flex items-center gap-1 rounded-sm border border-cyan-400/40 bg-cyan-500/10 px-2 py-1 text-[9px] font-mono uppercase tracking-[0.12em] text-cyan-200"
                    >
                      <Zap size={11} />
                      {isLoadingCredits ? "..." : aiCredits ?? 0}
                    </Link>
                  </div>

                  <Link
                    href={profileHref}
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-2 rounded-sm border border-white/10 bg-white/5 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-slate-200"
                  >
                    <User size={14} className="text-cyan-300" />
                    Profile
                  </Link>
                  <Link
                    href="/champions"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-2 rounded-sm border border-white/10 bg-white/5 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-slate-200"
                  >
                    <ScrollText size={14} className="text-cyan-300" />
                    Bestiaire
                  </Link>
                  <Link
                    href="/billing"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-2 rounded-sm border border-cyan-400/40 bg-cyan-500/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-cyan-200"
                  >
                    <CreditCard size={14} />
                    Billing
                  </Link>
                  <button
                    onClick={() => void signOut({ callbackUrl: "/" })}
                    className="inline-flex items-center justify-center gap-2 rounded-sm border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-rose-200"
                  >
                    <LogOut size={14} />
                    Déconnecter
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/signin"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center justify-center gap-2 rounded-sm border border-cyan-400/40 bg-cyan-500/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-cyan-200"
                  >
                    <LogIn size={14} />
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center justify-center gap-2 rounded-sm border border-amber-300/40 bg-amber-400/10 px-3 py-2 text-[10px] font-mono uppercase tracking-[0.12em] text-amber-200"
                  >
                    <UserPlus size={14} />
                    Sign up
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <div className="h-16" />
    </>
  );
}
