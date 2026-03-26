// components/popup/AiSettingsPopUp.tsx
"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider"; // Assure-toi d'avoir installé le composant Slider de shadcn
import { Bot, Sparkles, Zap, Sliders, Target, MoveRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface AiSettingsPopUpProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: {
    fidelity: number;
    imagination: number;
    length: string;
  };
  setSettings: (settings: any) => void;
  onConfirm: () => void;
  isGenerating: boolean;
}

export default function AiSettingsPopUp({
  open,
  onOpenChange,
  settings,
  setSettings,
  onConfirm,
  isGenerating,
}: AiSettingsPopUpProps) {
  return (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-md md:max-w-lg bg-[#1c1e26] border border-gray-800 p-0 overflow-hidden shadow-2xl">
      
      {/* HEADER HARMONISÉ */}
      <div className="bg-[#24262E] border-b border-gray-800 p-6 flex items-center gap-4">
        <div className="p-3 bg-black/40 border border-gray-700 rounded-sm">
          <Bot size={20} className="text-[#5AA3CB]" />
        </div>
        <div>
          <DialogTitle className="text-sm font-mono font-bold text-white uppercase tracking-widest">
            AI Parameter Tuning
          </DialogTitle>
          <p className="text-[9px] font-mono text-gray-500 uppercase tracking-widest mt-0.5">
            Configuration des modèles d'optimisation
          </p>
        </div>
      </div>

      <div className="p-6 space-y-8 bg-[#1c1e26]">
        
        {/* RÉGLAGE : FIDÉLITÉ (Utilisation du pattern bg-black/40 du builder) */}
        <div className="space-y-3 bg-black/20 p-4 rounded-sm border border-gray-800">
          <div className="flex justify-between items-end">
            <label className="text-[10px] font-mono font-bold uppercase text-gray-400 tracking-widest flex items-center gap-2">
              <Target size={12} className="text-[#5AA3CB]" />
              Fidélité au Draft
            </label>
            <span className="text-[10px] font-mono text-[#5AA3CB] font-bold">{Math.round(settings.fidelity * 100)}%</span>
          </div>
          <Slider
            value={[settings.fidelity * 100]}
            onValueChange={(val) => setSettings({ ...settings, fidelity: val[0] / 100 })}
            max={100}
            step={5}
            className="[&>span]:border-[#5AA3CB] [&>span]:bg-[#5AA3CB]"
          />
        </div>

        {/* RÉGLAGE : IMAGINATION */}
        <div className="space-y-3 bg-black/20 p-4 rounded-sm border border-gray-800">
          <div className="flex justify-between items-end">
            <label className="text-[10px] font-mono font-bold uppercase text-gray-400 tracking-widest flex items-center gap-2">
              <Sparkles size={12} className="text-purple-400" />
              Imagination
            </label>
            <span className="text-[10px] font-mono text-purple-400 font-bold">{Math.round(settings.imagination * 100)}%</span>
          </div>
          <Slider
            value={[settings.imagination * 100]}
            onValueChange={(val) => setSettings({ ...settings, imagination: val[0] / 100 })}
            max={100}
            step={5}
            className="[&>span]:border-purple-500 [&>span]:bg-purple-500"
          />
        </div>

        {/* RÉGLAGE : DENSITÉ */}
        <div className="space-y-3">
          <label className="text-[10px] font-mono font-bold uppercase text-gray-400 tracking-widest block">
            Densité de sortie
          </label>
          <div className="grid grid-cols-3 gap-2">
            {["Short", "Medium", "Long"].map((l) => (
              <button
                key={l}
                onClick={() => setSettings({ ...settings, length: l.toLowerCase() })}
                className={cn(
                  "py-2 border text-[9px] font-mono font-bold uppercase transition-all",
                  settings.length === l.toLowerCase()
                    ? "border-[#5AA3CB] bg-[#5AA3CB]/10 text-white"
                    : "border-gray-800 bg-[#24262E] text-gray-500 hover:border-gray-600"
                )}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* FOOTER : ACTION (Consistance avec le bouton de génération principal) */}
      <div className="p-4 bg-[#24262E] border-t border-gray-800">
        <Button
          onClick={onConfirm}
          disabled={isGenerating}
          className={cn(
            "w-full h-10 rounded-sm font-mono font-bold uppercase text-[10px] tracking-widest transition-all",
            "bg-gradient-to-r from-[#5865F2] to-[#5AA3CB] text-white hover:opacity-90"
          )}
        >
          {isGenerating ? "Traitement..." : "Appliquer Paramètres"}
        </Button>
      </div>
      
    </DialogContent>
  </Dialog>
  );
}