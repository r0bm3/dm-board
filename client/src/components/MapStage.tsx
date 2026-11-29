import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import type { MapFx } from "@shared/schema";
import { fileUrl } from "@/lib/api";
import { FxLayer, FX_MS } from "@/components/MapFx";
import { Maximize, Minimize, ZoomIn, ZoomOut } from "lucide-react";

export type Tool = "pan" | "reveal" | "hide";
/** "fill": the map covers the whole view and scrolls. "whole": all of the map is in view. */
export type FitMode = "fill" | "whole";
export interface MapStageHandle { exportFog: () => string | null; fillFog: (hidden: boolean) => void; fit: (mode?: FitMode) => void; center: () => { x: number; y: number } | null; focus: (x: number, y: number) => void }
/** x / y are the token's centre in map image pixels. */
export interface StageToken { id: string; name: string; x: number; y: number; img?: string; color?: string; above: boolean; movable: boolean; selectable?: boolean; mine?: boolean; dim?: boolean; hp?: number | null }
export interface StagePing { x: number; y: number; at: number; by: string }

interface Props {
  mapId: number;
  fog: string | null; // data URL or address of the fog mask
  fogEnabled: boolean;
  fogOpacity: number; // DM ~0.55, players 1
  grid: { show: boolean; size: number; color: string };
  tool?: Tool;
  brush?: number; // in image pixels
  onFogChange?: () => void;
  interactive?: boolean;
  dark?: boolean; // black surround instead of the editor's checkerboard
  tokens?: StageToken[];
  onTokenMove?: (id: string, x: number, y: number) => void;
  ping?: StagePing | null;
  onPing?: (x: number, y: number) => void; // double-click or double-tap
  fx?: MapFx[]; // actions to play; each id plays once
  selectedId?: string | null;
  onSelect?: (id: string | null) => void; // a click on a selectable token, or on the bare map (null)
  aiming?: boolean; // the next click picks a target instead
  onAim?: (x: number, y: number, tokenId: string | null) => void;
  popover?: ReactNode; // shown next to the selected token
  fullscreen?: { on: boolean; toggle: () => void } | null;
}

const FOG_MAX = 1400; // fog mask resolution cap (keeps the PNG small)
const SLACK = 48; // how far past its edge a map larger than the view can be moved
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
let remembered: FitMode = "fill"; // the last choice, kept while the page is open
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

