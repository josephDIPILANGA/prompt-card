"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Crown,
  Flame,
  Ghost,
  Play,
  Swords,
  Users,
  WandSparkles,
  Zap,
  Target,
  ChevronRight,
} from "lucide-react";
import { motion } from "framer-motion";
import { useSocket } from "@/hooks/useSocket";
import { LobbyRoomSummary } from "@/shared/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// --- Constantes & Types ---
const GUIDE_DISMISS_KEY = "arena_lobby_guide_dismissed_v1";

const CHAMPION_RULES = [
  { type: "GOD", icon: Crown, color: "text-amber-400", bg: "bg-amber-400/10", border: "border-amber-400/20", desc: "Long range unit. Can target up to 3 enemies on the right." },
  { type: "DRAGON", icon: Flame, color: "text-orange-500", bg: "bg-orange-500/10", border: "border-orange-500/20", desc: "Power attacker. Can target up to 2 enemies on the right." },
  { type: "MONSTRE", icon: Ghost, color: "text-violet-400", bg: "bg-violet-400/10", border: "border-violet-400/20", desc: "Balanced frontliner. Hits 1 enemy on the right." },
  { type: "GUERRIER", icon: Swords, color: "text-cyan-400", bg: "bg-cyan-400/10", border: "border-cyan-400/20", desc: "Tactical striker. Can choose any living enemy as target." },
];

const SPECIAL_RULES = [
  {
    name: "PHOENIX",
    image: "/special-cards/phoenix.png",
    rarity: "LEGENDARY",
    color: "text-rose-400",
    desc: "Ressuscite une carte KO une fois.",
  },
  {
    name: "CHAOS",
    image: "/special-cards/chaos.png",
    rarity: "EPIC",
    color: "text-purple-400",
    desc: "Permute les positions pour casser le plan adverse.",
  },
  {
    name: "SHIELD",
    image: "/special-cards/shield.png",
    rarity: "RARE",
    color: "text-blue-400",
    desc: "Réduit ou absorbe la prochaine attaque reçue.",
  },
];

