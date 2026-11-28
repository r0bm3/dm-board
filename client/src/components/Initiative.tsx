import { useState } from "react";
import { useStore, type Combatant } from "@/state/store";
import { useQuery } from "@tanstack/react-query";
import type { PartyMember, CharacterSummary } from "@shared/schema";
import { rollDie } from "@/lib/dice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronLeft, ChevronRight, Dices, Plus, Shield, Trash2, Users, Heart, Skull } from "lucide-react";
import { cn } from "@/lib/utils";

const CONDITIONS = ["Blinded", "Charmed", "Deafened", "Frightened", "Grappled", "Incapacitated", "Invisible", "Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious", "Concentrating"];
const uid = () => Math.random().toString(36).slice(2, 10);

export function InitiativeTracker({ compact }: { compact?: boolean }) {
  const { combatants, setCombatants, turn, round, nextTurn, prevTurn, resetCombat, doRoll } = useStore();
  const { data: party = [] } = useQuery<PartyMember[]>({ queryKey: ["/api/party"] });
  const [name, setName] = useState("");
  const [bonus, setBonus] = useState("0");
  const [hp, setHp] = useState("");
  const [count, setCount] = useState("1");

  const sortList = (l: Combatant[]) => [...l].sort((a, b) => b.init - a.init || b.initBonus - a.initBonus);
  const update = (id: string, p: Partial<Combatant>) => setCombatants((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const addParty = () => setCombatants((l) => sortList([...l.filter((c) => !c.isPlayer), ...party.map((m) => {
    const d = JSON.parse(m.data) as CharacterSummary;
    return { id: `p${m.id}`, name: d.name, init: 0, initBonus: d.initiativeBonus ?? 0, hp: d.hpCurrent, maxHp: d.hpMax, ac: d.ac, isPlayer: true, conditions: d.conditions ?? [] };
  })]));
  const addMonster = () => {
    if (!name.trim()) return;
    const n = Math.max(1, Math.min(20, Number(count) || 1));
    const b = Number(bonus) || 0;
    const h = hp.trim() ? (/d/.test(hp) ? null : Number(hp)) : undefined;
    setCombatants((l) => [...l, ...Array.from({ length: n }, (_, i) => {
      const mhp = h === null ? doRoll(hp, { label: `${name} HP`, silent: true })?.total : h;
      return { id: uid(), name: n > 1 ? `${name.trim()} ${i + 1}` : name.trim(), init: 0, initBonus: b, hp: mhp, maxHp: mhp, isPlayer: false, conditions: [] };
    })]);
    setName(""); setCount("1");
  };
  const rollAll = (which: "all" | "monsters") => { setCombatants((l) => sortList(l.map((c) => (which === "all" || !c.isPlayer ? { ...c, init: rollDie(20) + c.initBonus } : c)))); resetCombat(); };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Round</p>
          <p className="font-mono text-lg font-semibold tabular" data-testid="text-round">{round}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={prevTurn} disabled={!combatants.length} aria-label="Previous turn" data-testid="button-prev-turn"><ChevronLeft className="h-4 w-4" /></Button>
        <Button size="sm" onClick={nextTurn} disabled={!combatants.length} data-testid="button-next-turn">Next turn<ChevronRight className="ml-1 h-4 w-4" /></Button>
        <Button size="sm" variant="secondary" onClick={() => rollAll("all")} disabled={!combatants.length} data-testid="button-roll-init"><Dices className="mr-1 h-4 w-4" />Roll all</Button>
        {!compact && <Button size="sm" variant="secondary" onClick={() => rollAll("monsters")} disabled={!combatants.length} data-testid="button-roll-monsters">Roll monsters</Button>}
      </div>

      <ol className="flex flex-col gap-1.5">
        {combatants.length === 0 && <li className="py-3 text-center text-xs text-muted-foreground">Add the party and some monsters, then Roll all.</li>}
        {combatants.map((c, i) => {
          const isTurn = i === turn;
          const pct = c.maxHp ? Math.max(0, Math.min(1, (c.hp ?? 0) / c.maxHp)) : null;
          const down = c.hp != null && c.hp <= 0;
          return (
            <li key={c.id} data-testid={`combatant-${c.id}`} className={cn("rounded-md border px-2.5 py-1.5", isTurn ? "border-primary bg-primary/10" : "border-border bg-background/40", down && "opacity-60")}>
              <div className="flex items-center gap-2">
                <Input value={c.init} onChange={(e) => update(c.id, { init: Number(e.target.value.replace(/[^\d-]/g, "")) || 0 })} onBlur={() => setCombatants(sortList)} className="h-8 w-12 px-1 text-center font-mono" aria-label="Initiative" data-testid={`input-init-${c.id}`} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                    {c.isPlayer ? <Users className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--chart-3))]" /> : <Skull className="h-3.5 w-3.5 shrink-0 text-destructive" />}
                    <span className="truncate">{c.name}</span>
                    {c.ac != null && <span className="flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground"><Shield className="h-3 w-3" />{c.ac}</span>}
                  </p>
                  {pct != null && <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted"><div className={cn("h-full", pct > 0.5 ? "bg-[hsl(var(--chart-2))]" : pct > 0.25 ? "bg-primary" : "bg-destructive")} style={{ width: `${pct * 100}%` }} /></div>}
                  {c.conditions.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{c.conditions.map((x) => <span key={x} className="rounded bg-muted px-1.5 text-[11px]">{x}</span>)}</p>}
                </div>
                {c.hp != null && (
                  <Popover>
                    <PopoverTrigger asChild><button className="flex items-center gap-1 rounded px-1.5 py-1 font-mono text-xs hover:bg-accent" data-testid={`button-hp-${c.id}`}><Heart className="h-3 w-3 text-destructive" />{c.hp}/{c.maxHp}</button></PopoverTrigger>
                    <PopoverContent className="w-56"><HpEditor c={c} onChange={(hp) => update(c.id, { hp })} /></PopoverContent>
                  </Popover>
                )}
                <Popover>
                  <PopoverTrigger asChild><Button size="sm" variant="ghost" className="h-8 px-2 text-xs" data-testid={`button-conditions-${c.id}`}>Cond.</Button></PopoverTrigger>
                  <PopoverContent className="w-64"><div className="flex flex-wrap gap-1">{CONDITIONS.map((x) => {
                    const on = c.conditions.includes(x);
                    return <button key={x} onClick={() => update(c.id, { conditions: on ? c.conditions.filter((y) => y !== x) : [...c.conditions, x] })} className={cn("rounded-full border px-2 py-0.5 text-xs", on ? "border-primary bg-primary/15" : "border-border text-muted-foreground")}>{x}</button>;
                  })}</div></PopoverContent>
                </Popover>
                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => setCombatants((l) => l.filter((x) => x.id !== c.id))} aria-label="Remove" data-testid={`button-remove-${c.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-border p-2">
        <Button size="sm" variant="secondary" onClick={addParty} disabled={!party.length} data-testid="button-add-party"><Users className="mr-1 h-4 w-4" />Add party ({party.length})</Button>
        <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addMonster()} placeholder="Monster name" className="h-8 min-w-0 flex-1 basis-28" data-testid="input-monster-name" />
        <Input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} className="h-8 w-12 font-mono" aria-label="How many" title="How many" data-testid="input-monster-count" />
        <Input value={bonus} onChange={(e) => setBonus(e.target.value)} className="h-8 w-14 font-mono" aria-label="Init bonus" title="Initiative bonus" data-testid="input-monster-bonus" />
        <Input value={hp} onChange={(e) => setHp(e.target.value)} placeholder="HP or 2d6+2" className="h-8 w-24 font-mono" aria-label="HP" data-testid="input-monster-hp" />
        <Button size="sm" onClick={addMonster} disabled={!name.trim()} data-testid="button-add-monster"><Plus className="h-4 w-4" /></Button>
      </div>
      {combatants.length > 0 && !compact && <Button variant="ghost" size="sm" className="self-end text-xs text-muted-foreground" onClick={() => { setCombatants(() => []); resetCombat(); }} data-testid="button-clear-combat">End combat</Button>}
    </div>
  );
}

function HpEditor({ c, onChange }: { c: Combatant; onChange: (hp: number) => void }) {
  const [amt, setAmt] = useState("");
  const n = Number(amt) || 0;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{c.name}: <span className="font-mono">{c.hp}/{c.maxHp}</span></p>
      <Input autoFocus value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, ""))} placeholder="Amount" className="h-9 font-mono" data-testid="input-hp-amount" />
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="destructive" onClick={() => { onChange((c.hp ?? 0) - n); setAmt(""); }} data-testid="button-damage">Damage</Button>
        <Button size="sm" variant="secondary" onClick={() => { onChange(Math.min(c.maxHp ?? Infinity, (c.hp ?? 0) + n)); setAmt(""); }} data-testid="button-heal">Heal</Button>
      </div>
    </div>
  );
}
