// The shared table: the map the players see, its fog, the tokens on it and the sounds
// the DM shares. The DM writes it through /api/player; player pages read /api/table,
// which leaves the fog image out (fetched once per change from /api/table/fog) and
// adds the party. A server-sent event stream tells every page when something changed.
import type { Express, Request, Response } from "express";
import type { CharacterSummary, MapFx, MapToken, PlayerViewState, SheetAction, SharedSound, TableState, TokenSheet } from "@shared/schema";
import { storage, compendiumDb } from "./storage";
import { basicActions, monsterActions } from "./sheet";
import { claimOf, roleOf, setClaim } from "./network";

type Table = Omit<PlayerViewState, "fog">;
const defaults: Table = {
  mapId: null, fogEnabled: false,
  grid: { show: false, size: 50, color: "rgba(255,255,255,0.25)" },
  banner: null, updatedAt: Date.now(),
  tokens: [], playersMove: true, shareAudio: false, audio: [],
};

let table: Table = { ...defaults };
let fog: string | null = null;
let fogVersion = 1;
let ping: TableState["ping"] = null;
let effects: Array<MapFx & { secret?: boolean }> = []; // actions playing on the map right now; not stored
const FX_LIFE = 4000;
const streams = new Set<Response>();

function load() {
  const saved = storage.getSetting<Partial<PlayerViewState>>("player") ?? {};
  const savedFog = storage.getSetting<{ v: number; data: string | null }>("player.fog");
  const { fog: inline, ...rest } = saved;
  table = { ...defaults, ...rest, audio: [] };
  if (!Array.isArray(table.tokens)) table.tokens = [];
  fog = savedFog ? savedFog.data : inline ?? null;
  fogVersion = savedFog?.v ?? 1;
  // Older versions kept the fog image inside the state; it now has its own row.
  if (!savedFog && inline) { storage.setSetting("player.fog", { v: fogVersion, data: fog }); storage.setSetting("player", table); }
}

/** Tell every open page that the table (or the party shown on it) changed. */
export function tableChanged() {
  table.updatedAt = Math.max(Date.now(), table.updatedAt + 1);
  for (const s of Array.from(streams)) s.write(`data: ${table.updatedAt}\n\n`);
}
function save() {
  tableChanged();
  storage.setSetting("player", { ...table, audio: [] });
}
export const tableMapId = () => table.mapId;
export function tableAssetDeleted(id: number) {
  if (table.mapId === id) { table.mapId = null; save(); }
}

const num = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(v)));
const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);

function cleanTokens(list: unknown): MapToken[] {
  if (!Array.isArray(list)) return table.tokens;
  const out: MapToken[] = [];
  for (const t of list.slice(0, 200)) {
    if (!t || !Number.isFinite(Number(t.x)) || !Number.isFinite(Number(t.y))) continue;
    const pc = t.kind === "pc" && Number.isInteger(t.memberId);
    out.push({
      id: str(t.id, 40).replace(/[^\w-]/g, "") || Math.random().toString(36).slice(2, 10),
      kind: pc ? "pc" : "npc", ...(pc ? { memberId: t.memberId } : {}),
      name: str(t.name, 60), x: num(t.x, 0, 30000), y: num(t.y, 0, 30000),
      ...(t.color ? { color: str(t.color, 30) } : {}), ...(t.hidden ? { hidden: true } : {}),
    });
  }
  return out;
}
function cleanAudio(list: unknown): SharedSound[] {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 40).filter((a) => a && /^[bpf]:[\w.-]+$/.test(String(a.key)))
    .map((a) => ({ key: String(a.key), loop: !!a.loop, vol: num(a.vol ?? 1, 0, 1) || 0, startedAt: Number(a.startedAt) || 0 }));
}

function party() {
  return storage.listParty().map((m) => {
    let d: Partial<CharacterSummary> = {};
    try { d = JSON.parse(m.data); } catch { /* manual entry */ }
    return { ...d, id: m.id, name: d.name ?? m.name, ddbId: m.ddbId ?? d.ddbId };
  });
}

