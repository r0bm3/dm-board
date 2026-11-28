import { assets, customEvents, partyMembers, settings } from "@shared/schema";
import type { CompendiumHit, AssetMeta } from "@shared/schema";
import type { Asset, InsertAsset, CustomEvent, InsertCustomEvent, PartyMember, InsertPartyMember } from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import zlib from "node:zlib";
import fs from "node:fs";
import { eq } from "drizzle-orm";

// The desktop bundle ships one native addon per CPU architecture and points at the right one.
const nativeBinding = process.env.BETTER_SQLITE3_BINDING || undefined;
const sqlite = new Database("data.db", nativeBinding ? { nativeBinding } : {});
sqlite.pragma("journal_mode = WAL");
sqlite.exec(`
CREATE TABLE IF NOT EXISTS assets (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL, filename TEXT, data BLOB, mime TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Custom', loop INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS compendium (rid INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, ddb_id INTEGER NOT NULL, name TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '', owned INTEGER NOT NULL DEFAULT 1, url TEXT, avatar_url TEXT, snippet TEXT NOT NULL DEFAULT '', detail BLOB NOT NULL, UNIQUE(kind, ddb_id)); -- detail = raw-deflate compressed JSON
CREATE INDEX IF NOT EXISTS compendium_name ON compendium(name COLLATE NOCASE);
CREATE VIRTUAL TABLE IF NOT EXISTS compendium_fts USING fts5(name, subtitle, source, body, content='', contentless_delete=1, tokenize='porter unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS image_cache (url TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL, fetched_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS custom_events (id INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, text TEXT NOT NULL, weight REAL NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS party_members (id INTEGER PRIMARY KEY AUTOINCREMENT, ddb_id INTEGER, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

export const db = drizzle(sqlite);
export { sqlite };

const stripHtml = (h: string) => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ");

/** Turn user input into a safe FTS5 prefix query: "gob boss" -> "gob"* "boss"* */
function ftsQuery(q: string) {
  const toks = q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s'-]/g, " ").split(/\s+/).filter(Boolean).slice(0, 8);
  return toks.map((t) => `"${t.replace(/"/g, "")}"*`).join(" ");
}

export const compendiumDb = {
  replaceKind(kind: CompendiumHit["kind"], hits: CompendiumHit[]) {
    const tx = sqlite.transaction(() => {
      const ids = sqlite.prepare("SELECT rid FROM compendium WHERE kind = ?").all(kind) as { rid: number }[];
      const delFts = sqlite.prepare("DELETE FROM compendium_fts WHERE rowid = ?");
      ids.forEach((r) => delFts.run(r.rid));
      sqlite.prepare("DELETE FROM compendium WHERE kind = ?").run(kind);
      const ins = sqlite.prepare("INSERT OR REPLACE INTO compendium (kind, ddb_id, name, subtitle, source, owned, url, avatar_url, snippet, detail) VALUES (?,?,?,?,?,?,?,?,?,?)");
      const insFts = sqlite.prepare("INSERT INTO compendium_fts (rowid, name, subtitle, source, body) VALUES (?,?,?,?,?)");
      for (const h of hits) {
        const r = ins.run(kind, h.id, h.name, h.subtitle, h.source, h.owned ? 1 : 0, h.url ?? null, h.avatarUrl ?? null, h.snippet, zlib.deflateRawSync(JSON.stringify(h.detail), { level: 9 }));
        const body = Object.values(h.detail).filter((v) => typeof v === "string").map(stripHtml).join(" ").slice(0, 20000);
        insFts.run(r.lastInsertRowid, h.name, h.subtitle, h.source, body);
      }
    });
    tx();
  },
  counts() {
    const rows = sqlite.prepare("SELECT kind, COUNT(*) n FROM compendium GROUP BY kind").all() as { kind: string; n: number }[];
    const c = { monster: 0, item: 0, spell: 0 };
    rows.forEach((r) => ((c as any)[r.kind] = r.n));
    return c;
  },
  search(q: string, kinds: string[], limit = 25, fullText = false): CompendiumHit[] {
    const fq = ftsQuery(q);
    if (!fq) return [];
    const kindSql = kinds.map(() => "?").join(",");
    // name-only match ranks first; optional full-text (abilities, descriptions)
    const match = fullText ? fq : `name : (${fq})`;
    const rows = sqlite.prepare(
      `SELECT c.*, bm25(compendium_fts, 12.0, 3.0, 1.0, 0.5) AS score,
              CASE WHEN lower(c.name) = lower(?) THEN 0 WHEN lower(c.name) LIKE lower(?) THEN 1 ELSE 2 END AS exact
       FROM compendium_fts f JOIN compendium c ON c.rid = f.rowid
       WHERE compendium_fts MATCH ? AND c.kind IN (${kindSql})
       ORDER BY exact, c.owned DESC, score LIMIT ?`,
    ).all(q, `${q}%`, match, ...kinds, limit) as any[];
    let out = rows;
    if (!out.length) {
      const squashed = q.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (squashed.length >= 3) out = sqlite.prepare(
        `SELECT * FROM compendium WHERE kind IN (${kindSql}) AND replace(replace(replace(lower(name),' ',''),'-',''),'''','') LIKE ? ORDER BY owned DESC, length(name) LIMIT ?`,
      ).all(...kinds, `%${squashed}%`, limit) as any[];
    }
    return out.map((r) => ({ kind: r.kind, id: r.ddb_id, name: r.name, subtitle: r.subtitle, source: r.source, owned: !!r.owned, url: r.url ?? undefined, avatarUrl: r.avatar_url, snippet: r.snippet, detail: JSON.parse(zlib.inflateRawSync(r.detail).toString("utf8")) }));
  },
};

