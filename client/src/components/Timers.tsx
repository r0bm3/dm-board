import { useState } from "react";
import { useStore, fmtDuration, type Timer } from "@/state/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BUILTIN_SOUNDS } from "@/lib/audio";
import { Pause, Play, RotateCcw, X, Plus, Zap, Dices, Timer as TimerIcon, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { CustomEvent } from "@shared/schema";

const ONE_SHOTS = BUILTIN_SOUNDS.filter((s) => !s.loop);

export function SessionClock() {
  const { now, sessionStart, setSessionStart } = useStore();
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-sm tabular text-foreground" data-testid="text-session-clock">{sessionStart ? fmtDuration(now - sessionStart, true) : "0:00:00"}</span>
      <Button size="sm" variant={sessionStart ? "secondary" : "default"} className="h-7 px-2.5 text-xs" onClick={() => setSessionStart(sessionStart ? null : Date.now())} data-testid="button-session-toggle">
        {sessionStart ? "End session" : "Start session"}
      </Button>
    </div>
  );
}

function TimerRow({ t }: { t: Timer }) {
  const { timerRemaining, toggleTimer, resetTimer, removeTimer } = useStore();
  const rem = timerRemaining(t);
  const pct = t.kind === "countdown" ? 1 - rem / t.duration : 0;
  const urgent = t.kind === "countdown" && t.startedAt && rem < 10_000;
  return (
    <div className={cn("relative overflow-hidden rounded-md border bg-background/40 px-3 py-2", t.done ? "border-primary/60 animate-ember" : "border-border")} data-testid={`timer-${t.id}`}>
      {t.kind === "countdown" && <div className="absolute inset-y-0 left-0 bg-primary/10 transition-[width] duration-200" style={{ width: `${pct * 100}%` }} />}
      <div className="relative flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">{t.label}{t.kind === "stopwatch" ? " · stopwatch" : ""}</p>
          <p className={cn("font-mono text-lg font-semibold tabular", urgent ? "text-destructive" : t.done ? "text-primary" : "")}>{t.done ? "Done" : fmtDuration(rem)}</p>
        </div>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => toggleTimer(t.id)} aria-label={t.startedAt ? "Pause" : "Start"} data-testid={`button-timer-toggle-${t.id}`}>{t.startedAt ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => resetTimer(t.id)} aria-label="Reset" data-testid={`button-timer-reset-${t.id}`}><RotateCcw className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => removeTimer(t.id)} aria-label="Remove" data-testid={`button-timer-remove-${t.id}`}><X className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

const QUICK = [["1 min", 60], ["5 min", 300], ["10 min", 600], ["1 hour", 3600]] as const;

export function TimerList({ compact }: { compact?: boolean }) {
  const { timers, addTimer } = useStore();
  const [label, setLabel] = useState("");
  const [mins, setMins] = useState("3");
  const [secs, setSecs] = useState("0");
  const [sound, setSound] = useState("alarm");
  const add = (kind: Timer["kind"], dur?: number, l?: string) => {
    const d = dur ?? (Number(mins) * 60 + Number(secs)) * 1000;
    if (kind === "countdown" && d <= 0) return;
    addTimer({ label: l || label || (kind === "stopwatch" ? "Stopwatch" : `${fmtDuration(d)} timer`), kind, duration: d, sound }, true);
    setLabel("");
  };
  return (
    <div className="flex flex-col gap-2">
      {timers.length === 0 && <p className="py-2 text-center text-xs text-muted-foreground">No timers. Add one below.</p>}
      {timers.map((t) => <TimerRow key={t.id} t={t} />)}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {QUICK.map(([l, s]) => <Button key={l} size="sm" variant="secondary" className="h-7 text-xs" onClick={() => add("countdown", s * 1000, `${l} timer`)} data-testid={`button-quick-${s}`}>+{l}</Button>)}
        <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => add("stopwatch", 0)} data-testid="button-add-stopwatch">+Stopwatch</Button>
      </div>
      {!compact && (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-md border border-dashed border-border p-3 sm:grid-cols-[1fr_auto_auto_auto_auto]">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (e.g. Ritual completes)" className="col-span-2 h-9 sm:col-span-1" data-testid="input-timer-label" />
          <div className="flex items-center gap-1"><Input value={mins} onChange={(e) => setMins(e.target.value.replace(/\D/g, ""))} className="h-9 w-16 font-mono" aria-label="Minutes" data-testid="input-timer-min" /><span className="text-xs text-muted-foreground">min</span></div>
          <div className="flex items-center gap-1"><Input value={secs} onChange={(e) => setSecs(e.target.value.replace(/\D/g, ""))} className="h-9 w-16 font-mono" aria-label="Seconds" data-testid="input-timer-sec" /><span className="text-xs text-muted-foreground">sec</span></div>
          <Select value={sound} onValueChange={setSound}>
            <SelectTrigger className="h-9 w-36" data-testid="select-timer-sound"><SelectValue /></SelectTrigger>
            <SelectContent>{ONE_SHOTS.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
          <Button className="h-9" onClick={() => add("countdown")} data-testid="button-add-timer"><Plus className="mr-1 h-4 w-4" />Add</Button>
        </div>
      )}
    </div>
  );
}

const SEV = { calm: "border-l-[hsl(var(--chart-2))]", notable: "border-l-primary", danger: "border-l-destructive" } as Record<string, string>;

