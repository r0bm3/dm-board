import type { CSSProperties } from "react";
import type { MapFx } from "@shared/schema";

export const FX_MS = 2600; // how long one effect stays on the map

const WHITE = "#fffdf5";
type Vars = CSSProperties & Record<`--${string}`, string>;

/**
 * Actions playing on the map: a projectile, a slash, a blast, a cone, a beam, healing or an
 * aura, from the one who acts to the target, with a caption. Drawn in map image pixels, so it
 * pans and zooms with the map. `unit` is one grid square (5 feet) in pixels.
 */
export function FxLayer({ list, unit }: { list: MapFx[]; unit: number }) {
  return <>{list.map((f) => <Effect key={f.id} f={f} u={unit} />)}</>;
}

function Effect({ f, u }: { f: MapFx; u: number }) {
  const { from, to, color: c } = f;
  const dx = to.x - from.x, dy = to.y - from.y, dist = Math.hypot(dx, dy);
  const angle = dist > 1 ? (Math.atan2(dy, dx) * 180) / Math.PI : -90;
  const feet = (ft: number) => (ft / 5) * u;
  const flies = (f.kind === "bolt" || f.kind === "shot" || f.kind === "burst") && dist > u * 0.6;
  const fly = flies ? Math.round(Math.min(750, Math.max(260, (dist / (u * 16)) * 1000))) : 0;
  const glow = `0 0 ${u * 0.35}px ${c}, 0 0 ${u * 0.8}px ${c}`;
  const disc = (r: number, at = to): CSSProperties => ({ left: at.x - r, top: at.y - r, width: r * 2, height: r * 2, borderRadius: "50%" });
  const ring = (r: number, ms: number, delay: number, w = 0.08, name = "fx-ring") =>
    <span className="fx-hit" style={{ ...disc(r), border: `${Math.max(2, u * w)}px solid ${c}`, boxShadow: `0 0 ${u * 0.3}px ${c}, inset 0 0 ${u * 0.3}px ${c}`, animation: `${name} ${ms}ms ${delay}ms ease-out both` }} />;
  const flash = (r: number, ms: number, delay: number) =>
    <span className="fx-hit" style={{ ...disc(r), background: `radial-gradient(circle, ${WHITE} 0%, ${c} 35%, transparent 70%)`, animation: `fx-flash ${ms}ms ${delay}ms ease-out both` }} />;

  const projectile = flies && (
    <span className="fx-proj fx-move" style={{ left: from.x, top: from.y, "--dx": `${dx}px`, "--dy": `${dy}px`, animation: `fx-fly ${fly}ms cubic-bezier(.35,0,.75,1) both, fx-fade 90ms ${fly}ms linear both` } as Vars}>
      {f.kind === "shot" ? (
        <span style={{ width: u * 0.9, height: Math.max(2, u * 0.06), left: -u * 0.9, top: -Math.max(1, u * 0.03), transformOrigin: "100% 50%", transform: `rotate(${angle}deg)`, background: `linear-gradient(to right, transparent, ${c} 60%, ${WHITE})`, borderRadius: u }} />
      ) : (
        <>
          <span style={{ width: u * 1.3, height: u * 0.22, left: -u * 1.3, top: -u * 0.11, transformOrigin: "100% 50%", transform: `rotate(${angle}deg)`, background: `linear-gradient(to right, transparent, ${c})`, borderRadius: u, filter: `blur(${u * 0.03}px)` }} />
          <span style={{ ...disc(u * 0.2, { x: 0, y: 0 }), background: `radial-gradient(circle, ${WHITE} 0%, ${c} 60%)`, boxShadow: glow }} />
        </>
      )}
    </span>
  );

  let body: React.ReactNode = null;
  if (f.kind === "bolt" || f.kind === "shot") {
    body = <>{flash(u * (f.kind === "bolt" ? 0.75 : 0.45), 480, fly)}{ring(u * (f.kind === "bolt" ? 0.8 : 0.5), 520, fly)}</>;
  } else if (f.kind === "burst") {
    const r = Math.max(u * 0.8, feet(f.radius ?? 10));
    body = <>{flash(r, 1000, fly)}{ring(r, 800, fly, 0.1)}{ring(r, 900, fly + 180, 0.05)}</>;
  } else if (f.kind === "beam") {
    const len = f.radius ? feet(f.radius) : dist, th = u * 0.24;
    body = <>
      <span className="fx-move" style={{ left: from.x, top: from.y - th / 2, width: len, height: th, transformOrigin: "0 50%", "--a": `${angle}deg`, background: `linear-gradient(to bottom, transparent, ${c} 30%, ${WHITE} 50%, ${c} 70%, transparent)`, boxShadow: glow, borderRadius: th, animation: "fx-beam 1000ms ease-out both" } as Vars} />
      {!f.radius && <>{flash(u * 0.7, 600, 160)}{ring(u * 0.75, 600, 160)}</>}
    </>;
  } else if (f.kind === "cone") {
    const len = feet(f.radius ?? 15);
    body = (
      <svg className="fx-move" width="1" height="1" overflow="visible" style={{ left: from.x, top: from.y, transformOrigin: "0 0", "--a": `${angle}deg`, animation: "fx-cone 1300ms ease-out both" } as Vars}>
        <defs><radialGradient id={`fx${f.id}`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={len}><stop offset="0" stopColor={WHITE} stopOpacity=".95" /><stop offset=".35" stopColor={c} stopOpacity=".85" /><stop offset="1" stopColor={c} stopOpacity=".25" /></radialGradient></defs>
        <path d={`M0 0 L${len * 0.894} ${-len * 0.447} A${len} ${len} 0 0 1 ${len * 0.894} ${len * 0.447} Z`} fill={`url(#fx${f.id})`} stroke={c} strokeWidth={Math.max(1.5, u * 0.04)} />
      </svg>
    );
  } else if (f.kind === "slash") {
    const r = u * 0.7;
    body = <>
      <svg width="1" height="1" overflow="visible" style={{ left: to.x, top: to.y, transform: `rotate(${angle}deg)` }}>
        <path className="fx-move" d={`M${-r * 0.5} ${-r} Q${r * 0.9} 0 ${-r * 0.5} ${r}`} pathLength={100} fill="none" stroke={WHITE} strokeWidth={u * 0.14} strokeLinecap="round" strokeDasharray="100" style={{ filter: `drop-shadow(0 0 ${u * 0.12}px ${c})`, animation: "fx-slash 420ms ease-out both" }} />
        <path className="fx-move" d={`M${-r * 0.8} ${-r * 0.7} Q${r * 0.4} 0 ${-r * 0.8} ${r * 0.7}`} pathLength={100} fill="none" stroke={c} strokeWidth={u * 0.07} strokeLinecap="round" strokeDasharray="100" style={{ animation: "fx-slash 420ms 90ms ease-out both" }} />
      </svg>
      {flash(u * 0.55, 420, 200)}
    </>;
  } else if (f.kind === "heal") {
    const r = f.radius ? feet(f.radius) : u * 0.85;
    body = <>
      {ring(r, 1500, 0, 0.07, "fx-pulse")}{flash(r, 1300, 100)}
      {[-0.5, 0.35, -0.1, 0.55, -0.35, 0.15].map((k, i) => (
        <span key={i} className="fx-move" style={{ left: to.x + k * u - u * 0.14, top: to.y + ((i % 3) - 1) * u * 0.2, fontSize: u * 0.5, lineHeight: 1, fontWeight: 700, color: c, textShadow: `0 0 ${u * 0.2}px ${c}`, "--rise": `${-u * 1.1}px`, animation: `fx-rise 1100ms ${i * 130}ms ease-out both` } as Vars}>+</span>
      ))}
    </>;
  } else {
    const r = f.radius ? feet(f.radius) : u * 0.9;
    body = <>{ring(r, 1200, 0, 0.07, "fx-pulse")}{ring(r, 1200, 350, 0.05, "fx-pulse")}{flash(r, 1400, 0)}</>;
  }

  return (
    <div className="fx" data-testid="map-fx" data-fx={f.kind}>
      {projectile}
      {body}
      <span className="fx-label whitespace-nowrap rounded bg-black/85 font-medium" style={{ left: from.x, top: from.y - u * 1.05, color: WHITE, borderBottom: `${Math.max(1, u * 0.04)}px solid ${c}`, fontSize: Math.max(9, u * 0.24), lineHeight: 1.3, padding: `0 ${u * 0.1}px`, animation: `fx-label ${FX_MS - 100}ms ease-out both` }}>{f.label}</span>
    </div>
  );
}
