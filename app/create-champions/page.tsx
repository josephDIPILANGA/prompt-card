"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { buildPromptNodes, compilePrompt } from "@/utils/prompt-builder";
import { resolveConflicts } from "@/data/prompt-model";
import { useNotify } from "@/hooks/use-notify";
import { Toaster, toast } from "sonner";
import AiSettingsPopUp from "@/app/component/popup/IaSettings";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
    User,
    Trees,
    ImagePlus,
    X,
    Palette,
    Camera,
    Sun,
    TestTubeDiagonal,
    Wand2,
    Package,
    Maximize,
    Trash2,
    Pencil,
    List,
    Bot,
    Check,
    ChevronsUpDown,
    Copy,
    CheckCircle2,
    Star,
    RefreshCw,
    Sparkles,
    Zap
} from "lucide-react";

import { PROMPT_MODULES, COLOR_PALETTES } from "@/data/modules";
import { PromptNode, MODULE_CATEGORY_MAP } from "@/data/prompt-model";
import {
    CHAMPION_ANIMATION_PRESETS,
    DEFAULT_CHAMPION_ANIMATION_QUALITY,
    getChampionAnimationPreset,
    type ChampionAnimationQuality,
} from "@/lib/champion-animation";
import {
    CHAMPION_CRAFT_COSTS,
    REWARD_ASSET_LABELS,
    type RewardAssetType,
    type ChampionCraftType,
} from "@/lib/rewards-config";
import { AI_CREDIT_COSTS } from "@/lib/ai-credit-config";

const MAX_SLOTS = 17;

const DEFAULT_PROVIDER_ID = "openai";
const DEFAULT_MODEL_VERSION = "dall-e-3";
type ChampionStateKey = "idle" | "attackFrames" | "injured";

type ChampionImageStates = {
    idle: string;
    attackFrames: string[];
    injured: string;
};

type ChampionPublicIds = {
    idle?: string;
    attackFrames?: string[];
    injured?: string;
};

type HistoryEntry = {
    id: number;
    imageStates: ChampionImageStates;
    promptUsed: string;
    generationMode: "draft" | "ai";
    activeModules: string[];
    aiPromptAtGeneration: string;
    moduleValues: Record<string, string[]>;
    moduleImages: Record<string, string | null>;
    publicIds?: ChampionPublicIds;
    dbId?: string;
    titre?: string;
    category?: string;
    tags?: string[];
    isSource?: boolean;
    animationQuality?: ChampionAnimationQuality;
};

function getHistoryEntryFingerprint(entry: Pick<HistoryEntry, "dbId" | "imageStates" | "isSource">): string {
    if (entry.dbId) {
        return `db:${entry.dbId}`;
    }
    return `${entry.isSource ? "source" : "history"}:${entry.imageStates.idle}|${getPrimaryAttackFrame(entry.imageStates) ?? ""}|${entry.imageStates.injured}`;
}

function dedupeHistoryEntries(entries: HistoryEntry[]): HistoryEntry[] {
    const seen = new Set<string>();
    const deduped: HistoryEntry[] = [];

    for (const entry of entries) {
        const fingerprint = getHistoryEntryFingerprint(entry);
        if (seen.has(fingerprint)) {
            continue;
        }
        seen.add(fingerprint);
        deduped.push(entry);
    }

    return deduped;
}

type RewardsPayload = {
    wallet: Record<RewardAssetType, number>;
    freeCraftRemaining: Record<ChampionCraftType, number>;
    assetMeta: Record<RewardAssetType, { label: string; image: string }>;
    craftCosts: Record<ChampionCraftType, Partial<Record<RewardAssetType, number>>>;
};

type CreditsPayload = {
    balance: number;
};

function normalizeAttackFrames(value: unknown, fallbackAttack?: string | null): string[] {
    const frames = Array.isArray(value)
        ? value.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
        : [];

    if (frames.length > 0) {
        return frames;
    }

    return fallbackAttack && fallbackAttack.trim().length > 0 ? [fallbackAttack] : [];
}

function getPrimaryAttackFrame(imageStates: ChampionImageStates | null | undefined): string | null {
    return imageStates?.attackFrames?.[0] ?? null;
}

const SELECT_OPTIONS: Record<string, string[]> = {
    style: ["Cinematic", "Anime", "Cyberpunk", "Digital Art", "Oil Painting", "Pixel Art"],
    camera: ["Close-up", "Wide Angle", "Aerial View", "Low Angle", "Bokeh"],
    lighting: ["Golden Hour", "Studio Light", "Neon", "Volumetric Fog", "Soft Lighting"],
    emotion: ["Joyful", "Angry", "Melancholic", "Determined", "Mysterious"],
    composition: ["Rule of Thirds", "Symmetrical", "Golden Ratio", "Centered"],
    era: ["Ancient Egypt", "Medieval", "Cyberpunk Future", "1920s Gatsby", "Prehistoric"],
    colorPalette: ["Monochromatic", "Vibrant Neon", "Pastel", "Warm Earth Tones", "Cold Blues"],
    renderQuality: ["Octane Render", "Unreal Engine 5", "8k Resolution", "Masterpiece"],
    aspectRatio: ["1:1 (Square)", "16:9 (Widescreen)", "9:16 (Vertical)", "4:5 (Portrait)"],
    tags: ["4k", "8k", "High Detail", "Masterpiece", "Trending on ArtStation", "Hyperrealistic", "Dramatic Lighting", "Unreal Engine 5", "Octane Render"],
};

const REWARD_ASSET_ORDER: RewardAssetType[] = ["GOLD"];
const CRAFT_ORDER: ChampionCraftType[] = ["CUTIE", "GUERRIER", "MONSTRE", "DRAGON", "GOD"];

