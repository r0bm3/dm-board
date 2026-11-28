import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Uploaded maps & audio
export const assets = sqliteTable("assets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(), // 'map' | 'audio'
  name: text("name").notNull(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  category: text("category").notNull().default("Custom"),
  loop: integer("loop").notNull().default(0),
});
export const insertAssetSchema = createInsertSchema(assets).omit({ id: true });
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
}
