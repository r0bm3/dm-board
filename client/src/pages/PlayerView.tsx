import { useEffect, useRef, useState } from "react";
import { useLocation, useRoute } from "wouter";
import type { TableCharacter, TableState } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { fileUrl } from "@/lib/api";
import { audio } from "@/lib/audio";
import { startRef } from "@/lib/packs";
import { fogUrl, stageTokens, useTable } from "@/lib/table";
import { MapStage, type MapStageHandle } from "@/components/MapStage";
import { useTokenActions } from "@/components/TokenActions";
import { useFullscreen } from "@/hooks/use-fullscreen";
import { imgProxy } from "@/components/Compendium";
import { Crosshair, ExternalLink, Eye, Footprints, Heart, Shield, Swords, Users, Volume2, VolumeX, X } from "lucide-react";

const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/table"] });
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

function Avatar({ c, className }: { c: TableCharacter; className: string }) {
  return c.avatarUrl
    ? <img src={imgProxy(c.avatarUrl)} alt="" className={`${className} shrink-0 rounded-full object-cover`} />
    : <span className={`${className} grid shrink-0 place-items-center rounded-full bg-muted font-display`}>{c.name.slice(0, 1)}</span>;
}
function Hp({ c }: { c: TableCharacter }) {
  if (c.hpMax == null) return null;
  const k = Math.max(0, Math.min(1, (c.hpCurrent ?? c.hpMax) / c.hpMax));
  return (
    <span className="flex items-center gap-1.5 font-mono text-xs">
      <Heart className="h-3 w-3 text-destructive" />{c.hpCurrent ?? c.hpMax}/{c.hpMax}{c.hpTemp ? ` +${c.hpTemp}` : ""}
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted"><span className="block h-full" style={{ width: `${k * 100}%`, background: k > 0.5 ? "#4d9f5c" : k > 0.25 ? "#d9a441" : "#c0392b" }} /></span>
    </span>
  );
}

/** Plays what the DM's soundboard plays, once the player has switched sound on (browsers need that tap). */
function useSharedAudio(st: TableState | undefined, on: boolean) {
  const started = useRef(new Map<string, number>());
  const fresh = useRef(true);
  useEffect(() => {
    const mine = started.current;
    const list = on && st ? st.audio : [];
    for (const k of Array.from(mine.keys())) if (!list.some((a) => a.key === k)) { audio.stop(k); mine.delete(k); }
    for (const a of list) {
      if (mine.get(a.key) === a.startedAt) { audio.setVolume(a.key, a.vol); continue; }
      mine.set(a.key, a.startedAt);
      if (!a.loop && fresh.current) continue; // a one-shot that began before this device was listening
      startRef(a.key, a.key.startsWith("f:") ? [{ id: Number(a.key.slice(2)), kind: "audio", name: "Sound", filename: null, mime: "", category: "", loop: a.loop ? 1 : 0 }] : [], a.vol, a.loop ? 1200 : 0);
    }
    if (on && st) fresh.current = false; else fresh.current = true;
  }, [st?.audio, on]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { started.current.forEach((_v, k) => audio.stop(k)); }, []);
}

/**
 * The players' page. Each player opens it on their own phone, tablet or laptop, says which
 * character is theirs, and gets the DM's map with its fog, everyone's tokens, their own
 * character and the party. #/player/tv is the same table without controls, for a TV.
 */