export function EventGenerator({ compact }: { compact?: boolean }) {
  const { tables, eventCfg, setEventCfg, eventRunning, nextEventAt, startEvents, stopEvents, fireEvent, eventLog, clearEventLog, now } = useStore();
  const remaining = nextEventAt ? Math.max(0, nextEventAt - now) : null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={eventRunning ? stopEvents : startEvents} variant={eventRunning ? "secondary" : "default"} className="h-9" data-testid="button-events-toggle">
          {eventRunning ? <><Pause className="mr-1.5 h-4 w-4" />Stop</> : <><TimerIcon className="mr-1.5 h-4 w-4" />Start random events</>}
        </Button>
        <Button variant="secondary" className="h-9" onClick={() => fireEvent()} data-testid="button-event-now"><Zap className="mr-1.5 h-4 w-4" />Trigger now</Button>
        <div className="ml-auto text-right">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Next event</p>
          <p className="font-mono text-sm font-semibold tabular" data-testid="text-next-event">{remaining != null ? fmtDuration(remaining) : "—"}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Every</span>
        <Input value={eventCfg.minMinutes} onChange={(e) => setEventCfg({ minMinutes: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 })} className="h-8 w-14 font-mono" aria-label="Min minutes" data-testid="input-event-min" />
        <span>to</span>
        <Input value={eventCfg.maxMinutes} onChange={(e) => setEventCfg({ maxMinutes: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 })} className="h-8 w-14 font-mono" aria-label="Max minutes" data-testid="input-event-max" />
        <span>minutes (random)</span>
        {!compact && (
          <label className="ml-auto flex items-center gap-2"><Switch checked={eventCfg.pushToPlayers} onCheckedChange={(v) => setEventCfg({ pushToPlayers: v })} data-testid="switch-push-players" />Show on player screen</label>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tables.map((t) => {
          const on = eventCfg.tables.includes(t.id);
          return (
            <button key={t.id} data-testid={`toggle-table-${t.id}`} onClick={() => setEventCfg({ tables: on ? eventCfg.tables.filter((x) => x !== t.id) : [...eventCfg.tables, t.id] })}
              className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary/60 bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}
              onDoubleClick={() => fireEvent(t.id)} title="Click to include · double-click to roll this table now">
              {t.name} <span className="text-muted-foreground">{t.entries.length}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-col gap-1.5">
        {eventLog.length === 0 ? <p className="py-2 text-center text-xs text-muted-foreground">Fired events appear here. Dice like [[1d4+1]] are rolled automatically.</p> :
          eventLog.slice(0, compact ? 3 : 50).map((e) => (
            <div key={e.id} className={cn("animate-slidein rounded-md border border-border border-l-4 bg-background/40 px-3 py-2", SEV[e.severity ?? "notable"])} data-testid={`event-${e.id}`}>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{e.table} · {new Date(e.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p>
              <p className="text-sm">{e.text}</p>
            </div>
          ))}
        {!compact && eventLog.length > 0 && <Button variant="ghost" size="sm" className="self-end text-xs text-muted-foreground" onClick={clearEventLog} data-testid="button-clear-events">Clear log</Button>}
      </div>
    </div>
  );
}

export function CustomEventEditor() {
  const { tables } = useStore();
  const { data: events = [] } = useQuery<CustomEvent[]>({ queryKey: ["/api/events"] });
  const [table, setTable] = useState("wandering");
  const [newTable, setNewTable] = useState("");
  const [text, setText] = useState("");
  const add = useMutation({
    mutationFn: () => apiRequest("POST", "/api/events", { tableName: newTable.trim() || table, text: text.trim(), weight: 1 }),
    onSuccess: () => { setText(""); setNewTable(""); queryClient.invalidateQueries({ queryKey: ["/api/events"] }); },
  });
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/events/${id}`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/events"] }) });
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-[200px_1fr]">
        <Select value={table} onValueChange={setTable}>
          <SelectTrigger className="h-9" data-testid="select-event-table"><SelectValue /></SelectTrigger>
          <SelectContent>{tables.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
        </Select>
        <Input value={newTable} onChange={(e) => setNewTable(e.target.value)} placeholder="…or name a new table (e.g. Underdark)" className="h-9" data-testid="input-new-table" />
      </div>
      <div className="flex gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && text.trim() && add.mutate()} placeholder="[[1d6]] kobolds trigger a rockfall trap" className="h-9" data-testid="input-event-text" />
        <Button className="h-9" disabled={!text.trim() || add.isPending} onClick={() => add.mutate()} data-testid="button-add-event"><Plus className="mr-1 h-4 w-4" />Add</Button>
      </div>
      <p className="text-xs text-muted-foreground"><Dices className="mr-1 inline h-3.5 w-3.5" />Wrap dice in double brackets — [[2d4]] — and they're rolled each time the event fires.</p>
      <div className="flex flex-col gap-1.5">
        {events.length === 0 ? <p className="text-xs text-muted-foreground">No custom events yet.</p> : events.map((e) => (
          <div key={e.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm" data-testid={`custom-event-${e.id}`}>
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{tables.find((t) => t.id === e.tableName)?.name ?? e.tableName}</span>
            <span className="min-w-0 flex-1 truncate">{e.text}</span>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => del.mutate(e.id)} aria-label="Delete" data-testid={`button-delete-event-${e.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        ))}
      </div>
    </div>
  );
}
