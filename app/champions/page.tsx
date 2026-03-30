"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { BadgeInfo, Crown, Cross, EyeOff, Flame, Ghost, Lock, Play, Shield, Sparkles, Swords, UserRound, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ComponentType } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Toaster, toast } from "sonner";

type ChampionType = "GOD" | "DRAGON" | "MONSTRE" | "GUERRIER" | "CUTIE";
type ChampionCategory = "all" | ChampionType;

type Champion = {
  id: string;
  name: string;
  category: string;
  level: number;
  appearanceTier?: number;
  resolvedUpgradeTier?: number;
  pendingUpgradeTier?: number | null;
  pendingUpgradeLevel?: number | null;
  isPlayable?: boolean;
  appearanceUpdatesUsed?: number;
  xp: number;
  xpToNextLevel: number;
  isRecovering?: boolean;
  recoveryPercent?: number;
  isReady?: boolean;
  recoveryEndsAt?: string | null;
  recoveryDurationSec?: number;
  attack: number;
  maxLife: number;
  range: number;
  imageIdleUrl: string;
  imageAttackUrl: string;
  imageDefenseUrl: string;
  createdAt: string;
  archetype: {
    type: ChampionType;
    rarity: "ULTRA_RARE" | "RARE" | "UNCOMMON" | "COMMON" | "VERY_COMMON";
  };
};

type ElectedEntry = {
  slot: number;
  champion: {
    id: string;
  };
};

type ProfileLevel = {
  level: number;
  wins: number;
  winsIntoCurrentLevel: number;
  winsNeededForNextLevel: number;
  nextLevel: number;
};

type ProfileData = {
  username: string;
  avatarUrl: string | null;
  avatarPrompt: string | null;
  wallet: {
    GOLD: number;
    ESSENCE: number;
    DIAMOND: number;
  };
  level: ProfileLevel;
};

type CreditsPayload = {
  balance: number;
};

const SLOT_LABELS: ChampionType[] = ["GOD", "DRAGON", "MONSTRE", "GUERRIER", "CUTIE"];

const rarityStyles: Record<Champion["archetype"]["rarity"], string> = {
  ULTRA_RARE: "border-amber-300/70 text-amber-300 bg-amber-500/10",
  RARE: "border-sky-300/70 text-sky-300 bg-sky-500/10",
  UNCOMMON: "border-emerald-300/70 text-emerald-300 bg-emerald-500/10",
  COMMON: "border-slate-300/60 text-slate-300 bg-slate-500/10",
  VERY_COMMON: "border-zinc-400/50 text-zinc-300 bg-zinc-500/10",
};

const CATEGORIES: Record<ChampionType, { icon: ComponentType<{ size?: number; className?: string }> }> = {
  GOD: { icon: Crown },
  DRAGON: { icon: Flame },
  MONSTRE: { icon: Ghost },
  GUERRIER: { icon: Swords },
  CUTIE: { icon: Shield },
};

const typeGlowStyles: Record<ChampionType, string> = {
  GOD: "bg-amber-300/30",
  DRAGON: "bg-orange-400/30",
  MONSTRE: "bg-violet-400/30",
  GUERRIER: "bg-cyan-400/30",
  CUTIE: "bg-pink-300/30",
};

function getXpPercent(champion: Pick<Champion, "xp" | "xpToNextLevel">): number {
  const target = Number(champion.xpToNextLevel);
  const current = Number(champion.xp);
  if (!Number.isFinite(target) || target <= 0) return 0;
  if (!Number.isFinite(current) || current <= 0) return 0;
  return Math.max(0, Math.min(100, (current / target) * 100));
}

function isChampionReady(champion: Champion, nowMs: number = Date.now()): boolean {
  if (champion.isReady === false) return false;
  if (champion.isRecovering) {
    if (champion.recoveryEndsAt) {
      return new Date(champion.recoveryEndsAt).getTime() <= nowMs;
    }
    return (champion.recoveryPercent ?? 0) >= 100;
  }
  if (champion.recoveryEndsAt) {
    return new Date(champion.recoveryEndsAt).getTime() <= nowMs;
  }
  return true;
}

function getLiveRecoveryPercent(champion: Champion, nowMs: number): number {
  if (isChampionReady(champion, nowMs)) return 100;
  const fallback = Math.max(0, Math.min(100, champion.recoveryPercent ?? 0));
  const durationSec = Math.max(0, Math.floor(Number(champion.recoveryDurationSec ?? 0)));
  if (!champion.recoveryEndsAt || durationSec <= 0) return fallback;

  const endsAtMs = new Date(champion.recoveryEndsAt).getTime();
  if (!Number.isFinite(endsAtMs)) return fallback;
  const durationMs = durationSec * 1000;
  const startedAtMs = endsAtMs - durationMs;
  const elapsed = Math.max(0, Math.min(durationMs, nowMs - startedAtMs));
  return Math.max(0, Math.min(100, (elapsed / durationMs) * 100));
}

