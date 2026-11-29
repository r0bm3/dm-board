import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { LayoutDashboard, Dices, Hourglass, Music, Map as MapIcon, Swords, BookOpen, Settings, Tv } from "lucide-react";
import { GlobalSearch } from "@/components/Compendium";
import { SessionClock } from "@/components/Timers";
import { NowPlaying, OutputPicker } from "@/components/Sounds";
import { openPlayerScreen } from "@/pages/Maps";
import { Donate } from "@/components/Donate";
import { useEffect } from "react";
import { useStore } from "@/state/store";
import { useTable } from "@/lib/table";
import { audio } from "@/lib/audio";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

export const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/sounds", label: "Soundboard", icon: Music },
  { href: "/dice", label: "Dice", icon: Dices },
  { href: "/timers", label: "Timers & Events", icon: Hourglass },
  { href: "/maps", label: "Maps", icon: MapIcon },
  { href: "/party", label: "Party & Initiative", icon: Swords },
  { href: "/compendium", label: "Compendium", icon: BookOpen },
  { href: "/settings", label: "Settings", icon: Settings },
];

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-label="DM Board" fill="none">
      <path d="M16 2 28 9v14l-12 7L4 23V9z" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 2v28M4 9l24 14M28 9 4 23" stroke="hsl(var(--primary))" strokeOpacity=".45" strokeWidth="1.2" />
      <circle cx="16" cy="16" r="3.2" fill="hsl(var(--primary))" />
    </svg>
  );
}

/** While the DM shares audio, tell the table what the soundboard is playing. */
function useAudioShare() {
  const share = useTable()?.shareAudio;
  const { playing } = useStore();
  useEffect(() => {
    if (!share) return;
    const t = setTimeout(() => {
      const list = Array.from(audio.playing.values()).map((p) => ({ key: p.key, loop: p.loop, vol: p.vol, startedAt: p.startedAt }));
      apiRequest("PUT", "/api/player", { audio: list }).catch(() => {});
    }, 150);
    return () => clearTimeout(t);
  }, [playing, share]);
}

export function Shell({ children }: { children: ReactNode }) {
  useAudioShare();
  const [loc] = useLocation();
  const title = NAV.find((n) => n.href === loc)?.label ?? "DM Board";
  return (
    <div className="app-shell flex h-dvh overflow-hidden bg-background text-foreground">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-border bg-sidebar md:flex">
        <div className="flex h-14 items-center gap-2 px-4"><Logo /><span className="font-display text-lg font-semibold">DM Board</span></div>
        <nav className="flex flex-1 flex-col gap-0.5 p-2">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} data-testid={`nav-${n.label.toLowerCase().replace(/\W+/g, "-")}`}
              className={cn("flex items-center gap-2.5 rounded-md px-3 py-2 text-sm hover-elevate", loc === n.href ? "bg-sidebar-accent font-medium text-foreground" : "text-muted-foreground")}>
              <n.icon className={cn("h-4 w-4", loc === n.href && "text-primary")} />{n.label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-col gap-2 p-2">
          <Donate />
          <button onClick={openPlayerScreen} className="flex w-full items-center gap-2.5 rounded-md border border-border px-3 py-2 text-sm text-muted-foreground hover-elevate" data-testid="nav-player-screen"><Tv className="h-4 w-4" />Open table display</button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 md:px-4">
          <div className="md:hidden"><Logo /></div>
          <h1 className="hidden font-display text-lg font-semibold lg:block lg:w-44">{title}</h1>
          <GlobalSearch className="min-w-0 flex-1 md:max-w-md" />
          <div className="ml-auto flex items-center gap-1.5">
            <div className="hidden sm:block"><SessionClock /></div>
            <NowPlaying />
            <OutputPicker />
            <div className="md:hidden"><Donate compact /></div>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto p-3 pb-20 md:p-4 md:pb-4">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-border bg-background/95 py-1 backdrop-blur md:hidden">
          {NAV.slice(0, 6).map((n) => (
            <Link key={n.href} href={n.href} className={cn("flex flex-col items-center gap-0.5 px-2 py-1 text-[10px]", loc === n.href ? "text-primary" : "text-muted-foreground")} data-testid={`mnav-${n.href.slice(1) || "home"}`}>
              <n.icon className="h-5 w-5" />{n.label.split(" ")[0]}
            </Link>
          ))}
          <Link href="/settings" className={cn("flex flex-col items-center gap-0.5 px-2 py-1 text-[10px]", loc === "/settings" ? "text-primary" : "text-muted-foreground")} data-testid="mnav-settings"><Settings className="h-5 w-5" />Settings</Link>
        </nav>
      </div>
    </div>
  );
}