function makeRoomId() {
  return `ROOM_${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
}

export default function ArenaLobbyPage() {
  const router = useRouter();
  const socket = useSocket(process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:4000");
  const [maxPlayers, setMaxPlayers] = useState<number>(2);
  const [includeAi, setIncludeAi] = useState(false);
  const [gameId, setGameId] = useState<string>(makeRoomId());
  const [openRooms, setOpenRooms] = useState<LobbyRoomSummary[]>([]);
  const [showGuide, setShowGuide] = useState(false);
  const [pendingEntry, setPendingEntry] = useState<LobbyRoomSummary | null>(null);
  const [hideGuideNext, setHideGuideNext] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false);
  const [isQuickJoining, setIsQuickJoining] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [lobbyNotice, setLobbyNotice] = useState<string | null>(null);
  const [showSelectionRequired, setShowSelectionRequired] = useState(false);
  const [selectionRequiredMessage, setSelectionRequiredMessage] = useState(
    "Vous n'avez pas encore 5 champions élus. Veuillez sélectionner vos héros de l'arène."
  );
  const [aiPreparationStatus, setAiPreparationStatus] = useState<{
    step: "checking" | "creating" | "ready" | "fallback" | "error";
    message: string;
    created?: boolean;
    champions?: Array<{ id: string; type: string; imageIdleUrl?: string | null }>;
  } | null>(null);

  const normalizedRoomId = useMemo(() => gameId.trim().replace(/\s+/g, "_"), [gameId]);
  const aiGuideBusy = aiPreparationStatus?.step === "checking" || aiPreparationStatus?.step === "creating";
  const aiGuideNeedsCreation =
    Boolean(pendingEntry?.includeAi) &&
    (aiPreparationStatus?.step === "fallback" || aiPreparationStatus?.step === "error");

  const navigateToArena = useCallback((id: string, max: number, includeAiPlayer = false) => {
    setAiPreparationStatus(null);
    const params = new URLSearchParams({
      gameId: id,
      maxPlayers: String(max),
    });
    if (includeAiPlayer) {
      params.set("includeAi", "1");
      params.set("matchType", "vs-ai");
    }
    router.push(`/arena?${params.toString()}`);
  }, [router]);

  const ensureChampionSelectionReady = useCallback(async (): Promise<boolean> => {
    try {
      const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
      const sessionData = await sessionResponse.json();
      if (!sessionData?.user?.id) {
        setSelectionRequiredMessage("Vous devez être connecté pour rejoindre une room. Sélectionnez vos héros avant de jouer.");
        setShowSelectionRequired(true);
        return false;
      }

      const electedResponse = await fetch("/api/champions/elected", { cache: "no-store" });
      const electedData = await electedResponse.json();
      if (!electedResponse.ok) {
        setSelectionRequiredMessage(electedData?.error || "Impossible de vérifier vos champions élus.");
        setShowSelectionRequired(true);
        return false;
      }

      const elected = Array.isArray(electedData?.elected) ? electedData.elected : [];
      const validSlots = new Set<number>();
      for (const entry of elected) {
        if (typeof entry?.slot === "number" && entry.slot >= 1 && entry.slot <= 5) {
          validSlots.add(entry.slot);
        }
      }
      if (validSlots.size < 5) {
        setSelectionRequiredMessage("Vous n'avez pas encore 5 champions élus. Veuillez sélectionner vos héros de l'arène.");
        setShowSelectionRequired(true);
        return false;
      }

      return true;
    } catch {
      setSelectionRequiredMessage("Impossible de vérifier vos champions élus. Veuillez réessayer.");
      setShowSelectionRequired(true);
      return false;
    }
  }, []);

  const checkAiDeckStatus = useCallback(async () => {
    setAiPreparationStatus({
      step: "checking",
      message: "Checking AI deck...",
      champions: [],
    });

    try {
      const response = await fetch("/api/ai/profile", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Unable to check AI deck.");
      }

      const hasDeck = data?.status === "ready";
      setAiPreparationStatus({
        step: hasDeck ? "ready" : "fallback",
        message: hasDeck ? "AI deck ready." : "No AI deck found yet. You can create 5 cards now or launch the game with the fallback deck.",
        champions: Array.isArray(data?.champions) ? data.champions : [],
      });
    } catch (error) {
      setAiPreparationStatus({
        step: "error",
        message: error instanceof Error ? error.message : "Unable to check AI deck.",
        champions: [],
      });
    }
  }, []);

  const launchPendingEntry = useCallback(() => {
    if (hideGuideNext) {
      localStorage.setItem(GUIDE_DISMISS_KEY, "1");
    }
    setShowGuide(false);
    setAiPreparationStatus(null);
    if (pendingEntry) {
      navigateToArena(pendingEntry.gameId, pendingEntry.maxPlayers, Boolean(pendingEntry.includeAi));
      setPendingEntry(null);
    }
  }, [hideGuideNext, navigateToArena, pendingEntry]);

  const openGuideOrNavigate = useCallback(async (entry: LobbyRoomSummary) => {
    setLobbyError(null);
    const canJoin = await ensureChampionSelectionReady();
    if (!canJoin) return;

    const dismissed = typeof window !== "undefined" && localStorage.getItem(GUIDE_DISMISS_KEY) === "1";
    if (!entry.includeAi && dismissed) {
      navigateToArena(entry.gameId, entry.maxPlayers, Boolean(entry.includeAi));
      return;
    }

    setPendingEntry(entry);
    setHideGuideNext(false);
    setShowGuide(true);

    if (entry.includeAi) {
      void checkAiDeckStatus();
    } else {
      setAiPreparationStatus(null);
    }
  }, [checkAiDeckStatus, ensureChampionSelectionReady, navigateToArena]);

  const loadOpenRooms = useCallback(async () => {
    try {
      const response = await fetch("/api/lobby/rooms", { cache: "no-store" });
      const data = (await response.json()) as { rooms?: LobbyRoomSummary[]; error?: string };
      if (!response.ok) {
        setLobbyError(data.error ?? "Impossible de charger les salons.");
        setLobbyNotice(null);
        return;
      }
      setOpenRooms(Array.isArray(data.rooms) ? data.rooms : []);
      setLobbyError(null);
      setLobbyNotice((current) => current);
    } catch {
      setLobbyError("Connexion lobby indisponible.");
      setLobbyNotice(null);
    }
  }, []);

  useEffect(() => {
    void loadOpenRooms();
    const interval = window.setInterval(() => void loadOpenRooms(), 5000);
    return () => window.clearInterval(interval);
  }, [loadOpenRooms]);

  useEffect(() => {
    if (!socket) return;
    const onRooms = (payload: { rooms?: LobbyRoomSummary[] }) => {
      if (Array.isArray(payload?.rooms)) {
        setOpenRooms(payload.rooms);
      }
    };
    socket.on("lobby_rooms_update", onRooms);
    return () => {
      socket.off("lobby_rooms_update", onRooms);
    };
  }, [socket]);

  const handleCreateAiDeckFromGuide = useCallback(async () => {
    setAiPreparationStatus({
      step: "creating",
      message: "Creating 5 AI cards...",
      champions: aiPreparationStatus?.champions ?? [],
    });

    try {
      const response = await fetch("/api/ai/profile/ensure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Unable to create AI deck.");
      }

      setAiPreparationStatus({
        step: "ready",
        message: data?.created ? "AI deck created successfully." : "AI deck already ready.",
        created: Boolean(data?.created),
        champions: Array.isArray(data?.champions) ? data.champions : [],
      });
      await loadOpenRooms();
    } catch (error) {
      setAiPreparationStatus({
        step: "error",
        message: error instanceof Error ? error.message : "Unable to create AI deck.",
        champions: aiPreparationStatus?.champions ?? [],
      });
    }
  }, [aiPreparationStatus?.champions, loadOpenRooms]);

  const createRoom = useCallback(async () => {
    const roomCode = normalizedRoomId;
    if (roomCode.length < 3) {
      throw new Error("Room ID trop court (minimum 3 caractères).");
    }
    const response = await fetch("/api/lobby/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameId: roomCode, maxPlayers, includeAi }),
    });
    const data = (await response.json()) as { room?: LobbyRoomSummary; error?: string };
    if (!response.ok || !data.room) {
      throw new Error(data.error ?? "Impossible de créer la room.");
    }
    await loadOpenRooms();
    return data.room;
  }, [includeAi, loadOpenRooms, maxPlayers, normalizedRoomId]);

  const handleDeployNow = async () => {
    try {
      setIsDeploying(true);
      setLobbyError(null);
      setLobbyNotice(null);
      const room = await createRoom();
      setGameId(room.gameId);
      setLobbyNotice(`Room ${room.gameId} created. Join it from the room list when you're ready.`);
    } catch (error) {
      setLobbyNotice(null);
      setLobbyError(error instanceof Error ? error.message : "Erreur création room.");
    } finally {
      setIsDeploying(false);
    }
  };

  const handleQuickJoin = async () => {
    try {
      setIsQuickJoining(true);
      setLobbyError(null);
      setLobbyNotice(null);
      const candidate = openRooms.find((room) => (room.currentPlayers + (room.includeAi ? 1 : 0)) < room.maxPlayers);
      if (candidate) {
        await openGuideOrNavigate(candidate);
        return;
      }
      const room = await createRoom();
      await openGuideOrNavigate(room);
    } catch (error) {
      setLobbyError(error instanceof Error ? error.message : "Erreur quick join.");
    } finally {
      setIsQuickJoining(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#02040a] text-slate-200 p-4 md:p-8 relative overflow-hidden">
      {/* --- Grille de fond Tactique --- */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-20 pointer-events-none" />
      
      <div className="max-w-6xl mx-auto relative z-10">
        
        {/* --- Header avec Hero Orc --- */}
        <header className="relative flex flex-col md:flex-row items-center gap-8 mb-12 bg-slate-900/40 border border-white/5 p-8 rounded-[2.5rem] backdrop-blur-md">
          <div className="relative group">
            <div className="absolute inset-0 bg-cyan-500/20 blur-3xl rounded-full group-hover:bg-cyan-500/30 transition-all" />
            <motion.div 
              initial={{ x: -20, opacity: 0 }} 
              animate={{ x: 0, opacity: 1 }}
              className="relative w-40 h-40 md:w-56 md:h-56"
            >
              <Image src="/heros/orc-savage.png" alt="Hero" fill className="object-contain drop-shadow-[0_0_40px_rgba(34,211,238,0.4)]" />
            </motion.div>
          </div>

          <div className="flex-1 text-center md:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-[10px] font-black uppercase tracking-[0.3em] mb-4">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
              </span>
              Battle System v2.4
            </div>
            <h1 className="text-6xl md:text-8xl font-[1000] tracking-tighter italic text-white leading-none uppercase mb-4">
              Arena <span className="text-transparent bg-clip-text bg-gradient-to-b from-cyan-400 to-blue-600">Lobby</span>
            </h1>
            <p className="text-slate-400 font-mono text-sm max-w-lg">
              Pr&eacute;parez votre escouade. Configurez votre zone d&apos;engagement ou rejoignez une op&eacute;ration en cours.
            </p>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* --- Configuration Room (Left) --- */}
          <section className="lg:col-span-7 space-y-6">
            <div className="bg-slate-900/60 border border-white/10 rounded-[2rem] p-8 backdrop-blur-xl">
              <h2 className="text-xl font-bold text-white mb-8 flex items-center gap-3">
                <Target className="text-cyan-500" /> Paramètres de Mission
              </h2>

              <div className="space-y-8">
                {/* Room ID Input */}
                <div className="space-y-3">
                  <div className="flex justify-between items-end">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Identifiant Unique</label>
                    <button onClick={() => setGameId(makeRoomId())} className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition-colors">
                      <WandSparkles size={14} /> Regénérer
                    </button>
                  </div>
                  <input 
                    value={gameId} 
                    onChange={(e) => setGameId(e.target.value.toUpperCase())}
                    className="w-full bg-black/40 border border-white/10 rounded-2xl px-6 py-4 text-xl font-black tracking-widest text-cyan-400 focus:border-cyan-500/50 outline-none transition-all"
                  />
                </div>

                {/* Max Players Selector */}
                <div className="space-y-4">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-2">
                    <Users size={14} /> Capacit&eacute; de l&apos;Ar&egrave;ne
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[2, 3, 4, 5, 6, 8, 10].map((num) => (
                      <button
                        key={num}
                        onClick={() => setMaxPlayers(num)}
                        className={cn(
                          "w-12 h-12 rounded-xl font-bold transition-all border",
                          maxPlayers === num 
                            ? "bg-cyan-500 border-cyan-400 text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.3)] scale-110" 
                            : "bg-white/5 border-white/10 text-slate-400 hover:bg-white/10"
                        )}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 rounded-2xl border border-white/10 bg-black/20 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-2">
                        <WandSparkles size={14} /> Support IA
                      </label>
                      <p className="mt-2 text-xs text-slate-400">
                        Ajouter ChatGPT comme participant. L&apos;IA occupe 1 place dans la room.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIncludeAi((prev) => !prev)}
                      className={cn(
                        "relative inline-flex h-8 w-16 shrink-0 rounded-full border transition-colors",
                        includeAi ? "border-cyan-400/60 bg-cyan-500/30" : "border-white/10 bg-white/5"
                      )}
                    >
                      <span
                        className={cn(
                          "absolute top-1 h-6 w-6 rounded-full bg-white transition-transform",
                          includeAi ? "translate-x-9" : "translate-x-1"
                        )}
                      />
                    </button>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500">
                    {includeAi
                      ? `Démarrage quand ${Math.max(1, maxPlayers - 1)} humain(s) + ChatGPT remplissent ${maxPlayers} place(s).`
                      : `Démarrage quand ${maxPlayers} humain(s) remplissent la room.`}
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="pt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button 
                    onClick={() => void handleDeployNow()}
                    className="group relative overflow-hidden bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-[1000] uppercase tracking-tighter py-5 rounded-2xl transition-all flex items-center justify-center gap-3 shadow-xl"
                  >
                    <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
                    <Play fill="currentColor" size={20} className="relative z-10" />
                    <span className="relative z-10 text-lg">{isDeploying ? "Déploiement..." : "Déployer maintenant"}</span>
                  </button>
                  
                  <button
                    onClick={() => void handleQuickJoin()}
                    className="bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold py-5 rounded-2xl transition-all flex items-center justify-center gap-3"
                  >
                    <Zap size={20} className="text-amber-400" />
                    {isQuickJoining ? "Scanning..." : "Quick Join"}
                  </button>
                </div>

                {lobbyError && (
                  <p className="text-xs font-mono text-rose-300 bg-rose-500/10 border border-rose-400/20 rounded-xl px-4 py-3">
                    {lobbyError}
                  </p>
                )}
                {lobbyNotice && !lobbyError && (
                  <p className="text-xs font-mono text-cyan-200 bg-cyan-500/10 border border-cyan-400/20 rounded-xl px-4 py-3">
                    {lobbyNotice}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* --- Open Rooms (Right) --- */}
          <section className="lg:col-span-5 space-y-4">
            <div className="bg-black/40 border border-white/5 rounded-[2rem] p-6 h-full flex flex-col">
              <div className="flex items-center justify-between mb-6 px-2">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                  <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                  Salons Actifs
                </h3>
                <span className="text-[10px] font-mono text-slate-600">{openRooms.length} disponible(s)</span>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto max-h-[400px] pr-2 custom-scrollbar">
                {openRooms.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 text-slate-600 opacity-50">
                    <Ghost size={40} className="mb-4" />
                    <p className="text-xs uppercase font-bold tracking-widest">Aucune zone d&eacute;tect&eacute;e</p>
                  </div>
                ) : (
                  openRooms.map((room) => (
                    <motion.div 
                      key={room.gameId}
                      whileHover={{ x: 5 }}
                      className="group flex items-center justify-between bg-slate-900/50 border border-white/5 p-4 rounded-2xl hover:border-cyan-500/30 transition-all"
                    >
                      <div>
                        <p className="text-sm font-black text-white group-hover:text-cyan-400 transition-colors uppercase tracking-wider">{room.gameId}</p>
                        <div className="flex items-center gap-3 mt-1">
                          <div className="flex items-center gap-1 text-[10px] text-slate-500">
                             <Users size={12} /> {room.currentPlayers}/{room.maxPlayers}
                          </div>
                          {room.includeAi ? (
                            <div className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] text-cyan-300">
                              + ChatGPT
                            </div>
                          ) : null}
                          <div className="h-1 w-20 bg-slate-800 rounded-full overflow-hidden">
                             <div className="h-full bg-cyan-500" style={{ width: `${(((room.currentPlayers + (room.includeAi ? 1 : 0)) / room.maxPlayers) * 100)}%` }} />
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => void openGuideOrNavigate(room)}
                        className="p-3 bg-white/5 hover:bg-cyan-500 hover:text-slate-950 rounded-xl transition-all"
                      >
                        <ChevronRight size={18} />
                      </button>
                    </motion.div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* --- Guide Modal (Dialog Custom) --- */}
      <Dialog open={showGuide} onOpenChange={setShowGuide}>
        <DialogContent className="w-[96vw] max-w-5xl h-[90vh] max-h-[90vh] bg-slate-950 border-white/10 text-slate-200 rounded-[2rem] p-0 overflow-hidden">
          <div className="grid h-full min-h-0 grid-cols-1 md:grid-cols-2">
            <div className="min-h-0 p-6 md:p-8 lg:p-10 flex flex-col">

               <DialogHeader className="shrink-0">
                  <DialogTitle className="text-4xl font-black uppercase italic leading-none">
                    Protocoles de <span className="text-cyan-400">Combat</span>
                  </DialogTitle>
                  <DialogDescription className="text-slate-500 text-sm font-mono pt-2">
                    Lisez attentivement avant de jouer.
                  </DialogDescription>
               </DialogHeader>
               
               <div className="mt-5 space-y-3 overflow-y-auto pr-1 custom-scrollbar">
                  <div className="rounded-2xl border border-cyan-400/20 bg-cyan-500/5 p-4 space-y-2">
                    <p className="text-[10px] font-black uppercase tracking-[0.28em] text-cyan-300">R&egrave;gles Cl&eacute;s</p>
                    <p className="text-[11px] text-slate-300">1. Jeu tour par tour: seule la carte active peut agir.</p>
                    <p className="text-[11px] text-slate-300">2. Attaque principale toujours vers la droite.</p>
                    <p className="text-[11px] text-slate-300">
                      3. La partie commence quand tous les slots sont remplis ({pendingEntry?.includeAi ? `${Math.max(1, pendingEntry.maxPlayers - 1)} humain(s) + ChatGPT` : `${pendingEntry?.maxPlayers ?? maxPlayers} humain(s)`}).
                    </p>
                    <p className="text-[11px] text-slate-300">4. MOVE: pendant votre tour, vous pouvez switch votre carte active uniquement avec une case tombstone.</p>
                    <p className="text-[11px] text-slate-300">5. GOD MODE: 5 cartes alli&eacute;es vivantes cons&eacute;cutives activent un mode temporaire (AOE sur tous les ennemis).</p>
                    <p className="text-[11px] text-slate-300">6. Le GOD MODE casse si une carte de la ligne est KO, puis tout revient &agrave; l&apos;&eacute;tat normal.</p>
                    <p className="text-[11px] text-slate-300">7. GUERRIER: peut cibler librement n&apos;importe quelle carte ennemie encore vivante.</p>
                  </div>

                  {CHAMPION_RULES.map((rule) => (
                    <div key={rule.type} className={cn("p-3 rounded-2xl border flex items-center gap-4 transition-all hover:bg-white/5", rule.bg, rule.border)}>
                       <rule.icon className={cn("w-8 h-8", rule.color)} />
                       <div>
                          <p className={cn("text-xs font-black tracking-widest uppercase", rule.color)}>{rule.type}</p>
                          <p className="text-[10px] text-slate-400 leading-tight">{rule.desc}</p>
                       </div>
                    </div>
                  ))}
               </div>

               <div className="shrink-0 flex items-center gap-2 pt-4">
                  <input 
                    type="checkbox" id="no-show" 
                    checked={hideGuideNext} onChange={(e) => setHideGuideNext(e.target.checked)}
                    className="w-4 h-4 rounded-md accent-cyan-500 bg-slate-900 border-white/10" 
                  />
                  <label htmlFor="no-show" className="text-[10px] uppercase font-bold text-slate-500">Ne plus afficher ce briefing</label>
               </div>

            </div>

            <div className="min-h-0 bg-slate-900/50 p-6 md:p-8 border-l border-white/5 flex flex-col">
               <div className="space-y-6 overflow-y-auto pr-1 custom-scrollbar">
                 {pendingEntry?.includeAi ? (
                   <div className="rounded-2xl border border-cyan-400/20 bg-cyan-500/5 p-4 space-y-3">
                     <div className="flex items-center justify-between gap-3">
                       <p className="text-[10px] font-black uppercase tracking-[0.28em] text-cyan-300">AI Deck Status</p>
                       {aiPreparationStatus?.step === "checking" || aiPreparationStatus?.step === "creating" ? (
                         <div className="h-4 w-4 rounded-full border-2 border-cyan-400/40 border-t-cyan-300 animate-spin" />
                       ) : null}
                     </div>
                     <p className="text-[11px] text-slate-300">
                       {aiPreparationStatus?.message || "Checking AI deck..."}
                     </p>
                     {Array.isArray(aiPreparationStatus?.champions) && aiPreparationStatus.champions.length > 0 ? (
                       <div className="grid grid-cols-5 gap-2">
                         {aiPreparationStatus.champions.map((champion) => (
                           <div
                             key={champion.id}
                             className="rounded-xl border border-white/10 bg-white/5 p-2 flex flex-col items-center gap-2"
                           >
                             <div className="relative h-14 w-10">
                               {champion.imageIdleUrl ? (
                                 <Image src={champion.imageIdleUrl} alt={champion.type} fill className="object-contain" />
                               ) : null}
                             </div>
                             <span className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-200">
                               {champion.type}
                             </span>
                           </div>
                         ))}
                       </div>
                     ) : null}
                   </div>
                 ) : null}

                 <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-cyan-400/70">Cartes Spéciales</h4>
                 <div className="grid grid-cols-1 gap-3">
                    {SPECIAL_RULES.map((card) => (
                      <div key={card.name} className="flex items-center gap-4 bg-black/40 p-3 rounded-2xl border border-white/5">
                        <div className="w-12 h-12 relative bg-slate-800 rounded-xl overflow-hidden p-2">
                          <Image src={card.image} alt={card.name} fill className="object-contain" />
                        </div>
                        <div>
                          <p className="text-xs font-black text-white">{card.name}</p>
                          <p className={cn("text-[9px] font-bold uppercase tracking-widest", card.color)}>{card.rarity}</p>
                          <p className="text-[10px] text-slate-400 mt-1">{card.desc}</p>
                        </div>
                      </div>
                    ))}
                 </div>
               </div>

               <div className="shrink-0 mt-6 space-y-3">
                 {aiGuideNeedsCreation ? (
                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                     <button
                       onClick={() => void handleCreateAiDeckFromGuide()}
                       disabled={aiGuideBusy}
                       className="inline-flex items-center justify-center gap-3 rounded-full bg-cyan-500 px-5 py-4 text-sm font-black uppercase tracking-[0.12em] text-slate-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
                     >
                       <WandSparkles size={18} />
                       {aiPreparationStatus?.step === "creating" ? "Creating..." : "Create 5 Cards"}
                     </button>
                     <button
                       onClick={launchPendingEntry}
                       disabled={aiGuideBusy}
                       className="inline-flex items-center justify-center gap-3 rounded-full border border-white/15 bg-white/5 px-5 py-4 text-sm font-black uppercase tracking-[0.12em] text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                     >
                       <Play size={18} fill="currentColor" />
                       Launch Game
                     </button>
                   </div>
                 ) : (
                   <button
                    onClick={launchPendingEntry}
                    disabled={pendingEntry?.includeAi ? aiGuideBusy : false}
                    className="w-full bg-white text-slate-950 font-black uppercase py-4 rounded-2xl hover:bg-cyan-400 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                   >
                     {pendingEntry?.includeAi ? "Launch Game" : "J'ai compris le briefing"}
                   </button>
                 )}
               </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showSelectionRequired} onOpenChange={setShowSelectionRequired}>
        <DialogContent className="max-w-md bg-slate-950 border-white/10 text-slate-100">
          <DialogHeader>
            <DialogTitle className="text-xl font-black uppercase tracking-[0.08em]">Champions requis</DialogTitle>
            <DialogDescription className="text-slate-300 font-mono text-xs leading-relaxed">
              {selectionRequiredMessage}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setShowSelectionRequired(false)}
              className="px-4 py-2 rounded-sm border border-white/20 bg-white/5 text-xs font-mono uppercase tracking-[0.12em] hover:bg-white/10"
            >
              Fermer
            </button>
            <button
              onClick={() => {
                setShowSelectionRequired(false);
                router.push("/champions");
              }}
              className="px-4 py-2 rounded-sm border border-cyan-400/40 bg-cyan-500/15 text-cyan-100 text-xs font-mono uppercase tracking-[0.12em] hover:bg-cyan-500/30"
            >
              Choisir mes champions
            </button>
          </div>
        </DialogContent>
      </Dialog>

    </main>
  );
}
