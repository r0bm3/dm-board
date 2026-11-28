import { assets, customEvents, partyMembers, settings } from "@shared/schema";
import type { Asset, InsertAsset, CustomEvent, InsertCustomEvent, PartyMember, InsertPartyMember } from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");
sqlite.exec(`
CREATE TABLE IF NOT EXISTS assets (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Custom', loop INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS custom_events (id INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, text TEXT NOT NULL, weight REAL NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS party_members (id INTEGER PRIMARY KEY AUTOINCREMENT, ddb_id INTEGER, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

export const db = drizzle(sqlite);

export interface IStorage {
  listAssets(kind?: string): Asset[];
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
  listAssets(kind?: string) {
    const rows = db.select().from(assets).all();
    return kind ? rows.filter((r) => r.kind === kind) : rows;
  }
  getAsset(id: number) { return db.select().from(assets).where(eq(assets.id, id)).get(); }
  createAsset(a: InsertAsset) { return db.insert(assets).values(a).returning().get(); }
  updateAsset(id: number, a: Partial<InsertAsset>) {
    return db.update(assets).set(a).where(eq(assets.id, id)).returning().get();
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