export default function GamingPromptBuilder() {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const isUpdateMode = searchParams.get("mode") === "update" || pathname === "/update-champion";
    const updatingChampionId = searchParams.get("championId");

    // 🛠️ VARIABLES INTERNES (Anciennement Props)
    // Tu peux modifier ces valeurs ici pour changer le thème du builder
    const challengeName = "Cyber Samurai Destiny";
    const challengeId = 1; // ID fictif pour l'API
    const defaultCoverImage = "/avatar/ecrant-paint.png"; // Image par défaut si rien n'est généré
    const [isAiSynced, setIsAiSynced] = useState(true);

    // --- État Local ---
    const [moduleImages, setModuleImages] = useState<Record<string, string | null>>({});
    const [activeModules, setActiveModules] = useState<string[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isKeepingLook, setIsKeepingLook] = useState(false);
    const [generatedImageStates, setGeneratedImageStates] = useState<ChampionImageStates | null>(null);
    const [isGeneratingImage, setIsGeneratingImage] = useState(false);
    const [generatedImageId, setGeneratedImageId] = useState<string | null>(null);
    const [history, setHistory] = useState<HistoryEntry[]>([]);
    // 1. Déclare l'état de la modal
    const [isAiSettingsOpen, setIsAiSettingsOpen] = useState(false);
    // Dans ton composant principal
    const [activePromptView, setActivePromptView] = useState<'draft' | 'ai'>('draft');
    const [aiSuggestedPrompt, setAiSuggestedPrompt] = useState<string>("");
    const [isGeneratingAi, setIsGeneratingAi] = useState<boolean>(false);
    const [rewardsData, setRewardsData] = useState<RewardsPayload | null>(null);
    const [isRewardsLoading, setIsRewardsLoading] = useState<boolean>(true);
    const [aiCredits, setAiCredits] = useState<number | null>(null);
    const [isAiCreditsLoading, setIsAiCreditsLoading] = useState<boolean>(true);
    const [showFreeCraftPanel, setShowFreeCraftPanel] = useState<boolean>(false);
    const [selectedChampionType, setSelectedChampionType] = useState<ChampionCraftType>("CUTIE");
    const [selectedAnimationQuality, setSelectedAnimationQuality] = useState<ChampionAnimationQuality>(DEFAULT_CHAMPION_ANIMATION_QUALITY);
    const [didHydrateUpdateModules, setDidHydrateUpdateModules] = useState<boolean>(false);
    const [updateSourceChampion, setUpdateSourceChampion] = useState<{
        id: string;
        name: string;
        prompt: string;
        category: string;
        championType: ChampionCraftType;
        level: number;
        appearanceUpdatesUsed: number;
        pendingUpgradeTier?: number | null;
        imageStates: ChampionImageStates;
        animationQuality: ChampionAnimationQuality;
        promptModulesJson?: any;
    } | null>(null);

    // Au lieu de Record<string, string>, on passe à Record<string, string[]>
    const [moduleValues, setModuleValues] = useState<Record<string, string[]>>({});
    const [hasCopied, setHasCopied] = useState(false);
    const { notifyError, notifySuccess } = useNotify(); // Initialisation

    const [aiSettings, setAiSettings] = useState({
        fidelity: 0.7, // 0 à 1 (Fidélité au draft)
        imagination: 0.5, // 0 à 1 (Liberté créative)
        length: "medium", // short, medium, long
    });

    const ERROR_IMAGE = "/avatar/error-boy.png"; // Ton image "Error" unique
    const { status } = useSession();
    const isAuthenticated = status === "authenticated";
    const HISTORY_STORAGE_KEY = isUpdateMode
        ? `prompt_builder_update_history_${updatingChampionId ?? "unknown"}`
        : "prompt_builder_history";
    const REF_IMAGES_STORAGE_KEY = isUpdateMode
        ? `prompt_builder_update_ref_images_${updatingChampionId ?? "unknown"}`
        : "prompt_builder_ref_images";

    // Ajouter un nouveau champ pour un module spécifique
    // On nettoie le prompt IA ici car l'utilisateur ajoute un champ
    const addSubSlot = (moduleId: string) => {
        setIsAiSynced(false); // On marque comme non-synchro au lieu d'effacer
        setAiSuggestedPrompt(""); // Reset manuel
        setModuleValues(prev => ({
            ...prev,
            [moduleId]: [...(prev[moduleId] || [""]), ""]
        }));
    };
    // Mettre à jour la valeur d'un index précis
    // Mettre à jour la valeur (Déjà correct dans ton code)
    const updateSubSlot = (moduleId: string, index: number, value: string) => {
        setAiSuggestedPrompt("");
        setModuleValues(prev => {
            const newVals = [...(prev[moduleId] || [])];
            newVals[index] = value;
            return { ...prev, [moduleId]: newVals };
        });
    };

    // Supprimer un slot spécifique-------------
    // Suppression (Modifié pour inclure le reset prompt IA)
    const removeSubSlot = (moduleId: string, index: number) => {
        setIsAiSynced(false); // On marque comme non-synchro au lieu d'effacer
        setAiSuggestedPrompt(""); // Reset manuel car la structure change
        const currentVals = moduleValues[moduleId] || [];

        // Nettoyage image
        setModuleImages(prev => {
            const newImages = { ...prev };
            delete newImages[`${moduleId}-${index}`];
            return newImages;
        });

        if (currentVals.length <= 1) {
            toggleModule(moduleId);
        } else {
            setModuleValues(prev => ({
                ...prev,
                [moduleId]: prev[moduleId].filter((_, i) => i !== index)
            }));
            // ... reste de ta logique de réorganisation des images
        }
    };


    const handleSwitchToAi = () => {

        if (!isTextDetailedEnough) {
            toast.info("Prompt trop court", {
                description: `Il faut au moins ${CHARS_REQUIRED} caractères pour l'IA. (Actuellement : ${totalCharacterCount})`,
                duration: 3000,
            });
            return; // On arrête tout, on ne change même pas de vue
        }

        setActivePromptView('ai');

        // Si le prompt existe ET qu'il est synchro, on affiche direct.
        // Sinon (si c'est vide OU pas synchro), on ouvre le popup.
        if (!aiSuggestedPrompt || !isAiSynced) {
            setIsAiSettingsOpen(true);
        }
    };

    const handleImageUpload = (imageKey: string, file: File) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new window.Image();
            img.src = e.target?.result as string;
            img.onload = () => {
                const canvas = document.createElement("canvas");
                // 512px est le sweet spot : léger pour le storage, précis pour GPT-4o
                const MAX_SIZE = 512;
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > MAX_SIZE) {
                        height *= MAX_SIZE / width;
                        width = MAX_SIZE;
                    }
                } else {
                    if (height > MAX_SIZE) {
                        width *= MAX_SIZE / height;
                        height = MAX_SIZE;
                    }
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                ctx?.drawImage(img, 0, 0, width, height);

                // On convertit en JPEG 0.7 pour gagner 70% de poids vs PNG
                const compressedBase64 = canvas.toDataURL("image/jpeg", 0.7);
                setModuleImages(prev => ({ ...prev, [imageKey]: compressedBase64 }));
            };
        };
        reader.readAsDataURL(file);
    };

    const copyToClipboard = () => {
        const textToCopy = activePromptView === 'ai' ? aiSuggestedPrompt : compiledPrompt;
        if (!textToCopy) return;

        navigator.clipboard.writeText(textToCopy);
        setHasCopied(true);
        setTimeout(() => setHasCopied(false), 2000); // Revient à l'état initial après 2s
    };

    const handleAiEnhance = async () => {
        setIsGeneratingAi(true);
        setActivePromptView("ai");

        const draftText = Object.values(moduleValues)
            .flat()
            .filter(v => v.trim() !== "")
            .join(", ");

        try {
            const response = await fetch("/api/image/creation/prompt", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    draftText,
                    settings: aiSettings
                }),
            });

            const data = await response.json();

            // 🔐 Gestion fine des erreurs backend
            if (!response.ok) {
                return notifyError(response.status, data?.error);
            }

            if (data.enhancedPrompt) {
                setAiSuggestedPrompt(data.enhancedPrompt);
                toast.success("Optimisation IA terminée");
                void loadRewards();
                void loadAiCredits();
            }

        } catch (error) {
            console.error("Erreur réseau :", error);

            // 🌐 Erreur réseau pure (serveur down, timeout, etc.)
            notifyError(500, "Impossible de contacter le serveur.");
        } finally {
            setIsGeneratingAi(false);
        }
    };

    const handleConfirmAiSettings = () => {
        // 1. On ferme la fenêtre de réglages
        setIsAiSettingsOpen(false);

        // 2. On bascule immédiatement sur l'onglet IA pour montrer le loader
        setActivePromptView('ai');

        // 3. On lance la génération (qui appelle l'API)
        handleAiEnhance();
    };

    const loadRewards = async () => {
        if (isUpdateMode) {
            setRewardsData(null);
            setIsRewardsLoading(false);
            return;
        }
        if (!isAuthenticated) {
            setRewardsData(null);
            setIsRewardsLoading(false);
            return;
        }
        try {
            setIsRewardsLoading(true);
            const res = await fetch("/api/rewards/me", { cache: "no-store" });
            const data = await res.json();
            if (!res.ok) {
                setRewardsData(null);
                return;
            }
            setRewardsData(data as RewardsPayload);
        } catch (error) {
            console.error("Erreur chargement rewards:", error);
            setRewardsData(null);
        } finally {
            setIsRewardsLoading(false);
        }
    };

    const loadAiCredits = async () => {
        if (!isAuthenticated) {
            setAiCredits(null);
            setIsAiCreditsLoading(false);
            return;
        }
        try {
            setIsAiCreditsLoading(true);
            const res = await fetch("/api/credits/me", { cache: "no-store" });
            const data = (await res.json()) as CreditsPayload & { error?: string };
            if (!res.ok) {
                setAiCredits(null);
                return;
            }
            setAiCredits(typeof data.balance === "number" ? data.balance : 0);
        } catch (error) {
            console.error("Erreur chargement credits IA:", error);
            setAiCredits(null);
        } finally {
            setIsAiCreditsLoading(false);
        }
    };

    const loadUpdateSourceChampion = async () => {
        if (!isUpdateMode || !updatingChampionId) return;
        try {
            const res = await fetch("/api/champions/my", { cache: "no-store" });
            const data = await res.json();
            if (!res.ok || !Array.isArray(data?.champions)) return;
            const champion = data.champions.find((item: any) => item.id === updatingChampionId);
            if (!champion?.id || !champion?.archetype?.type) return;

            const sourceData = {
                id: champion.id as string,
                name: champion.name as string,
                prompt: (champion.prompt as string) || "",
                category: (champion.category as string) || "Autre",
                championType: champion.archetype.type as ChampionCraftType,
                level: Number(champion.level ?? 0),
                appearanceUpdatesUsed: Number(champion.appearanceUpdatesUsed ?? 0),
                pendingUpgradeTier: Number.isFinite(Number(champion.pendingUpgradeTier))
                    ? Number(champion.pendingUpgradeTier)
                    : null,
                imageStates: {
                    idle: champion.imageIdleUrl as string,
                    attackFrames: normalizeAttackFrames(champion.imageAttackFrameUrls, champion.imageAttackUrl as string),
                    injured: (champion.imageInjuredUrl || champion.imageDefenseUrl) as string,
                },
                animationQuality: (champion.animationQuality as ChampionAnimationQuality) || DEFAULT_CHAMPION_ANIMATION_QUALITY,
                promptModulesJson: champion.promptModulesJson ?? null,
            };

            setUpdateSourceChampion(sourceData);
            setSelectedChampionType(sourceData.championType);
            setSelectedAnimationQuality(sourceData.animationQuality);
            setGeneratedImageStates((prev) => prev ?? sourceData.imageStates);
            setModuleValues((prev) => ({
                ...prev,
                character: prev.character?.length ? prev.character : [sourceData.name],
            }));
            if (!aiSuggestedPrompt && sourceData.prompt) {
                setAiSuggestedPrompt(sourceData.prompt);
            }

            // Hydratation prioritaire depuis la DB, fallback localStorage pour rétrocompat.
            if (!didHydrateUpdateModules) {
                const dbModules = sourceData.promptModulesJson && typeof sourceData.promptModulesJson === "object"
                    ? sourceData.promptModulesJson
                    : null;

                if (dbModules) {
                    const sourceActiveModules = Array.isArray(dbModules.activeModules) ? dbModules.activeModules : [];
                    const sourceModuleValues = dbModules.moduleValues && typeof dbModules.moduleValues === "object"
                        ? dbModules.moduleValues
                        : {};
                    const sourceModuleImages = dbModules.moduleImages && typeof dbModules.moduleImages === "object"
                        ? dbModules.moduleImages
                        : {};
                    const sourceAiPrompt = typeof dbModules.aiPromptAtGeneration === "string" ? dbModules.aiPromptAtGeneration : "";
                    const sourceGenerationMode = dbModules.generationMode === "ai" ? "ai" : "draft";

                    if (sourceActiveModules.length > 0) setActiveModules(sourceActiveModules);
                    if (Object.keys(sourceModuleValues).length > 0) setModuleValues(sourceModuleValues);
                    if (Object.keys(sourceModuleImages).length > 0) setModuleImages(sourceModuleImages);
                    if (sourceAiPrompt) setAiSuggestedPrompt(sourceAiPrompt);
                    setActivePromptView(sourceGenerationMode);
                } else {
                    const creationHistoryRaw = localStorage.getItem("prompt_builder_history");
                    if (creationHistoryRaw) {
                        try {
                            const creationHistory = JSON.parse(creationHistoryRaw);
                            if (Array.isArray(creationHistory)) {
                                const sourceEntry = creationHistory.find((entry: any) => entry?.dbId === sourceData.id);
                                if (sourceEntry) {
                                    const sourceActiveModules = Array.isArray(sourceEntry.activeModules)
                                        ? sourceEntry.activeModules
                                        : [];
                                    const sourceModuleValues =
                                        sourceEntry.moduleValues && typeof sourceEntry.moduleValues === "object"
                                            ? sourceEntry.moduleValues
                                            : {};
                                    const sourceModuleImages =
                                        sourceEntry.moduleImages && typeof sourceEntry.moduleImages === "object"
                                            ? sourceEntry.moduleImages
                                            : {};
                                    const sourceAiPrompt = typeof sourceEntry.aiPromptAtGeneration === "string"
                                        ? sourceEntry.aiPromptAtGeneration
                                        : "";
                                    const sourceGenerationMode = sourceEntry.generationMode === "ai" ? "ai" : "draft";

                                    if (sourceActiveModules.length > 0) setActiveModules(sourceActiveModules);
                                    if (Object.keys(sourceModuleValues).length > 0) setModuleValues(sourceModuleValues);
                                    if (Object.keys(sourceModuleImages).length > 0) setModuleImages(sourceModuleImages);
                                    if (sourceAiPrompt) setAiSuggestedPrompt(sourceAiPrompt);
                                    setActivePromptView(sourceGenerationMode);
                                }
                            }
                        } catch (error) {
                            console.error("Erreur hydratation modules update:", error);
                        }
                    }
                }
                setDidHydrateUpdateModules(true);
            }
        } catch (error) {
            console.error("Erreur chargement champion source:", error);
        }
    };

    const deleteFromHistory = async (e: React.MouseEvent, entry: HistoryEntry) => {
        e.stopPropagation();
        if (entry.isSource) {
            toast.info("Image source verrouillée en mode update.");
            return;
        }

        // --- CAS 1 : L'IMAGE EST DÉJÀ VALIDÉE (PRISMA) ---
        if (entry.dbId) {
            console.log("Nettoyage local uniquement (Image conservée en DB)");
            // On ne fait PAS d'appel fetch vers /api/image/creation/delete
            // On passe directement à l'étape 3 (Nettoyage UI)
        }

        // --- CAS 2 : L'IMAGE N'EST PAS VALIDÉE ---
        else if (entry.publicIds) {
            try {
                const publicIds = [
                    entry.publicIds.idle,
                    ...(entry.publicIds.attackFrames ?? []),
                    entry.publicIds.injured,
                ].filter((publicId): publicId is string => typeof publicId === "string" && publicId.length > 0);
                await Promise.all(
                    publicIds.map((publicId) =>
                        fetch("/api/image/creation/delete", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ publicId }),
                        })
                    )
                );
                console.log("Images supprimées de Cloudinary car non validées");
            } catch (err) {
                console.error("Erreur suppression Cloudinary:", err);
            }
        }

        // --- ÉTAPE 3 : NETTOYAGE UI & LOCALSTORAGE (Commun aux deux cas) ---
        const newHistory = history.filter(img => img.id !== entry.id);
        setHistory(newHistory);

        if (newHistory.length > 0) {
            localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(newHistory));
        } else {
            localStorage.removeItem(HISTORY_STORAGE_KEY);
        }

        // --- ÉTAPE 4 : RESET SI ACTIF ---
        if (generatedImageStates?.idle === entry.imageStates.idle) {
            if (newHistory.length > 0) {
                restoreConfiguration(newHistory[0]);
            } else {
                resetToDefault();
            }
        }
    };

    const resetToDefault = () => {
        clearAllStates(); // On nettoie tout
        setActivePromptView('draft');
        toast.info("Nouvelle session créée");
    };
    
    const clearAllStates = () => {
        setGeneratedImageStates(null);
        setGeneratedImageId(null);
        setActiveModules([]);
        setModuleValues({});
        setModuleImages({});
        setAiSuggestedPrompt("");
        setSelectedAnimationQuality(DEFAULT_CHAMPION_ANIMATION_QUALITY);
        setIsAiSynced(true); // Par défaut on est synchro
    };

    // Construction du prompt visuel pour l'utilisateur
    const previewPrompt = activeModules
        .map(id => {
            const mod = PROMPT_MODULES.find(m => m.id === id);
            const vals = moduleValues[id];

            if (!mod || !vals || !Array.isArray(vals)) return null;

            const cleanVals = vals.filter(v => v.trim() !== "");
            if (cleanVals.length === 0) return null;

            // Si le module est multiple, on numérote (ex: Personnage 1, Personnage 2)
            if (mod.multiple && cleanVals.length > 1) {
                return cleanVals
                    .map((v, i) => `${mod.label} ${i + 1}: "${v.trim()}"`)
                    .join(" | "); // On utilise un séparateur visuel fort
            }

            // Si c'est un module unique ou un seul élément
            return `${mod.label}: "${cleanVals[0].trim()}"`;
        })
        .filter(Boolean)
        .join(" — ");

    const promptNodes = buildPromptNodes(activeModules, moduleValues);
    const compiledPrompt = compilePrompt(promptNodes);
    const resolvedPromptNodes = resolveConflicts(promptNodes);
    const currentImageData = history.find(img => img.imageStates.idle === generatedImageStates?.idle);

    const handleAction = async () => {
        if (!isAuthenticated) {
            toast.info("Connexion requise", {
                description: "Vous devez vous connecter pour générer un champion.",
            });
            return;
        }

        if (!isUpdateMode && !canCreateSelectedType) {
            const missingText = selectedTypeMissingAssets
                .map((entry) => `${entry.missing} ${REWARD_ASSET_LABELS[entry.asset]}`)
                .join(" · ");
            toast.error(`Assets insuffisants pour ${selectedChampionType}`, {
                description: missingText || "Vous devez jouer des parties pour gagner des rewards.",
            });
            return;
        }

        const promptToSend = activePromptView === 'ai' && aiSuggestedPrompt
            ? aiSuggestedPrompt
            : compiledPrompt;

        // 1. GARDE DE SÉCURITÉ LOCALE
        if (isSubmitting || promptToSend.trim().length < 5) {
            if (promptToSend.trim().length < 5) {
                toast.info("Prompt trop court", { description: "Écrivez au moins 5 caractères." });
            }
            return;
        }

        try {
            setIsSubmitting(true);
            setIsGeneratingImage(true);
            setGeneratedImageId(null);

            const payload = {
                prompt: promptToSend,
                provider: DEFAULT_PROVIDER_ID,
                modelVersion: DEFAULT_MODEL_VERSION,
                animationQuality: selectedAnimationQuality,
                generationMode: activePromptView,
                sourceReferenceUrl: isUpdateMode
                    ? (currentImageData?.imageStates.idle || updateSourceChampion?.imageStates.idle || null)
                    : null,
                imageReferences: Object.entries(moduleImages)
                    .filter(([_, value]) => value !== null)
                    .map(([key, value]) => ({
                        module: key.split('-')[0],
                        base64: value
                    }))
            };

            const res = await fetch("/api/champions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            const data = await res.json();

            // 2. GESTION DES ERREURS VIA LE HOOK
            if (!res.ok) {
                if (res.status === 401) {
                    toast.info("Connexion requise", {
                        description: "Il faut vous connecter pour générer un champion.",
                    });
                    return;
                }
                // notifyError gère automatiquement les 401, 402, 429, etc.
                notifyError(res.status, data.error || data.message);
                // Optionnel : Image d'erreur visuelle dans ton interface
                setGeneratedImageStates({
                    idle: ERROR_IMAGE,
                    attackFrames: [ERROR_IMAGE],
                    injured: ERROR_IMAGE,
                });
                return;
            }

            // 3. SUCCÈS : Notification avec aperçu
            setGeneratedImageStates(data.imageStates);
            notifySuccess("Images du champion générées avec succès !", data.imageStates.idle);
            void loadAiCredits();

            // 4. MISE À JOUR DE L'HISTORIQUE
            const newEntry = {
                id: Date.now(),
                imageStates: data.imageStates,
                promptUsed: promptToSend,
                generationMode: activePromptView,
                activeModules: [...activeModules],
                aiPromptAtGeneration: aiSuggestedPrompt,
                moduleValues: JSON.parse(JSON.stringify(moduleValues)),
                moduleImages: JSON.parse(JSON.stringify(moduleImages)),
                publicIds: data.publicIds,
                animationQuality: selectedAnimationQuality,
                isSource: false,
            };

            setHistory(prev => dedupeHistoryEntries([newEntry, ...prev]));

        } catch (err) {
            console.error("Erreur génération:", err);
            notifyError(500, "Le serveur de génération ne répond pas.");
        } finally {
            setIsSubmitting(false);
            setIsGeneratingImage(false);
        }
    };

    const saveWinnerToDB = async () => {
        if (!generatedImageStates?.idle) return;
        if (!isAuthenticated) {
            toast.info("Connexion requise", {
                description: "Vous devez vous connecter pour valider un champion.",
            });
            return;
        }
        if (!isUpdateMode && !canCreateSelectedType) {
            const missingText = selectedTypeMissingAssets
                .map((entry) => `${entry.missing} ${REWARD_ASSET_LABELS[entry.asset]}`)
                .join(" · ");
            toast.error(`Assets insuffisants pour ${selectedChampionType}`, {
                description: missingText || "Vous devez jouer des parties pour gagner des rewards.",
            });
            return;
        }

        try {
            setIsSubmitting(true);
            const currentImageData = history.find(img => img.imageStates.idle === generatedImageStates.idle);
            const promptModulesPayload = {
                activeModules: currentImageData?.activeModules ?? activeModules,
                moduleValues: currentImageData?.moduleValues ?? moduleValues,
                moduleImages: currentImageData?.moduleImages ?? moduleImages,
                generationMode: currentImageData?.generationMode ?? activePromptView,
                aiPromptAtGeneration: currentImageData?.aiPromptAtGeneration ?? aiSuggestedPrompt,
                promptUsed: currentImageData?.promptUsed || compiledPrompt,
            };
            const endpoint = isUpdateMode ? "/api/champions/update" : "/api/champions/validate";
            const method = isUpdateMode ? "PATCH" : "POST";
            const res = await fetch(endpoint, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    championId: isUpdateMode ? (updatingChampionId ?? updateSourceChampion?.id) : undefined,
                    name: currentImageData?.titre || moduleValues?.character?.[0] || "Champion sans nom",
                    prompt: currentImageData?.promptUsed || compiledPrompt,
                    category: currentImageData?.category || "Autre",
                    championType: isUpdateMode ? (updateSourceChampion?.championType || selectedChampionType) : selectedChampionType,
                    imageStates: generatedImageStates,
                    animationQuality: currentImageData?.animationQuality ?? selectedAnimationQuality,
                    promptModules: promptModulesPayload,
                }),
            });

            const savedData = await res.json();

            // 1. GESTION DES ERREURS VIA LE HOOK
            if (!res.ok) {
                // notifyError gère les 401 (auth), 403 (niveau/slots pleins), etc.
                notifyError(res.status, savedData.error || "Échec de l'enregistrement");
                return;
            }

            // 2. MISE À JOUR DE L'ÉTAT LOCAL
            setGeneratedImageId(savedData.championId);

            setHistory(prev => prev.map(img =>
                img.imageStates.idle === generatedImageStates.idle ? { ...img, dbId: savedData.championId } : img
            ));

            // 3. SUCCÈS : Notification stylisée
            notifySuccess(isUpdateMode ? "Update visuel confirmé" : "Matérialisation confirmée", generatedImageStates.idle);
            if (isUpdateMode) {
                router.push("/champions");
            } else {
                void loadRewards();
            }

        } catch (err) {
            console.error(err);
            notifyError(500, "Connexion perdue avec la base de données.");
        } finally {
            setIsSubmitting(false);
        }
    };

    const confirmSaveWinnerToDB = () => {
        if (!isUpdateMode) {
            void saveWinnerToDB();
            return;
        }

        toast("Confirm upgrade", {
            description: "Use this image as the new champion look?",
            action: {
                label: "Confirm",
                onClick: () => {
                    void saveWinnerToDB();
                },
            },
            cancel: {
                label: "Cancel",
                onClick: () => {},
            },
            duration: 12000,
        });
    };

    const handleKeepLook = async () => {
        if (!isUpdateMode || !updateSourceChampion?.id) return;
        if (!isAuthenticated) {
            toast.info("Connexion requise", {
                description: "Vous devez vous connecter pour résoudre cet upgrade.",
            });
            return;
        }

        try {
            setIsKeepingLook(true);
            const res = await fetch("/api/champions/resolve-upgrade", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    championId: updateSourceChampion.id,
                    choice: "KEEP_LOOK",
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                notifyError(res.status, data?.error || "Impossible de conserver l'apparence.");
                return;
            }

            toast.success("Keep Look applied", {
                description: "Le champion garde son apparence actuelle.",
            });
            void loadRewards();
            router.push("/champions");
        } catch (error) {
            console.error(error);
            notifyError(500, "Connexion perdue avec la base de données.");
        } finally {
            setIsKeepingLook(false);
        }
    };

    // 4. Restauration (C'est ici qu'on répare la vue Historique)
    const restoreConfiguration = (entry: HistoryEntry) => {
        if (!entry) return;
        // 1. ON NETTOIE TOUT AVANT DE CHARGER
        clearAllStates();
        // 2. ON APPLIQUE LES NOUVELLES DONNÉES
        setGeneratedImageStates(entry.imageStates);
        setGeneratedImageId(entry.dbId || null);
        setActiveModules(entry.activeModules || []);
        setModuleValues(entry.moduleValues || {});
        setModuleImages(entry.moduleImages || {});
        setSelectedAnimationQuality(entry.animationQuality || DEFAULT_CHAMPION_ANIMATION_QUALITY);

        // 3. Spécifique au Prompt IA
        setAiSuggestedPrompt(entry.aiPromptAtGeneration || "");
        setIsAiSynced(true);

        // 4. Gestion de la vue
        setActivePromptView(entry.aiPromptAtGeneration ? 'ai' : 'draft');

    };

    const toggleModule = (id: string) => {
        setAiSuggestedPrompt("");
        setIsAiSynced(false); // On marque comme non-synchro au lieu d'effacer
        if (activeModules.includes(id)) {
            setActiveModules(prev => prev.filter(m => m !== id));

            // Nettoyage des valeurs textes
            setModuleValues(prev => {
                const n = { ...prev };
                delete n[id];
                return n;
            });

            // ✨ AJOUT : Nettoyage de TOUTES les images liées à ce module (index 0, 1, 2...)
            setModuleImages(prev => {
                const n = { ...prev };
                Object.keys(n).forEach(key => {
                    if (key.startsWith(`${id}-`)) {
                        delete n[key];
                    }
                });
                return n;
            });

        } else if (activeModules.length < MAX_SLOTS) {
            setActiveModules(prev => [...prev, id]);
            setModuleValues(prev => ({ ...prev, [id]: [""] }));
        }
    };

    const groupedNodes = resolvedPromptNodes.reduce((acc, node) => {
        acc[node.category] = acc[node.category] || [];
        acc[node.category].push(node);
        return acc;
    }, {} as Record<string, PromptNode[]>);

    // Helper pour sauvegarder sans crash

    const safeLocalStorageSetItem = (key: string, value: any) => {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (e: any) {
            if (e.name === 'QuotaExceededError' || e.code === 22) {
                console.warn(`LocalStorage plein (${key}). Tentative de nettoyage...`);

                // Si c'est l'historique qui est trop gros, on le réduit
                if (key === "prompt_builder_history" && Array.isArray(value) && value.length > 5) {
                    const reduced = value.slice(0, 5); // On ne garde que les 5 derniers
                    try {
                        localStorage.setItem(key, JSON.stringify(reduced));
                        console.log("Historique réduit pour faire de la place.");
                    } catch (retryErr) {
                        console.error("Impossible de sauvegarder même après réduction.");
                    }
                } else {
                    console.error("Impossible de sauvegarder : Quota dépassé.");
                }
            }
        }
    };

    const normalizeHistoryEntry = (entry: any): HistoryEntry | null => {
        const fallbackUrl = typeof entry?.url === "string" ? entry.url : null;
        const imageStates = entry?.imageStates;
        const hasValidStates =
            imageStates &&
            typeof imageStates.idle === "string" &&
            normalizeAttackFrames(imageStates.attackFrames, imageStates.attack).length > 0 &&
            (typeof imageStates.injured === "string" || typeof imageStates.defense === "string");

        if (!hasValidStates && !fallbackUrl) {
            return null;
        }

        const normalizedStates: ChampionImageStates = hasValidStates
            ? {
                idle: imageStates.idle,
                attackFrames: normalizeAttackFrames(imageStates.attackFrames, imageStates.attack),
                injured: imageStates.injured ?? imageStates.defense,
            }
            : { idle: fallbackUrl!, attackFrames: [fallbackUrl!], injured: fallbackUrl! };

        return {
            id: Number(entry?.id ?? Date.now()),
            imageStates: normalizedStates,
            promptUsed: entry?.promptUsed ?? "",
            generationMode: entry?.generationMode === "ai" ? "ai" : "draft",
            activeModules: Array.isArray(entry?.activeModules) ? entry.activeModules : [],
            aiPromptAtGeneration: entry?.aiPromptAtGeneration ?? "",
            moduleValues: entry?.moduleValues ?? {},
            moduleImages: entry?.moduleImages ?? {},
            publicIds: entry?.publicIds
                ? {
                    idle: typeof entry.publicIds.idle === "string" ? entry.publicIds.idle : undefined,
                    attackFrames: normalizeAttackFrames(entry.publicIds.attackFrames, entry.publicIds.attack),
                    injured: typeof entry.publicIds.injured === "string" ? entry.publicIds.injured : undefined,
                }
                : undefined,
            dbId: entry?.dbId ?? undefined,
            titre: entry?.titre ?? undefined,
            category: entry?.category ?? undefined,
            tags: Array.isArray(entry?.tags) ? entry.tags : undefined,
            animationQuality: entry?.animationQuality ?? DEFAULT_CHAMPION_ANIMATION_QUALITY,
        };
    };

    // SAUVEGARDE : À chaque fois que l'historique change
    useEffect(() => {
        const dedupedHistory = dedupeHistoryEntries(history);
        if (dedupedHistory.length > 0) {
            safeLocalStorageSetItem(HISTORY_STORAGE_KEY, dedupedHistory);
        }
    }, [history, HISTORY_STORAGE_KEY]);

    // CHARGEMENT DE L'HISTORIQUE
    useEffect(() => {
        const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                const normalized = Array.isArray(parsed)
                    ? parsed.map(normalizeHistoryEntry).filter(Boolean) as HistoryEntry[]
                    : [];
                const dedupedHistory = dedupeHistoryEntries(normalized);
                setHistory(dedupedHistory);
                // Optionnel : charger la dernière image au démarrage
                if (dedupedHistory.length > 0) restoreConfiguration(dedupedHistory[0]);
            } catch (e) {
                console.error("Erreur lecture historique", e);
            }
        }
    }, [HISTORY_STORAGE_KEY]);

    // 1. Charger au démarrage
    useEffect(() => {
        const savedRefImages = localStorage.getItem(REF_IMAGES_STORAGE_KEY);
        if (savedRefImages) {
            try {
                setModuleImages(JSON.parse(savedRefImages));
            } catch (e) {
                console.error("Erreur lecture moduleImages", e);
            }
        }
    }, [REF_IMAGES_STORAGE_KEY]);

    // 2. Sauvegarder à chaque changement
    useEffect(() => {
        safeLocalStorageSetItem(REF_IMAGES_STORAGE_KEY, moduleImages);
    }, [moduleImages, REF_IMAGES_STORAGE_KEY]);

    useEffect(() => {
        void loadRewards();
        void loadAiCredits();
        const onFocus = () => {
            void loadRewards();
            void loadAiCredits();
        };
        const onVisibility = () => {
            if (document.visibilityState === "visible") {
                void loadRewards();
                void loadAiCredits();
            }
        };

        window.addEventListener("focus", onFocus);
        document.addEventListener("visibilitychange", onVisibility);
        return () => {
            window.removeEventListener("focus", onFocus);
            document.removeEventListener("visibilitychange", onVisibility);
        };
    }, [isAuthenticated, isUpdateMode]);

    useEffect(() => {
        if (isUpdateMode) return;
        const billingState = searchParams.get("billing");
        if (!billingState) return;

        if (billingState === "success") {
            toast.success("Paiement confirmé. Vos crédits et ressources ont été mis à jour.");
            void loadRewards();
            void loadAiCredits();
        } else if (billingState === "cancel") {
            toast.info("Paiement annulé. Vous pouvez réessayer depuis la boutique.");
        }

        const nextParams = new URLSearchParams(searchParams.toString());
        nextParams.delete("billing");
        nextParams.delete("pack");
        const nextQuery = nextParams.toString();
        router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname);
    }, [isUpdateMode, pathname, router, searchParams]);

    useEffect(() => {
        void loadUpdateSourceChampion();
    }, [isUpdateMode, updatingChampionId]);

    useEffect(() => {
        if (!isUpdateMode) return;
        setDidHydrateUpdateModules(false);
    }, [isUpdateMode, updatingChampionId]);

    useEffect(() => {
        if (!isUpdateMode || !updateSourceChampion) return;
        setHistory((prev) => {
            const sourceEntry: HistoryEntry = {
                id: -1,
                imageStates: updateSourceChampion.imageStates,
                promptUsed: updateSourceChampion.prompt,
                generationMode: "draft",
                activeModules: [],
                aiPromptAtGeneration: "",
                moduleValues: {},
                moduleImages: {},
                dbId: updateSourceChampion.id,
                titre: updateSourceChampion.name,
                category: updateSourceChampion.category,
                animationQuality: updateSourceChampion.animationQuality,
                isSource: true,
            };
            const withoutEquivalentSource = prev.filter(
                (item) => getHistoryEntryFingerprint(item) !== getHistoryEntryFingerprint(sourceEntry)
            );
            if (withoutEquivalentSource.some((item) => item.isSource)) {
                return withoutEquivalentSource;
            }
            return dedupeHistoryEntries([sourceEntry, ...withoutEquivalentSource]);
        });
    }, [isUpdateMode, updateSourceChampion]);

    // On calcule la longueur totale des caractères saisis (hors palette)
    const totalCharacterCount = Object.entries(moduleValues)
        .filter(([id]) => id !== 'colorPalette')
        .reduce((count, [_, values]) => {
            // On joint toutes les valeurs d'un module et on compte les lettres
            return count + values.join("").trim().length;
        }, 0);

    // Seuil de caractères requis
    const CHARS_REQUIRED = 100;
    const isTextDetailedEnough = totalCharacterCount >= CHARS_REQUIRED;

    // qui n'est PAS la palette et qui a du texte.
    const hasRealContent = activeModules.some(id => {
        if (id === 'colorPalette') return false; // On ignore la palette pour l'activation
        const vals = moduleValues[id] || [];
        return vals.some(v => v.trim().length > 0);
    });

    // En mode update, la présence du champion source suffit à autoriser une nouvelle génération.
    const hasUpdateSourceContext = isUpdateMode && Boolean(updateSourceChampion?.imageStates.idle);
    // Le bouton s'active si on a du contenu réel, un prompt IA, ou une base valide en mode update.
    const isReadyToGenerate =
        hasRealContent ||
        compiledPrompt.trim().length >= 5 ||
        (activePromptView === 'ai' && aiSuggestedPrompt.length > 0) ||
        hasUpdateSourceContext;
    const isErrorState = generatedImageStates?.idle === ERROR_IMAGE;
    const wallet = rewardsData?.wallet ?? { GOLD: 0, ESSENCE: 0, DIAMOND: 0 };
    const selectedTypeCost = rewardsData?.craftCosts?.[selectedChampionType] ?? CHAMPION_CRAFT_COSTS[selectedChampionType];
    const freeCraftByType = rewardsData?.freeCraftRemaining ?? {
        CUTIE: 0,
        GUERRIER: 0,
        MONSTRE: 0,
        DRAGON: 0,
        GOD: 0,
    };

    const getFreeCraftRemainingForType = (type: ChampionCraftType) => {
        return Math.max(0, freeCraftByType[type] ?? 0);
    };

    const getMaxCraftableCount = (cost: Partial<Record<RewardAssetType, number>>): number => {
        const requiredAssets = REWARD_ASSET_ORDER.filter((asset) => (cost?.[asset] ?? 0) > 0);
        if (requiredAssets.length === 0) return 0;
        const counts = requiredAssets.map((asset) => {
            const required = cost?.[asset] ?? 0;
            if (required <= 0) return Infinity;
            return Math.floor((wallet?.[asset] ?? 0) / required);
        });
        return Math.max(0, Math.min(...counts));
    };

    const getMissingAssets = (cost: Partial<Record<RewardAssetType, number>>) => {
        return REWARD_ASSET_ORDER
            .map((asset) => {
                const required = cost?.[asset] ?? 0;
                if (required <= 0) return null;
                const current = wallet?.[asset] ?? 0;
                if (current >= required) return null;
                return { asset, missing: required - current };
            })
            .filter(Boolean) as Array<{ asset: RewardAssetType; missing: number }>;
    };

    const selectedTypeMissingAssets = getMissingAssets(selectedTypeCost);
    const selectedTypeFreeCraftRemaining = getFreeCraftRemainingForType(selectedChampionType);
    const hasSelectedTypeFreeCraft = selectedTypeFreeCraftRemaining > 0;
    const canCreateSelectedType = hasSelectedTypeFreeCraft || selectedTypeMissingAssets.length === 0;
    const updateUpgradesRemaining = updateSourceChampion
        ? Math.max(0, updateSourceChampion.level - updateSourceChampion.appearanceUpdatesUsed)
        : 0;
    const hasPendingUpgradeLock = Boolean(updateSourceChampion?.pendingUpgradeTier);
    const canUpdateChampion = !isUpdateMode || hasPendingUpgradeLock || updateUpgradesRemaining > 0;
    const selectedAnimationPreset = getChampionAnimationPreset(selectedAnimationQuality);
    const canAffordChampionGenerate = (aiCredits ?? 0) >= selectedAnimationPreset.aiCreditCost;
    const canAffordPromptEnhance = (aiCredits ?? 0) >= AI_CREDIT_COSTS.ENHANCE_PROMPT;

    return (
        <main className="max-w-[1350px] mx-auto bg-[#1c1e26] rounded-md overflow-hidden shadow-2xl border border-gray-800 my-10">
            {isUpdateMode && (
                <section className="mx-5 mt-6 rounded-sm border border-cyan-400/40 bg-cyan-500/10 px-4 py-3">
                    <div className="text-[11px] font-mono uppercase tracking-[0.15em] text-cyan-200">
                        Mode Update Champion
                    </div>
                </section>
            )}

            <section className="mx-5 mt-8 mb-6 flex flex-col md:flex-row gap-4 items-stretch">
                <div className={cn(
                    "flex-shrink-0 space-y-2 bg-[#24262E] p-3 rounded-sm",
                    isUpdateMode ? "flex-1" : "flex-1 md:flex-[1.6]"
                )}>
                    <div className="flex justify-between items-center px-1">
                        <span className="text-[9px] font-mono text-gray-500 uppercase tracking-widest">
                            {isUpdateMode ? "Update Session" : "Historique Session"}
                        </span>
                        <div className="flex items-center gap-2">
                            <span className="text-[9px] font-mono text-gray-500 uppercase">OpenAI · {DEFAULT_MODEL_VERSION}</span>
                            <span className="text-[9px] font-mono text-[#5AA3CB]">{history.length} images</span>
                        </div>
                    </div>

                    <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar no-scrollbar">
                        <button
                            onClick={resetToDefault}
                            title="Recommencer à zéro"
                            className="cursor-pointer w-16 h-16 rounded border border-dashed border-gray-500 
                          flex flex-col items-center justify-center text-gray-500 
                          hover:border-[#5AA3CB] hover:text-[#5AA3CB] hover:bg-[#5AA3CB]/5 
                          transition-all flex-shrink-0 group"
                        >
                            <Pencil size={14} className="group-hover:scale-110 transition-transform" />
                            <span className="text-[8px] mt-1 font-mono uppercase">New</span>
                        </button>

                        {history.map((entry) => (
                            <div key={entry.id} className="relative group flex-shrink-0">
                                <button
                                    onClick={() => restoreConfiguration(entry)}
                                    className={cn(
                                        "cursor-pointer relative w-16 h-16 rounded-md overflow-hidden border-2 transition-all",
                                        generatedImageStates?.idle === entry.imageStates.idle
                                            ? "border-[#5AA3CB] shadow-[0_0_10px_rgba(90,163,203,0.4)]"
                                            : "border-gray-800 hover:border-gray-600"
                                    )}
                                >
                                    <Image src={entry.imageStates.idle} alt="History" fill className="object-cover" />
                                    {entry.isSource && (
                                        <span className="absolute bottom-1 left-1 rounded bg-cyan-500/70 px-1 py-0.5 text-[7px] font-mono uppercase text-white">
                                            Source
                                        </span>
                                    )}
                                </button>

                                {!entry.isSource && (
                                    <button
                                        onClick={(e) => deleteFromHistory(e, entry)}
                                        className="cursor-pointer absolute -top-1 -right-1 bg-gray-600 text-white rounded-full w-5 h-5 flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity z-10 hover:bg-gray-500 scale-90 hover:scale-110"
                                    >
                                        <Trash2 size={10} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                 {/* partie droite */}

                {!isUpdateMode && (
                <div className="w-full md:w-[320px] md:min-w-[320px] md:max-w-[360px] rounded-sm border border-gray-800 bg-[#1a1c24] p-4 space-y-4">
                    <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                            <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-gray-500">
                                Assets
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setShowFreeCraftPanel((prev) => !prev)}
                                    className={cn(
                                        "rounded-sm border px-2 py-1 text-[9px] font-mono uppercase tracking-[0.1em] transition-colors",
                                        showFreeCraftPanel
                                            ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                                            : "border-white/15 bg-white/5 text-slate-300 hover:text-white"
                                    )}
                                >
                                    Free Generate
                                </button>
                                <Link
                                    href="/billing"
                                    className="rounded-sm border border-cyan-400/40 bg-cyan-500/10 px-2 py-1 text-[9px] font-mono uppercase tracking-[0.1em] text-cyan-200 hover:bg-cyan-400 hover:text-slate-900 transition-colors"
                                >
                                    Acheter
                                </Link>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-2">
                            {REWARD_ASSET_ORDER.map((assetType) => {
                                const amount = rewardsData?.wallet?.[assetType] ?? 0;
                                const meta = rewardsData?.assetMeta?.[assetType];
                                const fallbackImage =
                                    assetType === "GOLD"
                                        ? "/reward/gold.png"
                                        : assetType === "ESSENCE"
                                            ? "/reward/silver.png"
                                            : "/reward/blue_diamond.png";
                                return (
                                    <div
                                        key={assetType}
                                        className="rounded-sm border border-white/10 bg-black/40 p-3 flex items-center gap-3"
                                    >
                                        <div className="relative w-12 h-12 shrink-0">
                                            <Image src={meta?.image || fallbackImage} alt={meta?.label || assetType} fill className="object-contain" />
                                        </div>

                                        <div className="flex min-w-0 flex-col">
                                            <span className="text-[9px] font-mono text-gray-300 uppercase">{meta?.label || REWARD_ASSET_LABELS[assetType]}</span>
                                            <span className="text-lg font-black text-white">{isRewardsLoading ? "..." : amount}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {showFreeCraftPanel && (
                        <div className="rounded-sm border border-white/10 bg-black/20 p-3">
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                                {CRAFT_ORDER.map((type) => {
                                    const remaining = getFreeCraftRemainingForType(type);
                                    return (
                                        <div
                                            key={type}
                                            className={cn(
                                                "rounded-sm border p-2 bg-black/40",
                                                remaining > 0 ? "border-emerald-400/30" : "border-white/10"
                                            )}
                                        >
                                            <div className="text-[9px] font-mono uppercase text-gray-300">{type}</div>
                                            <div className={cn("text-sm font-black", remaining > 0 ? "text-emerald-300" : "text-gray-400")}>
                                                {isRewardsLoading ? "..." : `x${remaining}`}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
                )}
            </section>


            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[900px] lg:h-[calc(100vh-200px)] ">
                {/* COLONNE GAUCHE : VISUEL */}
                <div className="lg:col-span-5 flex flex-col overflow-hidden p-6 border-r border-gray-800 space-y-6 bg-black/20 h-full">

                    {/* 1. APERÇU DES 3 ÉTATS: IDLE EN HAUT, ATTACK/BLESSÉ EN BAS */}
                    <div className="relative aspect-square rounded-lg overflow-hidden bg-black/40 border border-gray-700 shadow-inner flex-shrink-0">

                        {/* --- LOADER OVERLAY --- */}
                        {isGeneratingImage && (
                            <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm">
                                <div className="relative">
                                    {/* Cercle pulsant en fond */}
                                    <div className="absolute inset-0 rounded-full bg-[#5AA3CB]/20 animate-ping" />
                                    {/* Spinner principal */}
                                    <RefreshCw size={40} className="text-[#5AA3CB] animate-spin relative z-10" />
                                </div>
                                <div className="mt-4 flex flex-col items-center gap-1">
                                    <span className="text-[10px] font-mono font-bold text-[#5AA3CB] uppercase tracking-[0.2em] animate-pulse">
                                        Génération en cours
                                    </span>
                                    <div className="flex gap-1">
                                        <span className="w-1 h-1 bg-[#5AA3CB] rounded-full animate-bounce [animation-delay:-0.3s]" />
                                        <span className="w-1 h-1 bg-[#5AA3CB] rounded-full animate-bounce [animation-delay:-0.15s]" />
                                        <span className="w-1 h-1 bg-[#5AA3CB] rounded-full animate-bounce" />
                                    </div>
                                </div>
                            </div>
                        )}


                        {/* BADGE DE MOTEUR ET MODE (Caché pendant le chargement pour plus de clarté) */}
                        {generatedImageStates && !isGeneratingImage && !isErrorState && (
                            <div className="absolute top-3 left-3 z-30 flex gap-1 pointer-events-none">
                                <div className="flex items-center gap-1.5 bg-black/60 backdrop-blur-md border border-white/10 px-2 py-1 rounded-md shadow-xl">
                                    {currentImageData?.generationMode === 'ai' ? (
                                        <Sparkles size={10} className="text-purple-400" />
                                    ) : (
                                        <User size={10} className="text-[#5AA3CB]" />
                                    )}
                                    <span className="text-[9px] font-bold text-white uppercase tracking-wider">
                                        {currentImageData?.generationMode === 'ai' ? "AI ENHANCED" : "USER PROMPT"}
                                    </span>
                                </div>
                                {/* Badge de version */}
                                <div className="w-fit bg-black/60 backdrop-blur-md px-2 py-0.5 rounded-sm border border-white/20 shadow-lg">
                                    <span className="text-[8px] font-mono font-black text-white uppercase">
                                        {DEFAULT_MODEL_VERSION}
                                    </span>
                                </div>
                            </div>
                        )}

                        {/* BOUTON DE SÉLECTION (Le Winner) - Caché pendant le chargement */}
                        {/* BOUTON DE SÉLECTION (Le Winner) */}

                        {generatedImageStates && !isGeneratingImage && !isErrorState && (
                            <div className="absolute top-2 right-2 z-30 flex gap-2">
                                {isUpdateMode && hasPendingUpgradeLock && currentImageData?.isSource && (
                                    <Button
                                        onClick={handleKeepLook}
                                        disabled={isSubmitting || isKeepingLook}
                                        className={cn(
                                            "cursor-pointer transition-all duration-300 transform scale-90 group-hover:scale-100 flex items-center gap-2 px-4 h-10 rounded-full font-bold text-[10px] uppercase tracking-wider text-white border border-white/15 bg-black/65 shadow-2xl hover:bg-black/80",
                                            (isSubmitting || isKeepingLook) && "opacity-90 cursor-default"
                                        )}
                                    >
                                        {isKeepingLook ? (
                                            <><RefreshCw size={16} className="animate-spin" /> Keep Look...</>
                                        ) : (
                                            <><Check size={16} /> Keep Look</>
                                        )}
                                    </Button>
                                )}
                                <Button
                                    onClick={confirmSaveWinnerToDB}
                                    disabled={isSubmitting || isKeepingLook || !!generatedImageId || !canUpdateChampion}
                                    className={cn(
                                        "cursor-pointer transition-all duration-300 transform scale-90 group-hover:scale-100 flex items-center gap-2 px-4 h-10 rounded-full font-bold text-[10px] uppercase tracking-wider text-white border-none shadow-2xl bg-gradient-to-br from-[#5865F2] to-[#5AA3CB]",
                                        (isKeepingLook || generatedImageId || !canUpdateChampion) && "opacity-90 cursor-default"
                                    )}
                                >
                                    {isSubmitting ? "Enregistrement..." : generatedImageId ? (
                                        <><CheckCircle2 size={16} /> Validée</>
                                    ) : (
                                        <><Star size={16} /> Valider l'image</>
                                    )}
                                </Button>
                            </div>
                        )}

                        <div className={cn("grid h-full gap-2 p-2", isGeneratingImage ? "blur-sm brightness-50" : "")}>
                            <div className="relative h-full bg-black/40 overflow-hidden rounded-md border border-gray-700">
                                <div className="pointer-events-none absolute inset-0 z-0">
                                    <div className="absolute inset-[10%] rounded-full bg-cyan-400/40 blur-[64px]" />
                                </div>
                                <Image
                                    src={generatedImageStates?.idle ?? defaultCoverImage}
                                    alt="Champion idle"
                                    fill
                                    className="relative z-10 object-contain bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.22),transparent_72%)]"
                                />
                                <span className="absolute left-2 top-2 rounded bg-black/65 px-2 py-0.5 text-[8px] font-mono uppercase tracking-widest text-cyan-300">
                                    Pose
                                </span>
                            </div>
                            <div className="grid h-[42%] grid-cols-2 gap-2">
                                <div className="relative bg-black/40 overflow-hidden rounded-md border border-gray-700">
                                    <div className="pointer-events-none absolute inset-0 z-0">
                                        <div className="absolute inset-[12%] rounded-full bg-rose-400/40 blur-[64px]" />
                                    </div>
                                    <Image
                                        src={getPrimaryAttackFrame(generatedImageStates) ?? defaultCoverImage}
                                        alt="Champion attack"
                                        fill
                                        className="relative z-10 object-contain bg-[radial-gradient(circle_at_center,rgba(248,113,113,0.24),transparent_72%)]"
                                    />
                                    <span className="absolute left-2 top-2 rounded bg-black/65 px-2 py-0.5 text-[8px] font-mono uppercase tracking-widest text-rose-300">
                                        Attaque
                                    </span>
                                    {generatedImageStates?.attackFrames?.length ? (
                                        <span className="absolute right-2 top-2 rounded bg-black/65 px-2 py-0.5 text-[8px] font-mono uppercase tracking-widest text-rose-200">
                                            {generatedImageStates.attackFrames.length} frames
                                        </span>
                                    ) : null}
                                </div>

                                <div className="bg-black/40 relative overflow-hidden rounded-md border border-gray-700">
                                    <div className="pointer-events-none absolute inset-0 z-0">
                                        <div className="absolute inset-[12%] rounded-full bg-blue-400/40 blur-[64px]" />
                                    </div>
                                    <Image
                                        src={generatedImageStates?.injured ?? defaultCoverImage}
                                        alt="Champion injured"
                                        fill
                                        className="relative z-10 object-contain bg-[radial-gradient(circle_at_center,rgba(96,165,250,0.24),transparent_72%)]"
                                    />
                                    <span className="absolute left-2 top-2 rounded bg-black/65 px-2 py-0.5 text-[8px] font-mono uppercase tracking-widest text-blue-300">
                                        Blessé
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 2. ZONE de PROMPT DE CONFIGURATION (Prend le reste et autorise le scroll) */}
                    <div className="flex-1 flex flex-col min-h-0 space-y-3">
                        {/* --- HEADER AVEC LES DEUX BOUTONS (Switch) --- */}
                        <div className="flex items-center justify-between flex-shrink-0">
                            <div className="flex bg-black/40 p-1 rounded-lg border border-gray-800">

                                <button
                                    onClick={() => setActivePromptView('draft')}
                                    className={cn(
                                        "cursor-pointer flex items-center gap-2 px-3 py-1 rounded-md transition-all text-[10px] font-bold uppercase tracking-tighter",
                                        activePromptView === 'draft' ? "bg-[#5AA3CB] text-white" : "text-gray-500 hover:text-gray-300"
                                    )}
                                >
                                    <User size={14} /> BY ME
                                </button>

                                <button
                                    onClick={handleSwitchToAi} // Utilise la fonction avec la condition intégrée
                                    title={!isTextDetailedEnough ? `Écrivez au moins ${CHARS_REQUIRED} caractères` : ""}
                                    className={cn(
                                        "cursor-pointer flex items-center gap-2 px-3 py-1 rounded-md transition-all text-[10px] font-bold uppercase tracking-tighter",
                                        activePromptView === 'ai'
                                            ? "bg-gray-600 text-white shadow-[0_0_10px_rgba(147,51,234,0.3)]"
                                            : "text-gray-500 hover:text-gray-300",
                                        !isTextDetailedEnough && "opacity-50 cursor-not-allowed saturate-0"
                                    )}
                                >
                                    <Bot size={14} />
                                    BY IA
                                </button>
                                {!isUpdateMode && isAuthenticated && !isAiCreditsLoading && !canAffordPromptEnhance && (
                                    <Link
                                        href="/billing"
                                        className="ml-2 text-[9px] font-mono uppercase tracking-[0.12em] text-rose-300 hover:text-rose-200"
                                    >
                                        + credits IA
                                    </Link>
                                )}

                            </div>
                            <Button variant="ghost" size="sm" onClick={copyToClipboard} className="h-7 cursor-pointer text-[10px] text-gray-400">
                                {hasCopied ? (
                                    <>
                                        <Check size={12} className="mr-2 text-green-400" />
                                        <span className="text-green-400">COPIÉ !</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy size={12} className="mr-2" /> COPIER
                                    </>
                                )}
                            </Button>
                        </div>

                        {/* --- LE SLIDER CONTAINER --- */}

                        <div className="relative flex-1 overflow-hidden rounded-md border border-gray-700 bg-black/60">
                            <div
                                className="flex h-full transition-transform duration-500 ease-in-out"
                                style={{ transform: activePromptView === 'draft' ? 'translateX(0%)' : 'translateX(-100%)' }}
                            >

                                {/* SLIDE 1 : BROUILLON prompt review (Largeur 100%) */}

                                <div className="min-w-full h-full p-4 overflow-y-auto custom-scrollbar text-xs font-mono leading-relaxed space-y-3">
                                    {Object.entries(groupedNodes).length === 0 && (
                                        <span className="italic text-gray-500 text-[10px]">En attente d'instructions...</span>
                                    )}

                                    {Object.entries(groupedNodes).map(([category, nodes]) => (
                                        <div key={category} className="border-b border-white/5 pb-2 last:border-0">
                                            <div className="text-[9px] uppercase tracking-widest text-gray-500 mb-2 font-bold">{category}</div>
                                            <ul className="space-y-1">
                                                {nodes.map((node, idx) => {
                                                    // On génère la clé de l'image (doit correspondre à celle de handleImageUpload)
                                                    const imageKey = `${node.moduleId}-${node.index || 0}`;
                                                    const hasImage = moduleImages[imageKey];

                                                    return (
                                                        <li key={node.id} className={cn(
                                                            "flex items-center gap-3 p-1 rounded-sm transition-colors",
                                                            node.enabled ? "text-blue-300" : "text-gray-500 line-through"
                                                        )}>
                                                            <span className="opacity-50 flex-shrink-0">•</span>

                                                            {/* --- VIGNETTE DE L'IMAGE (Si elle existe) --- */}
                                                            {hasImage && node.enabled && (
                                                                <div className="relative w-8 h-8 rounded border border-blue-500/30 overflow-hidden flex-shrink-0 bg-black shadow-lg shadow-blue-500/10">
                                                                    <Image
                                                                        src={hasImage}
                                                                        alt="Ref"
                                                                        fill
                                                                        className="object-cover opacity-80 hover:opacity-100 transition-opacity"
                                                                    />
                                                                    <div className="absolute inset-0 bg-blue-500/10 mix-blend-overlay" />
                                                                </div>
                                                            )}

                                                            <span className="flex-1">{node.value}</span>

                                                            {/* --- PETIT BADGE IMAGE --- */}
                                                            {hasImage && node.enabled && (
                                                                <span className="text-[8px] bg-blue-500/20 text-blue-400 px-1 rounded font-bold uppercase tracking-tighter">
                                                                    IMG REF
                                                                </span>
                                                            )}
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        </div>
                                    ))}
                                </div>

                                {/* SLIDE 2 : IA (Largeur 100%) */}

                                <div className="min-w-full h-full flex flex-col bg-purple-900/10">

                                    {/* ZONE DE CONTENU (qui scroll si le texte est long) */}
                                    <div className="flex-1 overflow-y-auto custom-scrollbar p-4 text-xs font-mono leading-relaxed">
                                        {!aiSuggestedPrompt && isGeneratingAi ? (
                                            <div className="flex flex-col items-center justify-center h-full space-y-3">
                                                <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                                                <p className="text-[10px] uppercase text-purple-400 animate-pulse">L'IA sublime votre création...</p>
                                            </div>
                                        ) : (
                                            <div className="text-purple-100 italic">
                                                <div className="text-[9px] uppercase tracking-widest text-gray-500 mb-4 font-bold">Version IA Optimisée</div>
                                                <div className="leading-relaxed">
                                                    {aiSuggestedPrompt || (
                                                        <div className="flex flex-col items-center justify-center h-full space-y-3">
                                                            <Bot size={50} className="text-purple-400/50" />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* FOOTER FIXE (reste en bas, avec couleur subtile) */}
                                    {aiSuggestedPrompt && !isGeneratingAi && (
                                        <div className="p-2 bg-purple-950/20 border-t border-purple-900/30">
                                            <button
                                                onClick={() => setIsAiSettingsOpen(true)}
                                                className="w-full flex items-center justify-center gap-2 text-[9px] text-purple-400 hover:text-purple-200 transition-colors uppercase font-bold tracking-widest"
                                            >
                                                <RefreshCw size={10} />
                                                CONFIGURER ET RE-GÉNÉRER
                                            </button>
                                        </div>
                                    )}
                                    
                                </div>

                            </div>
                        </div>
                    </div>
                </div>

                {/* COLONNE DROITE : MODULES */}
                <div className="lg:col-span-7  p-6 space-y-8 overflow-y-auto h-full bg-[#1c1e26] border-t border-gray-800">
                    <section>
                        <h4 className="text-[10px] font-mono text-blue-400 uppercase mb-4 tracking-widest text-center">Modules Disponibles ({activeModules.length}/{MAX_SLOTS})</h4>
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                            {PROMPT_MODULES.map(module => {
                                const Icon = module.icon;
                                const isActive = activeModules.includes(module.id);
                                return (
                                    <button
                                        key={module.id}
                                        disabled={!isActive && activeModules.length >= MAX_SLOTS}
                                        onClick={() => toggleModule(module.id)}
                                        className={`cursor-pointer flex flex-col 
                                  items-center p-4 rounded-lg border transition-all duration-300 ${isActive
                                                ? "bg-gradient-to-br from-[#5865F2] to-[#5AA3CB] border-white text-white scale-105 shadow-lg"
                                                : "bg-[#24262E] border-gray-700 text-white/60 hover:border-gray-500 hover:text-white"
                                            }`}
                                    >
                                        <Icon size={20} />
                                        <span className="text-[9px] mt-2 font-bold uppercase">{module.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>

                    <section className="space-y-4">
                        <h4 className="text-[10px] font-mono text-blue-400 uppercase mb-2 tracking-widest">Édition des détails</h4>

                        {isUpdateMode ? (
                            <div className="rounded-lg border border-blue-400/30 bg-blue-500/10 p-4 space-y-2">
                                <label className="text-[10px] text-blue-400 font-mono flex items-center gap-2 uppercase tracking-widest">
                                    <Package size={12} /> Type verrouillé
                                </label>
                                <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-white">
                                    {updateSourceChampion?.championType || selectedChampionType}
                                </div>
                                <div className="text-[10px] font-mono text-blue-400">
                                    {canUpdateChampion
                                        ? `Upgrades restants: ${updateUpgradesRemaining}`
                                        : "Aucun upgrade restant pour ce champion."}
                                </div>
                            </div>
                        ) : (
                            <div className="rounded-lg border border-gray-700 bg-[#24262E] p-4 space-y-2">
                                <label className="text-[10px] text-blue-400 font-mono flex items-center gap-2 uppercase tracking-widest">
                                    <Package size={12} /> Type à Générer
                                </label>
                                <div className="relative">
                                    <Package size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-400/80 pointer-events-none" />
                                    <select
                                        value={selectedChampionType}
                                        onChange={(e) => setSelectedChampionType(e.target.value as ChampionCraftType)}
                                        className="w-full h-10 rounded-md border border-gray-600 bg-black/40 pl-9 pr-9 text-[11px] font-mono text-white uppercase tracking-[0.08em] outline-none transition-colors focus:border-blue-400/70 focus:ring-1 focus:ring-blue-400/25 appearance-none"
                                    >
                                        {CRAFT_ORDER.map((type) => {
                                            const cost = rewardsData?.craftCosts?.[type] ?? CHAMPION_CRAFT_COSTS[type];
                                            const craftableCount = getMaxCraftableCount(cost);
                                            const missingAssets = getMissingAssets(cost);
                                            const freeRemaining = getFreeCraftRemainingForType(type);
                                            const status =
                                                freeRemaining > 0
                                                    ? `Gratuit x${freeRemaining}`
                                                    : missingAssets.length === 0
                                                        ? `Générable x${craftableCount}`
                                                        : `Manque ${missingAssets[0].missing} ${REWARD_ASSET_LABELS[missingAssets[0].asset]}`;
                                            return (
                                                <option key={type} value={type}>
                                                    {type} {"->"} {status}
                                                </option>
                                            );
                                        })}
                                    </select>
                                    <ChevronsUpDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-400/60 pointer-events-none" />
                                </div>

                                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-blue-400">
                                    {canCreateSelectedType
                                        ? hasSelectedTypeFreeCraft
                                            ? `TYPE ${selectedChampionType} DISPONIBLE: GRATUIT X${selectedTypeFreeCraftRemaining}`
                                            : `TYPE ${selectedChampionType} DISPONIBLE`
                                        : `TYPE ${selectedChampionType} BLOQUÉ: ${selectedTypeMissingAssets.map((entry) => `${entry.missing} ${REWARD_ASSET_LABELS[entry.asset]}`).join(" · ")}`}
                                </div>
                                
                            </div>
                        )}

                        <div className="rounded-lg border border-gray-700 bg-[#24262E] p-4 space-y-3">
                            <label className="text-[10px] text-blue-400 font-mono flex items-center gap-2 uppercase tracking-widest">
                                <Zap size={12} /> Qualité animation attack
                            </label>
                            <div className="relative">
                                <Zap size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-400/80 pointer-events-none" />
                                <select
                                    value={selectedAnimationQuality}
                                    onChange={(e) => setSelectedAnimationQuality(e.target.value as ChampionAnimationQuality)}
                                    className="w-full h-10 rounded-md border border-gray-600 bg-black/40 pl-9 pr-9 text-[11px] font-mono text-white uppercase tracking-[0.08em] outline-none transition-colors focus:border-blue-400/70 focus:ring-1 focus:ring-blue-400/25 appearance-none"
                                >
                                    {Object.values(CHAMPION_ANIMATION_PRESETS).map((preset) => (
                                        <option key={preset.quality} value={preset.quality}>
                                            {preset.label} {"->"} {preset.attackFrameCount} frames · {preset.aiCreditCost} IA
                                        </option>
                                    ))}
                                </select>
                                <ChevronsUpDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-400/60 pointer-events-none" />
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-blue-400 sm:grid-cols-4">
                                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                                    Idle: <span className="font-black text-white">1</span>
                                </div>
                                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                                    Attack: <span className="font-black text-white">{selectedAnimationPreset.attackFrameCount}</span>
                                </div>
                                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                                    Injured: <span className="font-black text-white">1</span>
                                </div>
                                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                                    Total: <span className="font-black text-white">{selectedAnimationPreset.totalImageCount}</span>
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-3 rounded border border-blue-400/20 bg-blue-500/5 px-3 py-2">
                                <div>
                                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-blue-400">
                                        {selectedAnimationPreset.label}
                                    </div>
                                    <div className="text-[10px] font-mono text-white/80">
                                        {selectedAnimationPreset.description}
                                    </div>
                                </div>
                                <div className="text-right text-[10px] font-mono uppercase tracking-[0.08em] text-blue-400">
                                    Coût IA
                                    <div className="text-sm font-black text-white">{selectedAnimationPreset.aiCreditCost}</div>
                                </div>
                            </div>
                        </div>






                        {activeModules.length === 0 && (
                            <div className="text-center py-20 border-2 border-dashed border-gray-800 rounded-xl text-blue-400/70 font-mono text-xs">
                                SÉLECTIONNEZ UN MODULE POUR COMMENCER L'ÉDITION
                            </div>
                        )}



                        <div className="grid gap-4">
                            {activeModules.map((id) => {
                                const mod = PROMPT_MODULES.find((m) => m.id === id)!;
                                // On s'assure que values est toujours un tableau
                                const values = Array.isArray(moduleValues[id]) ? moduleValues[id] : [""];
                                const options = SELECT_OPTIONS[id] || [];

                                return (
                                    <div key={id} className="bg-[#24262E] p-4 rounded-lg border border-gray-700 space-y-3">
                                        {/* HEADER DU MODULE - ICI ON AJOUTE LA POUBELLE GÉNÉRALE */}
                                        <div className="flex justify-between items-center">
                                            <div className="flex items-center gap-3">
                                                <label className="text-[10px] text-blue-400 font-mono flex items-center gap-2 uppercase tracking-widest">
                                                    <mod.icon size={12} /> {mod.label}
                                                </label>

                                                {/* 🗑️ NOUVEAU : BOUTON SUPPRIMER POUR TOUT LE MODULE (Surtout pour Tags) */}
                                                <button
                                                    onClick={() => toggleModule(id)}
                                                    className="text-white/35 hover:text-blue-400 transition-colors"
                                                    title="Supprimer le module"
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            </div>

                                            {mod.multiple && id !== "tags" && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => addSubSlot(id)}
                                                    className="h-6 text-[9px] bg-blue-500/10 text-blue-400 hover:bg-blue-500/20"
                                                >
                                                    + AJOUTER
                                                </Button>
                                            )}
                                        </div>

                                        {/* SLOTS D'ÉDITION (Reste du code inchangé...) */}
                                        <div className="space-y-3">
                                            {id === "tags" ? (
                                                <div className="flex flex-wrap gap-2 p-2.5 bg-black/40 border border-gray-800 rounded-md min-h-[45px] focus-within:border-[#5AA3CB]/50 transition-all">
                                                    {values.filter(t => t !== "").map((tag, tagIdx) => (
                                                        <span
                                                            key={tagIdx}
                                                            className="flex items-center gap-1.5 bg-[#5AA3CB]/10 text-blue-400 text-[10px] font-mono px-2 py-1 rounded border border-[#5AA3CB]/20 animate-in zoom-in-95"
                                                        >
                                                            {tag}
                                                            <button
                                                                onClick={() => removeSubSlot(id, tagIdx)}
                                                                className="hover:text-white cursor-pointer"
                                                            >
                                                                <X size={10} />
                                                            </button>
                                                        </span>
                                                    ))}

                                                    {values.length < 20 && (
                                                        <input
                                                            type="text"
                                                            placeholder={values.length === 1 && values[0] === "" ? "Tapez un mot + virgule..." : ""}
                                                            className="flex-1 bg-transparent border-none outline-none text-white text-[11px] font-mono min-w-[120px] placeholder:text-white/35"
                                                            onKeyDown={(e) => {
                                                                const input = e.currentTarget;
                                                                const val = input.value.trim().replace(",", "");

                                                                if ((e.key === "," || e.key === "Enter") && val !== "") {
                                                                    e.preventDefault();
                                                                    if (!values.includes(val)) {
                                                                        // Si le premier élément est vide, on le remplace, sinon on ajoute
                                                                        const newTags = values.length === 1 && values[0] === "" ? [val] : [...values, val];
                                                                        setModuleValues(prev => ({ ...prev, [id]: newTags }));
                                                                    }
                                                                    input.value = "";
                                                                }
                                                                if (e.key === "Backspace" && input.value === "" && values.length > 0) {
                                                                    removeSubSlot(id, values.length - 1);
                                                                }
                                                            }}
                                                        />
                                                    )}
                                                </div>
                                            ) : (
                                                /* ============================================================ */
                                                /* 🎨 CAS STANDARD ET PALETTE DE COULEURS (TON CODE INITIAL) */
                                                /* ============================================================ */
                                                values.map((val, index) => (
                                                    <div key={index} className="flex flex-col gap-2"> {/* Passage en flex-col pour mettre l'image sous l'input */}
                                                        <div className="flex gap-2 items-start">
                                                            {id === "colorPalette" ? (
                                                                <div className="w-full bg-black/40 p-4 rounded-lg border border-gray-800">
                                                                    <p className="text-[9px] text-blue-400/75 mb-3 uppercase font-mono tracking-widest">
                                                                        Éditeur de Palette (Max 5)
                                                                    </p>
                                                                    <div className="flex flex-wrap gap-3">
                                                                        {(val ? val.split(", ") : ["#5AA3CB"]).map((color, colorIdx, allColors) => (
                                                                            <div key={colorIdx} className="relative group">
                                                                                <div
                                                                                    className="w-12 h-12 rounded-md border-2 border-gray-600 shadow-lg relative overflow-hidden"
                                                                                    style={{ backgroundColor: color }}
                                                                                >
                                                                                    <input
                                                                                        type="color"
                                                                                        value={color}
                                                                                        onChange={(e) => {
                                                                                            const newArray = [...allColors];
                                                                                            newArray[colorIdx] = e.target.value;
                                                                                            updateSubSlot(id, index, newArray.join(", "));
                                                                                        }}
                                                                                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer scale-150"
                                                                                    />
                                                                                </div>
                                                                                {allColors.length > 1 && (
                                                                                    <button
                                                                                        onClick={() => {
                                                                                            const newArray = allColors.filter((_, i) => i !== colorIdx);
                                                                                            updateSubSlot(id, index, newArray.join(", "));
                                                                                        }}
                                                                                        className="absolute -top-2 -right-2 bg-red-600 text-white rounded-full w-5 h-5 text-[10px] flex items-center justify-center shadow-xl opacity-0 group-hover:opacity-100 transition-opacity z-10"
                                                                                    >
                                                                                        ×
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        ))}

                                                                        {(val ? val.split(", ").length : 1) < 5 && (
                                                                            <button
                                                                                onClick={() => {
                                                                                    const current = val ? val.split(", ") : ["#5AA3CB"];
                                                                                    updateSubSlot(id, index, [...current, "#FFFFFF"].join(", "));
                                                                                }}
                                                                                className="w-12 h-12 rounded-md border-2 border-dashed border-gray-700 flex items-center justify-center text-blue-400/70 hover:border-blue-400 hover:text-blue-400 transition-all"
                                                                            >
                                                                                +
                                                                            </button>
                                                                        )}
                                                                        
                                                                    </div>
                                                                    <div className="mt-3 flex gap-2">
                                                                        {(val ? val.split(", ") : ["#5AA3CB"]).map((c, i) => (
                                                                            <span key={i} className="text-[8px] font-mono text-blue-400/75 bg-black/20 px-1.5 py-0.5 rounded border border-gray-800 uppercase">
                                                                                {c}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            ) : options.length > 0 ? (
                                                                <Popover>
                                                                    <PopoverTrigger asChild>
                                                                        <Button
                                                                            variant="outline"
                                                                            role="combobox"
                                                                            className="w-full justify-between bg-black/40 border-gray-600 text-white hover:bg-black/60 hover:text-white text-xs font-normal"
                                                                        >
                                                                            <span className="truncate">{val || "Choisir ou taper..."}</span>
                                                                            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                                                        </Button>
                                                                    </PopoverTrigger>
                                                                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0 bg-[#24262E] border-gray-700">
                                                                        <Command className="bg-transparent text-white" shouldFilter={false}>
                                                                                <CommandInput
                                                                                    placeholder={`Rechercher ou taper...`}
                                                                                    className="h-9 text-white"
                                                                                    value={val}
                                                                                onValueChange={(search) => updateSubSlot(id, index, search)}
                                                                            />
                                                                            <CommandList>
                                                                                <CommandEmpty className="p-4 text-[10px] text-blue-400/70 text-center">Appuyez sur "Entrée"</CommandEmpty>
                                                                                <CommandGroup>
                                                                                    {options.map((option) => (
                                                                                        <CommandItem
                                                                                            key={option}
                                                                                            value={option}
                                                                                            className="text-white hover:bg-blue-500/80 cursor-pointer text-xs"
                                                                                            onSelect={(currentValue) => updateSubSlot(id, index, currentValue)}
                                                                                        >
                                                                                            <Check className={cn("mr-2 h-4 w-4", val === option ? "opacity-100" : "opacity-0")} />
                                                                                            {option}
                                                                                        </CommandItem>
                                                                                    ))}
                                                                                </CommandGroup>
                                                                            </CommandList>
                                                                        </Command>
                                                                    </PopoverContent>
                                                                </Popover>
                                                            ) : (
                                                                <Input
                                                                    value={val || ""}
                                                                    onChange={(e) => updateSubSlot(id, index, e.target.value)}
                                                                className="bg-black/40 border-gray-600 text-white focus:border-blue-400"
                                                                placeholder={`Décrivez votre ${mod.label.toLowerCase()}...`}
                                                            />
                                                        )}

                                                            {/* 🗑️ On garde ta poubelle ici pour le cas standard */}
                                                            {id !== "colorPalette" && (
                                                                <button onClick={() => removeSubSlot(id, index)} className="text-white/35 hover:text-blue-400 p-1">
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            )}
                                                        </div>

                                                        {/* 🖼️ AJOUT DE LA LOGIQUE D'IMAGE SOUS L'INPUT */}
                                                        {["subject", "character", "style", "objects"].includes(id) && (
                                                            <div className="ml-1 mt-1">
                                                                {!moduleImages[`${id}-${index}`] ? (
                                                                    <label className="flex items-center gap-2 text-[9px] font-mono text-blue-400/75 hover:text-blue-400 cursor-pointer transition-colors group">
                                                                        <div className="p-1 rounded bg-black/20 border border-gray-800 group-hover:border-blue-400/50">
                                                                            <ImagePlus size={12} />
                                                                        </div>
                                                                        <span>LIER UNE RÉFÉRENCE IMAGE</span>
                                                                        <input
                                                                            type="file"
                                                                            className="hidden"
                                                                            accept="image/*"
                                                                            onChange={(e) => {
                                                                                const file = e.target.files?.[0];
                                                                                if (file) {
                                                                                    // On passe la clé unique (ex: subject-0) et le fichier
                                                                                    handleImageUpload(`${id}-${index}`, file);
                                                                                }
                                                                            }}
                                                                        />
                                                                    </label>
                                                                ) : (
                                                                    <div className="flex items-center gap-2 p-1.5 bg-black/40 border border-[#5AA3CB]/30 rounded-md w-fit">
                                                                        <div className="relative w-10 h-10 rounded border border-gray-700 overflow-hidden">
                                                                            <img src={moduleImages[`${id}-${index}`]!} alt="Ref" className="object-cover w-full h-full" />
                                                                        </div>
                                                                        <button
                                                                            onClick={() => setModuleImages(prev => {
                                                                                const next = { ...prev };
                                                                                delete next[`${id}-${index}`];
                                                                                return next;
                                                                            })}
                                                                            className="p-1 text-white/35 hover:text-blue-400 transition-colors"
                                                                        >
                                                                            <X size={12} />
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}

                                                    </div>
                                                )))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    <div className="sticky bottom-0 pt-6 pb-2 bg-[#1c1e26] border-t border-gray-800 mt-auto">
                        <Button
                            onClick={handleAction}
                            // Le bouton est bloqué si on génère déjà OU si on n'a pas encore de vrai contenu
                            disabled={isGeneratingImage || !isReadyToGenerate || (isAuthenticated && !isAiCreditsLoading && !canAffordChampionGenerate)}
                            className={cn(
                                "h-14 cursor-pointer rounded-xl font-bold text-sm uppercase tracking-[0.2em] transition-all duration-300",
                                activePromptView === 'ai'
                                    ? "bg-gradient-to-r from-purple-600 to-blue-600"
                                    : "bg-gradient-to-r from-[#5865F2] to-[#5AA3CB]",
                                // Visuel désactivé si pas prêt
                                (isGeneratingImage || !isReadyToGenerate || (isAuthenticated && !isAiCreditsLoading && !canAffordChampionGenerate)) && "opacity-30 cursor-not-allowed grayscale-[0.8]"
                            )}
                        >
                            {/* LOGIQUE D'ICÔNE DYNAMIQUE */}
                            {isGeneratingImage ? (
                                <RefreshCw className="mr-3 h-5 w-5 animate-spin" />
                            ) : activePromptView === 'ai' ? (
                                <Sparkles className="mr-3 h-5 w-5 text-purple-200 animate-pulse" />
                            ) : (
                                <User className="mr-3 h-5 w-5 text-blue-100" />
                            )}

                            {/* TEXTE DYNAMIQUE */}
                            {isGeneratingImage
                                ? "Calcul en cours..."
                                : `Générer · ${selectedAnimationPreset.aiCreditCost} IA`
                            }
                        </Button>
                    </div>
                </div>
            </div>

            <AiSettingsPopUp
                open={isAiSettingsOpen}
                onOpenChange={setIsAiSettingsOpen}
                settings={aiSettings}
                setSettings={setAiSettings}
                onConfirm={handleConfirmAiSettings}
                isGenerating={isGeneratingAi}
            />

            <Toaster richColors position="top-center" theme="dark" />

        </main>
    );
}
