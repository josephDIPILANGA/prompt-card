// src/components/CardSlot.tsx
'use client'; // Très important pour tout ce qui est interactif

import { GameSlot } from "@/shared/types";

export default function CardSlot({ slot }: { slot: GameSlot }) {
  // Définition des styles selon le statut
  const getStyle = () => {
    if (slot.status === 'hidden') return 'bg-gray-800 border-gray-600';
    if (slot.status === 'tombstone') return 'bg-red-900 border-red-500';
    return 'bg-blue-600 border-blue-300'; // status: 'revealed'
  };

  return (
    <div className={`w-24 h-32 rounded-lg border-2 flex items-center justify-center transition-all ${getStyle()}`}>
      {slot.status === 'revealed' && slot.card && (
        <div className="text-white text-xs font-bold">
          {slot.card.type} <br />
          {slot.card.attack}/{slot.card.currentLife}
        </div>
      )}
      {slot.status === 'hidden' && <span className="text-gray-500">?</span>}
      {slot.status === 'tombstone' && <span className="text-white">RIP</span>}
    </div>
  );
}