/** A marker's stat block: the compendium monster with the same name ("Ghoul 2" and "Ghoul B" find Ghoul). */
function statBlock(name: string) {
  const tries = [name.trim(), name.trim().replace(/\s*[#(]?\s*(\d+|[A-Za-z])\s*\)?$/, "").trim()];
  for (const n of tries) {
    if (n.length < 2) continue;
    const hit = compendiumDb.search(n, ["monster"], 5).find((h) => h.name.toLowerCase() === n.toLowerCase());
    if (hit) return hit;
  }
  return undefined;
}
const findSpell = (name: string) => {
  const s = compendiumDb.search(name, ["spell"], 3).find((h) => h.name.toLowerCase() === name.toLowerCase());
  return s ? { name: s.name, level: s.detail.level, range: s.detail.range, description: s.detail.description, school: s.subtitle.match(/(abjuration|conjuration|divination|enchantment|evocation|illusion|necromancy|transmutation)/i)?.[1] } : undefined;
};

/** What the token can do. Characters come from their sheet, markers from the compendium. */
async function sheetOf(t: MapToken, refresh?: (ddbId: number) => Promise<unknown>): Promise<TokenSheet> {
  const basic = basicActions();
  if (t.kind === "pc") {
    let c = party().find((m) => m.id === t.memberId);
    // sheets saved before 1.3.3 have no actions yet: read the character again, once
    if (c?.ddbId && !c.actions && refresh) { try { await refresh(c.ddbId); c = party().find((m) => m.id === t.memberId); } catch { /* offline: quick effects only */ } }
    const own: SheetAction[] = c?.actions ?? [];
    return { tokenId: t.id, name: c?.name ?? t.name, subtitle: [c?.race, c?.classes].filter(Boolean).join(" · ") || undefined, kind: "pc", source: own.length ? "ddb" : "basic", url: c?.url, actions: [...own, ...basic] };
  }
  const m = statBlock(t.name);
  if (!m) return { tokenId: t.id, name: t.name, kind: "npc", source: "basic", actions: basic };
  return { tokenId: t.id, name: t.name, subtitle: m.name === t.name ? m.subtitle : `${m.name} · ${m.subtitle}`, kind: "npc", source: "compendium", url: m.url, actions: [...monsterActions(m.detail, findSpell), ...basic] };
}

function view(req: Request): TableState {
  const role = roleOf(req) === "player" ? "player" : "dm";
  const members = party();
  const ids = new Set(members.map((m) => m.id));
  return {
    ...table,
    tokens: table.tokens.filter((t) => (t.kind === "pc" ? ids.has(t.memberId!) : role === "dm" || !t.hidden)),
    audio: table.shareAudio ? table.audio : [],
    fogVersion,
    ping: ping && Date.now() - ping.at < 5000 ? ping : null,
    fx: effects.filter((f) => Date.now() - f.at < FX_LIFE && (role === "dm" || !f.secret)).map(({ secret, ...f }) => f),
    party: members.map(({ actions, ...m }) => m), role, you: claimOf(req),
  };
}

export function registerTable(app: Express, refreshCharacter?: (ddbId: number) => Promise<unknown>) {
  load();

  // ---- the DM's side (players are kept out of /api/player by the access rules)
  app.get("/api/player", (_req, res) => res.json({ ...table, fog }));
  app.get("/api/player/version", (_req, res) => res.json({ updatedAt: table.updatedAt }));
  app.put("/api/player", (req, res) => {
    const b = req.body ?? {};
    if ("fog" in b) {
      const next = typeof b.fog === "string" && b.fog.startsWith("data:image/png;base64,") ? b.fog : null;
      if (next !== fog) { fog = next; fogVersion++; storage.setSetting("player.fog", { v: fogVersion, data: fog }); }
    }
    if ("mapId" in b) table.mapId = b.mapId == null ? null : Number(b.mapId) || null;
    if (typeof b.fogEnabled === "boolean") table.fogEnabled = b.fogEnabled;
    if (b.grid && typeof b.grid === "object") table.grid = { show: !!b.grid.show, size: num(b.grid.size, 5, 2000) || 50, color: str(b.grid.color, 60) };
    if ("banner" in b) table.banner = b.banner && b.banner.text ? { text: str(b.banner.text, 600), at: Number(b.banner.at) || Date.now() } : null;
    if ("tokens" in b) table.tokens = cleanTokens(b.tokens);
    if (typeof b.playersMove === "boolean") table.playersMove = b.playersMove;
    if (typeof b.shareAudio === "boolean") table.shareAudio = b.shareAudio;
    if ("audio" in b) table.audio = cleanAudio(b.audio);
    save();
    res.json({ ...table, fog });
  });

  // ---- everyone at the table
  app.get("/api/table", (req, res) => { res.setHeader("Cache-Control", "no-store"); res.json(view(req)); });

  app.get("/api/table/fog", (_req, res) => {
    // The fog layer is always a PNG drawn by the map; nothing else is sent out.
    const m = fog?.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return res.status(204).end();
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Content-Type", "image/png");
    res.send(Buffer.from(m[1], "base64"));
  });

  app.get("/api/table/stream", (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.write(`retry: 2000\ndata: ${table.updatedAt}\n\n`);
    streams.add(res);
    req.on("close", () => streams.delete(res));
  });
  setInterval(() => { for (const s of Array.from(streams)) s.write(": keep-alive\n\n"); }, 25000).unref();

  // Which character this device plays. Remembered with the device's sign-in.
  app.post("/api/table/claim", (req, res) => {
    const id = req.body?.memberId == null ? null : Number(req.body.memberId);
    if (id != null && !party().some((m) => m.id === id)) return res.status(404).json({ message: "That character is not in the party." });
    setClaim(req, id);
    res.json({ you: id });
  });

  // Move a token. The DM may move any; a player only their own, while the DM allows it.
  app.post("/api/table/tokens/:id", (req, res) => {
    const t = table.tokens.find((x) => x.id === req.params.id);
    const x = Number(req.body?.x), y = Number(req.body?.y);
    if (!t) return res.status(404).json({ message: "No such token." });
    if (!Number.isFinite(x) || !Number.isFinite(y)) return res.status(400).json({ message: "x and y are required." });
    if (roleOf(req) === "player") {
      if (!table.playersMove) return res.status(403).json({ message: "The DM has locked the tokens." });
      if (t.kind !== "pc" || t.memberId !== claimOf(req)) return res.status(403).json({ message: "You can only move your own token." });
    }
    t.x = num(x, 0, 30000); t.y = num(y, 0, 30000);
    save();
    res.json(t);
  });

  // "Look here": a ripple on everyone's map for a few seconds. Not stored.
  app.post("/api/table/ping", (req, res) => {
    const x = Number(req.body?.x), y = Number(req.body?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return res.status(400).json({ message: "x and y are required." });
    let by = str(req.body?.by, 40) || "DM";
    if (roleOf(req) === "player") by = party().find((m) => m.id === claimOf(req))?.name ?? "A player";
    const mine = ping = { x, y, at: Date.now(), by };
    tableChanged();
    setTimeout(() => { if (ping === mine) { ping = null; tableChanged(); } }, 5000).unref();
    res.json({ ok: true });
  });

  // ---- actions on the map
  // A player may open and use only their own character; the DM any token.
  const tokenFor = (req: Request, res: Response) => {
    const t = table.tokens.find((x) => x.id === req.params.id);
    if (!t) { res.status(404).json({ message: "No such token." }); return null; }
    if (roleOf(req) === "player" && (t.kind !== "pc" || t.memberId !== claimOf(req))) { res.status(403).json({ message: "You can only use your own character." }); return null; }
    return t;
  };
  app.get("/api/table/tokens/:id/sheet", async (req, res) => {
    const t = tokenFor(req, res);
    if (t) res.json(await sheetOf(t, refreshCharacter));
  });

  // Play an action: an animation from the token to a target, on everyone's map. Not stored.
  app.post("/api/table/tokens/:id/fx", async (req, res) => {
    const t = tokenFor(req, res);
    if (!t) return;
    const sheet = await sheetOf(t);
    const a = sheet.actions.find((x) => x.id === String(req.body?.actionId));
    if (!a) return res.status(404).json({ message: "That action is not on this sheet." });
    const player = roleOf(req) === "player";
    const target = table.tokens.find((x) => x.id === String(req.body?.targetId ?? "") && !(player && x.hidden));
    const x = Number(req.body?.x), y = Number(req.body?.y);
    const from = { x: t.x, y: t.y };
    const to = a.self ? from : target ? { x: target.x, y: target.y } : Number.isFinite(x) && Number.isFinite(y) ? { x: num(x, 0, 30000), y: num(y, 0, 30000) } : null;
    if (!to) return res.status(400).json({ message: "Pick a target." });
    const far = Math.hypot(to.x - from.x, to.y - from.y) > table.grid.size * 1.6;
    const fx: MapFx & { secret?: boolean } = {
      id: Math.random().toString(36).slice(2, 10), at: Date.now(), kind: a.fx === "slash" && a.thrown && far ? "shot" : a.fx, color: a.color,
      from, to, ...(a.radius ? { radius: a.radius } : {}), label: `${sheet.name}: ${a.name}`, ...(t.hidden ? { secret: true } : {}),
    };
    effects = [...effects.filter((f) => Date.now() - f.at < FX_LIFE).slice(-11), fx];
    tableChanged();
    const { secret, ...shown } = fx;
    res.json(shown);
  });
}
