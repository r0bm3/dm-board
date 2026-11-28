import type { Express, Request, Response } from "express";
import express from "express";
import type { Server } from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { z } from "zod";
import { storage } from "./storage";
import { insertCustomEventSchema } from "@shared/schema";
import type { DdbStatus, PlayerViewState, CharacterSummary } from "@shared/schema";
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

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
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
    const filename = crypto.randomUUID();
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), body);
    const a = storage.createAsset({
      kind, mime, filename,
      name: String(req.query.name || "Untitled").slice(0, 120),
      category: String(req.query.category || "Custom").slice(0, 60),
      loop: req.query.loop === "1" ? 1 : 0,
    });
    res.json(a);
  });

  app.patch("/api/assets/:id", (req, res) => {
    const p = z.object({ name: z.string().max(120).optional(), category: z.string().max(60).optional(), loop: z.number().int().min(0).max(1).optional() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ message: "Invalid" });
    const a = storage.updateAsset(Number(req.params.id), p.data);
    a ? res.json(a) : res.status(404).json({ message: "Not found" });
  });

  app.delete("/api/assets/:id", (req, res) => {
    const a = storage.getAsset(Number(req.params.id));
    if (a) { try { fs.unlinkSync(path.join(UPLOAD_DIR, a.filename)); } catch {} storage.deleteAsset(a.id); }
    res.json({ ok: true });
  });

  app.get("/api/assets/:id/file", (req, res) => {
    const a = storage.getAsset(Number(req.params.id));
    if (!a) return res.status(404).end();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.type(a.mime);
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

  // ---------- Compendium search (monsters / items / spells) ----------
  app.get("/api/compendium/search", async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const type = String(req.query.type ?? "all");
    if (q.length < 2) return res.json({ monsters: [], items: [], spells: [], access: "none" });
    let token: string | undefined;
    try { token = await ddbToken(); } catch {}
    const campaignId = storage.getSetting<DdbLink>("ddb_link")?.campaignId ?? null;
    const errors: string[] = [];
    const run = async <T,>(on: boolean, fn: () => Promise<T[]>, label: string) => {
      if (!on) return [] as T[];
      try { return await fn(); } catch (e: any) { errors.push(`${label}: ${e.message}`); return [] as T[]; }
    };
    const [monsters, items, spells] = await Promise.all([
      run(type === "all" || type === "monster", () => comp.searchMonsters(q, token), "Monsters"),
      run(type === "all" || type === "item", () => comp.searchItems(q, token, campaignId), "Items"),
      run(type === "all" || type === "spell", () => comp.searchSpells(q, token, campaignId), "Spells"),
    ]);
    res.json({ monsters, items, spells, errors, access: token ? "account" : "free" });
  });

  // ---------- Player view (shared screen) ----------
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