export function storageStats() {
  const file = (p: string) => { try { return fs.statSync(p).size; } catch { return 0; } };
  const tables = sqlite.prepare("SELECT name, SUM(pgsize) bytes FROM dbstat GROUP BY name ORDER BY bytes DESC").all() as { name: string; bytes: number }[];
  const group = (pred: (n: string) => boolean) => tables.filter((t) => pred(t.name)).reduce((a, t) => a + t.bytes, 0);
  const maps = sqlite.prepare("SELECT COUNT(*) n, COALESCE(SUM(LENGTH(data)),0) b64 FROM assets WHERE kind='map'").get() as { n: number; b64: number };
  const audioFiles = sqlite.prepare("SELECT filename FROM assets WHERE kind='audio' AND filename IS NOT NULL").all() as { filename: string }[];
  const audioBytes = audioFiles.reduce((a, f) => a + file(`uploads/${f.filename}`), 0);
  const imgs = sqlite.prepare("SELECT COUNT(*) n, COALESCE(SUM(LENGTH(data)),0) b FROM image_cache").get() as { n: number; b: number };
  const comp = sqlite.prepare("SELECT COUNT(*) n, COALESCE(SUM(LENGTH(detail)),0) z FROM compendium").get() as { n: number; z: number };
  return {
    databaseBytes: file("data.db") + file("data.db-wal"),
    audioBytes, audioCount: audioFiles.length,
    maps: { count: maps.n, bytes: maps.b64 },
    imageCache: { count: imgs.n, bytes: imgs.b },
    compendium: { count: comp.n, compressedDetailBytes: comp.z, tableBytes: group((n) => n.startsWith("compendium") && !n.includes("fts")), indexBytes: group((n) => n.includes("fts")) },
    tables,
  };
}

export function vacuum() { sqlite.pragma("wal_checkpoint(TRUNCATE)"); sqlite.exec("VACUUM"); }

export const compendiumLite = {
  /** Autocomplete: names only, no detail decompression. */
  suggest(q: string, limit = 12) {
    const toks = q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s'-]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6);
    if (!toks.length) return [];
    const fq = toks.map((t) => `"${t}"*`).join(" ");
    let rows = sqlite.prepare(
      `SELECT c.kind, c.ddb_id id, c.name, c.subtitle, c.source, c.owned, c.avatar_url avatarUrl,
              CASE WHEN lower(c.name) = lower(?) THEN 0 WHEN lower(c.name) LIKE lower(?) THEN 1 ELSE 2 END exact
       FROM compendium_fts f JOIN compendium c ON c.rid = f.rowid
       WHERE compendium_fts MATCH ? ORDER BY exact, c.owned DESC, length(c.name), bm25(compendium_fts) LIMIT ?`,
    ).all(q, `${q}%`, `name : (${fq})`, limit) as any[];
    if (!rows.length) {
      const sq = q.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (sq.length >= 3) rows = sqlite.prepare(
        `SELECT kind, ddb_id id, name, subtitle, source, owned, avatar_url avatarUrl FROM compendium
         WHERE replace(replace(replace(lower(name),' ',''),'-',''),'''','') LIKE ? ORDER BY owned DESC, length(name) LIMIT ?`,
      ).all(`%${sq}%`, limit) as any[];
    }
    return rows.map((r) => ({ kind: r.kind, id: r.id, name: r.name, subtitle: r.subtitle, source: r.source, owned: !!r.owned, avatarUrl: r.avatarUrl }));
  },
  get(kind: string, id: number): CompendiumHit | undefined {
    const r = sqlite.prepare("SELECT * FROM compendium WHERE kind = ? AND ddb_id = ?").get(kind, id) as any;
    if (!r) return undefined;
    return { kind: r.kind, id: r.ddb_id, name: r.name, subtitle: r.subtitle, source: r.source, owned: !!r.owned, url: r.url ?? undefined, avatarUrl: r.avatar_url, snippet: r.snippet, detail: JSON.parse(zlib.inflateRawSync(r.detail).toString("utf8")) };
  },
};