export const MapStage = forwardRef<MapStageHandle, Props>(function MapStage({ mapId, fog, fogEnabled, fogOpacity, grid, tool = "pan", brush = 80, onFogChange, interactive = true, dark = !interactive, tokens = [], onTokenMove, ping, onPing, fx, selectedId, onSelect, aiming = false, onAim, popover, fullscreen }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const fogCanvas = useRef<HTMLCanvasElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, s: 1 });
  const viewRef = useRef(view); viewRef.current = view;
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [mode, setMode] = useState<FitMode | null>(null); // which fit is showing; null once zoomed by hand
  const [playing, setPlaying] = useState<MapFx[]>([]);
  const played = useRef(new Set<string>());
  const drag = useRef<{ mode: "pan" | "paint"; sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null);
  const loadedFog = useRef<string | null | undefined>(undefined);
  const touched = useRef(false); // the viewer has panned or zoomed: stop refitting on resize
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; s: number; ix: number; iy: number } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const [tokDrag, setTokDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number; cx: number; cy: number } | null>(null);
  const [dropped, setDropped] = useState<Record<string, { x: number; y: number }>>({}); // shown until the server agrees
  const [livePing, setLivePing] = useState<StagePing | null>(null);

  // Keep the map in view: centred when it is smaller than the view, otherwise held at its edges.
  const place = useCallback((v: { x: number; y: number; s: number }) => {
    const el = wrap.current;
    if (!el || !nat) return v;
    const W = el.clientWidth, H = el.clientHeight, w = nat.w * v.s, h = nat.h * v.s;
    return { s: v.s, x: w <= W + 0.5 ? (W - w) / 2 : clamp(v.x, W - w - SLACK, SLACK), y: h <= H + 0.5 ? (H - h) / 2 : clamp(v.y, H - h - SLACK, SLACK) };
  }, [nat]);
  const show = (v: { x: number; y: number; s: number }) => { viewRef.current = v; setView(v); };

  // "fill" makes the map as large as the view allows and starts at its top; "whole" shows all of it.
  const fit = useCallback((to?: FitMode) => {
    const el = wrap.current;
    if (!nat || !el || !el.clientWidth || !el.clientHeight) return;
    const m = to ?? (interactive ? remembered : "whole");
    if (to && interactive) remembered = to;
    const W = el.clientWidth, H = el.clientHeight;
    const whole = Math.min(W / nat.w, H / nat.h);
    const s = m === "fill" ? Math.min(Math.max(W / nat.w, H / nat.h), whole * 4) : whole;
    touched.current = false;
    setMode(m);
    show({ s, x: (W - nat.w * s) / 2, y: nat.h * s > H ? 0 : (H - nat.h * s) / 2 });
  }, [nat, interactive]);

  useEffect(() => { fit(); }, [fit]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let last = { w: el.clientWidth, h: el.clientHeight };
    setBox(last);
    const ro = new ResizeObserver(() => {
      const now = { w: el.clientWidth, h: el.clientHeight };
      // a new window size or full screen: fit again; a small change keeps what the viewer chose
      const big = Math.abs(now.w - last.w) > last.w * 0.15 || Math.abs(now.h - last.h) > last.h * 0.15;
      last = now; setBox(now);
      if (!touched.current || big) fit(); else show(place(viewRef.current));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, place]);

  const zoomTo = (s: number, cx?: number, cy?: number) => {
    const el = wrap.current;
    if (!el) return;
    const v = viewRef.current, ns = clamp(s, 0.05, 8), k = ns / v.s;
    const px = cx ?? el.clientWidth / 2, py = cy ?? el.clientHeight / 2;
    touched.current = true;
    setMode(null);
    show(place({ s: ns, x: px - (px - v.x) * k, y: py - (py - v.y) * k }));
  };

  // The wheel scrolls the map, as it would a page. Zoom is on the buttons, on a pinch, and on
  // Ctrl or ⌘ with the wheel (which is also what a trackpad pinch sends).
  useEffect(() => {
    const el = wrap.current;
    if (!el || !interactive || !nat) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest?.("[data-map-ui]")) return;
      const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? el.clientHeight * 0.9 : 1;
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const r = el.getBoundingClientRect();
        return zoomTo(v.s * Math.exp(-clamp(e.deltaY * k, -30, 30) * 0.01), e.clientX - r.left, e.clientY - r.top);
      }
      let dx = e.deltaX * k, dy = e.deltaY * k;
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      // a map that only runs off the sides: the wheel moves it sideways
      if (!dx && nat.h * v.s <= el.clientHeight + 0.5 && nat.w * v.s > el.clientWidth) { dx = dy; dy = 0; }
      const next = place({ s: v.s, x: v.x - dx, y: v.y - dy });
      if (next.x === v.x && next.y === v.y) return; // nothing left to scroll: the page gets the wheel
      e.preventDefault();
      touched.current = true;
      show(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [interactive, nat, place]); // eslint-disable-line react-hooks/exhaustive-deps

  // actions: each one plays once, then leaves the map
  useEffect(() => {
    const fresh = (fx ?? []).filter((f) => !played.current.has(f.id));
    if (!fresh.length) return;
    fresh.forEach((f) => played.current.add(f.id));
    setPlaying((p) => [...p, ...fresh]);
    const ids = new Set(fresh.map((f) => f.id));
    setTimeout(() => setPlaying((p) => p.filter((f) => !ids.has(f.id))), FX_MS);
  }, [fx]);

  const fogScale = nat ? Math.min(1, FOG_MAX / Math.max(nat.w, nat.h)) : 1;

  // initialise / load fog mask
  useEffect(() => {
    const c = fogCanvas.current;
    if (!c || !nat) return;
    if (loadedFog.current === fog && c.width === Math.round(nat.w * fogScale)) return;
    loadedFog.current = fog;
    const w = Math.round(nat.w * fogScale), h = Math.round(nat.h * fogScale);
    const ctx = c.getContext("2d")!;
    const blank = () => { c.width = w; c.height = h; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h); };
    if (fog) {
      // Keep what is on screen until the new mask has arrived, so the map never flashes clear.
      if (c.width !== w) blank();
      const img = new Image();
      img.onload = () => { if (loadedFog.current !== fog) return; if (!img.naturalWidth) return blank(); ctx.globalCompositeOperation = "source-over"; ctx.clearRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h); };
      img.onerror = () => { if (loadedFog.current === fog) blank(); };
      img.src = fog;
    } else blank();
  }, [fog, nat, fogScale]);

  useImperativeHandle(ref, () => ({
    exportFog: () => fogCanvas.current?.toDataURL("image/png") ?? null,
    fillFog: (hidden) => {
      const c = fogCanvas.current; if (!c) return;
      const ctx = c.getContext("2d")!;
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, c.width, c.height);
      if (hidden) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height); }
      onFogChange?.();
    },
    fit,
    center: () => {
      if (!nat || !wrap.current) return null;
      const r = wrap.current.getBoundingClientRect();
      return { x: clamp((r.width / 2 - view.x) / view.s, 0, nat.w), y: clamp((r.height / 2 - view.y) / view.s, 0, nat.h) };
    },
    focus: (x, y) => {
      if (!wrap.current) return;
      const r = wrap.current.getBoundingClientRect();
      touched.current = true;
      show(place({ s: viewRef.current.s, x: r.width / 2 - x * viewRef.current.s, y: r.height / 2 - y * viewRef.current.s }));
    },
  }), [fit, place, onFogChange, nat, view]);

  // a ping from anyone at the table: show it for a few seconds
  useEffect(() => {
    if (!ping) return;
    setLivePing(ping);
    const t = setTimeout(() => setLivePing(null), 3200);
    return () => clearTimeout(t);
  }, [ping?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const toImage = (clientX: number, clientY: number) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.s, y: (clientY - r.top - view.y) / view.s };
  };
  const paint = (clientX: number, clientY: number) => {
    const c = fogCanvas.current; if (!c) return;
    const p = toImage(clientX, clientY);
    const ctx = c.getContext("2d")!;
    ctx.globalCompositeOperation = tool === "reveal" ? "destination-out" : "source-over";
    ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.arc(p.x * fogScale, p.y * fogScale, (brush / 2) * fogScale, 0, Math.PI * 2); ctx.fill();
  };
  const painting = fogEnabled && (tool === "reveal" || tool === "hide") && !aiming;
  const size = grid.size;

  // What a click lands on. A viewer who cannot see through the fog cannot pick what is under it.
  const underFog = (x: number, y: number) => {
    const c = fogCanvas.current;
    if (!c || !fogEnabled || fogOpacity < 1) return false;
    try { return c.getContext("2d")!.getImageData(Math.round(x * fogScale), Math.round(y * fogScale), 1, 1).data[3] > 127; } catch { return false; }
  };
  const tokenAt = (p: { x: number; y: number }) => {
    const order = [...tokens.filter((t) => !t.above), ...tokens.filter((t) => t.above)].reverse();
    return order.find((t) => { const at = dropped[t.id] ?? t; return Math.hypot(at.x - p.x, at.y - p.y) <= size * 0.55 && (t.above || !underFog(at.x, at.y)); }) ?? null;
  };
  const click = (clientX: number, clientY: number) => {
    const p = toImage(clientX, clientY), t = tokenAt(p);
    if (aiming) return onAim?.(p.x, p.y, t?.id ?? null);
    onSelect?.(t?.selectable ? (t.id === selectedId ? null : t.id) : null);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) { // two fingers: pinch to zoom
      const [a, b] = Array.from(pointers.current.values());
      const mid = toImage((a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: view.s, ix: mid.x, iy: mid.y };
      drag.current = null; lastTap.current = null;
      return;
    }
    const paintNow = painting && e.button === 0;
    drag.current = { mode: paintNow ? "paint" : "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
    if (paintNow) return paint(e.clientX, e.clientY);
    if (!onPing || aiming) return;
    const now = performance.now(), l = lastTap.current;
    if (l && now - l.t < 350 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 30) { const p = toImage(e.clientX, e.clientY); lastTap.current = null; onPing(p.x, p.y); }
    else lastTap.current = { t: now, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pz = pinch.current;
    if (pz && pointers.current.size >= 2) {
      const [a, b] = Array.from(pointers.current.values());
      const r = wrap.current!.getBoundingClientRect();
      const s = clamp(pz.s * Math.hypot(a.x - b.x, a.y - b.y) / pz.d, 0.05, 8);
      touched.current = true;
      setMode(null);
      show(place({ s, x: (a.x + b.x) / 2 - r.left - pz.ix * s, y: (a.y + b.y) / 2 - r.top - pz.iy * s }));
      return;
    }
    const d = drag.current; if (!d) return;
    if (d.mode === "pan") {
      if (!d.moved && Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) <= 4) return;
      d.moved = true; touched.current = true;
      show(place({ s: viewRef.current.s, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }));
    }
    else paint(e.clientX, e.clientY);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) { if (pointers.current.size < 2) pinch.current = null; drag.current = null; return; }
    const d = drag.current;
    drag.current = null;
    if (d?.mode === "paint") onFogChange?.();
    else if (d && !d.moved && e.type === "pointerup" && e.button === 0) click(e.clientX, e.clientY);
  };
  // ---- tokens
  const snap = (x: number, y: number) => (grid.show ? { x: Math.floor(x / size) * size + size / 2, y: Math.floor(y / size) * size + size / 2 } : { x, y });
  const tokDown = (e: React.PointerEvent, t: StageToken, at: { x: number; y: number }) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toImage(e.clientX, e.clientY);
    setTokDrag({ id: t.id, x: at.x, y: at.y, dx: at.x - p.x, dy: at.y - p.y, cx: e.clientX, cy: e.clientY });
  };
  const tokMove = (e: React.PointerEvent) => {
    if (!tokDrag || !nat) return;
    e.stopPropagation();
    const p = toImage(e.clientX, e.clientY);
    setTokDrag({ ...tokDrag, x: clamp(p.x + tokDrag.dx, 0, nat.w), y: clamp(p.y + tokDrag.dy, 0, nat.h) });
  };
  const tokUp = (e: React.PointerEvent) => {
    if (!tokDrag) return;
    e.stopPropagation();
    const { id } = tokDrag, to = snap(tokDrag.x, tokDrag.y);
    setTokDrag(null);
    // a click rather than a drag: select the token, leave it where it is
    if (Math.hypot(e.clientX - tokDrag.cx, e.clientY - tokDrag.cy) < 5) { if (e.type === "pointerup") click(e.clientX, e.clientY); return; }
    setDropped((d) => ({ ...d, [id]: to }));
    setTimeout(() => setDropped((d) => { const { [id]: mine, ...rest } = d; return mine === to ? rest : d; }), 2500);
    onTokenMove?.(id, to.x, to.y);
  };
  const grabbable = interactive && !painting && !aiming;
  const renderToken = (t: StageToken) => {
    const held = tokDrag?.id === t.id;
    const at = held ? tokDrag! : dropped[t.id] ?? { x: nat ? clamp(t.x, 0, nat.w) : t.x, y: nat ? clamp(t.y, 0, nat.h) : t.y };
    const can = grabbable && t.movable;
    return (
      <div key={t.id} className="absolute select-none" data-testid={`token-${t.id}`} data-movable={can ? "yes" : "no"}
        style={{ left: at.x - size / 2, top: at.y - size / 2, width: size, height: size, opacity: t.dim ? 0.5 : 1, pointerEvents: can ? "auto" : "none", cursor: can ? (held ? "grabbing" : "grab") : "default", touchAction: "none", zIndex: held ? 2 : t.mine ? 1 : 0, transition: held ? "none" : "left .25s, top .25s" }}
        data-selected={t.id === selectedId ? "yes" : "no"} onPointerDown={can ? (e) => tokDown(e, t, at) : undefined} onPointerMove={tokMove} onPointerUp={tokUp} onPointerCancel={tokUp}>
        {t.id === selectedId && <span className="pointer-events-none absolute rounded-full" style={{ inset: -size * 0.12, border: `${Math.max(2, size * 0.05)}px dashed hsl(var(--primary))`, boxShadow: `0 0 ${size * 0.25}px hsl(var(--primary) / .8)` }} />}
        <div className="grid h-full w-full place-items-center overflow-hidden rounded-full font-display text-white"
          style={{ border: `${Math.max(1, size * 0.06)}px solid ${t.mine ? "hsl(var(--primary))" : t.above ? "#e7e5e4" : t.color ?? "#b91c1c"}`, background: t.color ?? (t.above ? "#44403c" : "#7f1d1d"), boxShadow: `0 0 ${size * 0.12}px rgba(0,0,0,.85)`, fontSize: size * 0.46, lineHeight: 1 }}>
          {t.img ? <img src={t.img} alt="" draggable={false} className="h-full w-full object-cover" /> : t.name.slice(0, 1).toUpperCase()}
        </div>
        {t.hp != null && (
          <div className="absolute left-[10%] w-[80%] overflow-hidden rounded-full bg-black/80" style={{ top: size * 1.02, height: Math.max(2, size * 0.08) }}>
            <div className="h-full" style={{ width: `${t.hp * 100}%`, background: t.hp > 0.5 ? "#4d9f5c" : t.hp > 0.25 ? "#d9a441" : "#c0392b" }} />
          </div>
        )}
        <div className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/75 text-white" style={{ top: size * (t.hp != null ? 1.14 : 1.04), fontSize: Math.max(8, size * 0.22), lineHeight: 1.25, padding: `0 ${size * 0.08}px` }}>{t.name}</div>
      </div>
    );
  };

  const cursor = !interactive ? "default" : painting || aiming ? "crosshair" : drag.current ? "grabbing" : "grab";

  // where the action list goes: beside the selected token, or along the bottom on a narrow screen
  const chosen = popover ? tokens.find((t) => t.id === selectedId) : null;
  let popStyle: React.CSSProperties | null = null;
  if (chosen && box.w) {
    if (box.w < 560) popStyle = { left: 8, right: 8, bottom: 56, height: Math.min(360, box.h * 0.48) };
    else {
      const at = dropped[chosen.id] ?? chosen, W = 304, half = (size * view.s) / 2;
      const sx = view.x + at.x * view.s, sy = view.y + at.y * view.s;
      let left = sx + half + 14;
      if (left + W > box.w - 8) left = sx - half - 14 - W;
      const h = Math.min(440, box.h - 16);
      popStyle = { left: clamp(left, 8, Math.max(8, box.w - W - 8)), width: W, top: clamp(sy - h / 3, 8, Math.max(8, box.h - h - 8)), height: h };
    }
  }
  const ctl = "grid h-9 w-9 place-items-center text-foreground/90 hover:bg-white/10 hover:text-foreground disabled:opacity-40";

  return (
    <div ref={wrap} className={`${dark ? "bg-black" : "map-checker"} relative h-full w-full touch-none select-none overflow-hidden`} style={{ cursor }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} data-testid="map-stage" data-fit={mode ?? "custom"} data-zoom={view.s.toFixed(4)} data-x={Math.round(view.x)} data-y={Math.round(view.y)}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, width: nat?.w, height: nat?.h }}>
        <img key={mapId} src={fileUrl(mapId)} alt="Map" draggable={false} className="block max-w-none" onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        {grid.show && nat && (
          <svg className="pointer-events-none absolute inset-0" width={nat.w} height={nat.h}>
            <defs><pattern id={`g${mapId}`} width={grid.size} height={grid.size} patternUnits="userSpaceOnUse"><path d={`M ${grid.size} 0 L 0 0 0 ${grid.size}`} fill="none" stroke={grid.color} strokeWidth={1.5 / Math.max(view.s, 0.2)} /></pattern></defs>
            <rect width="100%" height="100%" fill={`url(#g${mapId})`} />
          </svg>
        )}
        {nat && tokens.filter((t) => !t.above).map(renderToken)}
        <canvas ref={fogCanvas} className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity: fogEnabled ? fogOpacity : 0, filter: fogOpacity < 1 ? "none" : "blur(2px)" }} />
        {nat && tokens.filter((t) => t.above).map(renderToken)}
        {livePing && (
          <div key={livePing.at} className="pointer-events-none absolute z-10" style={{ left: livePing.x, top: livePing.y }} data-testid="map-ping">
            <span className="absolute animate-ping rounded-full border-primary" style={{ width: size * 1.8, height: size * 1.8, left: -size * 0.9, top: -size * 0.9, borderWidth: Math.max(2, size * 0.1), borderStyle: "solid" }} />
            <span className="absolute rounded-full bg-primary" style={{ width: size * 0.3, height: size * 0.3, left: -size * 0.15, top: -size * 0.15 }} />
            <span className="absolute -translate-x-1/2 whitespace-nowrap rounded bg-black/80 font-medium text-primary" style={{ top: size * 0.3, fontSize: Math.max(9, size * 0.24), padding: `0 ${size * 0.08}px` }}>{livePing.by}</span>
          </div>
        )}
        {nat && <FxLayer list={playing} unit={size} />}
      </div>
      {popStyle && (
        <div data-map-ui className="pointer-events-none absolute z-30 flex cursor-default flex-col justify-start" style={popStyle} onPointerDown={stop} onDoubleClick={stop} data-testid="map-popover">
          {popover}
        </div>
      )}
      {interactive && nat && (
        <div data-map-ui className="always-dark absolute bottom-3 left-3 z-30 flex cursor-default items-center overflow-hidden rounded-full border border-white/15 bg-black/75 backdrop-blur" onPointerDown={stop} onDoubleClick={stop} data-testid="map-controls">
          <button type="button" className={ctl} onClick={() => zoomTo(view.s / 1.25)} disabled={view.s <= 0.05} aria-label="Zoom out" title="Zoom out" data-testid="button-zoom-out"><ZoomOut className="h-4 w-4" /></button>
          <button type="button" className="h-9 min-w-[3.25rem] px-1 text-center font-mono text-xs text-foreground/90 hover:bg-white/10" onClick={() => zoomTo(1)} aria-label={`Zoom ${Math.round(view.s * 100)}%. Show the map at its real size`} title="Real size (100%)" data-testid="button-zoom-reset">{Math.round(view.s * 100)}%</button>
          <button type="button" className={ctl} onClick={() => zoomTo(view.s * 1.25)} disabled={view.s >= 8} aria-label="Zoom in" title="Zoom in" data-testid="button-zoom-in"><ZoomIn className="h-4 w-4" /></button>
          <span className="h-5 w-px bg-white/15" />
          <button type="button" className={`h-9 px-2.5 text-xs font-medium hover:bg-white/10 ${mode === "fill" ? "text-primary" : "text-foreground/90"}`} onClick={() => fit("fill")} aria-pressed={mode === "fill"} aria-label="Fill the screen with the map" title="As large as the screen allows; scroll to see the rest" data-testid="button-fit-fill">Fill</button>
          <button type="button" className={`h-9 px-2.5 text-xs font-medium hover:bg-white/10 ${mode === "whole" ? "text-primary" : "text-foreground/90"}`} onClick={() => fit("whole")} aria-pressed={mode === "whole"} aria-label="Show the whole map" title="The whole map in view" data-testid="button-fit">Whole</button>
          {fullscreen && <>
            <span className="h-5 w-px bg-white/15" />
            <button type="button" className={`${ctl} ${fullscreen.on ? "text-primary" : ""}`} onClick={fullscreen.toggle} aria-pressed={fullscreen.on} aria-label={fullscreen.on ? "Leave full screen" : "Full screen"} title={fullscreen.on ? "Leave full screen (Esc)" : "Full screen"} data-testid="button-fullscreen">{fullscreen.on ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}</button>
          </>}
        </div>
      )}
    </div>
  );
});
