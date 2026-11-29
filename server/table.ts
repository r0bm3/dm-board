// The shared table: the map the players see, its fog, the tokens on it and the sounds
// the DM shares. The DM writes it through /api/player; player pages read /api/table,
// which leaves the fog image out (fetched once per change from /api/table/fog) and
// adds the party. A server-sent event stream tells every page when something changed.
import type { Express, Request, Response } from "express";
import type { CharacterSummary, MapToken, PlayerViewState, SharedSound, TableState } from "@shared/schema";
import { storage } from "./storage";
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
    return { ...d, id: m.id, name: d.name ?? m.name };
  });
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
    party: members, role, you: claimOf(req),
  };
}

export function registerTable(app: Express) {
  load();

  // ---- the DM's side (players are kept out of /api/player by the access rules)
  app.get("/api/player", (_req, res) => res.json({ ...table, fog }));
  app.get("/api/player/version", (_req, res) => res.json({ updatedAt: table.updatedAt }));
  app.put("/api/player", (req, res) => {
    const b = req.body ?? {};
    if ("fog" in b) {
      const next = typeof b.fog === "string" && b.fog.startsWith("data:image/") ? b.fog : null;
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
    const m = fog?.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
    if (!m) return res.status(204).end();
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.type(m[1]).send(Buffer.from(m[2], "base64"));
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
}