export const imageCache = {
  get(url: string) { return sqlite.prepare("SELECT mime, data FROM image_cache WHERE url = ?").get(url) as { mime: string; data: Buffer } | undefined; },
  put(url: string, mime: string, data: Buffer) { sqlite.prepare("INSERT OR REPLACE INTO image_cache (url, mime, data, fetched_at) VALUES (?,?,?,?)").run(url, mime, data, Date.now()); },
};

export interface IStorage {
  listAssets(kind?: string): AssetMeta[];
  getAsset(id: number): Asset | undefined;
  createAsset(a: InsertAsset): Asset;
  updateAsset(id: number, a: Partial<InsertAsset>): Asset | undefined;
  deleteAsset(id: number): void;
  listEvents(): CustomEvent[];
  createEvent(e: InsertCustomEvent): CustomEvent;
  deleteEvent(id: number): void;
  listParty(): PartyMember[];
  upsertPartyByDdbId(m: InsertPartyMember): PartyMember;
  createParty(m: InsertPartyMember): PartyMember;
  updateParty(id: number, m: Partial<InsertPartyMember>): PartyMember | undefined;
  deleteParty(id: number): void;
  getSetting<T>(key: string): T | undefined;
  setSetting(key: string, value: unknown): void;
  deleteSetting(key: string): void;
}

export class DatabaseStorage implements IStorage {
  listAssets(kind?: string): AssetMeta[] {
    const rows = db.select({ id: assets.id, kind: assets.kind, name: assets.name, filename: assets.filename, mime: assets.mime, category: assets.category, loop: assets.loop }).from(assets).all();
    return kind ? rows.filter((r) => r.kind === kind) : rows;
  }
  getAsset(id: number) { return db.select().from(assets).where(eq(assets.id, id)).get(); }
  createAsset(a: InsertAsset) { return db.insert(assets).values(a).returning().get(); }
  updateAsset(id: number, a: Partial<InsertAsset>) {
    db.update(assets).set(a).where(eq(assets.id, id)).run();
    return this.listAssets().find((x) => x.id === id) as Asset | undefined;
  }
  deleteAsset(id: number) { db.delete(assets).where(eq(assets.id, id)).run(); }
  listEvents() { return db.select().from(customEvents).all(); }
  createEvent(e: InsertCustomEvent) { return db.insert(customEvents).values(e).returning().get(); }
  deleteEvent(id: number) { db.delete(customEvents).where(eq(customEvents.id, id)).run(); }
  listParty() { return db.select().from(partyMembers).all(); }
  upsertPartyByDdbId(m: InsertPartyMember) {
    if (m.ddbId != null) {
      const ex = db.select().from(partyMembers).where(eq(partyMembers.ddbId, m.ddbId)).get();
      if (ex) return db.update(partyMembers).set(m).where(eq(partyMembers.id, ex.id)).returning().get();
    }
    return db.insert(partyMembers).values(m).returning().get();
  }
  createParty(m: InsertPartyMember) { return db.insert(partyMembers).values(m).returning().get(); }
  updateParty(id: number, m: Partial<InsertPartyMember>) {
    return db.update(partyMembers).set(m).where(eq(partyMembers.id, id)).returning().get();
  }
  deleteParty(id: number) { db.delete(partyMembers).where(eq(partyMembers.id, id)).run(); }
  getSetting<T>(key: string): T | undefined {
    const r = db.select().from(settings).where(eq(settings.key, key)).get();
    if (!r) return undefined;
    try { return JSON.parse(r.value) as T; } catch { return undefined; }
  }
  setSetting(key: string, value: unknown) {
    const v = JSON.stringify(value);
    db.insert(settings).values({ key, value: v }).onConflictDoUpdate({ target: settings.key, set: { value: v } }).run();
  }
  deleteSetting(key: string) { db.delete(settings).where(eq(settings.key, key)).run(); }
}

export const storage = new DatabaseStorage();
