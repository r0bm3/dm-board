import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SheetAction, TableState, TokenSheet } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMessage } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { ChevronDown, Crosshair, ExternalLink, Loader2, X } from "lucide-react";

const GROUPS: Array<[SheetAction["group"], string]> = [["attack", "Attacks"], ["spell", "Spells"], ["feature", "Features"], ["basic", "Quick effects"]];

/** The list that pops up beside a selected token: what it can do. Choosing one asks for a target. */
function TokenActions({ tokenId, onUse, onClose }: { tokenId: string; onUse: (a: SheetAction) => void; onClose: () => void }) {
  const { data: sheet, error } = useQuery<TokenSheet>({ queryKey: [`/api/table/tokens/${tokenId}/sheet`], staleTime: 30000, retry: false });
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const shown = useMemo(() => (sheet?.actions ?? []).filter((a) => !q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase())), [sheet, q]);

  return (
    <div className="always-dark pointer-events-auto flex max-h-full min-h-0 flex-col overflow-hidden rounded-lg border border-white/15 bg-card/95 text-foreground shadow-2xl backdrop-blur" data-testid="panel-token-actions">
      <div className="flex items-start gap-2 border-b border-border px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-sm font-semibold leading-tight" data-testid="text-token-name">{sheet?.name ?? "…"}</h2>
          {sheet?.subtitle && <p className="truncate text-xs text-muted-foreground">{sheet.subtitle}</p>}
        </div>
        {sheet?.url && <a href={sheet.url} target="_blank" rel="noopener noreferrer" className="rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Open on D&D Beyond" data-testid="link-token-sheet"><ExternalLink className="h-3.5 w-3.5" /></a>}
        <button type="button" onClick={onClose} className="rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Close" data-testid="button-close-actions"><X className="h-4 w-4" /></button>
      </div>
      {!sheet && !error && <div className="grid place-items-center p-6"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>}
      {error && <p className="p-3 text-xs text-muted-foreground">The actions could not be loaded.</p>}
      {sheet && (
        <>
          {sheet.actions.length > 12 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an action or spell" aria-label="Find an action or spell" className="mx-2 mt-2 h-8 rounded-md border border-border bg-background/60 px-2 text-xs outline-none focus:border-primary" data-testid="input-action-filter" />}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
            {sheet.source === "basic" && <p className="mb-2 px-1 text-xs text-muted-foreground">{sheet.kind === "pc" ? "No D&D Beyond sheet for this character, so only the quick effects are here." : `No stat block named “${sheet.name}” in the compendium. Name a marker after a monster to get its actions.`}</p>}
            {GROUPS.map(([g, title]) => {
              const list = shown.filter((a) => a.group === g);
              if (!list.length) return null;
              return (
                <section key={g} className="mb-2 last:mb-0">
                  <h3 className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
                  <ul className="space-y-1">
                    {list.map((a) => (
                      <li key={a.id} className="overflow-hidden rounded-md border border-border bg-background/40">
                        <div className="flex items-stretch">
                          <button type="button" onClick={() => onUse(a)} className="flex min-w-0 flex-1 items-start gap-2 px-2 py-1.5 text-left hover:bg-white/5" data-testid={`button-action-${a.id}`}>
                            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: a.color, boxShadow: `0 0 6px ${a.color}` }} />
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium leading-tight">{a.name}</span>
                              {a.summary && <span className="block text-xs leading-snug text-muted-foreground">{a.summary}</span>}
                            </span>
                          </button>
                          {a.text && <button type="button" onClick={() => setOpen(open === a.id ? null : a.id)} className="grid w-8 shrink-0 place-items-center border-l border-border text-muted-foreground hover:text-foreground" aria-expanded={open === a.id} aria-label={`What ${a.name} does`} data-testid={`button-action-info-${a.id}`}><ChevronDown className={`h-3.5 w-3.5 transition-transform ${open === a.id ? "rotate-180" : ""}`} /></button>}
                        </div>
                        {open === a.id && <p className="whitespace-pre-line border-t border-border px-2 py-1.5 text-xs leading-relaxed text-muted-foreground">{a.text}</p>}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {!shown.length && <p className="px-1 text-xs text-muted-foreground">Nothing by that name.</p>}
          </div>
          <p className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">Choose one, then click its target on the map.</p>
        </>
      )}
    </div>
  );
}

/**
 * Selecting a token, choosing one of its actions and aiming it. Returns the props the map
 * needs and the "pick a target" notice to lay over it.
 */
export function useTokenActions(table: TableState | undefined, noticeClass = "top-3") {
  const { toast } = useToast();
  const [sel, setSel] = useState<string | null>(null);
  const [armed, setArmed] = useState<SheetAction | null>(null);
  const there = !!table?.tokens.some((t) => t.id === sel);
  useEffect(() => { if (sel && table && !there) { setSel(null); setArmed(null); } }, [sel, there, table]);
  useEffect(() => {
    if (!armed && !sel) return;
    const key = (e: KeyboardEvent) => { if (e.key !== "Escape") return; if (armed) setArmed(null); else setSel(null); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [armed, sel]);

  const play = (a: SheetAction, target: { x?: number; y?: number; targetId?: string | null }) =>
    apiRequest("POST", `/api/table/tokens/${sel}/fx`, { actionId: a.id, ...target })
      .then(() => queryClient.invalidateQueries({ queryKey: ["/api/table"] }))
      .catch(async (e) => toast({ title: "That did not play", description: await errMessage(e), variant: "destructive" }));
  const use = (a: SheetAction) => (a.self ? play(a, {}) : setArmed(a));

  const notice: ReactNode = armed && (
    <div className={`always-dark absolute left-1/2 z-30 flex max-w-[92%] -translate-x-1/2 items-center gap-2 rounded-full border border-primary/60 bg-black/85 py-1 pl-3 pr-1 text-sm text-foreground shadow-xl backdrop-blur ${noticeClass}`} role="status" data-testid="notice-aim">
      <Crosshair className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 truncate"><span className="font-semibold">{armed.name}</span>: click the target</span>
      <button type="button" onClick={() => setArmed(null)} className="rounded-full px-2 py-1 text-xs text-muted-foreground hover:bg-white/10 hover:text-foreground" data-testid="button-cancel-aim">Cancel</button>
    </div>
  );
  return {
    stage: {
      selectedId: sel,
      onSelect: (id: string | null) => { setSel(id); setArmed(null); },
      aiming: !!armed,
      onAim: (x: number, y: number, targetId: string | null) => { if (armed) { play(armed, { x, y, targetId }); setArmed(null); } },
      popover: sel && there && !armed ? <TokenActions key={sel} tokenId={sel} onUse={use} onClose={() => setSel(null)} /> : null,
    },
    notice,
  };
}
