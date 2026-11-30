import { PACK } from "@/lib/packs";
import { useState } from "react";
import { ExternalLink, Heart } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Creator { id: string; name: string; what?: string; where?: string; href: string }

/** Everyone gets a donation page where one exists, and their main page where it does not. */
export const CREATORS: Creator[] = [
  { id: "macleod", name: "Kevin MacLeod", what: "Wrote and recorded all 28 music tracks.", where: "his donation page at incompetech.com", href: "https://incompetech.com/donate.html" },
  { id: "freesound", name: "Freesound", what: "The free library the 46 ambience and effect sounds were shared on.", where: "its donation page", href: "https://freesound.org/donations/donate/" },
  { id: "avantris", name: "Legends of Avantris", what: "Makers of The Crooked Moon.", where: "their YouTube channel", href: "https://www.youtube.com/@LegendsofAvantris" },
  { id: "wizards", name: "Wizards of the Coast", what: "Publisher of Curse of Strahd and Dungeons & Dragons. It takes no donations.", where: "the official D&D site", href: "https://www.dungeonsanddragons.com/" },
];

/** The people who gave the ambience and effect sounds to the public domain, straight from the sound list. */
export const CONTRIBUTORS: Creator[] = Array.from(
  PACK.filter((p) => /freesound\.org\/people\//.test(p.credit.url))
    .reduce((m, p) => m.set(p.credit.author, p.credit.url.match(/^https:\/\/freesound\.org\/people\/[^/]+\//)![0]), new Map<string, string>()),
).map(([name, href]) => ({ id: "fs-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, href }))
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

export const MAKERS: Creator[] = [
  { id: "lucide", name: "Lucide", what: "The icons.", where: "its Open Collective donation page", href: "https://opencollective.com/lucide-icons" },
  { id: "itf", name: "Indian Type Foundry", what: "The Satoshi and Gambetta typefaces. It takes no donations.", where: "Fontshare, its free type library", href: "https://www.fontshare.com/" },
  { id: "jetbrains", name: "JetBrains", what: "The JetBrains Mono typeface. It takes no donations.", where: "the typeface's own page", href: "https://www.jetbrains.com/lp/mono/" },
];

const EVERYONE = [...CREATORS, ...CONTRIBUTORS, ...MAKERS];

/**
 * One button that sends people to the creators whose work DM Board leans on. It only
 * redirects: the chosen pages open in the browser, and anything to do with money happens
 * there. DM Board never sees, takes or passes on a payment.
 */
export function Donate({ compact = false }: { compact?: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [waiting, setWaiting] = useState<string[]>([]); // pages the browser held back
  const chosen = EVERYONE.filter((c) => picked.includes(c.id));
  const tick = (id: string, v: boolean) => { setWaiting([]); setPicked((p) => (v ? [...p, id] : p.filter((x) => x !== id))); };
  const row = (c: Creator) => (
    <label key={c.id} className="flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 hover-elevate">
      <Checkbox className="mt-0.5" checked={picked.includes(c.id)} data-testid={`check-donate-${c.id}`} onCheckedChange={(v) => tick(c.id, !!v)} />
      <span>
        <span className="block text-sm font-medium">{c.name}</span>
        <span className="block text-xs text-muted-foreground">{c.what} Opens {c.where}.</span>
      </span>
    </label>
  );
  const go = () => {
    // browsers may allow only one new tab per click; the rest are offered as plain links
    setWaiting(chosen.filter((c) => {
      const w = window.open(c.href, "_blank");
      if (w) w.opener = null;
      return !w;
    }).map((c) => c.id));
  };
  return (
    <Popover onOpenChange={(o) => { if (!o) setWaiting([]); }}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Donate" data-testid={compact ? "button-donate-compact" : "button-donate"}
          className={cn("flex items-center rounded-md border border-border text-sm text-muted-foreground hover-elevate", compact ? "h-9 w-9 justify-center" : "w-full gap-2.5 px-3 py-2")}>
          <Heart className="h-4 w-4 text-primary" />{!compact && "Donate"}
        </button>
      </PopoverTrigger>
      <PopoverContent side={compact ? "bottom" : "top"} align={compact ? "end" : "start"} className="max-h-[80vh] w-80 overflow-y-auto p-3" data-testid="panel-donate">
        <p className="text-sm font-medium">Who would you like to support?</p>
        <div className="mt-2 flex flex-col gap-1">{CREATORS.map(row)}</div>
        <details className="mt-1 rounded-md px-2 py-1.5" data-testid="details-donate-contributors">
          <summary className="cursor-pointer text-sm font-medium" data-testid="button-donate-contributors">The {CONTRIBUTORS.length} sound contributors, one by one</summary>
          <p className="mt-1 text-xs text-muted-foreground">Freesound has no donations to one person, so each name opens that person's own Freesound page.</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1.5">
            {CONTRIBUTORS.map((c) => (
              <label key={c.id} className="flex min-w-0 cursor-pointer items-center gap-2 text-xs">
                <Checkbox checked={picked.includes(c.id)} data-testid={`check-donate-${c.id}`} onCheckedChange={(v) => tick(c.id, !!v)} />
                <span className="truncate" title={c.name}>{c.name}</span>
              </label>
            ))}
          </div>
        </details>
        <p className="mt-2 px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Typefaces and icons</p>
        <div className="flex flex-col gap-1">{MAKERS.map(row)}</div>
        <Button className="mt-3 w-full" disabled={!chosen.length} onClick={go} data-testid="button-donate-go">
          Continue<ExternalLink className="ml-1.5 h-3.5 w-3.5" />
        </Button>
        {waiting.length > 0 && (
          <div className="mt-2 text-xs" data-testid="text-donate-waiting">
            <p className="text-muted-foreground">Your browser held some pages back. Open them here:</p>
            {EVERYONE.filter((c) => waiting.includes(c.id)).map((c) => (
              <a key={c.id} href={c.href} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-1 text-primary underline"
                onClick={() => setWaiting((w) => w.filter((x) => x !== c.id))} data-testid={`link-donate-${c.id}`}>{c.name}<ExternalLink className="h-3 w-3" /></a>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">You are sent to their own pages. DM Board handles no payments and is not affiliated with any of them.</p>
      </PopoverContent>
    </Popover>
  );
}
