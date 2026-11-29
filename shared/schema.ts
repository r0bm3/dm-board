import { sqliteTable, text, integer, real, blob } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Uploaded maps & audio
export const assets = sqliteTable("assets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(), // 'map' | 'audio'
  name: text("name").notNull(),
  filename: text("filename"), // audio files live on disk
  data: blob("data", { mode: "buffer" }), // raw (WebP-compressed) image bytes for maps
  mime: text("mime").notNull(),
  category: text("category").notNull().default("Custom"),
  loop: integer("loop").notNull().default(0),
});
export const insertAssetSchema = createInsertSchema(assets).omit({ id: true });
export type AssetMeta = Omit<Asset, "data">;
export type InsertAsset = z.infer<typeof insertAssetSchema>;
export type Asset = typeof assets.$inferSelect;

// Custom random events added by the DM
export const customEvents = sqliteTable("custom_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tableName: text("table_name").notNull(),
  text: text("text").notNull(),
  weight: real("weight").notNull().default(1),
});
export const insertCustomEventSchema = createInsertSchema(customEvents).omit({ id: true });
export type InsertCustomEvent = z.infer<typeof insertCustomEventSchema>;
export type CustomEvent = typeof customEvents.$inferSelect;

// Party members (from D&D Beyond or manual)
export const partyMembers = sqliteTable("party_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ddbId: integer("ddb_id"),
  name: text("name").notNull(),
  data: text("data").notNull().default("{}"), // JSON CharacterSummary
});
export const insertPartyMemberSchema = createInsertSchema(partyMembers).omit({ id: true });
export type InsertPartyMember = z.infer<typeof insertPartyMemberSchema>;
export type PartyMember = typeof partyMembers.$inferSelect;

// Key/value settings (player view state, ddb link, etc.)
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
export type Setting = typeof settings.$inferSelect;

export interface CharacterSummary {
  ddbId?: number;
  name: string;
  player?: string;
  race?: string;
  classes?: string;
  level?: number;
  hpMax?: number;
  hpCurrent?: number;
  hpTemp?: number;
  ac?: number;
  passivePerception?: number;
  initiativeBonus?: number;
  speed?: number;
  avatarUrl?: string | null;
  conditions?: string[];
  stats?: Record<string, number>;
  url?: string;
  fetchedAt?: string;
  campaign?: { id: number; name: string } | null;
}

export interface DdbStatus {
  linked: boolean;
  username?: string | null;
  campaignId?: number | null;
  campaignName?: string | null;
  linkedAt?: string | null;
  lastError?: string | null;
}

export interface DdbCampaign {
  id: number;
  name: string;
  dmUsername?: string;
  playerCount?: number;
}

export interface PlayerViewState {
  mapId: number | null;
  fog: string | null; // PNG data URL of fog mask (white = hidden)
  fogEnabled: boolean;
  grid: { show: boolean; size: number; color: string };
  banner: { text: string; at: number } | null;
  updatedAt: number;
  tokens: MapToken[];
  playersMove: boolean; // players may drag their own token
  shareAudio: boolean; // players hear what the soundboard plays
  audio: SharedSound[];
}

/** A token on the shared map. x / y are the centre, in map image pixels. */
export interface MapToken { id: string; kind: "pc" | "npc"; memberId?: number; name: string; x: number; y: number; color?: string; hidden?: boolean }
export interface SharedSound { key: string; loop: boolean; vol: number; startedAt: number }
export interface TableCharacter extends CharacterSummary { id: number }
/** What a player page gets: the table without the fog image (fetched separately) plus the party. */
export interface TableState extends Omit<PlayerViewState, "fog"> {
  fogVersion: number;
  ping: { x: number; y: number; at: number; by: string } | null;
  party: TableCharacter[];
  role: "dm" | "player";
  you: number | null; // party member this device plays
}

export interface CompendiumHit {
  kind: "monster" | "item" | "spell";
  id: number;
  name: string;
  subtitle: string;
  source: string;
  owned: boolean;
  url?: string;
  avatarUrl?: string | null;
  snippet: string;
  detail: Record<string, any>;
}
export interface CompendiumSyncStatus {
  state: "idle" | "syncing" | "done" | "error";
  access?: "account" | "free";
  phase?: string;
  progress?: number; // 0..1
  counts?: { monster: number; item: number; spell: number };
  startedAt?: string;
  finishedAt?: string;
  error?: string | null;
}
