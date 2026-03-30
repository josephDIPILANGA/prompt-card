import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Providers from "@/app/providers";
import AppNav from "@/components/app-nav";
import AppFooter from "@/components/app-footer";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Cards Prompt Arena",
    template: "%s | Cards Prompt Arena",
  },
  description: "Create champions, upgrade their look, and battle human or AI opponents in a tactical arena.",
  icons: {
    icon: "/reward/trophy-gold.png",
    shortcut: "/reward/trophy-gold.png",
    apple: "/reward/trophy-gold.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased bg-[#0b1020] text-white`}>
        <Providers>
          <AppNav />
          {children}
          <AppFooter />
        </Providers>
      </body>
    </html>
  );
}
