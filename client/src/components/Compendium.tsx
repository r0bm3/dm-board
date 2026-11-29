import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { API_BASE, apiRequest } from "@/lib/queryClient";
import type { CompendiumHit } from "@shared/schema";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Search, Skull, Sparkles, Gem, ExternalLink, Swords, Lock, Loader2 } from "lucide-react";
import { useStore } from "@/state/store";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

export interface Suggestion { kind: CompendiumHit["kind"]; id: number; name: string; subtitle: string; source: string; owned: boolean; avatarUrl?: string | null }

export const imgProxy = (url?: string | null) => (url ? `${API_BASE}/api/img?url=${encodeURIComponent(url)}` : undefined);
const KIND_ICON = { monster: Skull, spell: Sparkles, item: Gem } as const;
const KIND_LABEL = { monster: "Monster", spell: "Spell", item: "Item" } as const;

// ---- open-entry bus (so any component can open the detail sheet)
type Open = { kind: string; id: number; hit?: CompendiumHit } | null;
let setOpenGlobal: ((o: Open) => void) | null = null;
/** Open the detail sheet. A search result that already carries its details is shown as is; otherwise it is read from the local compendium. */
export const openEntry = (kind: string, id: number, hit?: CompendiumHit) => setOpenGlobal?.({ kind, id, hit: hit?.detail ? hit : undefined });

export function EntrySheetHost() {
  const [open, setOpen] = useState<Open>(null);
  useEffect(() => { setOpenGlobal = setOpen; return () => { setOpenGlobal = null; }; }, []);
  const { data: fetched, isError } = useQuery<CompendiumHit>({ queryKey: ["/api/compendium/entry", open?.kind ?? "", String(open?.id ?? "")], enabled: !!open && !open.hit, retry: false });
  const data = open?.hit ?? fetched;
  return (
    <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl" data-testid="sheet-entry">
        {data ? <EntryDetail e={data} /> : isError ? (
          <p className="mt-10 text-sm text-muted-foreground" data-testid="text-entry-missing">This entry is not in your local compendium yet. Run the compendium sync under Settings, then open it again.</p>
        ) : (
          <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>
        )}
      </SheetContent>
    </Sheet>
  );
}

const Html = ({ html, className }: { html?: string | null; className?: string }) =>
  html ? <div className={cn("prose-dm text-sm leading-relaxed text-foreground/90 [&_em]:text-foreground [&_p]:mb-2 [&_strong]:text-foreground [&_table]:my-2 [&_td]:border [&_td]:border-border [&_td]:px-2 [&_th]:border [&_th]:border-border [&_th]:px-2 [&_ul]:list-disc [&_ul]:pl-5", className)} dangerouslySetInnerHTML={{ __html: html }} /> : null;

function Section({ title, html }: { title: string; html?: string | null }) {
  if (!html) return null;
  return (<div className="mt-4"><h3 className="mb-2 border-b border-primary/30 pb-1 font-display text-base text-primary">{title}</h3><Html html={html} /></div>);
}

