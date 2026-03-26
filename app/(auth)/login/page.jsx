// app/login/page.tsx
"use client";

import { useSearchParams } from "next/navigation";

export default function LoginPage() {
  const searchParams = useSearchParams();
  const verified = searchParams.get("verified");

  return (
    <div className="flex flex-col items-center justify-center h-screen">
      {verified ? (
        <div className="items-cen">
            <h1 className="font-bold">
            email confirmé, 
            </h1>
            <p className="text-white">tu peux te connecter maintenant !</p>
        </div>
        ) : (
        <p>Connecte-toi avec ton email et mot de passe.</p>
      )}
    </div>
  );
}