function getRecoveryCountdown(champion: Champion, nowMs: number): string {
  if (isChampionReady(champion, nowMs)) return "Prêt";
  if (!champion.recoveryEndsAt) return "--:--";
  const endsAtMs = new Date(champion.recoveryEndsAt).getTime();
  if (!Number.isFinite(endsAtMs)) return "--:--";
  const remainingSec = Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
  const hours = Math.floor(remainingSec / 3600);
  const minutes = Math.floor((remainingSec % 3600) / 60);
  const seconds = remainingSec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function isChampionUpgradeLocked(champion: Champion): boolean {
  return champion.isPlayable === false || Boolean(champion.pendingUpgradeTier);
}

export default function ChampionsPage() {
  const router = useRouter();
  const { data: session, status, update } = useSession();
  const isOwner = status === "authenticated";
  const profileName = session?.user?.name?.trim() || "Visitor";
  const profileImage = session?.user?.image || "/avatar/ecrant-paint.png";
  const [champions, setChampions] = useState<Champion[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<ChampionCategory>("all");
  const [selectedSlots, setSelectedSlots] = useState<(string | null)[]>(
    Array.from({ length: SLOT_LABELS.length }, () => null)
  );
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [draggingChampionId, setDraggingChampionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveInfo, setSaveInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showElectedPanel, setShowElectedPanel] = useState(false);
  const [isElectedLoading, setIsElectedLoading] = useState(false);
  const [savedSlotsSnapshot, setSavedSlotsSnapshot] = useState<(string | null)[]>([]);
  const [hoveredChampionId, setHoveredChampionId] = useState<string | null>(null);
  const [grabbingChampionId, setGrabbingChampionId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showProfilePopup, setShowProfilePopup] = useState(false);
  const [profileData, setProfileData] = useState<ProfileData | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [aiCreditsBalance, setAiCreditsBalance] = useState<number | null>(null);
  const [profilePanel, setProfilePanel] = useState<"summary" | "prompt">("summary");
  const [avatarPromptInput, setAvatarPromptInput] = useState("");
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [avatarGenerating, setAvatarGenerating] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const hasLoadedDataRef = useRef(false);
  const hasLoadedElectedRef = useRef(false);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const springX = useSpring(mouseX, { stiffness: 80, damping: 18 });
  const springY = useSpring(mouseY, { stiffness: 80, damping: 18 });
  const rotateY = useTransform(springX, [-50, 50], [-10, 10]);
  const rotateX = useTransform(springY, [-50, 50], [8, -8]);

  const fetchData = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    try {
      if (!silent) setLoading(true);
      setError(null);
      if (isOwner) setIsElectedLoading(true);

      const championsEndpoint = isOwner ? "/api/champions/my" : "/api/champions/public";
      const championsResponse = await fetch(championsEndpoint, { cache: "no-store" });
      const championsData = await championsResponse.json();

      if (!championsResponse.ok) {
        throw new Error(championsData?.error || "Impossible de charger les champions.");
      }

      const loadedChampions = (Array.isArray(championsData?.champions) ? championsData.champions : []) as Champion[];
      const hydratedSlots = Array.from({ length: SLOT_LABELS.length }, () => null) as (string | null)[];

      if (isOwner) {
        const electedResponse = await fetch("/api/champions/elected", { cache: "no-store" });
        const electedData = await electedResponse.json();
        if (electedResponse.status === 401) {
          setSelectedSlots(Array.from({ length: SLOT_LABELS.length }, () => null));
          hasLoadedElectedRef.current = true;
        } else if (!electedResponse.ok) {
          throw new Error(electedData?.error || "Impossible de charger les élus.");
        } else {
          const electedEntries = Array.isArray(electedData?.elected) ? (electedData.elected as ElectedEntry[]) : [];
          const championMap = new Map(loadedChampions.map((champion) => [champion.id, champion]));
          for (const entry of electedEntries) {
            const slotIndex = Math.max(0, entry.slot - 1);
            if (slotIndex < hydratedSlots.length) {
              const electedChampion = championMap.get(entry.champion.id);
              hydratedSlots[slotIndex] =
                electedChampion &&
                isChampionReady(electedChampion, Date.now()) &&
                !isChampionUpgradeLocked(electedChampion) &&
                electedChampion.archetype.type === SLOT_LABELS[slotIndex]
                  ? entry.champion.id
                  : null;
            }
          }
          hasLoadedElectedRef.current = true;
        }
      }

      setChampions(loadedChampions);
      setSelectedSlots(hydratedSlots);
      setSavedSlotsSnapshot(hydratedSlots);
      hasLoadedDataRef.current = true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erreur inconnue.";
      // If data was already loaded once, do not break the page UI on transient
      // connectivity issues during background refreshes.
      if (silent && hasLoadedDataRef.current) {
        return;
      }
      setError(message);
    } finally {
      if (isOwner) setIsElectedLoading(false);
      if (!silent) setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    const onFocus = () => void fetchData({ silent: true });
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchData({ silent: true });
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchData]);

  useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const filteredChampions =
    selectedCategory === "all"
      ? champions
      : champions.filter((champion) => champion.archetype.type === selectedCategory);

  const championById = useMemo(
    () => new Map(champions.map((champion) => [champion.id, champion])),
    [champions]
  );

  const selectedChampionIds = useMemo(
    () =>
      selectedSlots.filter((id): id is string => {
        if (!id) return false;
        const champion = championById.get(id);
        return Boolean(champion && isChampionReady(champion, nowMs) && !isChampionUpgradeLocked(champion));
      }),
    [selectedSlots, championById, nowMs]
  );
  const injuredCount = useMemo(
    () => champions.filter((champion) => !isChampionReady(champion, nowMs)).length,
    [champions, nowMs]
  );

  useEffect(() => {
    setSelectedSlots((prev) => {
      const next = prev.map((championId, slotIndex) => {
        if (!championId) return null;
        const champion = championById.get(championId);
        if (!champion) return null;
        const slotType = SLOT_LABELS[slotIndex];
        return isChampionReady(champion, nowMs) && !isChampionUpgradeLocked(champion) && champion.archetype.type === slotType ? championId : null;
      });
      const changed = next.some((value, index) => value !== prev[index]);
      return changed ? next : prev;
    });
  }, [championById, nowMs]);

  function removeChampionFromSlot(slotIndex: number) {
    setSaveInfo(null);
    setSelectedSlots((prev) => {
      const next = [...prev];
      next[slotIndex] = null;
      return next;
    });
  }

  function handleChampionCardClick(champion: Champion) {
    if (!isOwner) return;
    if (!isChampionReady(champion, nowMs)) return;
    if (isChampionUpgradeLocked(champion)) {
      setSaveInfo("Upgrade Required");
      return;
    }

    if (!showElectedPanel) {
      setShowElectedPanel(true);
    }

    const slotIndex = SLOT_LABELS.findIndex((slotType) => slotType === champion.archetype.type);
    if (slotIndex < 0) return;

    setSaveInfo(null);
    setGrabbingChampionId(champion.id);
    setTimeout(() => {
      setGrabbingChampionId((prev) => (prev === champion.id ? null : prev));
    }, 520);
    setSelectedSlots((prev) => {
      const next = [...prev];
      const existingIndex = next.findIndex((id) => id === champion.id);
      if (existingIndex === slotIndex) {
        return prev;
      }
      if (existingIndex >= 0) {
        next[existingIndex] = null;
      }
      next[slotIndex] = champion.id;
      return next;
    });
  }

  function canChampionDropInSlot(championId: string, slotIndex: number): boolean {
    const champion = championById.get(championId);
    if (!champion || !isChampionReady(champion, nowMs) || isChampionUpgradeLocked(champion)) return false;
    return champion.archetype.type === SLOT_LABELS[slotIndex];
  }

  function handleCardDragStart(event: React.DragEvent<HTMLElement>, championId: string) {
    if (!isOwner) {
      event.preventDefault();
      return;
    }
    const champion = championById.get(championId);
    if (!champion || !isChampionReady(champion, nowMs) || isChampionUpgradeLocked(champion)) {
      event.preventDefault();
      if (champion && isChampionUpgradeLocked(champion)) {
        setSaveInfo("Upgrade Required");
      }
      return;
    }
    if (!showElectedPanel) {
      setShowElectedPanel(true);
    }
    setGrabbingChampionId(championId);
    setTimeout(() => {
      setGrabbingChampionId((prev) => (prev === championId ? null : prev));
    }, 520);
    setDraggingChampionId(championId);
    event.dataTransfer.setData("text/champion-id", championId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleCardDragEnd() {
    setDraggingChampionId(null);
    setDragOverSlot(null);
  }

  function handleDropOnSlot(event: React.DragEvent<HTMLDivElement>, slotIndex: number) {
    event.preventDefault();
    const championId = event.dataTransfer.getData("text/champion-id");
    const droppedChampion = championById.get(championId);
    setDragOverSlot(null);
    setDraggingChampionId(null);

    if (!championId || !championById.has(championId)) return;
    if (!droppedChampion || !isChampionReady(droppedChampion, nowMs)) return;
    if (droppedChampion.archetype.type !== SLOT_LABELS[slotIndex]) {
      setSaveInfo(`Ce slot accepte uniquement un champion ${SLOT_LABELS[slotIndex]}.`);
      return;
    }

    setSaveInfo(null);
    setSelectedSlots((prev) => {
      const next = [...prev];
      const fromIndex = next.findIndex((id) => id === championId);
      const existingInTarget = next[slotIndex];

      if (fromIndex === slotIndex) {
        return prev;
      }

      // Drop depuis la grille (non sélectionné): remplace directement le slot cible.
      if (fromIndex === -1) {
        next[slotIndex] = championId;
        return next;
      }

      // Déplacement depuis un autre slot: swap si la cible est occupée, sinon simple move.
      if (existingInTarget) {
        next[fromIndex] = existingInTarget;
      } else {
        next[fromIndex] = null;
      }
      next[slotIndex] = championId;
      return next;
    });
  }

  async function saveElectedChampions() {
    if (!isOwner) {
      setSaveInfo("Connexion requise pour choisir les champions élus.");
      return;
    }
    try {
      setSaving(true);
      setSaveInfo(null);

      const response = await fetch("/api/champions/elected", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          championIds: selectedChampionIds,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Impossible de sauvegarder les élus.");
      }

      setSaveInfo("Composition sauvegardée.");
      setSavedSlotsSnapshot([...selectedSlots]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erreur de sauvegarde.";
      setSaveInfo(message);
    } finally {
      setSaving(false);
    }
  }

  const loadProfileData = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    if (!isOwner) return;
    try {
      setProfileLoading(true);
      const response = await fetch("/api/profile/me", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Failed to load profile.");
      }
      const profile = data?.profile as ProfileData;
      setProfileData(profile);
      setAvatarPromptInput(profile?.avatarPrompt || "");

      const creditsResponse = await fetch("/api/credits/me", { cache: "no-store" });
      const creditsData = (await creditsResponse.json()) as CreditsPayload & { error?: string };
      if (creditsResponse.ok && typeof creditsData.balance === "number") {
        setAiCreditsBalance(creditsData.balance);
      } else {
        setAiCreditsBalance(null);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load profile.";
      if (!silent) {
        toast.error(message);
      }
      setAiCreditsBalance(null);
    } finally {
      setProfileLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    if (!isOwner) return;
    void loadProfileData({ silent: true });
  }, [isOwner, loadProfileData]);

  const hasFiveSelected = selectedChampionIds.length === 5;
  const selectedSlotsKey = selectedSlots.map((id) => id ?? "__empty__").join("|");
  const savedSlotsKey = savedSlotsSnapshot.map((id) => id ?? "__empty__").join("|");
  const isSelectionSaved = hasFiveSelected && selectedSlotsKey === savedSlotsKey;

  async function handleGenerateAvatarPreview() {
    if (!isOwner) {
      toast.info("Please sign in first.");
      return;
    }
    if (avatarPromptInput.trim().length < 5) {
      toast.info("Prompt too short", {
        description: "Write at least 5 characters.",
      });
      return;
    }

    try {
      setAvatarGenerating(true);
      const response = await fetch("/api/profile/avatar/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: avatarPromptInput.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Avatar generation failed.");
      }
      setAvatarPreviewUrl(data?.preview?.url ?? null);
      toast.success("Preview generated");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Avatar generation failed.";
      toast.error(message);
    } finally {
      setAvatarGenerating(false);
    }
  }

  async function handleConfirmAvatar() {
    if (!avatarPreviewUrl) {
      toast.info("Generate a preview first.");
      return;
    }
    try {
      setAvatarSaving(true);
      const response = await fetch("/api/profile/avatar/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: avatarPreviewUrl,
          prompt: avatarPromptInput.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Save failed.");
      }

      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              avatarUrl: data?.profile?.avatarUrl ?? avatarPreviewUrl,
              avatarPrompt: data?.profile?.avatarPrompt ?? avatarPromptInput.trim(),
            }
          : prev
      );
      await update?.({
        image: data?.profile?.avatarUrl ?? avatarPreviewUrl,
        name: data?.profile?.username ?? profileName,
      });
      toast.success("Profile image saved successfully.");
      setProfilePanel("summary");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Save failed.";
      toast.error(message);
    } finally {
      setAvatarSaving(false);
    }
  }

  useEffect(() => {
    if (!showProfilePopup) return;
    void loadProfileData();
  }, [showProfilePopup, loadProfileData]);

  return (
    <main className="min-h-screen p-6 pb-72 max-w-7xl mx-auto text-slate-100 bg-[#0f1422]">
    
      <header
        className="relative w-full mb-12"
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = event.clientX - rect.left - rect.width / 2;
          const y = event.clientY - rect.top - rect.height / 2;
          mouseX.set(x / 6);
          mouseY.set(y / 6);
        }}
        onMouseLeave={() => {
          mouseX.set(0);
          mouseY.set(0);
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (!isOwner) {
              toast.info("Sign in to manage your profile.");
              return;
            }
            setShowProfilePopup(true);
          }}
          className="group absolute -top-10 -left-8 z-40 drop-shadow-2xl cursor-pointer"
          aria-label="Open profile"
        >
          <Image
            alt="profile"
            src={profileData?.avatarUrl || profileImage}
            width={250}
            height={250}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
            priority
          />
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-black/80 px-2 py-1 text-[9px] font-mono uppercase tracking-[0.2em] text-cyan-200 opacity-0 transition-opacity group-hover:opacity-100">
            Profile
          </span>
        </button>

        <div className="relative overflow-hidden rounded-sm bg-gradient-to-r from-amber-300 to-amber-100 w-full h-auto min-h-[176px] flex flex-col justify-center border-white/20 shadow-lg">
          <motion.div
            style={{ rotateX, rotateY, perspective: 1000 }}
            className="absolute -right-20 md:-right-24 top-1/2 -translate-y-1/2 w-56 h-56 md:w-72 md:h-72 flex items-center justify-center z-0 opacity-60"
          >
            <Image
              className="object-contain relative z-10 drop-shadow-[0_0_20px_rgba(34,211,238,0.3)]"
              src="/special-cards/ChatGPT_Image_5_mars_2026_à_13_18_06-removebg-preview.png"
              alt="Agent Profile"
              width={500}
              height={500}
              priority
            />
          </motion.div>

          <div className="relative z-10 py-8">
            <div className="flex justify-center md:justify-start md:pl-[210px] mb-3">
              <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-black italic tracking-tighter text-[#5AA3CB] drop-shadow-sm">
                MY_BESTIARY
              </h1>
            </div>

            <div className="flex mb-6 md:pl-[210px] items-center gap-4 mt-2 text-[10px] tracking-[0.4em] text-cyan-500/60 uppercase">
              <span className="animate-ping inline-flex h-2 w-2 rounded-full bg-cyan-400 opacity-75" />
              <span>{profileName}</span>
            </div>

            <div className="flex flex-wrap justify-center md:justify-start gap-3 px-4 md:pl-[210px]">
              {isOwner && (
                <button
                  onClick={() => setShowElectedPanel((prev) => !prev)}
                  className={cn(
                    "px-4 py-2 transition-all cursor-pointer rounded-sm duration-300 font-mono tracking-widest border-none flex items-center gap-2",
                    showElectedPanel
                      ? "bg-emerald-500/90 text-white"
                      : "bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/40"
                  )}
                >
                  <Swords size={16} />
                  CHOOSE CHAMPION
                  <span className={cn("inline-flex items-center gap-1 text-[10px]", injuredCount > 0 && "animate-pulse")}>
                    <Cross size={12} />
                    {injuredCount} INJURED
                  </span>
                </button>
              )}

              <button
                onClick={() => setSelectedCategory("all")}
                className={cn(
                  "px-4 py-2 transition-all cursor-pointer duration-300 font-mono tracking-widest border-none rounded-sm",
                  selectedCategory === "all"
                    ? "bg-[#3182ce] text-white shadow-lg"
                    : "bg-[#5AA3CB]/80 text-white hover:bg-[#5AA3CB]"
                )}
              >
                [ ALL ]
              </button>

              {(Object.keys(CATEGORIES) as ChampionType[]).map((name) => {
                const Icon = CATEGORIES[name].icon;
                return (
                  <button
                    key={name}
                    onClick={() => setSelectedCategory(name)}
                    className={cn(
                      "px-4 py-2 transition-all cursor-pointer rounded-sm duration-300 font-mono tracking-widest border-none flex items-center gap-2",
                      selectedCategory === name
                        ? "bg-[#3182ce] text-white"
                        : "bg-[#5AA3CB]/80 text-white hover:bg-[#5AA3CB]"
                    )}
                  >
                    <Icon size={16} />
                    {name.toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {isOwner && showElectedPanel && (
      <section className="fixed left-0 right-0 bottom-0 z-50 px-4 pb-4 pointer-events-none">
        <div className="max-w-7xl mx-auto rounded-sm border border-white/10 bg-black/80 backdrop-blur-md p-4 pointer-events-auto shadow-[0_-15px_35px_rgba(0,0,0,0.45)]">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="font-mono text-sm tracking-[0.25em] uppercase text-cyan-300">Champions Élues</h2>
                <div className="mb-2 text-[10px] font-mono uppercase tracking-[0.15em] text-slate-300">
                Glisser-déposer une carte. Si occupé, remplacement automatique.
                </div>
            <div className="text-xs font-mono text-slate-300">
              {selectedChampionIds.length}/5 sélectionnés
            </div>
          </div>


          <div className="flex md:grid md:grid-cols-5 gap-2 md:gap-3">
            {SLOT_LABELS.map((slotType, index) => {
              const championId = selectedSlots[index];
              const champion = championId ? championById.get(championId) : null;
              const draggedChampion = draggingChampionId ? championById.get(draggingChampionId) : null;
              const canDropHere = draggedChampion ? draggedChampion.archetype.type === slotType : false;
              const isDropActive = dragOverSlot === index && canDropHere;
              const hasDragButBlocked = Boolean(draggingChampionId) && !canDropHere;

              return (
                <div
                  key={`${slotType}-${index}`}
                  onDragOver={(event) => {
                    const draggedId = draggingChampionId || event.dataTransfer.getData("text/champion-id");
                    if (draggedId && canChampionDropInSlot(draggedId, index)) {
                      event.preventDefault();
                      setDragOverSlot(index);
                      return;
                    }
                    setDragOverSlot((prev) => (prev === index ? null : prev));
                  }}
                  onDragLeave={() => setDragOverSlot((prev) => (prev === index ? null : prev))}
                  onDrop={(event) => handleDropOnSlot(event, index)}
                  className={cn(
                    "relative flex-1 min-w-0 h-24 sm:h-28 md:h-36 rounded-sm border bg-slate-950/60 overflow-hidden transition-all",
                    isDropActive && "border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.35)]",
                    !isDropActive && !hasDragButBlocked && "border-white/10",
                    hasDragButBlocked && "border-white/5 opacity-55",
                    Boolean(draggingChampionId) && canDropHere && !isDropActive && "border-cyan-400/50"
                  )}
                >
                  {isElectedLoading && !hasLoadedElectedRef.current ? (
                    <div className="h-full w-full p-2 flex flex-col justify-end">
                      <div className="h-full w-full rounded-sm border border-white/10 bg-slate-900/60 animate-pulse" />
                      <div className="mt-2 h-2 w-2/3 rounded bg-slate-700/70 animate-pulse" />
                      <div className="mt-1 h-2 w-1/2 rounded bg-slate-700/50 animate-pulse" />
                    </div>
                  ) : champion ? (
                    <>
                      <div
                        draggable
                        onDragStart={(event) => handleCardDragStart(event, champion.id)}
                        onDragEnd={handleCardDragEnd}
                        className="absolute inset-0 cursor-grab active:cursor-grabbing"
                      >
                        <Image
                          src={isChampionReady(champion, nowMs) ? champion.imageIdleUrl : champion.imageDefenseUrl}
                          alt={champion.name}
                          fill
                          className="object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                        <div className="absolute bottom-2 left-2 right-2">
                          <p className="text-[10px] font-bold uppercase text-white truncate">{champion.name}</p>
                          <p className="text-[9px] font-mono text-cyan-300">{champion.archetype.type}</p>
                          <div className="mt-1 h-1 w-full rounded-full bg-black/50 border border-white/15 overflow-hidden">
                            <div
                              className={isChampionReady(champion, nowMs) ? "h-full bg-green-500" : "h-full bg-amber-500"}
                              style={{
                                width: `${isChampionReady(champion, nowMs) ? getXpPercent(champion) : getLiveRecoveryPercent(champion, nowMs)}%`,
                              }}
                            />
                          </div>
                          {!isChampionReady(champion, nowMs) && (
                            <p className="mt-1 text-[8px] font-mono text-amber-300 uppercase">
                              Regen {getRecoveryCountdown(champion, nowMs)}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => removeChampionFromSlot(index)}
                        className="absolute top-1 right-1 z-20 bg-black/65 border border-white/20 rounded px-1 text-[10px] text-white hover:bg-red-500/70"
                      >
                        X
                      </button>
                    </>
                  ) : (
                    <div className="h-full w-full flex flex-col items-center justify-center text-slate-400">
                      <span className="text-[10px] font-mono uppercase tracking-[0.15em]">Slot {index + 1}</span>
                      <span className="text-[9px] mt-1">{slotType}</span>
                      <span className={cn("text-[8px] mt-3 uppercase", canDropHere ? "text-cyan-300" : "text-slate-500")}>
                        {canDropHere ? "Déposer ici" : "Vide"}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={saveElectedChampions}
              disabled={saving || !hasFiveSelected}
              className="px-4 py-2 rounded-sm bg-[#3182ce] hover:bg-[#2b6cb0] text-white font-mono text-xs tracking-[0.15em] uppercase disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? "Sauvegarde..." : "Sauvegarder les élus"}
            </button>
            <button
              onClick={() => router.push("/arena/lobby")}
              disabled={!isSelectionSaved}
              className={cn(
                "px-4 py-2 rounded-sm font-mono text-xs tracking-[0.15em] uppercase inline-flex items-center gap-2 transition-all",
                isSelectionSaved
                  ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                  : "bg-slate-700/50 text-slate-300 cursor-not-allowed"
              )}
            >
              <Play size={14} />
              Play
            </button>
            <button
              onClick={() => setShowElectedPanel(false)}
              className="px-4 py-2 rounded-sm font-mono text-xs tracking-[0.15em] uppercase inline-flex items-center gap-2 transition-all border border-white/20 bg-white/5 text-slate-200 hover:bg-white/10"
            >
              <EyeOff size={14} />
              Quitter la liste
            </button>

            {saveInfo && <span className="text-xs font-mono text-slate-300">{saveInfo}</span>}
            {!hasFiveSelected && (
              <span className="text-xs font-mono text-amber-300">
                Sélectionne 5 champions pour pouvoir sauvegarder.
              </span>
            )}
            {hasFiveSelected && !isSelectionSaved && !saving && (
              <span className="text-xs font-mono text-cyan-300">
                Sauvegarde requise avant de jouer.
              </span>
            )}
          </div>
        </div>
      </section>
      )}

      <section className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-6 w-full">
        {!error &&
          filteredChampions.map((champion) => {
            const isSelected = selectedSlots.includes(champion.id);
            const selectedIndex = selectedSlots.findIndex((id) => id === champion.id);
            const isRecovering = !isChampionReady(champion, nowMs);
            const isUpgradeLocked = isChampionUpgradeLocked(champion);
            const liveRecoveryPercent = getLiveRecoveryPercent(champion, nowMs);
            const recoveryCountdown = getRecoveryCountdown(champion, nowMs);
            const availableUpgrades = Math.max(0, champion.level - (champion.appearanceUpdatesUsed ?? 0));

            return (
              <article
                key={champion.id}
                draggable={!isRecovering && !isUpgradeLocked && isOwner}
                onDragStart={(event) => handleCardDragStart(event, champion.id)}
                onDragEnd={handleCardDragEnd}
                onMouseEnter={() => {
                  setHoveredChampionId(champion.id);
                }}
                onMouseLeave={() => setHoveredChampionId((prev) => (prev === champion.id ? null : prev))}
                onClick={() => handleChampionCardClick(champion)}
                className={cn(
                  "group relative overflow-hidden rounded-sm border bg-black/40 backdrop-blur-sm transition-all duration-300",
                  "border-white/10 hover:border-[#5AA3CB] hover:shadow-[0_0_20px_rgba(90,163,203,0.3)] hover:-translate-y-1",
                  isSelected && "border-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.45)]",
                  isRecovering || isUpgradeLocked
                    ? "cursor-not-allowed opacity-70 border-amber-400/40"
                    : isOwner
                      ? "cursor-grab active:cursor-grabbing"
                      : "cursor-default"
                )}
                style={{ aspectRatio: "3/4" }}
              >
                <div
                  className={cn(
                    "absolute inset-0 blur-[50px] rounded-full animate-pulse z-0",
                    typeGlowStyles[champion.archetype.type]
                  )}
                />
                <div className="absolute inset-0 w-full h-full">
                  <Image
                  src={((isRecovering || isUpgradeLocked) ? champion.imageDefenseUrl : champion.imageIdleUrl) || "/vercel.svg"}
                  alt={champion.name}
                  fill
                  className="object-cover transition-transform duration-700 group-hover:scale-110"
                />
              </div>

              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-80" />
                {isUpgradeLocked && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/30">
                    <div className="relative h-36 w-36 sm:h-44 sm:w-44">
                      <Image
                        src="/coffre/coffre.png"
                        alt="Upgrade chest"
                        fill
                        className="object-contain drop-shadow-[0_0_22px_rgba(90,163,203,0.3)]"
                      />
                    </div>
                  </div>
                )}
                {isUpgradeLocked && isOwner && (
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      router.push(`/update-champion?championId=${champion.id}`);
                    }}
                    className="absolute top-3 left-1/2 z-20 -translate-x-1/2 inline-flex items-center gap-1.5 rounded border border-rose-300/60 bg-rose-500/20 px-2 py-1 text-[10px] font-mono uppercase tracking-[0.08em] text-rose-100 transition-colors hover:bg-rose-500/30"
                    title="Upgrade Required"
                  >
                    <Lock size={10} />
                    Upgrade Required
                  </button>
                )}
                {isUpgradeLocked && !isOwner && (
                  <span className="absolute top-3 left-1/2 z-20 -translate-x-1/2 inline-flex items-center gap-1.5 rounded border border-rose-300/60 bg-rose-500/20 px-2 py-1 text-[10px] font-mono uppercase tracking-[0.08em] text-rose-100">
                    <Lock size={10} />
                    Upgrade Required
                  </span>
                )}
                {isRecovering && (
                    <span className="absolute top-14 left-1/2 z-20 -translate-x-1/2 px-2 py-1 rounded border border-amber-300/60 bg-amber-500/20 text-amber-100 text-[10px] font-mono uppercase tracking-[0.08em]">
                      En regeneration
                    </span>
                )}

                <div className="absolute top-3 left-3 z-10 flex pl-2">
                  {[champion.imageAttackUrl, champion.imageDefenseUrl].map((src, index) => (
                    <div
                      key={`${champion.id}-${index}`}
                      className="w-6 h-6 rounded-full border border-white/20 overflow-hidden -ml-2 shadow-lg bg-black/30"
                    >
                      <Image src={src} width={24} height={24} alt="state" className="w-full h-full object-cover" />
                    </div>
                  ))}
                </div>

                <div className="absolute top-3 right-3 z-10 bg-black/60 backdrop-blur px-2 py-0.5 rounded text-[9px] font-mono text-gray-300 border border-white/10">
                  LVL {champion.level}
                </div>

                {isOwner && !isUpgradeLocked && (
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      router.push(`/update-champion?championId=${champion.id}`);
                    }}
                    disabled={isRecovering || (!isUpgradeLocked && availableUpgrades <= 0)}
                    className={cn(
                      "absolute top-11 right-3 z-20 rounded border px-2 py-1 text-[9px] font-mono uppercase tracking-[0.08em] transition-colors",
                      "border-cyan-300/60 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/30",
                      (isRecovering || (!isUpgradeLocked && availableUpgrades <= 0)) && "cursor-not-allowed opacity-45 hover:bg-cyan-500/15"
                    )}
                    title={
                      isRecovering
                        ? "Champion en régénération."
                        : availableUpgrades <= 0
                          ? "Niveau insuffisant pour upgrade."
                          : "Mettre à jour l'apparence du champion."
                    }
                  >
                    {`Upgrade x${availableUpgrades}`}
                  </button>
                )}

                {isSelected && (
                  <div className="absolute right-3 bottom-24 z-20 rounded-full bg-emerald-500 text-black text-[10px] font-black px-2 py-1">
                    #{selectedIndex + 1}
                  </div>
                )}

                {isOwner && !isRecovering && !isUpgradeLocked && (hoveredChampionId === champion.id || grabbingChampionId === champion.id) && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.9 }}
                    animate={{
                      opacity: 1,
                      y: grabbingChampionId === champion.id ? 10 : 0,
                      x: grabbingChampionId === champion.id ? -8 : 0,
                      scale: grabbingChampionId === champion.id ? 1.1 : 1,
                      rotate: grabbingChampionId === champion.id ? -12 : -3,
                    }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                    className="absolute top-8 right-4 z-30 pointer-events-none"
                  >

                  </motion.div>
                )}

                <div className="absolute bottom-0 left-0 w-full p-4 transform translate-y-2 opacity-90 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300">
                  <div className="h-1.5 w-full rounded-full bg-black/50 border border-white/15 overflow-hidden mb-2">
                    <div
                      className={isRecovering ? "h-full bg-amber-500 transition-[width] duration-500" : "h-full bg-green-500 transition-[width] duration-500"}
                      style={{ width: `${isRecovering ? liveRecoveryPercent : getXpPercent(champion)}%` }}
                    />
                  </div>
                  {isRecovering ? (
                    <div className="text-[9px] font-mono text-amber-300/90 mb-2">
                      REGEN {Math.floor(liveRecoveryPercent)}% · {recoveryCountdown}
                    </div>
                  ) : (
                    <div className="text-[9px] font-mono text-green-300/90 mb-2">
                      XP {champion.xp}/{champion.xpToNextLevel}
                    </div>
                  )}

                  <div className="w-10 border-b border-[#5AA3CB] mb-2 opacity-50 group-hover:w-full transition-all duration-500" />

                  <div className="flex items-center justify-between text-[10px] text-gray-300 font-mono">
                    <span className={`px-1.5 py-0.5 rounded border ${rarityStyles[champion.archetype.rarity]}`}>
                      {champion.archetype.type}
                    </span>
                    <span>ATK {champion.attack} · HP {champion.maxLife} · R {champion.range}</span>
                  </div>
                </div>
              </article>
            );
          })}

        {loading &&
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={`loader-${i}`}
              className="rounded-sm border border-white/10 bg-black/40 animate-pulse"
              style={{ aspectRatio: "3/4" }}
            />
          ))}
      </section>

      {error && <div className="text-red-500 text-center my-10 font-mono">[ERREUR] : {error}</div>}

      {!loading && !error && filteredChampions.length === 0 && (
        <div className="my-12 mx-auto max-w-xl rounded-sm border border-white/10 bg-black/30 p-8 text-center">
          <div className="relative mx-auto mb-4 h-24 w-24">
            <div className="absolute inset-0 rounded-full bg-cyan-400/20 blur-2xl" />
            <Image src="/reward/white_diamond.png" alt="No champions yet" fill className="relative z-10 object-contain" />
          </div>
          <div className="text-slate-200 font-mono text-sm mb-4">Vous n&apos;avez pas encore de champions.</div>
          <button
            onClick={() => router.push("/create-champions")}
            className="px-4 py-2 rounded-sm bg-[#3182ce] hover:bg-[#2b6cb0] text-white font-mono text-xs tracking-[0.15em] uppercase"
          >
            Créer un champion
          </button>
        </div>
      )}

      {showProfilePopup && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-4xl rounded-2xl border border-white/10 bg-[#0a1222] shadow-[0_20px_60px_rgba(0,0,0,0.55)] overflow-hidden">
            <button
              onClick={() => {
                setShowProfilePopup(false);
                setProfilePanel("summary");
              }}
              className="absolute top-3 right-3 z-30 rounded border border-white/20 bg-black/50 px-2 py-1 text-[10px] font-mono uppercase text-white hover:bg-rose-500/60 transition-colors"
            >
              Close
            </button>

            <div className="grid md:grid-cols-[340px_1fr]">
              <div className="relative border-r border-white/10 bg-gradient-to-b from-sky-600/15 to-slate-900 p-6 min-h-[460px]">
                <motion.div
                  animate={{ y: [0, -8, 0] }}
                  transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute -left-8 top-8 w-32 h-32 rounded-full border border-cyan-300/40 bg-black/30 overflow-hidden shadow-2xl"
                >
                  <Image
                    src={avatarPreviewUrl || profileData?.avatarUrl || profileImage}
                    alt={profileName}
                    fill
                    className="object-cover"
                  />
                </motion.div>
                <div className="pl-24">
                  <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-sky-300/80">Profile</div>
                  <h3 className="text-2xl font-black tracking-tight">{profileData?.username || profileName}</h3>
                </div>

                <div className="mt-8 space-y-4">
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="text-[10px] uppercase font-mono tracking-[0.2em] text-cyan-200/80 mb-1">Level</div>
                    <div className="text-2xl font-black text-white">LVL {profileData?.level.level ?? 1}</div>
                    <div className="mt-2 h-2 w-full rounded-full bg-black/50 overflow-hidden border border-white/10">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-blue-500"
                        style={{
                          width: `${
                            profileData?.level
                              ? Math.max(
                                  0,
                                  Math.min(
                                    100,
                                    (profileData.level.winsIntoCurrentLevel / Math.max(1, profileData.level.winsNeededForNextLevel)) * 100
                                  )
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] text-slate-300 font-mono">
                      Wins {profileData?.level.wins ?? 0} · Next level in{" "}
                      {profileData?.level
                        ? Math.max(0, profileData.level.winsNeededForNextLevel - profileData.level.winsIntoCurrentLevel)
                        : 0}{" "}
                      wins
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="text-[10px] uppercase font-mono tracking-[0.2em] text-cyan-200/80 mb-2">Assets</div>
                    <div className="grid grid-cols-1 gap-2 text-xs font-mono">
                      <div className="rounded border border-amber-400/30 bg-amber-500/10 p-2 text-center">
                        GOLD
                        <div className="text-base font-black">{profileData?.wallet.GOLD ?? 0}</div>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between rounded border border-cyan-300/30 bg-cyan-500/10 px-3 py-2">
                      <div className="text-[10px] uppercase font-mono tracking-[0.15em] text-cyan-200 flex items-center gap-2">
                        <Zap size={12} />
                        AI Credits
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black text-white">{aiCreditsBalance ?? 0}</span>
                        <Link
                          href="/billing"
                          className="rounded border border-cyan-300/40 bg-cyan-500/20 px-2 py-1 text-[9px] font-mono uppercase tracking-[0.12em] text-cyan-100 hover:bg-cyan-400 hover:text-slate-900 transition-colors"
                        >
                          Top up
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="relative min-h-[460px] overflow-hidden">
                <motion.div
                  animate={{ x: profilePanel === "summary" ? "0%" : "-50%" }}
                  transition={{ duration: 0.4, ease: "easeInOut" }}
                  className="flex w-[200%] h-full"
                >
                  <div className="w-1/2 p-6">
                    <div className="flex items-center gap-2 text-cyan-300 text-xs font-mono uppercase tracking-[0.2em]">
                      <BadgeInfo size={14} />
                      Profile details
                    </div>
                    <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-4">
                      <p className="text-[11px] font-mono text-slate-300 uppercase tracking-[0.15em] mb-2">
                        Last profile prompt
                      </p>
                      <p className="text-sm text-slate-100 leading-relaxed">
                        {profileData?.avatarPrompt?.trim() ||
                          "No profile prompt yet. Create one to personalize your avatar."}
                      </p>
                    </div>
                    <button
                      onClick={() => setProfilePanel("prompt")}
                      className="mt-5 inline-flex items-center gap-2 rounded-sm bg-[#3182ce] hover:bg-[#2b6cb0] px-4 py-2 text-xs font-mono uppercase tracking-[0.15em] text-white"
                    >
                      <Sparkles size={14} />
                      Create profile image
                    </button>
                  </div>

                  <div className="w-1/2 p-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-cyan-300 text-xs font-mono uppercase tracking-[0.2em]">
                        <UserRound size={14} />
                        Prompt studio
                      </div>
                      <button
                        onClick={() => setProfilePanel("summary")}
                        className="text-[10px] font-mono uppercase tracking-[0.15em] text-slate-300 hover:text-cyan-300"
                      >
                        Back
                      </button>
                    </div>

                    <textarea
                      value={avatarPromptInput}
                      onChange={(event) => setAvatarPromptInput(event.target.value)}
                      placeholder="Describe your avatar style..."
                      className="mt-4 h-36 w-full resize-none rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white outline-none focus:border-cyan-400"
                    />

                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        onClick={handleGenerateAvatarPreview}
                        disabled={avatarGenerating}
                        className="rounded-sm border border-cyan-300/40 bg-cyan-500/20 px-4 py-2 text-xs font-mono uppercase tracking-[0.15em] text-cyan-100 hover:bg-cyan-500/35 disabled:opacity-50"
                      >
                        {avatarGenerating ? "Generating..." : "Generate preview"}
                      </button>
                      <button
                        onClick={handleConfirmAvatar}
                        disabled={avatarSaving || !avatarPreviewUrl}
                        className="rounded-sm bg-emerald-500 px-4 py-2 text-xs font-mono uppercase tracking-[0.15em] text-black hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {avatarSaving ? "Saving..." : "Satisfied"}
                      </button>
                    </div>

                    {avatarPreviewUrl && (
                      <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3">
                        <div className="text-[10px] font-mono uppercase tracking-[0.15em] text-cyan-200 mb-2">Preview</div>
                        <div className="relative h-44 w-full rounded-lg overflow-hidden border border-white/10">
                          <Image src={avatarPreviewUrl} alt="Avatar preview" fill className="object-contain bg-black/40" />
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>

                {profileLoading && (
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-sm font-mono text-cyan-200">
                    Loading profile...
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      <Toaster richColors position="top-right" />
    </main>
  );
}
