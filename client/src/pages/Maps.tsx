import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { AssetMeta, MapToken, PlayerViewState } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { uploadAsset, errMessage, fileUrl } from "@/lib/api";
import { compressImage, fmtBytes } from "@/lib/image";
import { MapStage, type MapStageHandle, type Tool } from "@/components/MapStage";
import { stageTokens, useTable } from "@/lib/table";
import { useTokenActions } from "@/components/TokenActions";
import { useFullscreen } from "@/hooks/use-fullscreen";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Panel, Empty } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useToast } from "@/hooks/use-toast";
import { Map as MapIcon, Upload, Loader2, Hand, Eye, EyeOff, Grid3x3, Tv, Send, Trash2, Cloud, Users, Plus, Copy, X } from "lucide-react";
import { cn } from "@/lib/utils";

export const openPlayerScreen = () => window.open(`${window.location.href.split("#")[0]}#/player/tv`, "dm-player-screen", "noopener");

export default function MapsPage() {
  const { toast } = useToast();
  const { data: maps = [] } = useQuery<AssetMeta[]>({ queryKey: ["/api/assets?kind=map"] });
  const { data: player } = useQuery<PlayerViewState>({ queryKey: ["/api/player"] });
  const [sel, setSel] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("pan");
  const [brush, setBrush] = useState(120);
  const [fogEnabled, setFogEnabled] = useState(true);
  const [grid, setGrid] = useState({ show: false, size: 70, color: "rgba(255,255,255,0.25)" });
  const [live, setLive] = useState(true);
  const [fog, setFog] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const stage = useRef<MapStageHandle>(null);
  const input = useRef<HTMLInputElement>(null);
  const table = useTable();
  const { data: net } = useQuery<{ playerUrls: string[] }>({ queryKey: ["/api/network"] });
  const [marker, setMarker] = useState("");
  const actions = useTokenActions(table);
  const fs = useFullscreen();

  // when choosing a map: if it's the one on the player screen, continue its fog
  useEffect(() => {
    if (sel == null && maps.length) setSel(player?.mapId && maps.some((m) => m.id === player.mapId) ? player.mapId : maps[0].id);
  }, [maps, player, sel]);
  useEffect(() => {
    if (sel != null && player?.mapId === sel) { setFog(player.fog); setFogEnabled(player.fogEnabled); setGrid(player.grid); } else setFog(null);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const push = (extra: Partial<PlayerViewState> = {}) => {
    if (sel == null) return;
    const body = { mapId: sel, fog: stage.current?.exportFog() ?? null, fogEnabled, grid, ...extra };
    apiRequest("PUT", "/api/player", body).then(() => queryClient.invalidateQueries({ queryKey: ["/api/player"] })).catch(async (e) => toast({ title: "Couldn't update player screen", description: await errMessage(e), variant: "destructive" }));
  };
  const onFogChange = () => { if (live && player?.mapId === sel) push(); };
  useEffect(() => { if (live && player?.mapId === sel && sel != null) push(); }, [fogEnabled, grid]); // eslint-disable-line react-hooks/exhaustive-deps

  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/assets/${id}`), onSuccess: () => { setSel(null); queryClient.invalidateQueries({ queryKey: ["/api/assets?kind=map"] }); } });

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        const c = await compressImage(f);
        const a = await uploadAsset(c.file, "map", { name: f.name.replace(/\.[^.]+$/, "") });
        toast({ title: `Added ${f.name}`, description: `${c.width}×${c.height} · ${fmtBytes(c.before)} → ${fmtBytes(c.after)} (WebP)` });
        setSel(a.id);
      }
      queryClient.invalidateQueries({ queryKey: ["/api/assets?kind=map"] });
    } catch (e) { toast({ title: "Upload failed", description: await errMessage(e), variant: "destructive" }); }
    setUploading(false);
    if (input.current) input.current.value = "";
  };

  const onPlayer = player?.mapId === sel && sel != null;

  // ---- what the players get: tokens, whether they may move them, sound
  const fail = async (e: unknown) => toast({ title: "Couldn't update the table", description: await errMessage(e), variant: "destructive" });
  const setTable = (patch: Partial<PlayerViewState>) => apiRequest("PUT", "/api/player", patch).then(() => queryClient.invalidateQueries({ queryKey: ["/api/table"] })).catch(fail);
  const tokens = table?.tokens ?? [];
  const place = (list: Array<Pick<MapToken, "kind" | "name" | "memberId">>) => {
    const c = stage.current?.center() ?? { x: grid.size, y: grid.size };
    setTable({ tokens: [...tokens, ...list.map((t, i) => ({ ...t, id: Math.random().toString(36).slice(2, 10), x: c.x + (i - (list.length - 1) / 2) * grid.size, y: c.y }))] });
  };
  const unplaced = (table?.party ?? []).filter((p) => !tokens.some((t) => t.memberId === p.id));
  const markers = tokens.filter((t) => t.kind === "npc");

  return (
    <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[240px_1fr]">
      <Panel title="Maps" icon={<MapIcon className="h-4 w-4" />} bodyClassName="flex flex-col gap-2 p-3"
        actions={<Button size="sm" onClick={() => input.current?.click()} disabled={uploading} data-testid="button-upload-map">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}<span className="ml-1">Add</span></Button>}>
        <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} data-testid="input-map-file" />
        {maps.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Upload PNG / JPG / WebP battle maps. They're converted to WebP and stored in the database.</p>}
        <div className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
          {maps.map((m) => (
            <div key={m.id} className={cn("group relative w-40 shrink-0 overflow-hidden rounded-md border lg:w-auto", sel === m.id ? "border-primary" : "border-border")}>
              <button onClick={() => setSel(m.id)} className="block w-full text-left" data-testid={`button-map-${m.id}`}>
                <img src={fileUrl(m.id)} alt="" loading="lazy" className="h-20 w-full object-cover" />
                <span className="flex items-center gap-1 px-2 py-1 text-xs"><span className="truncate">{m.name}</span>{player?.mapId === m.id && <Tv className="ml-auto h-3 w-3 shrink-0 text-primary" />}</span>
              </button>
              <button onClick={() => del.mutate(m.id)} className="absolute right-1 top-1 hidden rounded bg-background/80 p-1 text-muted-foreground hover:text-destructive group-hover:block" aria-label={`Delete ${m.name}`} data-testid={`button-delete-map-${m.id}`}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      </Panel>

      <section className={cn("flex min-w-0 flex-col overflow-hidden bg-card", fs.on ? "fixed inset-0 z-40" : "min-h-[60vh] rounded-lg border border-card-border")} data-testid="section-map">
        <div className="flex flex-wrap items-center gap-2 border-b border-card-border p-2">
          <ToggleGroup type="single" value={tool} onValueChange={(v) => v && setTool(v as Tool)} size="sm">
            <ToggleGroupItem value="pan" aria-label="Pan" data-testid="tool-pan"><Hand className="h-4 w-4" /></ToggleGroupItem>
            <ToggleGroupItem value="reveal" aria-label="Reveal fog" disabled={!fogEnabled} data-testid="tool-reveal"><Eye className="mr-1 h-4 w-4" />Reveal</ToggleGroupItem>
            <ToggleGroupItem value="hide" aria-label="Hide with fog" disabled={!fogEnabled} data-testid="tool-hide"><EyeOff className="mr-1 h-4 w-4" />Hide</ToggleGroupItem>
          </ToggleGroup>
          <div className="flex w-36 items-center gap-2 text-xs text-muted-foreground">Brush<Slider value={[brush]} min={20} max={600} step={10} onValueChange={([v]) => setBrush(v)} aria-label="Brush size" data-testid="slider-brush" /></div>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={fogEnabled} onCheckedChange={setFogEnabled} data-testid="switch-fog" /><Cloud className="h-3.5 w-3.5" />Fog</label>
          <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => stage.current?.fillFog(false)} disabled={!fogEnabled} data-testid="button-reveal-all">Reveal all</Button>
          <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => stage.current?.fillFog(true)} disabled={!fogEnabled} data-testid="button-hide-all">Hide all</Button>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={grid.show} onCheckedChange={(v) => setGrid((g) => ({ ...g, show: v }))} data-testid="switch-grid" /><Grid3x3 className="h-3.5 w-3.5" />Grid</label>
          {grid.show && <div className="flex w-28 items-center gap-2 text-xs text-muted-foreground"><Slider value={[grid.size]} min={20} max={300} step={1} onValueChange={([v]) => setGrid((g) => ({ ...g, size: v }))} aria-label="Grid size" data-testid="slider-grid" /><span className="font-mono">{grid.size}</span></div>}
          <div className="ml-auto flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={live} onCheckedChange={setLive} data-testid="switch-live" />Live fog</label>
            <Button size="sm" variant={onPlayer ? "secondary" : "default"} onClick={() => push()} disabled={sel == null} data-testid="button-send-player"><Send className="mr-1 h-4 w-4" />{onPlayer ? "Update players" : "Send to players"}</Button>
            <Popover>
              <PopoverTrigger asChild><Button size="sm" variant="secondary" data-testid="button-players"><Users className="mr-1 h-4 w-4" />Players</Button></PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-3 text-sm" data-testid="popover-players">
                {!onPlayer ? <p className="text-xs text-muted-foreground">Send this map to the players first. Tokens live on the map the players see.</p> : (
                  <>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Characters</span>
                        {unplaced.length > 1 && <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => place(unplaced.map((p) => ({ kind: "pc", name: p.name, memberId: p.id })))} data-testid="button-place-all">Place all</Button>}</div>
                      {(table?.party ?? []).length === 0 && <p className="text-xs text-muted-foreground">No party yet. Add characters under Party &amp; Initiative, or pick a D&amp;D Beyond campaign in Settings.</p>}
                      <ul className="space-y-1">
                        {(table?.party ?? []).map((p) => {
                          const on = tokens.some((t) => t.memberId === p.id);
                          return (
                            <li key={p.id} className="flex items-center gap-2">
                              <span className="min-w-0 flex-1 truncate">{p.name}</span>
                              <Button size="sm" variant={on ? "secondary" : "outline"} className="h-7 px-2 text-xs" data-testid={`button-token-${p.id}`}
                                onClick={() => (on ? setTable({ tokens: tokens.filter((t) => t.memberId !== p.id) }) : place([{ kind: "pc", name: p.name, memberId: p.id }]))}>{on ? "On the map" : "Place"}</Button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                    <div>
                      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Monsters and markers</span>
                      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (marker.trim()) { place([{ kind: "npc", name: marker.trim() }]); setMarker(""); } }}>
                        <Input value={marker} onChange={(e) => setMarker(e.target.value)} placeholder="Name, for example Ghoul" className="h-8 text-xs" data-testid="input-marker" />
                        <Button type="submit" size="sm" variant="outline" className="h-8 px-2" disabled={!marker.trim()} aria-label="Add marker" data-testid="button-add-marker"><Plus className="h-4 w-4" /></Button>
                      </form>
                      <ul className="mt-1.5 space-y-1">
                        {markers.map((t) => (
                          <li key={t.id} className="flex items-center gap-1">
                            <span className="min-w-0 flex-1 truncate">{t.name}</span>
                            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t.hidden ? `Show ${t.name} to players` : `Hide ${t.name} from players`} data-testid={`button-hide-token-${t.id}`}
                              onClick={() => setTable({ tokens: tokens.map((x) => (x.id === t.id ? { ...x, hidden: !x.hidden } : x)) })}>{t.hidden ? <EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> : <Eye className="h-3.5 w-3.5" />}</Button>
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" aria-label={`Remove ${t.name}`} data-testid={`button-remove-token-${t.id}`} onClick={() => setTable({ tokens: tokens.filter((x) => x.id !== t.id) })}><X className="h-3.5 w-3.5" /></Button>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1 text-xs text-muted-foreground">Players do not see a marker while it is hidden or under fog.</p>
                    </div>
                  </>
                )}
                <div className="space-y-2 border-t border-border pt-3">
                  <label className="flex items-center justify-between gap-2 text-xs">Players can move their own token<Switch checked={table?.playersMove ?? true} onCheckedChange={(v) => setTable({ playersMove: v })} data-testid="switch-players-move" /></label>
                  <label className="flex items-center justify-between gap-2 text-xs">Players hear the soundboard<Switch checked={table?.shareAudio ?? false} onCheckedChange={(v) => setTable({ shareAudio: v })} data-testid="switch-share-audio" /></label>
                </div>
                <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                  {net?.playerUrls?.[0] ? (
                    <div className="flex items-center gap-1.5"><Input readOnly value={net.playerUrls[0]} onFocus={(e) => e.currentTarget.select()} className="h-8 font-mono text-xs" aria-label="Player link" data-testid="text-player-link" />
                      <Button size="icon" variant="outline" className="h-8 w-8 shrink-0" aria-label="Copy the player link" data-testid="button-copy-player-link" onClick={() => navigator.clipboard?.writeText(net.playerUrls[0]).then(() => toast({ title: "Player link copied" })).catch(() => {})}><Copy className="h-3.5 w-3.5" /></Button></div>
                  ) : <p>To let players join from their own devices, switch on Other devices in Settings. The player link appears here.</p>}
                </div>
              </PopoverContent>
            </Popover>
            <Button size="sm" variant="secondary" onClick={openPlayerScreen} data-testid="button-open-player"><Tv className="mr-1 h-4 w-4" />Table display</Button>
          </div>
        </div>
        <div className="relative min-h-0 flex-1">
          {sel != null ? (
            <MapStage key={sel} ref={stage} mapId={sel} fog={fog} fogEnabled={fogEnabled} fogOpacity={0.55} grid={grid} tool={tool} brush={brush} onFogChange={onFogChange}
              tokens={onPlayer && table ? stageTokens(table, { canMove: () => true, canSelect: () => true }) : []} fx={onPlayer ? table?.fx : undefined} fullscreen={fs} {...actions.stage}
              onTokenMove={(id, x, y) => apiRequest("POST", `/api/table/tokens/${id}`, { x, y }).catch(fail)}
              ping={onPlayer ? table?.ping : null} onPing={onPlayer ? (x, y) => apiRequest("POST", "/api/table/ping", { x, y, by: "DM" }).catch(() => {}) : undefined} />
          ) : <div className="grid h-full place-items-center"><Empty icon={<MapIcon className="h-6 w-6" />} title="No map selected" hint="Add a map on the left. Scroll or drag to move around it, zoom with the buttons in its corner, paint to reveal fog." /></div>}
          {actions.notice}
        </div>
      </section>
    </div>
  );
}