export function EntryDetail({ e }: { e: CompendiumHit }) {
  const { setCombatants } = useStore();
  const { toast } = useToast();
  const d = e.detail;
  const mod = (n: number) => { const m = Math.floor((n - 10) / 2); return m >= 0 ? `+${m}` : `${m}`; };
  const addToInit = () => {
    setCombatants((c) => [...c, { id: Math.random().toString(36).slice(2), name: e.name, init: 0, initBonus: d.initiativeBonus ?? 0, hp: d.hp, maxHp: d.hp, ac: d.ac, isPlayer: false, conditions: [] }]);
    toast({ title: `${e.name} added to initiative` });
  };
  return (
    <div>
      <SheetHeader className="text-left">
        <div className="flex items-start gap-3">
          {e.avatarUrl && <img src={imgProxy(e.avatarUrl)} alt="" className="h-16 w-16 shrink-0 rounded-md border border-border object-cover" />}
          <div className="min-w-0">
            <SheetTitle className="font-display text-xl" data-testid="text-entry-name">{e.name}</SheetTitle>
            <SheetDescription className="text-sm italic">{e.subtitle}</SheetDescription>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary" className="text-[11px]">{e.source || "D&D Beyond"}</Badge>
              {!e.owned && <Badge variant="outline" className="gap-1 text-[11px]"><Lock className="h-3 w-3" />Not owned — summary only</Badge>}
            </div>
          </div>
        </div>
      </SheetHeader>
      <div className="mt-3 flex flex-wrap gap-2">
        {e.kind === "monster" && <Button size="sm" onClick={addToInit} data-testid="button-add-initiative"><Swords className="mr-1.5 h-4 w-4" />Add to initiative</Button>}
        {e.url && <Button size="sm" variant="secondary" asChild><a href={e.url} target="_blank" rel="noopener noreferrer" data-testid="link-ddb"><ExternalLink className="mr-1.5 h-4 w-4" />Open on D&D Beyond</a></Button>}
      </div>

      {e.kind === "monster" && (
        <div className="mt-4">
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <div className="rounded-md border border-border p-2"><dt className="text-xs text-muted-foreground">Armor Class</dt><dd className="font-mono font-semibold">{d.ac}{d.acDesc ? <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">{d.acDesc}</span> : null}</dd></div>
            <div className="rounded-md border border-border p-2"><dt className="text-xs text-muted-foreground">Hit Points</dt><dd className="font-mono font-semibold">{d.hp} <span className="text-xs font-normal text-muted-foreground">({d.hpDice})</span></dd></div>
            <div className="rounded-md border border-border p-2"><dt className="text-xs text-muted-foreground">Challenge</dt><dd className="font-mono font-semibold">{d.cr} <span className="text-xs font-normal text-muted-foreground">{d.xp?.toLocaleString()} XP</span></dd></div>
          </dl>
          <p className="mt-2 text-sm"><span className="text-muted-foreground">Speed</span> {d.speed}</p>
          <div className="mt-3 grid grid-cols-6 gap-1 text-center">
            {Object.entries(d.stats ?? {}).map(([k, v]: any) => (
              <div key={k} className="rounded-md border border-border py-1.5"><p className="text-[11px] font-semibold uppercase text-muted-foreground">{k}</p><p className="font-mono text-sm font-semibold">{v}</p><p className="font-mono text-xs text-muted-foreground">{mod(v)}</p></div>
            ))}
          </div>
          <div className="mt-3 space-y-1 text-sm">
            {d.skills && <p><span className="text-muted-foreground">Skills </span><span dangerouslySetInnerHTML={{ __html: d.skills }} /></p>}
            {d.senses && <p><span className="text-muted-foreground">Senses </span><span dangerouslySetInnerHTML={{ __html: d.senses }} /></p>}
            {d.languages && <p><span className="text-muted-foreground">Languages </span>{d.languages}</p>}
            {d.conditionImmunities && <p><span className="text-muted-foreground">Condition immunities </span><span dangerouslySetInnerHTML={{ __html: d.conditionImmunities }} /></p>}
          </div>
          <Section title="Traits" html={d.traits} />
          <Section title="Actions" html={d.actions} />
          <Section title="Bonus Actions" html={d.bonusActions} />
          <Section title="Reactions" html={d.reactions} />
          <Section title="Legendary Actions" html={d.legendary} />
          <Section title="Mythic Actions" html={d.mythic} />
          <Section title="Lair" html={d.lair} />
          {!e.owned && !d.actions && <p className="mt-4 rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">Full stat block requires owning this book on D&D Beyond. Link your account in Settings and re-sync to unlock purchased content.</p>}
        </div>
      )}

      {e.kind === "spell" && (
        <div className="mt-4">
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {[["Casting time", d.castingTime], ["Range", d.range], ["Components", d.components], ["Duration", d.duration]].map(([k, v]) => (
              <div key={k} className="rounded-md border border-border p-2"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v || "—"}</dd></div>
            ))}
          </dl>
          {d.classes?.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Classes: {d.classes.join(", ")}</p>}
          <div className="mt-4"><Html html={d.description} /></div>
          {d.atHigherLevels?.higherLevelDefinitions?.length > 0 && null}
        </div>
      )}

      {e.kind === "item" && (
        <div className="mt-4">
          <div className="flex flex-wrap gap-2 text-xs">
            {d.ac && <Badge variant="outline">AC {d.ac}</Badge>}
            {d.damage && <Badge variant="outline">{d.damage} {d.damageType}</Badge>}
            {d.range && <Badge variant="outline">Range {d.range}</Badge>}
            {d.weight ? <Badge variant="outline">{d.weight} lb</Badge> : null}
            {d.cost ? <Badge variant="outline">{d.cost} gp</Badge> : null}
            {(d.properties ?? []).map((p: string) => <Badge key={p} variant="outline">{p}</Badge>)}
          </div>
          <div className="mt-4"><Html html={d.description} /></div>
        </div>
      )}
    </div>
  );
}

