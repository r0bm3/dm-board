import type { Express, Request, Response } from "express";
import express from "express";
import type { Server } from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { z } from "zod";
import { storage, compendiumLite, compendiumDb, imageCache, storageStats, vacuum, sqlite } from "./storage";
import { insertCustomEventSchema } from "@shared/schema";
import type { DdbStatus, PlayerViewState, CharacterSummary, CompendiumSyncStatus } from "@shared/schema";
import * as ddb from "./ddb";
import * as comp from "./compendium";

const UPLOAD_DIR = path.resolve("uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

interface DdbLink { cookie: string; username: string | null; campaignId: number | null; campaignName: string | null; linkedAt: string; lastError?: string | null }

const defaultPlayer: PlayerViewState = {
  mapId: null, fog: null, fogEnabled: false,
  grid: { show: false, size: 50, color: "rgba(255,255,255,0.25)" },
  banner: null, updatedAt: Date.now(),
};

function ddbStatus(): DdbStatus {
  const l = storage.getSetting<DdbLink>("ddb_link");
  if (!l) return { linked: false };
  return { linked: true, username: l.username, campaignId: l.campaignId, campaignName: l.campaignName, linkedAt: l.linkedAt, lastError: l.lastError ?? null };
}

async function ddbToken(): Promise<string | undefined> {
  const l = storage.getSetting<DdbLink>("ddb_link");
  if (!l) return undefined;
  try {
    const t = await ddb.getCobaltToken(l.cookie);
    if (l.lastError) storage.setSetting("ddb_link", { ...l, lastError: null });
    return t;
  } catch (e: any) {
    storage.setSetting("ddb_link", { ...l, lastError: e.message });
    throw e;
  }
}

async function importCharacter(id: number, token?: string) {
  const raw = await ddb.fetchCharacter(id, token);
  const s = ddb.summarize(raw);
  return storage.upsertPartyByDdbId({ ddbId: id, name: s.name, data: JSON.stringify(s) });
}

const fail = (res: Response, e: any, code = 400) => res.status(e?.status === 404 ? 404 : code).json({ message: e?.message ?? String(e) });

const PACKAGED = process.env.DMBOARD_PACKAGED === "1";
const APP_VERSION = process.env.DMBOARD_VERSION || "dev";

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  // ---------- Desktop bundle ----------
  if (PACKAGED) {
    // By default the bundle only listens on loopback. Then refuse requests that arrive
    // under another hostname (DNS rebinding) and state-changing requests sent by other
    // websites. Skipped when the DM deliberately opens the board to the local network.
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
    const loopbackOnly = ["127.0.0.1", "localhost", "::1"].includes(process.env.HOST || "");
    if (loopbackOnly) app.use((req, res, next) => {
      if (!local.test(req.headers.host ?? "")) return res.status(403).json({ message: "Forbidden host" });
      const origin = req.headers.origin;
      if (origin && req.method !== "GET" && req.method !== "HEAD") {
        let ok = false;
        try { ok = local.test(new URL(origin).host); } catch {}
        if (!ok) return res.status(403).json({ message: "Forbidden origin" });
      }
      next();
    });
    app.post("/api/quit", (_req, res) => {
      res.json({ ok: true });
      setTimeout(() => { try { sqlite.close(); } catch {} process.exit(0); }, 250);
    });
  }
  app.get("/api/health", (_req, res) => res.json({ app: "dm-board", packaged: PACKAGED, version: APP_VERSION, dataDir: PACKAGED ? process.cwd() : null }));

  // ---------- Assets (maps + audio) ----------
  app.get("/api/assets", (req, res) => res.json(storage.listAssets(req.query.kind as string | undefined)));

  app.post("/api/assets", express.raw({ type: () => true, limit: "300mb" }), (req: Request, res) => {
    const kind = String(req.query.kind ?? "");
    if (!["map", "audio"].includes(kind)) return res.status(400).json({ message: "kind must be map or audio" });
    const body = req.body as Buffer;
    if (!body || !body.length) return res.status(400).json({ message: "Empty file" });
    const mime = String(req.headers["content-type"] ?? "application/octet-stream");
    if (kind === "map" && !mime.startsWith("image/")) return res.status(400).json({ message: "Maps must be image files" });
    if (kind === "audio" && !mime.startsWith("audio/") && !mime.startsWith("video/")) return res.status(400).json({ message: "Audio must be an audio file" });
    // Maps are stored in SQLite as raw BLOBs (the browser converts them to WebP first); audio streams from disk.
    let filename: string | null = null, data: Buffer | null = null;
    if (kind === "map") data = body;
    else { filename = crypto.randomUUID(); fs.writeFileSync(path.join(UPLOAD_DIR, filename), body); }
    const created = storage.createAsset({
      kind, mime, filename, data,
      name: String(req.query.name || "Untitled").slice(0, 120),
      category: String(req.query.category || "Custom").slice(0, 60),
      loop: req.query.loop === "1" ? 1 : 0,
    });
    const { data: _omit, ...meta } = created;
    res.json(meta);
  });

  app.patch("/api/assets/:id", (req, res) => {
    const p = z.object({ name: z.string().max(120).optional(), category: z.string().max(60).optional(), loop: z.number().int().min(0).max(1).optional() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ message: "Invalid" });
    const a = storage.updateAsset(Number(req.params.id), p.data);
    a ? res.json(a) : res.status(404).json({ message: "Not found" });
  });

  app.delete("/api/assets/:id", (req, res) => {
    const a = storage.getAsset(Number(req.params.id));
    if (a) { if (a.filename) { try { fs.unlinkSync(path.join(UPLOAD_DIR, a.filename)); } catch {} } storage.deleteAsset(a.id); }
    res.json({ ok: true });
  });

  app.get("/api/assets/:id/file", (req, res) => {
    const a = storage.getAsset(Number(req.params.id));
    if (!a) return res.status(404).end();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.type(a.mime);
    if (a.data) return res.send(a.data);
    if (!a.filename) return res.status(404).end();
    res.sendFile(path.join(UPLOAD_DIR, a.filename), { acceptRanges: true });
  });

  // ---------- Custom events ----------
  app.get("/api/events", (_req, res) => res.json(storage.listEvents()));
  app.post("/api/events", (req, res) => {
    const p = insertCustomEventSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ message: "Invalid event" });
    res.json(storage.createEvent(p.data));
  });
  app.delete("/api/events/:id", (req, res) => { storage.deleteEvent(Number(req.params.id)); res.json({ ok: true }); });

  // ---------- Party ----------
  app.get("/api/party", (_req, res) => res.json(storage.listParty()));
  app.post("/api/party", (req, res) => {
    const p = z.object({ name: z.string().min(1).max(80), data: z.record(z.string(), z.any()).optional() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ message: "Name required" });
    const data: CharacterSummary = { name: p.data.name, ...(p.data.data ?? {}) } as CharacterSummary;
    res.json(storage.createParty({ name: p.data.name, ddbId: null, data: JSON.stringify(data) }));
  });
  app.patch("/api/party/:id", (req, res) => {
    const p = z.object({ data: z.record(z.string(), z.any()) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ message: "Invalid" });
    const cur = storage.listParty().find((m) => m.id === Number(req.params.id));
    if (!cur) return res.status(404).json({ message: "Not found" });
    const merged = { ...JSON.parse(cur.data), ...p.data.data };
    res.json(storage.updateParty(cur.id, { data: JSON.stringify(merged), name: merged.name ?? cur.name }));
  });
  app.delete("/api/party/:id", (req, res) => { storage.deleteParty(Number(req.params.id)); res.json({ ok: true }); });

  app.post("/api/party/import", async (req, res) => {
    const id = ddb.parseCharacterId(String(req.body?.input ?? ""));
    if (!id) return res.status(400).json({ message: "Paste a D&D Beyond character link like dndbeyond.com/characters/12345678" });
    let token: string | undefined;
    try { token = await ddbToken(); } catch {}
    try { res.json(await importCharacter(id, token)); }
    catch (e: any) {
      if (e.status === 403) return res.status(403).json({ message: "That character is private. Set its sharing to Public in D&D Beyond, or link your account and pick its campaign." });
      fail(res, e);
    }
  });

  app.post("/api/party/refresh", async (_req, res) => {
    let token: string | undefined;
    try { token = await ddbToken(); } catch {}
    const results: { name: string; ok: boolean; error?: string }[] = [];
    for (const m of storage.listParty()) {
      if (!m.ddbId) continue;
      try { await importCharacter(m.ddbId, token); results.push({ name: m.name, ok: true }); }
      catch (e: any) { results.push({ name: m.name, ok: false, error: e.message }); }
    }
    res.json({ results, party: storage.listParty() });
  });

  // ---------- D&D Beyond account ----------
  app.get("/api/ddb/status", (_req, res) => res.json(ddbStatus()));

  app.post("/api/ddb/link", async (req, res) => {
    const raw = String(req.body?.cookie ?? "");
    const cookie = ddb.normalizeCookie(raw);
    if (cookie.length < 20) return res.status(400).json({ message: "That doesn't look like a CobaltSession value." });
    try {
      const token = await ddb.getCobaltToken(cookie);
      const prev = storage.getSetting<DdbLink>("ddb_link");
      storage.setSetting("ddb_link", {
        cookie, username: ddb.usernameFromToken(token),
        campaignId: prev?.campaignId ?? null, campaignName: prev?.campaignName ?? null,
        linkedAt: new Date().toISOString(), lastError: null,
      } satisfies DdbLink);
      res.json(ddbStatus());
    } catch (e: any) { fail(res, e, 401); }
  });

  app.delete("/api/ddb/link", (_req, res) => { storage.deleteSetting("ddb_link"); comp.clearCompendiumCache(); res.json(ddbStatus()); });

  app.get("/api/ddb/campaigns", async (_req, res) => {
    try {
      const token = await ddbToken();
      if (!token) return res.status(401).json({ message: "Link your D&D Beyond account first." });
      res.json(await ddb.listCampaigns(token));
    } catch (e: any) { fail(res, e, 502); }
  });

  async function syncCampaign(campaignId: number) {
    const token = await ddbToken();
    if (!token) throw Object.assign(new Error("Link your D&D Beyond account first."), { status: 401 });
    const chars = await ddb.campaignCharacterIds(token, campaignId);
    const results: { name: string; ok: boolean; error?: string }[] = [];
    for (const c of chars) {
      try { await importCharacter(c.id, token); results.push({ name: c.name, ok: true }); }
      catch (e: any) { results.push({ name: c.name ?? String(c.id), ok: false, error: e.message }); }
    }
    return results;
  }

  app.post("/api/ddb/campaign", async (req, res) => {
    const p = z.object({ id: z.number().int(), name: z.string() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ message: "Invalid campaign" });
    const l = storage.getSetting<DdbLink>("ddb_link");
    if (!l) return res.status(401).json({ message: "Link your D&D Beyond account first." });
    storage.setSetting("ddb_link", { ...l, campaignId: p.data.id, campaignName: p.data.name });
    comp.clearCompendiumCache();
    try { res.json({ status: ddbStatus(), results: await syncCampaign(p.data.id), party: storage.listParty() }); }
    catch (e: any) { fail(res, e, 502); }
  });

  app.post("/api/ddb/sync", async (_req, res) => {
    const l = storage.getSetting<DdbLink>("ddb_link");
    if (!l?.campaignId) return res.status(400).json({ message: "Pick a campaign first." });
    try { res.json({ status: ddbStatus(), results: await syncCampaign(l.campaignId), party: storage.listParty() }); }
    catch (e: any) { fail(res, e, 502); }
  });

  // ---------- Compendium: synced into SQLite (FTS5) for instant search ----------
  let sync: CompendiumSyncStatus = storage.getSetting<CompendiumSyncStatus>("compendium_sync") ?? { state: "idle" };
  if (sync.state === "syncing") sync = { ...sync, state: "error", error: "Sync was interrupted. Run it again." };
  const setSync = (p: Partial<CompendiumSyncStatus>) => { sync = { ...sync, ...p }; if (p.state && p.state !== "syncing") storage.setSetting("compendium_sync", sync); };

  async function runSync() {
    if (sync.state === "syncing") return;
    let token: string | undefined;
    try { token = await ddbToken(); } catch {}
    const campaignId = storage.getSetting<DdbLink>("ddb_link")?.campaignId ?? null;
    setSync({ state: "syncing", access: token ? "account" : "free", phase: "Spells", progress: 0, startedAt: new Date().toISOString(), error: null });
    try {
      comp.clearCompendiumCache();
      const spells = await comp.fetchAllSpells(token, campaignId);
      compendiumDb.replaceKind("spell", spells);
      setSync({ phase: "Items", progress: 0.1 });
      const items = await comp.fetchAllItems(token, campaignId);
      compendiumDb.replaceKind("item", items);
      setSync({ phase: "Monsters", progress: 0.2 });
      const monsters = await comp.fetchAllMonsters(token, (d, t) => setSync({ progress: 0.2 + 0.75 * (t ? d / t : 0) }));
      setSync({ phase: "Indexing", progress: 0.96 });
      compendiumDb.replaceKind("monster", monsters);
      comp.clearCompendiumCache();
      setSync({ state: "done", phase: undefined, progress: 1, counts: compendiumDb.counts(), finishedAt: new Date().toISOString() });
    } catch (e: any) {
      setSync({ state: "error", error: e.message, counts: compendiumDb.counts() });
    }
  }

  app.get("/api/compendium/status", (_req, res) => res.json({ ...sync, counts: compendiumDb.counts() }));
  app.post("/api/compendium/sync", (_req, res) => { runSync(); res.json({ ...sync, counts: compendiumDb.counts() }); });

  app.get("/api/compendium/suggest", (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const t = Date.now();
    res.json({ results: q.length >= 2 ? compendiumLite.suggest(q, 12) : [], ms: Date.now() - t, synced: compendiumDb.counts() });
  });
  app.get("/api/compendium/entry/:kind/:id", (req, res) => {
    const e = compendiumLite.get(req.params.kind, Number(req.params.id));
    e ? res.json(e) : res.status(404).json({ message: "Not found" });
  });

  app.get("/api/compendium/search", async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const type = String(req.query.type ?? "all");
    const fullText = req.query.full === "1";
    const started = Date.now();
    if (q.length < 2) return res.json({ monsters: [], items: [], spells: [], errors: [], mode: "none", ms: 0 });
    const counts = compendiumDb.counts();
    const want = (k: string) => type === "all" || type === k;
    const errors: string[] = [];
    const local = (k: "monster" | "item" | "spell") => (want(k) && counts[k] > 0 ? compendiumDb.search(q, [k], 25, fullText) : null);
    let monsters = local("monster"), items = local("item"), spells = local("spell");
    // Anything not synced yet falls back to a live D&D Beyond lookup.
    if ((want("monster") && !monsters) || (want("item") && !items) || (want("spell") && !spells)) {
      let token: string | undefined;
      try { token = await ddbToken(); } catch {}
      const campaignId = storage.getSetting<DdbLink>("ddb_link")?.campaignId ?? null;
      const live = async (fn: () => Promise<any[]>, label: string) => { try { return await fn(); } catch (e: any) { errors.push(`${label}: ${e.message}`); return []; } };
      [monsters, items, spells] = await Promise.all([
        monsters ?? (want("monster") ? live(() => comp.searchMonsters(q, token), "Monsters") : []),
        items ?? (want("item") ? live(() => comp.searchItems(q, token, campaignId), "Items") : []),
        spells ?? (want("spell") ? live(() => comp.searchSpells(q, token, campaignId), "Spells") : []),
      ]);
    }
    res.json({ monsters: monsters ?? [], items: items ?? [], spells: spells ?? [], errors, mode: counts.monster + counts.item + counts.spell ? "local" : "live", ms: Date.now() - started, access: sync.access ?? null });
  });

  // D&D Beyond artwork cached in SQLite as BLOBs (3 MB cap per image)
  app.get("/api/img", async (req, res) => {
    const url = String(req.query.url ?? "");
    let host = "";
    try { host = new URL(url).hostname; } catch {}
    if (!/(^|\.)dndbeyond\.com$|(^|\.)media-waterdeep\.cursecdn\.com$/.test(host)) return res.status(400).end();
    let hit = imageCache.get(url);
    if (!hit) {
      try {
        const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (DM Board)" } });
        if (!r.ok) return res.status(404).end();
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 3_000_000) return res.redirect(url);
        hit = { mime: r.headers.get("content-type") ?? "image/jpeg", data: buf };
        imageCache.put(url, hit.mime, hit.data);
      } catch { return res.status(502).end(); }
    }
    res.setHeader("Cache-Control", "public, max-age=604800");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.type(hit.mime).send(hit.data);
  });

  // ---------- Storage ----------
  app.get("/api/storage", (_req, res) => res.json(storageStats()));
  app.post("/api/storage/vacuum", (_req, res) => { vacuum(); res.json(storageStats()); });

  // ---------- Player view (shared screen) ----------
  // soundboard scenes (campaign → scene → music / ambience / trigger pads)
  app.get("/api/scenes", (_req, res) => res.json(storage.getSetting("scenes") ?? null));
  app.put("/api/scenes", (req, res) => {
    const b = req.body;
    if (!b || !Array.isArray(b.campaigns)) return res.status(400).json({ message: "Invalid scenes payload" });
    storage.setSetting("scenes", b);
    res.json(b);
  });
  app.delete("/api/scenes", (_req, res) => { storage.deleteSetting("scenes"); res.json(null); });
  app.get("/api/player", (_req, res) => res.json({ ...defaultPlayer, ...(storage.getSetting<PlayerViewState>("player") ?? {}) }));
  app.put("/api/player", (req, res) => {
    const cur = { ...defaultPlayer, ...(storage.getSetting<PlayerViewState>("player") ?? {}) };
    const next = { ...cur, ...(req.body ?? {}), updatedAt: Date.now() };
    storage.setSetting("player", next);
    res.json(next);
  });
  app.get("/api/player/version", (_req, res) => res.json({ updatedAt: storage.getSetting<PlayerViewState>("player")?.updatedAt ?? 0 }));

  return httpServer;
}
