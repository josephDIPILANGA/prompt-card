import {
  User, Trees, Palette, Camera, Sun, TestTubeDiagonal, Wand2,
  Activity, Smile, Package, Maximize, Layout, Clock, Layers,
  Droplet, ZoomIn, Sparkles, Crop, Ban, Trash2, Hash
} from "lucide-react";

export const PROMPT_MODULES = [
  { id: "character", label: "Personnage", icon: User, multiple: true },
  { id: "pose", label: "Pose / Action", icon: Activity, multiple: false },
  { id: "emotion", label: "Émotion", icon: Smile, multiple: false },
  { id: "objects", label: "Objets", icon: Package, multiple: true },
  { id: "environment", label: "Environnement", icon: Trees, multiple: false },
  { id: "background", label: "Fond / Couleur", icon: Maximize, multiple: false },
  { id: "composition", label: "Composition", icon: Layout, multiple: false },
  { id: "camera", label: "Caméra", icon: Camera, multiple: false },
  { id: "lighting", label: "Lumière", icon: Sun, multiple: false },
  { id: "style", label: "Style", icon: Palette, multiple: false },
  { id: "era", label: "Univers / Époque", icon: Clock, multiple: false },
  { id: "material", label: "Matériaux", icon: Layers, multiple: true },
  { id: "colorPalette", label: "Palette de couleurs", icon: Droplet, multiple: false },
  { id: "detail", label: "Détail", icon: ZoomIn, multiple: false },
  { id: "renderQuality", label: "Qualité de rendu", icon: Sparkles, multiple: false },
  { id: "aspectRatio", label: "Format", icon: Crop, multiple: false },
  { id: "negative", label: "Exclusions", icon: Ban, multiple: true },
  {id: 'tags', label: 'Tags', icon: Hash, multiple: true },
];

export const COLOR_PALETTES = [
  { label: "Neon", colors: ["#FF00FF", "#00FFFF", "#FFFF00"], value: "vibrant neon pink, cyan and yellow" },
  { label: "Steampunk", colors: ["#4E342E", "#BF360C", "#FFD600"], value: "copper, bronze, and dark leather tones" },
  { label: "Noir", colors: ["#000000", "#555555", "#FFFFFF"], value: "monochromatic black and white film noir" },
  { label: "Pastel", colors: ["#FFB7B2", "#B2E2F2", "#FDFD96"], value: "soft pastel aesthetics, pink and mint" },
  { label: "Emerald", colors: ["#064E3B", "#059669", "#D1FAE5"], value: "deep emerald greens and forest tones" },
  { label: "Golden", colors: ["#78350F", "#D97706", "#FDE68A"], value: "regal gold and amber cinematic lighting" },
];