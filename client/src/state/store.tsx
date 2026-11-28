import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { roll as rollDice, rollInline, type RollResult } from "@/lib/dice";
import { audio, playBuiltin } from "@/lib/audio";
import { BUILTIN_TABLES, pickWeighted, type EventTable } from "@/lib/events";
import { useQuery } from "@tanstack/react-query";
import type { CustomEvent } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

export interface Timer { id: string; label: string; kind: "countdown" | "stopwatch"; duration: number; elapsed: number; startedAt: number | null; sound: string; done?: boolean }
export interface FiredEvent { id: string; table: string; text: string; severity?: string; at: number }
export interface EventConfig { tables: string[]; minMinutes: number; maxMinutes: number; sound: string; pushToPlayers: boolean }
export interface Combatant { id: string; name: string; init: number; initBonus: number; hp?: number; maxHp?: number; ac?: number; isPlayer: boolean; conditions: string[]; note?: string }

interface Store {
  now: number;
  // dice
  history: RollResult[];
  doRoll: (formula: string, opts?: { label?: string; mode?: "adv" | "dis" | null; silent?: boolean }) => RollResult | null;
  clearHistory: () => void;
  // session
  sessionStart: number | null; setSessionStart: (t: number | null) => void;
  // timers
  timers: Timer[];
  addTimer: (t: Omit<Timer, "id" | "elapsed" | "startedAt">, autostart?: boolean) => void;
  toggleTimer: (id: string) => void; resetTimer: (id: string) => void; removeTimer: (id: string) => void;
  timerRemaining: (t: Timer) => number;
  // random events
  tables: EventTable[];
  eventCfg: EventConfig; setEventCfg: (c: Partial<EventConfig>) => void;
  eventRunning: boolean; nextEventAt: number | null; startEvents: () => void; stopEvents: () => void;
  fireEvent: (tableId?: string) => FiredEvent | null;
  eventLog: FiredEvent[]; clearEventLog: () => void;
  // initiative
  combatants: Combatant[]; setCombatants: (fn: (c: Combatant[]) => Combatant[]) => void;
  turn: number; round: number; nextTurn: () => void; prevTurn: () => void; resetCombat: () => void;
  // audio
  playing: string[]; masterVolume: number; setMasterVolume: (v: number) => void;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => { const c = useContext(Ctx); if (!c) throw new Error("no store"); return c; };
const uid = () => Math.random().toString(36).slice(2, 10);

export function StoreProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState<RollResult[]>([]);
  const [sessionStart, setSessionStart] = useState<number | null>(null);
  const [timers, setTimers] = useState<Timer[]>([
    { id: uid(), label: "Turn timer", kind: "countdown", duration: 60_000, elapsed: 0, startedAt: null, sound: "alarm" },
    { id: uid(), label: "Short rest", kind: "countdown", duration: 60 * 60_000, elapsed: 0, startedAt: null, sound: "bell" },
  ]);
  const [eventCfg, setEventCfgState] = useState<EventConfig>({ tables: ["wandering", "weather", "hazard", "deck", "deck-more", "deck-inspiration"], minMinutes: 10, maxMinutes: 20, sound: "gong", pushToPlayers: false });
  const [eventRunning, setEventRunning] = useState(false);
  const [nextEventAt, setNextEventAt] = useState<number | null>(null);
  const [eventLog, setEventLog] = useState<FiredEvent[]>([]);
  const [combatants, setCombatantsState] = useState<Combatant[]>([]);
  const [turn, setTurn] = useState(0);
  const [round, setRound] = useState(1);
  const [playing, setPlaying] = useState<string[]>([]);
  const [masterVolume, setMV] = useState(audio.masterVolume);

  const { data: custom = [] } = useQuery<CustomEvent[]>({ queryKey: ["/api/events"] });
  const tables = useMemo<EventTable[]>(() => {
    const base = BUILTIN_TABLES.map((t) => ({ ...t, entries: [...t.entries, ...custom.filter((c) => c.tableName === t.id).map((c) => ({ text: c.text, weight: c.weight, severity: "notable" as const }))] }));
    const extra = Array.from(new Set(custom.map((c) => c.tableName))).filter((n) => !BUILTIN_TABLES.some((t) => t.id === n));
    return [...base, ...extra.map((n) => ({ id: n, name: n, entries: custom.filter((c) => c.tableName === n).map((c) => ({ text: c.text, weight: c.weight, severity: "notable" as const })) }))];
  }, [custom]);

