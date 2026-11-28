import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { fileUrl } from "@/lib/api";

export type Tool = "pan" | "reveal" | "hide";
export interface MapStageHandle { exportFog: () => string | null; fillFog: (hidden: boolean) => void; fit: () => void }

interface Props {
  mapId: number;
  fog: string | null;
  fogEnabled: boolean;
  fogOpacity: number; // DM ~0.55, players 1
  grid: { show: boolean; size: number; color: string };
  tool?: Tool;
  brush?: number; // in image pixels
  onFogChange?: () => void;
  interactive?: boolean;
}

const FOG_MAX = 1400; // fog mask resolution cap (keeps the PNG small)

export const MapStage = forwardRef<MapStageHandle, Props>(function MapStage({ mapId, fog, fogEnabled, fogOpacity, grid, tool = "pan", brush = 80, onFogChange, interactive = true }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const fogCanvas = useRef<HTMLCanvasElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, s: 1 });
  const drag = useRef<{ mode: "pan" | "paint"; sx: number; sy: number; vx: number; vy: number } | null>(null);
  const loadedFog = useRef<string | null | undefined>(undefined);

  const fit = useCallback(() => {
    if (!nat || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    const s = Math.min(r.width / nat.w, r.height / nat.h);
    setView({ s, x: (r.width - nat.w * s) / 2, y: (r.height - nat.h * s) / 2 });
  }, [nat]);

  useEffect(() => { fit(); }, [fit]);
  useEffect(() => { const ro = new ResizeObserver(() => fit()); if (wrap.current) ro.observe(wrap.current); return () => ro.disconnect(); }, [fit]);

  const fogScale = nat ? Math.min(1, FOG_MAX / Math.max(nat.w, nat.h)) : 1;

  // initialise / load fog mask
  useEffect(() => {
    const c = fogCanvas.current;
    if (!c || !nat) return;
    if (loadedFog.current === fog && c.width === Math.round(nat.w * fogScale)) return;
    loadedFog.current = fog;
    c.width = Math.round(nat.w * fogScale); c.height = Math.round(nat.h * fogScale);
    const ctx = c.getContext("2d")!;
    if (fog) {
      const img = new Image();
      img.onload = () => { ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height); };
      img.src = fog;
    } else { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height); }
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
  }), [fit, onFogChange]);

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

  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const painting = fogEnabled && (tool === "reveal" || tool === "hide") && e.button === 0;
    drag.current = { mode: painting ? "paint" : "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    if (painting) paint(e.clientX, e.clientY);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (d.mode === "pan") setView((v) => ({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }));
    else paint(e.clientX, e.clientY);
  };
  const onPointerUp = () => { if (drag.current?.mode === "paint") onFogChange?.(); drag.current = null; };
  const onWheel = (e: React.WheelEvent) => {
    if (!interactive) return;
    const r = wrap.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const f = Math.exp(-e.deltaY * 0.0015);
    setView((v) => { const s = Math.min(8, Math.max(0.05, v.s * f)); const k = s / v.s; return { s, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k }; });
  };

  const cursor = !interactive ? "default" : fogEnabled && tool !== "pan" ? "crosshair" : drag.current ? "grabbing" : "grab";

  return (
    <div ref={wrap} className={`${interactive ? "map-checker" : "bg-black"} relative h-full w-full touch-none select-none overflow-hidden`} style={{ cursor }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel} data-testid="map-stage">
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, width: nat?.w, height: nat?.h }}>
        <img key={mapId} src={fileUrl(mapId)} alt="Map" draggable={false} className="block max-w-none" onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        {grid.show && nat && (
          <svg className="pointer-events-none absolute inset-0" width={nat.w} height={nat.h}>
            <defs><pattern id={`g${mapId}`} width={grid.size} height={grid.size} patternUnits="userSpaceOnUse"><path d={`M ${grid.size} 0 L 0 0 0 ${grid.size}`} fill="none" stroke={grid.color} strokeWidth={1.5 / Math.max(view.s, 0.2)} /></pattern></defs>
            <rect width="100%" height="100%" fill={`url(#g${mapId})`} />
          </svg>
        )}
        <canvas ref={fogCanvas} className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity: fogEnabled ? fogOpacity : 0, filter: fogOpacity < 1 ? "none" : "blur(2px)" }} />
      </div>
    </div>
  );
});