export default function PlayerView() {
  const [, params] = useRoute("/player/:who");
  const [, nav] = useLocation();
  const who = params?.who ?? "";
  const tv = who === "tv";
  const st = useTable();
  const stage = useRef<MapStageHandle>(null);
  const [panel, setPanel] = useState(false);
  const [sound, setSound] = useState(false);
  const [banner, setBanner] = useState<TableState["banner"]>(null);
  const actions = useTokenActions(tv ? undefined : st, "top-16");
  const fs = useFullscreen();

  const fromUrl = /^\d+$/.test(who) ? Number(who) : null;
  const mineId = tv ? null : fromUrl ?? st?.you ?? null;
  const me = st?.party.find((p) => p.id === mineId) ?? null;
  const myToken = st?.tokens.find((t) => t.kind === "pc" && t.memberId === me?.id);

  // remember the choice with this device's sign-in, so the server knows whose token it may move
  useEffect(() => {
    if (st && me && fromUrl != null && st.you !== fromUrl) apiRequest("POST", "/api/table/claim", { memberId: fromUrl }).then(refresh).catch(() => {});
  }, [st?.you, fromUrl, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const switchCharacter = () => { setPanel(false); apiRequest("POST", "/api/table/claim", { memberId: null }).then(refresh).catch(() => {}); nav("/player"); };

  useEffect(() => {
    if (!st?.banner || Date.now() - st.banner.at > 20000) return;
    setBanner(st.banner);
    const t = setTimeout(() => setBanner(null), 12000);
    return () => clearTimeout(t);
  }, [st?.banner?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  useSharedAudio(st, sound && !!st?.shareAudio);
  const toggleSound = () => { if (!sound) audio.ensure(); setSound(!sound); };

  const choosing = !!st && !tv && who !== "watch" && !me && st.party.length > 0;
  const btn = "grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-black/70 text-foreground backdrop-blur hover:bg-black/90";

  return (
    <div className="always-dark fixed inset-0 overflow-hidden bg-black text-foreground" data-testid="player-view">
      {st?.mapId ? (
        <MapStage key={st.mapId} ref={stage} mapId={st.mapId} fog={fogUrl(st)} fogEnabled={st.fogEnabled} fogOpacity={1} grid={st.grid} interactive={!tv} dark
          tokens={stageTokens(st, { mine: me?.id, canMove: (t) => !tv && st.playersMove && t.kind === "pc" && t.memberId === me?.id, canSelect: (t) => !tv && t.kind === "pc" && t.memberId === me?.id })}
          fx={st.fx} fullscreen={fs.native ? fs : null} {...actions.stage}
          onTokenMove={(id, x, y) => apiRequest("POST", `/api/table/tokens/${id}`, { x, y }).then(refresh).catch(refresh)}
          ping={st.ping} onPing={tv ? undefined : (x, y) => apiRequest("POST", "/api/table/ping", { x, y, by: me?.name ?? "A player" }).catch(() => {})} />
      ) : (
        <div className="grid h-full place-items-center px-6 text-center">
          <div>
            <p className="font-display text-xl text-foreground/80">The tale is about to begin…</p>
            <p className="mt-2 text-xs text-muted-foreground">Waiting for the DM to share a map.{tv && " Press F11 (⌃⌘F on macOS) for full screen."}</p>
          </div>
        </div>
      )}

      {!tv && st && (
        <>
          <button onClick={() => setPanel(true)} className="absolute left-3 top-3 flex max-w-[70vw] items-center gap-2 rounded-full border border-white/15 bg-black/70 py-1 pl-1 pr-3 text-left backdrop-blur hover:bg-black/90" data-testid="button-player-panel">
            {me ? <Avatar c={me} className="h-9 w-9 text-base" /> : <span className="grid h-9 w-9 place-items-center rounded-full bg-muted"><Users className="h-4 w-4" /></span>}
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight">{me?.name ?? "Party"}</span>
              {me && <span className="flex items-center gap-2"><Hp c={me} />{me.ac != null && <span className="flex items-center gap-0.5 font-mono text-xs"><Shield className="h-3 w-3" />{me.ac}</span>}</span>}
            </span>
          </button>
          <div className="absolute bottom-4 right-3 flex flex-col gap-2">
            {st.shareAudio && <button onClick={toggleSound} className={`${btn} ${sound ? "text-primary" : ""}`} aria-label={sound ? "Mute the table's sound" : "Hear the table's sound"} aria-pressed={sound} data-testid="button-player-sound">{sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</button>}
            {myToken && <button onClick={() => stage.current?.focus(myToken.x, myToken.y)} className={btn} aria-label="Find my token" data-testid="button-find-token"><Crosshair className="h-4 w-4" /></button>}
          </div>
          {st.shareAudio && !sound && <button onClick={toggleSound} className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-primary/50 bg-black/80 px-4 py-2 text-sm text-primary backdrop-blur" data-testid="button-enable-sound">Tap to hear the table's sound</button>}
        </>
      )}

      {actions.notice}

      {panel && st && (
        <aside className="absolute inset-y-0 right-0 flex w-80 max-w-[88vw] flex-col overflow-y-auto border-l border-border bg-card p-4 shadow-2xl" data-testid="panel-player">
          <button onClick={() => setPanel(false)} className="absolute right-3 top-3 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Close" data-testid="button-close-panel"><X className="h-4 w-4" /></button>
          {me && (
            <section className="mb-5" data-testid="card-my-character">
              <div className="flex items-center gap-3 pr-6">
                <Avatar c={me} className="h-14 w-14 text-2xl" />
                <div className="min-w-0">
                  <h2 className="truncate font-display text-lg font-semibold leading-tight">{me.name}</h2>
                  <p className="truncate text-xs text-muted-foreground">{[me.race, me.classes, me.level && `Level ${me.level}`].filter(Boolean).join(" · ") || "Adventurer"}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                <Hp c={me} />
                {me.ac != null && <span className="flex items-center gap-1 font-mono"><Shield className="h-3 w-3" />AC {me.ac}</span>}
                {me.initiativeBonus != null && <span className="flex items-center gap-1 font-mono"><Swords className="h-3 w-3" />Init {signed(me.initiativeBonus)}</span>}
                {me.passivePerception != null && <span className="flex items-center gap-1 font-mono"><Eye className="h-3 w-3" />PP {me.passivePerception}</span>}
                {me.speed != null && <span className="flex items-center gap-1 font-mono"><Footprints className="h-3 w-3" />{me.speed} ft</span>}
              </div>
              {me.stats && Object.keys(me.stats).length > 0 && (
                <div className="mt-3 grid grid-cols-6 gap-1 text-center">
                  {Object.entries(me.stats).map(([k, v]) => (
                    <div key={k} className="rounded border border-border bg-background/50 py-1">
                      <div className="text-[10px] uppercase text-muted-foreground">{k.slice(0, 3)}</div>
                      <div className="font-mono text-sm font-semibold leading-tight">{signed(Math.floor((v - 10) / 2))}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">{v}</div>
                    </div>
                  ))}
                </div>
              )}
              {!!me.conditions?.length && <p className="mt-3 flex flex-wrap gap-1">{me.conditions.map((c) => <span key={c} className="rounded-full border border-primary/40 px-2 py-0.5 text-xs text-primary">{c}</span>)}</p>}
              {me.url && <a href={me.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs text-primary hover:underline" data-testid="link-ddb-sheet">Open my sheet on D&D Beyond<ExternalLink className="h-3 w-3" /></a>}
            </section>
          )}
          <h3 className="mb-2 pr-6 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Party</h3>
          <ul className="space-y-1.5">
            {st.party.map((c) => (
              <li key={c.id} className="flex items-center gap-2.5 rounded-md border border-border bg-background/40 p-2" data-testid={`player-party-${c.id}`}>
                <Avatar c={c} className="h-8 w-8 text-sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium leading-tight">{c.name}{c.id === me?.id && <span className="ml-1 text-xs text-primary">(you)</span>}</p>
                  <div className="flex items-center gap-2"><Hp c={c} />{c.ac != null && <span className="flex items-center gap-0.5 font-mono text-xs"><Shield className="h-3 w-3" />{c.ac}</span>}</div>
                </div>
              </li>
            ))}
            {st.party.length === 0 && <li className="text-xs text-muted-foreground">The DM has not added the party yet.</li>}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">Scroll or drag to move around the map. Zoom with the buttons in its corner or with a pinch. Double-tap to point at something.{myToken ? " Tap your own token for your attacks and spells, pick one, then tap its target." : ""}{myToken && st.playersMove ? " Drag your token to move it." : myToken ? " The DM has locked the tokens for now." : ""}</p>
          {st.party.length > 0 && <button onClick={switchCharacter} className="mt-3 self-start text-xs text-muted-foreground underline hover:text-foreground" data-testid="button-switch-character">{me ? "I am someone else" : "Choose my character"}</button>}
        </aside>
      )}

      {choosing && (
        <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-black/85 p-4" data-testid="screen-choose-character">
          <div className="w-full max-w-sm rounded-lg border border-card-border bg-card p-5">
            <h1 className="font-display text-lg font-semibold">Who are you playing?</h1>
            <p className="mb-3 text-xs text-muted-foreground">Pick your character to move your token and see your stats.</p>
            <ul className="space-y-1.5">
              {st!.party.map((c) => (
                <li key={c.id}>
                  <button onClick={() => nav(`/player/${c.id}`)} className="flex w-full items-center gap-3 rounded-md border border-border bg-background/40 p-2 text-left hover:border-primary" data-testid={`button-choose-${c.id}`}>
                    <Avatar c={c} className="h-10 w-10 text-lg" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{c.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[c.player, c.race, c.classes].filter(Boolean).join(" · ") || "Adventurer"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button onClick={() => nav("/player/watch")} className="mt-3 text-xs text-muted-foreground underline hover:text-foreground" data-testid="button-just-watch">Just watching</button>
          </div>
        </div>
      )}

      {banner && (
        <div className="pointer-events-none absolute inset-x-0 bottom-10 flex justify-center px-6">
          <div className="animate-slidein max-w-3xl rounded-lg border border-primary/50 bg-black/80 px-6 py-4 text-center font-display text-xl text-foreground shadow-2xl" data-testid="player-banner">{banner.text}</div>
        </div>
      )}
    </div>
  );
}
