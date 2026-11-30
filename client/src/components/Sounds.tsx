import { useEffect, useMemo, useRef, useState } from "react";
import { httpsUrl } from "@/components/AccessGate";
import { useQuery, useMutation } from "@tanstack/react-query";
import { audio, BUILTIN_SOUNDS } from "@/lib/audio";
import { fileUrl, uploadAsset, errMessage } from "@/lib/api";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useStore } from "@/state/store";
import { detectBrowser, detectOS, OUTPUT_HELP } from "@/lib/platform";
import type { AssetMeta } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Speaker, Square, Upload, Repeat, Trash2, Volume2, Airplay, MonitorSpeaker, Loader2, Music2, Waves, Zap, ChevronLeft, ChevronRight, Plus, X, Play, Pencil, Copy, RotateCcw, Info, BookMarked } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Empty } from "@/components/Panel";
import { allSounds, resolve, startRef, toggleRef, PACK, PACK_NAME, type SoundRef } from "@/lib/packs";
import { DEFAULT_SCENES, presetOf, withPresets, sceneUid, type Scene, type Campaign, type ScenesState } from "@/lib/scenes";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const GROUPS = ["Ambience", "Combat", "Magic", "Effects"] as const;

export function OutputPicker() {
  const { masterVolume, setMasterVolume } = useStore();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [sink, setSink] = useState(audio.sinkId);
  const [msg, setMsg] = useState("");
  const os = detectOS(), browser = detectBrowser();
  const help = OUTPUT_HELP[os];
  const refresh = async () => setDevices(await audio.listOutputs());
  useEffect(() => { refresh(); const h = () => refresh(); navigator.mediaDevices?.addEventListener?.("devicechange", h); return () => navigator.mediaDevices?.removeEventListener?.("devicechange", h); }, []);
  const current = devices.find((d) => d.deviceId === sink);
  const named = devices.some((d) => d.deviceId && d.deviceId !== "default" && d.label);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm" className="h-8 gap-1.5 px-2.5 text-xs" data-testid="button-output-picker">
          <MonitorSpeaker className="h-4 w-4" /><span className="hidden max-w-[140px] truncate lg:inline">{current?.label || "System output"}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px]">
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-sm font-semibold">Audio output</p>
            <p className="text-xs text-muted-foreground">Detected {help.title} · {browser === "firefox" ? "Firefox" : browser === "safari" ? "Safari" : browser === "chromium" ? "Chrome" : "browser"}</p>
          </div>
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-muted-foreground" />
            <Slider value={[masterVolume * 100]} max={100} step={1} onValueChange={([v]) => setMasterVolume(v / 100)} data-testid="slider-master" aria-label="Master volume" />
            <span className="w-9 text-right font-mono text-xs">{Math.round(masterVolume * 100)}</span>
          </div>
          {audio.sinkSupported ? (
            <>
              <Select value={sink || "default"} onValueChange={async (v) => { const id = v === "default" ? "" : v; await audio.setSink(id); setSink(id); }}>
                <SelectTrigger className="h-9" data-testid="select-output"><SelectValue placeholder="System default" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">System default</SelectItem>
                  {devices.filter((d) => d.deviceId && d.deviceId !== "default").map((d) => <SelectItem key={d.deviceId} value={d.deviceId}>{d.label || "Output device"}</SelectItem>)}
                </SelectContent>
              </Select>
              {audio.selectSupported && (
                <Button size="sm" variant="secondary" data-testid="button-choose-output" onClick={async () => {
                  try { const d = await audio.chooseOutput(); if (d) { setSink(d.deviceId); setMsg(`Sending audio to ${d.label}`); } await refresh(); }
                  catch (e: any) { setMsg(e?.name === "NotAllowedError" ? "The browser blocked device selection here. Open the app in its own tab and try again." : String(e?.message ?? e)); }
                }}><Speaker className="mr-1.5 h-4 w-4" />Choose output (USB-C / HDMI / Bluetooth)</Button>
              )}
              {!audio.selectSupported && !named && (
                <>
                  <Button size="sm" variant="secondary" data-testid="button-list-outputs" onClick={async () => {
                    try { await audio.unlockOutputs(); await refresh(); setMsg("Outputs listed. Pick one above."); }
                    catch (e: any) { setMsg(e?.name === "NotAllowedError" ? "Chrome needs microphone permission to list speakers. Allow it from the icon in the address bar, then try again." : e?.name === "NotFoundError" ? "Chrome only lists speakers when a microphone is connected. Change the system output instead." : String(e?.message ?? e)); }
                  }}><Speaker className="mr-1.5 h-4 w-4" />List outputs (USB-C / HDMI / Bluetooth)</Button>
                  <p className="text-xs text-muted-foreground">Chrome asks for microphone access before it will name your speakers. DM Board never records; the microphone is released immediately.</p>
                </>
              )}
            </>
          ) : !window.isSecureContext ? (
            <p className="text-xs text-muted-foreground" data-testid="text-output-insecure">Browsers only let a page choose a sound output over a secure connection, and this one was opened over plain HTTP. <a className="text-primary underline" href={httpsUrl()}>Open it over HTTPS</a> (accept the certificate warning once), or change this device's system output instead.</p>
          ) : <p className="text-xs text-muted-foreground">This browser can't pick outputs per page — change the system output instead.</p>}
          {audio.airplaySupported && <Button size="sm" variant="secondary" onClick={() => audio.showAirPlay()} data-testid="button-airplay"><Airplay className="mr-1.5 h-4 w-4" />AirPlay…</Button>}
          {msg && <p className="text-xs text-primary">{msg}</p>}
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{help.steps.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Pad({ id, name, loop, active, onClick, onDelete, testId }: { id: string; name: string; loop: boolean; active: boolean; onClick: () => void; onDelete?: () => void; testId: string }) {
  return (
    <div className="group relative">
      <button onClick={onClick} data-testid={testId}
        className={cn("hover-elevate active-elevate-2 flex h-16 w-full flex-col items-start justify-between rounded-md border px-3 py-2 text-left",
          active ? "border-primary bg-primary/15 animate-ember" : "border-border bg-background/40")}>
        <span className="line-clamp-2 text-sm font-medium leading-tight">{name}</span>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">{loop ? <><Repeat className="h-3 w-3" />loop</> : "one-shot"}{active && <span className="ml-1 text-primary">● playing</span>}</span>
      </button>
      {onDelete && <button onClick={onDelete} className="absolute right-1 top-1 hidden rounded p-1 text-muted-foreground hover:text-destructive group-hover:block" aria-label={`Delete ${name}`} data-testid={`button-delete-${id}`}><Trash2 className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

export function AudioUploads({ compact }: { compact?: boolean }) {
  const { playing } = useStore();
  const { toast } = useToast();
  const { data: files = [] } = useQuery<AssetMeta[]>({ queryKey: ["/api/assets?kind=audio"] });
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [loopUpload, setLoopUpload] = useState(true);
  const [category, setCategory] = useState("Custom");
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/assets/${id}`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/assets?kind=audio"] }) });
  const toggleLoop = useMutation({ mutationFn: (a: AssetMeta) => apiRequest("PATCH", `/api/assets/${a.id}`, { loop: a.loop ? 0 : 1 }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/assets?kind=audio"] }) });

  const playFile = (a: AssetMeta) => {
    const key = `f:${a.id}`;
    audio.press(key, !!a.loop, () => audio.playFile(key, a.name, fileUrl(a.id), !!a.loop));
  };
  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    try {
      for (const f of Array.from(list)) await uploadAsset(f, "audio", { loop: loopUpload, category });
      queryClient.invalidateQueries({ queryKey: ["/api/assets?kind=audio"] });
      toast({ title: `Added ${list.length} sound${list.length > 1 ? "s" : ""}` });
    } catch (e) { toast({ title: "Upload failed", description: await errMessage(e), variant: "destructive" }); }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const builtins = compact ? BUILTIN_SOUNDS.filter((s) => ["rain", "fire", "tavern", "dread", "drums", "sword", "roar", "thunder", "magic", "door", "explosion", "fanfare"].includes(s.id)) : BUILTIN_SOUNDS;
  const customGroups = Array.from(new Set(files.map((f) => f.category)));

  return (
    <div className="flex flex-col gap-4">
      {compact ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {builtins.map((s) => <Pad key={s.id} id={s.id} name={s.name} loop={s.loop} active={playing.includes(`b:${s.id}`)} onClick={() => toggleRef(`b:${s.id}`, [])} testId={`pad-${s.id}`} />)}
          {files.slice(0, 4).map((a) => <Pad key={a.id} id={`f${a.id}`} name={a.name} loop={!!a.loop} active={playing.includes(`f:${a.id}`)} onClick={() => playFile(a)} testId={`pad-file-${a.id}`} />)}
        </div>
      ) : (
        <>
          {customGroups.map((g) => (
            <div key={g}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g} <span className="font-normal normal-case">(your uploads)</span></h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                {files.filter((f) => f.category === g).map((a) => (
                  <div key={a.id} className="flex flex-col gap-1">
                    <Pad id={`f${a.id}`} name={a.name} loop={!!a.loop} active={playing.includes(`f:${a.id}`)} onClick={() => playFile(a)} onDelete={() => del.mutate(a.id)} testId={`pad-file-${a.id}`} />
                    <button className="self-start text-[11px] text-muted-foreground hover:text-foreground" onClick={() => toggleLoop.mutate(a)} data-testid={`button-loop-${a.id}`}>{a.loop ? "Set one-shot" : "Set loop"}</button>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-border p-3"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files); }}>
            <input ref={fileRef} type="file" accept="audio/*,.mp3,.ogg,.wav,.m4a,.flac,.opus,.webm" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} data-testid="input-audio-file" />
            <Button onClick={() => fileRef.current?.click()} disabled={uploading} data-testid="button-upload-audio">{uploading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Upload className="mr-1.5 h-4 w-4" />}Upload audio</Button>
            <Input value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 w-40" placeholder="Category" aria-label="Category" data-testid="input-audio-category" />
            <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={loopUpload} onCheckedChange={setLoopUpload} data-testid="switch-loop-upload" />Loop by default</label>
            <p className="text-xs text-muted-foreground">or drop MP3 / OGG / WAV / M4A / FLAC files here</p>
          </div>
        </>
      )}
    </div>
  );
}

export function NowPlaying() {
  const { playing } = useStore();
  if (!playing.length) return null;
  return (
    <Button size="sm" variant="destructive" className="h-8 gap-1.5 px-2.5 text-xs" onClick={() => audio.stopAll()} data-testid="button-stop-all">
      <Square className="h-3.5 w-3.5" />Stop all ({playing.length})
    </Button>
  );
}

// ---------- Scene-based soundboard ----------
const KIND_META = {
  Music: { title: "Music", hint: "One loop at a time · press again to stop", icon: Music2 },
  Ambience: { title: "Ambience", hint: "Replaces the loop that is playing", icon: Waves },
  Trigger: { title: "Triggers", hint: "One-shots · keys 1–9", icon: Zap },
} as const;
const FIELD: Record<SoundRef["kind"], "music" | "ambience" | "triggers"> = { Music: "music", Ambience: "ambience", Trigger: "triggers" };

function useScenes() {
  const q = useQuery<ScenesState | null>({ queryKey: ["/api/scenes"] });
  const state: ScenesState = useMemo(() => (q.data && q.data.campaigns?.length ? withPresets(q.data) : DEFAULT_SCENES), [q.data]);
  const timer = useRef<number>();
  const save = (next: ScenesState) => {
    queryClient.setQueryData(["/api/scenes"], next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => apiRequest("PUT", "/api/scenes", next).catch(() => {}), 400);
  };
  return { state, save, loading: q.isLoading };
}

function ScenePad({ s, active, vol, editing, hotkey, onClick, onRemove, onMove, onVol }: {
  s: SoundRef; active: boolean; vol: number; editing: boolean; hotkey?: string;
  onClick: () => void; onRemove: () => void; onMove: (d: -1 | 1) => void; onVol: (v: number) => void;
}) {
  return (
    <div className={cn("flex flex-col rounded-md border", active ? "border-primary bg-primary/15 animate-ember" : "border-border bg-background/40")}>
      <button onClick={onClick} data-testid={`pad-${s.ref}`} className="hover-elevate active-elevate-2 flex h-16 w-full flex-col items-start justify-between rounded-md px-3 py-2 text-left">
        <span className="flex w-full items-start gap-1">
          <span className="line-clamp-2 flex-1 text-sm font-medium leading-tight">{s.name}</span>
          {hotkey && <kbd className="rounded border border-border px-1 font-mono text-[10px] text-muted-foreground">{hotkey}</kbd>}
        </span>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
          {s.loop ? <><Repeat className="h-3 w-3" />loop</> : "one-shot"}{s.source !== PACK_NAME && <span className="truncate">· {s.source === "Your uploads" ? "upload" : "synth"}</span>}
          {active && <span className="ml-1 text-primary">● playing</span>}
        </span>
      </button>
      {editing && (
        <div className="flex items-center gap-1 border-t border-border px-1.5 py-1">
          <button onClick={() => onMove(-1)} className="rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Move left" data-testid={`button-move-left-${s.ref}`}><ChevronLeft className="h-3.5 w-3.5" /></button>
          <button onClick={() => onMove(1)} className="rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Move right" data-testid={`button-move-right-${s.ref}`}><ChevronRight className="h-3.5 w-3.5" /></button>
          <Slider value={[vol * 100]} max={150} step={5} onValueChange={([v]) => onVol(v / 100)} className="mx-1 flex-1" aria-label="Pad volume" data-testid={`slider-vol-${s.ref}`} />
          <button onClick={onRemove} className="rounded p-0.5 text-muted-foreground hover:text-destructive" aria-label={`Remove ${s.name}`} data-testid={`button-remove-${s.ref}`}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
    </div>
  );
}

function AddSound({ kind, all, existing, onAdd }: { kind: SoundRef["kind"]; all: SoundRef[]; existing: string[]; onAdd: (ref: string) => void }) {
  const [open, setOpen] = useState(false);
  const preferred = all.filter((s) => s.kind === kind), others = all.filter((s) => s.kind !== kind);
  const item = (s: SoundRef) => (
    <CommandItem key={s.ref} value={`${s.name} ${s.group} ${s.source} ${s.ref}`} disabled={existing.includes(s.ref)} onSelect={() => { onAdd(s.ref); }} data-testid={`option-add-${s.ref}`}>
      <span className="flex-1 truncate">{s.name}</span><span className="ml-2 text-[11px] text-muted-foreground">{s.group}</span>
    </CommandItem>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="flex h-16 items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground hover:border-primary hover:text-foreground" data-testid={`button-add-${kind}`}><Plus className="h-4 w-4" />Add</button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search sounds…" data-testid="input-add-sound" />
          <CommandList className="max-h-72">
            <CommandEmpty>No sounds match.</CommandEmpty>
            <CommandGroup heading={`Suggested for ${KIND_META[kind].title}`}>{preferred.map(item)}</CommandGroup>
            <CommandGroup heading="Everything else">{others.map(item)}</CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** The main choice on the dashboard: which campaign the board is set up for. */
export function CampaignPicker() {
  const { state, save } = useScenes();
  const active = state.campaigns.find((c) => c.id === state.activeCampaign) ?? state.campaigns[0];
  const pick = (id: string) => { const c = state.campaigns.find((x) => x.id === id); if (c && c.id !== active.id) save({ ...state, activeCampaign: c.id, activeScene: c.scenes[0].id }); };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-card px-4 py-3" data-testid="panel-campaign">
      <span className="flex items-center gap-2 text-sm font-medium"><BookMarked className="h-4 w-4 text-primary" />Campaign</span>
      {state.campaigns.length <= 4 ? (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Campaign">
          {state.campaigns.map((c) => (
            <Button key={c.id} size="sm" role="radio" aria-checked={c.id === active.id} variant={c.id === active.id ? "default" : "secondary"} onClick={() => pick(c.id)} data-testid={`button-campaign-${c.id}`}>{c.name}</Button>
          ))}
        </div>
      ) : (
        <Select value={active.id} onValueChange={pick}>
          <SelectTrigger className="h-9 w-auto min-w-[220px]" aria-label="Campaign" data-testid="select-dashboard-campaign"><SelectValue /></SelectTrigger>
          <SelectContent>{state.campaigns.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
      )}
      <span className="text-xs text-muted-foreground">{active.scenes.length} scenes · sets the scenes on the soundboard</span>
    </div>
  );
}

export function SceneBoard({ compact }: { compact?: boolean }) {
  const { playing } = useStore();
  const { toast } = useToast();
  const { data: files = [] } = useQuery<AssetMeta[]>({ queryKey: ["/api/assets?kind=audio"] });
  const { state, save } = useScenes();
  const [editing, setEditing] = useState(false);
  const [autoStart, setAutoStart] = useState(true);
  const campaign = state.campaigns.find((c) => c.id === state.activeCampaign) ?? state.campaigns[0];
  const scene = campaign.scenes.find((s) => s.id === state.activeScene) ?? campaign.scenes[0];
  const all = allSounds(files);
  const sceneIdx = campaign.scenes.findIndex((s) => s.id === scene?.id);

  const patchScene = (p: Partial<Scene>) => save({ ...state, campaigns: state.campaigns.map((c) => c.id !== campaign.id ? c : { ...c, scenes: c.scenes.map((s) => s.id === scene.id ? { ...s, ...p } : s) }) });
  const vol = (ref: string) => scene?.vol?.[ref] ?? 1;

  const stopKind = (refs: string[], except?: string) => playing.forEach((k) => { if (k !== except && refs.includes(k)) audio.stop(k); });
  const isBed = (k: string) => !!resolve(k, files)?.loop || !!scene?.music.includes(k) || !!scene?.ambience.includes(k);
  const startScene = (sc: Scene) => {
    // fade out what the scene being left was playing (loops, and its music and ambience even when they are one-shots), then start the new scene's beds
    playing.forEach((k) => { if (!sc.autoplay.includes(k) && isBed(k)) audio.stop(k); });
    sc.autoplay.forEach((r) => { if (!audio.isPlaying(r)) startRef(r, files, sc.vol?.[r] ?? 1, 2000); });
  };
  const selectScene = (id: string) => {
    const sc = campaign.scenes.find((s) => s.id === id); if (!sc) return;
    save({ ...state, activeScene: id });
    if (autoStart && !editing) startScene(sc);
  };
  const stopScene = () => playing.forEach((k) => { if (isBed(k)) audio.stop(k); });
  // Sounds that are playing but have no button in this scene (left over from another scene, the library or a timer)
  const strays = scene ? playing.filter((k) => !scene.music.includes(k) && !scene.ambience.includes(k) && !scene.triggers.includes(k)) : [];

  // number keys fire this scene's triggers
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && scene?.triggers[n - 1]) { e.preventDefault(); toggleRef(scene.triggers[n - 1], files, vol(scene.triggers[n - 1])); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  if (!scene) return <Empty title="No scenes yet" hint="Create a scene to start building your board." />;

  const section = (kind: SoundRef["kind"]) => {
    const field = FIELD[kind];
    const refs = scene[field];
    const M = KIND_META[kind];
    const move = (ref: string, d: -1 | 1) => { const a = [...refs]; const i = a.indexOf(ref), j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; patchScene({ [field]: a } as Partial<Scene>); };
    return (
      <div key={kind}>
        <div className="mb-2 flex items-baseline gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><M.icon className="h-3.5 w-3.5" />{M.title}</h3>
          <span className="text-[11px] text-muted-foreground">{M.hint}</span>
          {kind !== "Trigger" && refs.some((r) => playing.includes(r)) && <button className="ml-auto text-[11px] text-muted-foreground hover:text-foreground" onClick={() => stopKind(refs)} data-testid={`button-stop-${kind}`}>Stop {M.title.toLowerCase()}</button>}
        </div>
        <div className={cn("grid gap-2", compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6")}>
          {refs.map((ref, i) => {
            const s = resolve(ref, files); if (!s) return null;
            return <ScenePad key={ref} s={s} vol={vol(ref)} editing={editing} active={playing.includes(ref)} hotkey={kind === "Trigger" && i < 9 ? String(i + 1) : undefined}
              onClick={() => toggleRef(ref, files, vol(ref), kind === "Music" ? 1500 : s.loop ? 1200 : 0)}
              onRemove={() => patchScene({ [field]: refs.filter((r) => r !== ref), autoplay: scene.autoplay.filter((r) => r !== ref) } as Partial<Scene>)}
              onMove={(d) => move(ref, d)}
              onVol={(v) => { patchScene({ vol: { ...(scene.vol ?? {}), [ref]: v } }); audio.setVolume(ref, v); }} />;
          })}
          {editing && <AddSound kind={kind} all={all} existing={refs} onAdd={(r) => patchScene({ [field]: [...refs, r] } as Partial<Scene>)} />}
        </div>
        {editing && kind !== "Trigger" && refs.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>Starts with scene:</span>
            {refs.map((r) => { const on = scene.autoplay.includes(r); const s = resolve(r, files); return s && (
              <button key={r} onClick={() => patchScene({ autoplay: on ? scene.autoplay.filter((x) => x !== r) : kind === "Music" ? [...scene.autoplay.filter((x) => !scene.music.includes(x)), r] : [...scene.autoplay, r] })}
                className={cn("rounded-full border px-2 py-0.5", on ? "border-primary bg-primary/15 text-foreground" : "border-border")} data-testid={`toggle-autoplay-${r}`}>{s.name}</button>
            ); })}
          </div>
        )}
      </div>
    );
  };

  const newScene = (copy?: Scene) => {
    const sc: Scene = copy ? { ...copy, id: sceneUid(), name: `${copy.name} (copy)` } : { id: sceneUid(), name: "New scene", music: [], ambience: [], triggers: [], autoplay: [] };
    const scenes = [...campaign.scenes]; scenes.splice(sceneIdx + 1, 0, sc);
    save({ ...state, activeScene: sc.id, campaigns: state.campaigns.map((c) => c.id === campaign.id ? { ...c, scenes } : c) });
    setEditing(true);
  };
  const deleteScene = () => {
    if (campaign.scenes.length <= 1) return;
    const scenes = campaign.scenes.filter((s) => s.id !== scene.id);
    save({ ...state, activeScene: scenes[Math.max(0, sceneIdx - 1)].id, campaigns: state.campaigns.map((c) => c.id === campaign.id ? { ...c, scenes } : c) });
  };
  const newCampaign = () => {
    const c: Campaign = { id: sceneUid(), name: "New campaign", scenes: [{ id: sceneUid(), name: "Opening scene", music: [], ambience: [], triggers: [], autoplay: [] }] };
    save({ ...state, campaigns: [...state.campaigns, c], activeCampaign: c.id, activeScene: c.scenes[0].id }); setEditing(true);
  };
  const preset = presetOf(campaign.id);
  const resetCampaign = () => {
    if (!preset) return;
    save({ ...state, campaigns: state.campaigns.map((c) => c.id === preset.id ? preset : c), activeScene: preset.scenes[0].id });
    toast({ title: `Restored the default ${preset.name} scenes` });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {!compact && (
          <Select value={campaign.id} onValueChange={(v) => { const c = state.campaigns.find((x) => x.id === v)!; save({ ...state, activeCampaign: v, activeScene: c.scenes[0].id }); }}>
            <SelectTrigger className="h-9 w-auto min-w-[170px]" data-testid="select-campaign"><SelectValue /></SelectTrigger>
            <SelectContent>{state.campaigns.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <Button size="icon" variant="secondary" className="h-9 w-9" disabled={sceneIdx <= 0} onClick={() => selectScene(campaign.scenes[sceneIdx - 1].id)} aria-label="Previous scene" data-testid="button-prev-scene"><ChevronLeft className="h-4 w-4" /></Button>
        <Select value={scene.id} onValueChange={selectScene}>
          <SelectTrigger className="h-9 min-w-0 flex-1 basis-48 sm:max-w-xs" data-testid="select-scene"><SelectValue /></SelectTrigger>
          <SelectContent>{campaign.scenes.map((s, i) => <SelectItem key={s.id} value={s.id}><span className="mr-2 font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>{s.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="icon" variant="secondary" className="h-9 w-9" disabled={sceneIdx >= campaign.scenes.length - 1} onClick={() => selectScene(campaign.scenes[sceneIdx + 1].id)} aria-label="Next scene" data-testid="button-next-scene"><ChevronRight className="h-4 w-4" /></Button>
        <Button size="sm" className="h-9" onClick={() => startScene(scene)} data-testid="button-start-scene"><Play className="mr-1.5 h-4 w-4" />Start scene</Button>
        <Button size="sm" variant="secondary" className="h-9" onClick={stopScene} data-testid="button-stop-scene"><Square className="mr-1.5 h-3.5 w-3.5" />Stop loops</Button>
        {!compact && (
          <div className="ml-auto flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={autoStart} onCheckedChange={setAutoStart} data-testid="switch-autostart" />Start on switch</label>
            <Button size="sm" variant={editing ? "default" : "secondary"} className="h-9" onClick={() => setEditing((e) => !e)} data-testid="button-edit-scenes"><Pencil className="mr-1.5 h-3.5 w-3.5" />{editing ? "Done" : "Customize"}</Button>
          </div>
        )}
      </div>
      {strays.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground" data-testid="row-also-playing">
          <span>Also playing:</span>
          {strays.map((k) => (
            <button key={k} onClick={() => audio.stop(k, true)} className="hover-elevate flex items-center gap-1 rounded-full border border-primary/60 bg-primary/15 px-2 py-0.5 text-foreground" aria-label={`Stop ${resolve(k, files)?.name ?? k}`} data-testid={`button-stop-stray-${k}`}>
              {resolve(k, files)?.name ?? k}<X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}

      {editing && !compact ? (
        <div className="grid gap-2 rounded-md border border-border bg-background/40 p-3 sm:grid-cols-[1fr_1fr_auto]">
          <Input value={scene.name} onChange={(e) => patchScene({ name: e.target.value })} aria-label="Scene name" data-testid="input-scene-name" />
          <Input value={scene.note ?? ""} onChange={(e) => patchScene({ note: e.target.value })} placeholder="Note (where in the campaign)" aria-label="Scene note" data-testid="input-scene-note" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => newScene()} data-testid="button-new-scene"><Plus className="mr-1 h-4 w-4" />Scene</Button>
            <Button size="sm" variant="secondary" onClick={() => newScene(scene)} data-testid="button-duplicate-scene"><Copy className="mr-1 h-3.5 w-3.5" />Duplicate</Button>
            <Button size="sm" variant="ghost" className="text-destructive" disabled={campaign.scenes.length <= 1} onClick={deleteScene} data-testid="button-delete-scene"><Trash2 className="mr-1 h-3.5 w-3.5" />Delete</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
            <Input value={campaign.name} onChange={(e) => save({ ...state, campaigns: state.campaigns.map((c) => c.id === campaign.id ? { ...c, name: e.target.value } : c) })} className="h-8 max-w-xs" aria-label="Campaign name" data-testid="input-campaign-name" />
            <Button size="sm" variant="ghost" onClick={newCampaign} data-testid="button-new-campaign"><Plus className="mr-1 h-4 w-4" />New campaign</Button>
            {preset && <Button size="sm" variant="ghost" onClick={resetCampaign} data-testid="button-reset-campaign"><RotateCcw className="mr-1 h-3.5 w-3.5" />Restore book defaults</Button>}
            <span className="text-[11px] text-muted-foreground">Changes save automatically.</span>
          </div>
        </div>
      ) : scene.note ? <p className="-mt-2 text-xs text-muted-foreground">{scene.note}</p> : null}

      {!compact && (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" data-testid="scene-strip">
          {campaign.scenes.map((s, i) => (
            <button key={s.id} onClick={() => selectScene(s.id)} data-testid={`chip-scene-${s.id}`}
              className={cn("shrink-0 rounded-full border px-3 py-1 text-xs", s.id === scene.id ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
              <span className="mr-1 font-mono text-[10px] opacity-60">{i + 1}</span>{s.name}
            </button>
          ))}
        </div>
      )}

      {(compact ? (["Music", "Trigger"] as const) : (["Music", "Ambience", "Trigger"] as const)).map(section)}
    </div>
  );
}

export function SoundCredits() {
  const groups = Array.from(new Set(PACK.map((p) => p.credit.license)));
  return (
    <Dialog>
      <DialogTrigger asChild><Button size="sm" variant="ghost" className="text-xs text-muted-foreground" data-testid="button-sound-credits"><Info className="mr-1 h-3.5 w-3.5" />Credits & licenses</Button></DialogTrigger>
      <DialogContent className="max-h-[80vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Credits</DialogTitle></DialogHeader>
        <div className="space-y-1 text-sm text-muted-foreground" data-testid="text-credits-others">
          <p><span className="font-medium text-foreground">The Crooked Moon</span> is by Legends of Avantris (Avantris Entertainment). <span className="font-medium text-foreground">Curse of Strahd</span>, the Deck of Many Things, The Book of Many Things and Dungeons &amp; Dragons are by Wizards of the Coast. The ready-made campaigns use only chapter and location names; DM Board is an unofficial fan project and is not affiliated with either.</p>
          <p>Typefaces: Satoshi and Gambetta from Fontshare (Indian Type Foundry), JetBrains Mono by JetBrains. Icons: Lucide. Compendium and character data come from your own D&amp;D Beyond account.</p>
        </div>
        <h3 className="mt-2 text-sm font-semibold">{PACK_NAME}: {PACK.length} sounds</h3>
        <p className="text-sm text-muted-foreground">Music by Kevin MacLeod (incompetech.com), licensed under <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">Creative Commons: By Attribution 4.0</a>. Sound effects from Freesound.org contributors, released under <a className="underline" href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">CC0 1.0</a> (public domain). No ads, no accounts, all bundled locally.</p>
        {groups.map((g) => (
          <div key={g}>
            <h4 className="mb-1 mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g}</h4>
            <ul className="space-y-1 text-sm">
              {PACK.filter((p) => p.credit.license === g).map((p) => (
                <li key={p.id} className="flex flex-wrap gap-x-2"><span className="font-medium">{p.name}</span><span className="text-muted-foreground">— <a className="underline" href={p.credit.url} target="_blank" rel="noopener noreferrer">“{p.credit.title}”</a> by {p.credit.author}</span></li>
              ))}
            </ul>
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}

export function SoundLibrary() {
  const { playing } = useStore();
  const { data: files = [] } = useQuery<AssetMeta[]>({ queryKey: ["/api/assets?kind=audio"] });
  const [q, setQ] = useState("");
  const all = allSounds(files).filter((s) => !q || `${s.name} ${s.group}`.toLowerCase().includes(q.toLowerCase()));
  const groups = Array.from(new Set(all.map((s) => `${s.source} · ${s.group}`)));
  return (
    <div className="flex flex-col gap-3">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter every sound…" className="h-9 max-w-xs" data-testid="input-filter-library" />
      {groups.map((g) => (
        <div key={g}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g}</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
            {all.filter((s) => `${s.source} · ${s.group}` === g).map((s) => (
              <Pad key={s.ref} id={s.ref} name={s.name} loop={s.loop} active={playing.includes(s.ref)} testId={`lib-${s.ref}`}
                onClick={() => toggleRef(s.ref, files, 1, s.kind === "Music" ? 1500 : 0)} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Back-compat name used by pages: the scene board */
export const Soundboard = SceneBoard;
