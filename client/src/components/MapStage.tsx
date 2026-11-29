import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { fileUrl } from "@/lib/api";

export type Tool = "pan" | "reveal" | "hide";
export interface MapStageHandle { exportFog: () => string | null; fillFog: (hidden: boolean) => void; fit: () => void; center: () => { x: number; y: number } | null; focus: (x: number, y: number) => void }
/** x / y are the token's centre in map image pixels. */
export interface StageToken { id: string; name: string; x: number; y: number; img?: string; color?: string; above: boolean; movable: boolean; mine?: boolean; dim?: boolean; hp?: number | null }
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
}

const FOG_MAX = 1400; // fog mask resolution cap (keeps the PNG small)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const MapStage = forwardRef<MapStageHandle, Props>(function MapStage({ mapId, fog, fogEnabled, fogOpacity, grid, tool = "pan", brush = 80, onFogChange, interactive = true, dark = !interactive, tokens = [], onTokenMove, ping, onPing }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const fogCanvas = useRef<HTMLCanvasElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, s: 1 });
  const drag = useRef<{ mode: "pan" | "paint"; sx: number; sy: number; vx: number; vy: number } | null>(null);
  const loadedFog = useRef<string | null | undefined>(undefined);
  const touched = useRef(false); // the viewer has panned or zoomed: stop refitting on resize
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; s: number; ix: number; iy: number } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const [tokDrag, setTokDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number } | null>(null);
  const [dropped, setDropped] = useState<Record<string, { x: number; y: number }>>({}); // shown until the server agrees
  const [livePing, setLivePing] = useState<StagePing | null>(null);

  const fit = useCallback(() => {
    if (!nat || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    const s = Math.min(r.width / nat.w, r.height / nat.h);
    touched.current = false;
    setView({ s, x: (r.width - nat.w * s) / 2, y: (r.height - nat.h * s) / 2 });
  }, [nat]);

  useEffect(() => { fit(); }, [fit]);
  useEffect(() => { const ro = new ResizeObserver(() => { if (!touched.current) fit(); }); if (wrap.current) ro.observe(wrap.current); return () => ro.disconnect(); }, [fit]);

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
      setView((v) => ({ s: v.s, x: r.width / 2 - x * v.s, y: r.height / 2 - y * v.s }));
    },
  }), [fit, onFogChange, nat, view]);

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
  const painting = fogEnabled && (tool === "reveal" || tool === "hide");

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
    drag.current = { mode: paintNow ? "paint" : "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    if (paintNow) return paint(e.clientX, e.clientY);
    if (!onPing) return;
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
      setView({ s, x: (a.x + b.x) / 2 - r.left - pz.ix * s, y: (a.y + b.y) / 2 - r.top - pz.iy * s });
      return;
    }
    const d = drag.current; if (!d) return;
    if (d.mode === "pan") { if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) touched.current = true; setView((v) => ({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy })); }
    else paint(e.clientX, e.clientY);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) { if (pointers.current.size < 2) pinch.current = null; drag.current = null; return; }
    if (drag.current?.mode === "paint") onFogChange?.();
    drag.current = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!interactive) return;
    const r = wrap.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const f = Math.exp(-e.deltaY * 0.0015);
    touched.current = true;
    setView((v) => { const s = clamp(v.s * f, 0.05, 8); const k = s / v.s; return { s, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k }; });
  };

  // ---- tokens
  const size = grid.size;
  const snap = (x: number, y: number) => (grid.show ? { x: Math.floor(x / size) * size + size / 2, y: Math.floor(y / size) * size + size / 2 } : { x, y });
  const tokDown = (e: React.PointerEvent, t: StageToken, at: { x: number; y: number }) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toImage(e.clientX, e.clientY);
    setTokDrag({ id: t.id, x: at.x, y: at.y, dx: at.x - p.x, dy: at.y - p.y });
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
    setDropped((d) => ({ ...d, [id]: to }));
    setTimeout(() => setDropped((d) => { const { [id]: mine, ...rest } = d; return mine === to ? rest : d; }), 2500);
    onTokenMove?.(id, to.x, to.y);
  };
  const grabbable = interactive && !painting;
  const renderToken = (t: StageToken) => {
    const held = tokDrag?.id === t.id;
    const at = held ? tokDrag! : dropped[t.id] ?? { x: nat ? clamp(t.x, 0, nat.w) : t.x, y: nat ? clamp(t.y, 0, nat.h) : t.y };
    const can = grabbable && t.movable;
    return (
      <div key={t.id} className="absolute select-none" data-testid={`token-${t.id}`} data-movable={can ? "yes" : "no"}
        style={{ left: at.x - size / 2, top: at.y - size / 2, width: size, height: size, opacity: t.dim ? 0.5 : 1, pointerEvents: can ? "auto" : "none", cursor: can ? (held ? "grabbing" : "grab") : "default", touchAction: "none", zIndex: held ? 2 : t.mine ? 1 : 0, transition: held ? "none" : "left .25s, top .25s" }}
        onPointerDown={can ? (e) => tokDown(e, t, at) : undefined} onPointerMove={tokMove} onPointerUp={tokUp} onPointerCancel={tokUp}>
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

  const cursor = !interactive ? "default" : painting ? "crosshair" : drag.current ? "grabbing" : "grab";

  return (
    <div ref={wrap} className={`${dark ? "bg-black" : "map-checker"} relative h-full w-full touch-none select-none overflow-hidden`} style={{ cursor }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel} data-testid="map-stage">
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
      </div>
    </div>
  );
});