  useEffect(() => audio.on(() => setPlaying(Array.from(audio.playing.keys()))), []);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, []);

  const doRoll = useCallback((formula: string, opts: { label?: string; mode?: "adv" | "dis" | null; silent?: boolean } = {}) => {
    const r = rollDice(formula, opts);
    if (!r) return null;
    setHistory((h) => [r, ...h].slice(0, 100));
    if (!opts.silent) { if (r.crit) playBuiltin("fanfare", 0.7); else if (r.fumble) playBuiltin("fumble", 0.7); }
    return r;
  }, []);

  const timerRemaining = (t: Timer) => {
    const el = t.elapsed + (t.startedAt ? now - t.startedAt : 0);
    return t.kind === "countdown" ? Math.max(0, t.duration - el) : el;
  };

  // complete countdowns
  useEffect(() => {
    let changed = false;
    const next = timers.map((t) => {
      if (t.kind === "countdown" && t.startedAt && t.elapsed + (now - t.startedAt) >= t.duration) {
        changed = true;
        if (t.sound) playBuiltin(t.sound);
        toast({ title: `${t.label} finished`, description: "Timer complete." });
        return { ...t, elapsed: t.duration, startedAt: null, done: true };
      }
      return t;
    });
    if (changed) setTimers(next);
  }, [now]); // eslint-disable-line

  const addTimer: Store["addTimer"] = (t, autostart) => setTimers((ts) => [...ts, { ...t, id: uid(), elapsed: 0, startedAt: autostart ? Date.now() : null }]);
  const toggleTimer = (id: string) => setTimers((ts) => ts.map((t) => {
    if (t.id !== id) return t;
    if (t.startedAt) return { ...t, elapsed: t.elapsed + Date.now() - t.startedAt, startedAt: null };
    if (t.done) return { ...t, elapsed: 0, done: false, startedAt: Date.now() };
    return { ...t, startedAt: Date.now() };
  }));
  const resetTimer = (id: string) => setTimers((ts) => ts.map((t) => (t.id === id ? { ...t, elapsed: 0, startedAt: null, done: false } : t)));
  const removeTimer = (id: string) => setTimers((ts) => ts.filter((t) => t.id !== id));

  // random events
  const cfgRef = useRef(eventCfg); cfgRef.current = eventCfg;
  const tablesRef = useRef(tables); tablesRef.current = tables;
  const scheduleNext = useCallback(() => {
    const c = cfgRef.current;
    const lo = Math.max(0.1, Math.min(c.minMinutes, c.maxMinutes)), hi = Math.max(c.minMinutes, c.maxMinutes, lo);
    setNextEventAt(Date.now() + (lo + Math.random() * (hi - lo)) * 60_000);
  }, []);
  const fireEvent = useCallback((tableId?: string): FiredEvent | null => {
    const c = cfgRef.current;
    const pool = tablesRef.current.filter((t) => (tableId ? t.id === tableId : c.tables.includes(t.id)) && t.entries.length);
    if (!pool.length) { toast({ title: "No event tables selected", variant: "destructive" }); return null; }
    const table = pool[Math.floor(Math.random() * pool.length)];
    const entry = pickWeighted(table.entries)!;
    const ev: FiredEvent = { id: uid(), table: table.name, text: rollInline(entry.text), severity: entry.severity, at: Date.now() };
    setEventLog((l) => [ev, ...l].slice(0, 200));
    if (c.sound) playBuiltin(c.sound, 0.8);
    toast({ title: table.name, description: ev.text });
    if (c.pushToPlayers) apiRequest("PUT", "/api/player", { banner: { text: ev.text, at: Date.now() } }).catch(() => {});
    return ev;
  }, [toast]);
  useEffect(() => {
    if (eventRunning && nextEventAt && now >= nextEventAt) { fireEvent(); scheduleNext(); }
  }, [now, eventRunning, nextEventAt, fireEvent, scheduleNext]);
  const startEvents = () => { setEventRunning(true); scheduleNext(); };
  const stopEvents = () => { setEventRunning(false); setNextEventAt(null); };
  const setEventCfg = (c: Partial<EventConfig>) => setEventCfgState((p) => ({ ...p, ...c }));

  // initiative
  const setCombatants = (fn: (c: Combatant[]) => Combatant[]) => setCombatantsState((c) => fn(c));
  const sorted = combatants.length;
  const nextTurn = () => { if (!sorted) return; setTurn((t) => { if (t + 1 >= combatants.length) { setRound((r) => r + 1); return 0; } return t + 1; }); };
  const prevTurn = () => { if (!sorted) return; setTurn((t) => { if (t - 1 < 0) { setRound((r) => Math.max(1, r - 1)); return combatants.length - 1; } return t - 1; }); };
  const resetCombat = () => { setTurn(0); setRound(1); };

  const value: Store = {
    now, history, doRoll, clearHistory: () => setHistory([]),
    sessionStart, setSessionStart,
    timers, addTimer, toggleTimer, resetTimer, removeTimer, timerRemaining,
    tables, eventCfg, setEventCfg, eventRunning, nextEventAt, startEvents, stopEvents, fireEvent, eventLog, clearEventLog: () => setEventLog([]),
    combatants, setCombatants, turn, round, nextTurn, prevTurn, resetCombat,
    playing, masterVolume, setMasterVolume: (v) => { audio.setMaster(v); setMV(v); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function fmtDuration(ms: number, showHours = false) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 || showHours ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}
