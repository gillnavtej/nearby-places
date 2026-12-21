"use client";
import Link from "next/link";
import { Moon, Sun } from "lucide-react";
import { Wordmark } from "@/components/ui/Logo";
import { CITIES, type CityKey } from "@/lib/config";
import { useDarkMode } from "@/lib/hooks";
import { useUI } from "@/store/ui";

export default function TopBar({ mode }: { mode: "browse" | "nearby" }) {
  const [dark, toggleDark] = useDarkMode();
  const city = useUI((s) => s.city);
  const setCity = useUI((s) => s.setCity);
  const fly = useUI((s) => s.fly);
  const setSearchPoint = useUI((s) => s.setSearchPoint);

  const goCity = (key: CityKey) => {
    setCity(key);
    const c = CITIES[key];
    fly({ lat: c.lat, lng: c.lng, zoom: c.zoom });
    if (mode === "nearby") setSearchPoint({ lat: c.lat, lng: c.lng });
  };

  return (
    <header className="h-14 shrink-0 flex items-center gap-3 px-4 border-b border-line page z-[500] relative">
      <Link href="/" aria-label="Nearby Services, home" className="flex items-center">
        <span className="sm:hidden"><Wordmark compact /></span>
        <span className="hidden sm:inline-flex"><Wordmark /></span>
      </Link>
      <div role="group" aria-label="City" className="flex rounded-full fill-surface p-0.5 text-[13px]">
        {(Object.keys(CITIES) as CityKey[]).map((key) => (
          <button
            key={key}
            onClick={() => goCity(key)}
            aria-pressed={city === key}
            className={`px-3 py-1 rounded-full transition ${city === key ? "bg-[var(--bg)] font-medium shadow-card" : "text-muted hover:text-[var(--ink)]"}`}
          >
            {CITIES[key].name}
          </button>
        ))}
      </div>
      <nav className="ml-auto flex items-center gap-1 text-sm">
        <Link href="/" className={`px-3 py-1.5 rounded-full transition ${mode === "browse" ? "font-medium fill-surface" : "text-muted hover:text-[var(--ink)]"}`}>
          Explore
        </Link>
        <Link href="/nearby" className={`px-3 py-1.5 rounded-full transition ${mode === "nearby" ? "font-medium fill-surface" : "text-muted hover:text-[var(--ink)]"}`}>
          Nearby
        </Link>
        <button onClick={toggleDark} className="p-2 rounded-full hover:bg-[var(--surface)]" aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}>
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <Link href="/admin" className="hidden sm:inline px-2 text-muted text-xs hover:text-[var(--ink)]">
          Admin
        </Link>
      </nav>
    </header>
  );
}
