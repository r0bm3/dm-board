import { ExternalLink, Heart } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const CREATORS = [
  { id: "macleod", name: "Kevin MacLeod", what: "Wrote the music in the built-in sound pack.", action: "Donate at incompetech.com", href: "https://incompetech.com/donate.html" },
  { id: "avantris", name: "Legends of Avantris", what: "Makers of The Crooked Moon.", action: "Their YouTube channel", href: "https://www.youtube.com/@LegendsofAvantris" },
];

/** Sends people to the creators whose work DM Board leans on. DM Board itself takes no money. */
export function Donate({ compact = false }: { compact?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Donate" data-testid={compact ? "button-donate-compact" : "button-donate"}
          className={cn("flex items-center rounded-md border border-border text-sm text-muted-foreground hover-elevate", compact ? "h-9 w-9 justify-center" : "w-full gap-2.5 px-3 py-2")}>
          <Heart className="h-4 w-4 text-primary" />{!compact && "Donate"}
        </button>
      </PopoverTrigger>
      <PopoverContent side={compact ? "bottom" : "top"} align={compact ? "end" : "start"} className="w-72 p-3" data-testid="panel-donate">
        <p className="text-sm font-medium">Support the creators</p>
        <div className="mt-2 flex flex-col gap-2">
          {CREATORS.map((c) => (
            <a key={c.id} href={c.href} target="_blank" rel="noopener noreferrer" data-testid={`link-donate-${c.id}`}
              className="block rounded-md border border-border px-3 py-2 hover-elevate">
              <span className="block text-sm font-medium">{c.name}</span>
              <span className="block text-xs text-muted-foreground">{c.what}</span>
              <span className="mt-1 flex items-center gap-1 text-xs text-primary">{c.action}<ExternalLink className="h-3 w-3" /></span>
            </a>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">DM Board is free, takes no donations and is not affiliated with either.</p>
      </PopoverContent>
    </Popover>
  );
}
