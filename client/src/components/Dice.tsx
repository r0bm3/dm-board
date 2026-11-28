import { useState } from "react";
import { useStore } from "@/state/store";
import { DIE_SIDES, poolToFormula, type RollResult } from "@/lib/dice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DieIcon } from "./Panel";
import { cn } from "@/lib/utils";
import { Minus, Plus, RotateCcw, Trash2 } from "lucide-react";

const PRESETS = [
  { label: "Attack", f: "1d20" }, { label: "Stats 4d6kh3", f: "4d6kh3" }, { label: "Fireball", f: "8d6" },
  { label: "Healing potion", f: "2d4+2" }, { label: "Percentile", f: "1d100" }, { label: "Sneak attack 3d6", f: "3d6" },
];

export function RollCard({ r, big }: { r: RollResult; big?: boolean }) {
  return (
    <div data-testid={`roll-${r.id}`} className={cn("rounded-md border bg-background/40 px-3 py-2", r.crit ? "border-[hsl(var(--chart-2))]/60" : r.fumble ? "border-destructive/60" : "border-border")}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-mono text-xs text-muted-foreground">{r.label ? `${r.label} · ` : ""}{r.formula}{r.mode ? ` (${r.mode === "adv" ? "advantage" : "disadvantage"})` : ""}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {r.terms.map((t, i) => t.kind === "flat" ? (
              <span key={i} className="font-mono text-xs text-muted-foreground">{t.sign < 0 ? "−" : "+"}{t.label}</span>
            ) : t.dice!.map((d, j) => (
              <span key={`${i}-${j}`} className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded border px-1 font-mono text-xs tabular",
                d.dropped ? "border-border text-muted-foreground/50 line-through" :
                d.value === d.sides ? "border-[hsl(var(--chart-2))]/60 text-[hsl(var(--chart-2))]" : d.value === 1 ? "border-destructive/60 text-destructive" : "border-border")}
                title={`d${d.sides}`}>{t.sign < 0 ? "−" : ""}{d.value}</span>
            )))}
          </div>
        </div>
        <div className="text-right">
          <p key={r.id} className={cn("animate-dieroll font-mono font-bold tabular", big ? "text-xl" : "text-lg", r.crit ? "text-[hsl(var(--chart-2))]" : r.fumble ? "text-destructive" : "text-primary")} data-testid="text-roll-total">{r.total}</p>
          {r.crit && <p className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--chart-2))]">Natural 20</p>}
          {r.fumble && <p className="text-[11px] font-semibold uppercase tracking-wider text-destructive">Natural 1</p>}
        </div>
      </div>
    </div>
  );
}

export function DiceRoller({ compact }: { compact?: boolean }) {
  const { doRoll, history, clearHistory } = useStore();
  const [pool, setPool] = useState<Record<number, number>>({});
  const [mod, setMod] = useState(0);
  const [mode, setMode] = useState<"adv" | "dis" | null>(null);
  const [formula, setFormula] = useState("");
  const [error, setError] = useState("");
  const poolFormula = poolToFormula(pool, mod);
  const active = formula.trim() || poolFormula;

  const doIt = (f = active, label?: string) => {
    if (!f) return;
    const r = doRoll(f, { mode, label });
    if (!r) { setError("Couldn't read that. Try 2d6+1d8+3, 4d6kh3, or d20-1."); return; }
    setError("");
  };

  const shown = compact ? history.slice(0, 3) : history.slice(0, 40);

  return (
    <div className="flex flex-col gap-3">
      <div className={cn("grid gap-2", compact ? "grid-cols-7" : "grid-cols-4 sm:grid-cols-7")}>
        {DIE_SIDES.map((s) => (
          <div key={s} className="group relative">
            <button
              data-testid={`button-add-d${s}`}
              onClick={(e) => { if (e.shiftKey) { doIt(`1d${s}`); return; } setFormula(""); setPool((p) => ({ ...p, [s]: (p[s] ?? 0) + 1 })); }}
              onContextMenu={(e) => { e.preventDefault(); setPool((p) => ({ ...p, [s]: Math.max(0, (p[s] ?? 0) - 1) })); }}
              className={cn("hover-elevate active-elevate-2 flex w-full flex-col items-center gap-1 rounded-md border bg-background/40 py-2 text-foreground", pool[s] ? "border-primary/60 text-primary" : "border-border")}
              title={`Add a d${s} (shift-click: roll one now, right-click: remove)`}
            >
              <DieIcon sides={s} className={compact ? "h-7 w-7" : "h-9 w-9"} label={pool[s] ? pool[s] : undefined} />
              <span className="font-mono text-xs font-semibold">d{s === 100 ? "%" : s}</span>
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-md border border-border">
          <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => setMod((m) => m - 1)} data-testid="button-mod-minus" aria-label="Decrease modifier"><Minus className="h-4 w-4" /></Button>
          <span className="w-10 text-center font-mono text-sm tabular" data-testid="text-modifier">{mod >= 0 ? `+${mod}` : mod}</span>
          <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => setMod((m) => m + 1)} data-testid="button-mod-plus" aria-label="Increase modifier"><Plus className="h-4 w-4" /></Button>
        </div>
        <div className="flex rounded-md border border-border p-0.5">
          {([["adv", "Adv"], [null, "Normal"], ["dis", "Dis"]] as const).map(([m, l]) => (
            <button key={l} data-testid={`button-mode-${l.toLowerCase()}`} onClick={() => setMode(m)} className={cn("rounded px-2.5 py-1 text-xs font-medium", mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>
          ))}
        </div>
        <Input
          data-testid="input-formula"
          value={formula}
          onChange={(e) => setFormula(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && doIt()}
          placeholder={poolFormula || "2d6+1d8+3"}
          className="h-9 min-w-0 flex-1 font-mono text-sm"
          aria-label="Dice formula"
        />
        <Button data-testid="button-roll" onClick={() => doIt()} disabled={!active} className="h-9 px-5 font-semibold">Roll</Button>
        <Button data-testid="button-clear-pool" size="icon" variant="ghost" className="h-9 w-9" onClick={() => { setPool({}); setMod(0); setFormula(""); setMode(null); }} aria-label="Clear dice pool"><RotateCcw className="h-4 w-4" /></Button>
      </div>
      {error && <p className="text-xs text-destructive" data-testid="text-dice-error">{error}</p>}

      {!compact && (
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <Button key={p.f} size="sm" variant="secondary" className="h-7 text-xs" onClick={() => doIt(p.f, p.label)} data-testid={`button-preset-${p.f}`}>{p.label}</Button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2">
        {shown.length === 0 ? (
          <p className="py-3 text-center text-xs text-muted-foreground">Tap dice to build a pool, then Roll. Shift-click a die to roll it instantly.</p>
        ) : shown.map((r, i) => <RollCard key={r.id} r={r} big={i === 0} />)}
        {!compact && history.length > 0 && (
          <Button variant="ghost" size="sm" className="self-end text-xs text-muted-foreground" onClick={clearHistory} data-testid="button-clear-history"><Trash2 className="mr-1 h-3.5 w-3.5" />Clear history</Button>
        )}
      </div>
    </div>
  );
}