/** Global autocomplete search (Ctrl/⌘+K) */
export function GlobalSearch({ className }: { className?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [results, setResults] = useState<Suggestion[]>([]);
  const [ms, setMs] = useState<number | null>(null);
  const [synced, setSynced] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); inputRef.current?.focus(); inputRef.current?.select(); setOpen(true); }
    };
    const onClick = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey); window.addEventListener("mousedown", onClick);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onClick); };
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); return; }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      try {
        const r = await apiRequest("GET", `/api/compendium/suggest?q=${encodeURIComponent(term)}`);
        const j = await r.json();
        if (id !== reqId.current) return;
        setResults(j.results); setMs(j.ms); setActive(0);
        setSynced(j.synced.monster + j.synced.item + j.synced.spell);
      } catch { /* ignore */ }
    }, 40);
    return () => clearTimeout(t);
  }, [q]);

  const pick = (s: Suggestion) => { openEntry(s.kind, s.id); setOpen(false); };

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      <div className="flex h-9 items-center gap-2 rounded-md border border-input bg-background/60 px-2.5 focus-within:border-primary/60 focus-within:ring-1 focus-within:ring-primary/40">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          data-testid="input-global-search"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
            else if (e.key === "Enter" && results[active]) { e.preventDefault(); pick(results[active]); }
            else if (e.key === "Escape") { setOpen(false); (e.target as HTMLInputElement).blur(); }
          }}
          placeholder="Search monsters, spells, items…"
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          aria-label="Search compendium"
          role="combobox"
          aria-expanded={open && results.length > 0}
        />
        <kbd className="hidden rounded border border-border px-1.5 font-mono text-[11px] text-muted-foreground md:inline">Ctrl K</kbd>
      </div>
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-md border border-popover-border bg-popover shadow-xl animate-slidein" role="listbox" data-testid="list-suggestions">
          {results.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">{synced === 0 ? "Compendium not synced yet — open Settings → Sync compendium." : `No matches for “${q.trim()}”.`}</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto py-1">
              {results.map((r, i) => {
                const Icon = KIND_ICON[r.kind];
                return (
                  <li key={`${r.kind}-${r.id}`}>
                    <button
                      data-testid={`suggestion-${r.kind}-${r.id}`}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => pick(r)}
                      className={cn("flex w-full items-center gap-3 px-3 py-2 text-left", i === active ? "bg-accent" : "")}
                      role="option" aria-selected={i === active}
                    >
                      {r.avatarUrl ? <img src={imgProxy(r.avatarUrl)} alt="" loading="lazy" className="h-8 w-8 shrink-0 rounded object-cover" /> :
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-muted text-primary"><Icon className="h-4 w-4" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2"><span className="truncate text-sm font-medium">{r.name}</span>{!r.owned && <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Not owned" />}</span>
                        <span className="block truncate text-xs text-muted-foreground">{r.subtitle} · {r.source}</span>
                      </span>
                      <span className="shrink-0 text-[11px] uppercase tracking-wide text-muted-foreground">{KIND_LABEL[r.kind]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {ms != null && results.length > 0 && <p className="border-t border-border px-3 py-1 text-right text-[11px] text-muted-foreground">{results.length} results · {ms} ms · ↑↓ to move, Enter to open</p>}
        </div>
      )}
    </div>
  );
}

/** Full-page search with filters */
export function CompendiumBrowser() {
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | "monster" | "spell" | "item">("all");
  const [full, setFull] = useState(false);
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 60); return () => clearTimeout(t); }, [q]);
  const { data, isFetching } = useQuery<{ monsters: CompendiumHit[]; items: CompendiumHit[]; spells: CompendiumHit[]; ms: number; mode: string; errors: string[] }>({
    queryKey: [`/api/compendium/search?q=${encodeURIComponent(debounced)}&type=${type}&full=${full ? 1 : 0}`],
    enabled: debounced.length >= 2,
  });
  const all = useMemo(() => [...(data?.monsters ?? []), ...(data?.spells ?? []), ...(data?.items ?? [])], [data]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-background/60 px-3 focus-within:border-primary/60">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input data-testid="input-compendium-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name — e.g. owlbear, counterspell, vorpal" className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none" aria-label="Search" />
          {isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>
        <div className="flex rounded-md border border-border p-0.5">
          {(["all", "monster", "spell", "item"] as const).map((t) => (
            <button key={t} data-testid={`filter-${t}`} onClick={() => setType(t)} className={cn("rounded px-3 py-1.5 text-xs font-medium capitalize", type === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{t === "all" ? "All" : `${t}s`}</button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} data-testid="checkbox-fulltext" className="accent-[hsl(var(--primary))]" />Search descriptions too</label>
      </div>
      {data && debounced.length >= 2 && <p className="text-xs text-muted-foreground">{all.length} results in {data.ms} ms {data.mode === "live" ? "(live from D&D Beyond while your local compendium is being built)" : "from your local compendium"}</p>}
      {data?.errors?.length ? <p className="text-xs text-destructive">{data.errors.join(" · ")}</p> : null}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {all.map((e) => {
          const Icon = KIND_ICON[e.kind];
          return (
            <button key={`${e.kind}-${e.id}`} onClick={() => openEntry(e.kind, e.id, e)} data-testid={`card-entry-${e.kind}-${e.id}`} className="hover-elevate flex items-start gap-3 rounded-md border border-border bg-background/40 p-3 text-left">
              {e.avatarUrl ? <img src={imgProxy(e.avatarUrl)} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded object-cover" /> : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-muted text-primary"><Icon className="h-5 w-5" /></span>}
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2"><span className="truncate font-medium">{e.name}</span>{!e.owned && <Lock className="h-3 w-3 text-muted-foreground" />}</span>
                <span className="block truncate text-xs text-muted-foreground">{e.subtitle}</span>
                <span className="mt-1 line-clamp-2 block text-xs text-foreground/70">{e.snippet}</span>
                <span className="mt-1 block truncate text-[11px] text-muted-foreground">{e.source}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
