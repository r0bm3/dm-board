// D&D Beyond integration. There is no official public API, so this uses the
// same endpoints the D&D Beyond web app (and tools like DDB-Importer) use.
// Account linking = the user's CobaltSession cookie, exchanged for a
// short-lived bearer token. The cookie is stored server-side only.
import type { CharacterSummary, DdbCampaign } from "@shared/schema";
import { characterActions } from "./sheet";

const UA = "Mozilla/5.0 (DM Board)";
let tokenCache: { cookie: string; token: string; exp: number } | null = null;

export function normalizeCookie(raw: string): string {
  let v = raw.trim();
  const m = v.match(/CobaltSession=([^;\s]+)/);
  if (m) v = m[1];
  return v.replace(/^"|"$/g, "");
}

export async function getCobaltToken(cookie: string): Promise<string> {
  if (tokenCache && tokenCache.cookie === cookie && tokenCache.exp > Date.now() + 30_000) return tokenCache.token;
  const r = await fetch("https://auth-service.dndbeyond.com/v1/cobalt-token", {
    method: "POST",
    headers: { Cookie: `CobaltSession=${cookie}`, "User-Agent": UA, Accept: "application/json" },
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j?.token) throw new Error("D&D Beyond rejected the session. The cookie may be expired or copied incorrectly.");
  tokenCache = { cookie, token: j.token, exp: Date.now() + (j.ttl ?? 300) * 1000 };
  return j.token;
}

export function usernameFromToken(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    for (const [k, v] of Object.entries(payload)) {
      if (/name$/i.test(k) && typeof v === "string" && !/nameidentifier/i.test(k)) return v;
    }
    return payload.username ?? payload.name ?? null;
  } catch {
    return null;
  }
}

/** D&D Beyond ids are plain numbers; anything else never reaches a web address. */
function ddbId(v: unknown): number {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error("That is not a D&D Beyond id.");
  return n;
}

async function ddbGet(url: string, token?: string) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const j: any = await r.json().catch(() => null);
  if (!r.ok) {
    const msg = j?.message || j?.data?.serverMessage || (typeof j === "string" ? j : r.statusText);
    const err: any = new Error(`D&D Beyond: ${msg} (${r.status})`);
    err.status = r.status;
    throw err;
  }
  return j;
}

export async function listCampaigns(token: string): Promise<DdbCampaign[]> {
  const j = await ddbGet("https://www.dndbeyond.com/api/campaign/stt/active-campaigns", token);
  const arr: any[] = Array.isArray(j) ? j : j?.data ?? [];
  return arr.map((c) => ({
    id: Number(c.id),
    name: c.name ?? `Campaign ${c.id}`,
    dmUsername: c.dmUsername ?? c.dmUserName ?? undefined,
    playerCount: c.playerCount ?? undefined,
  }));
}

export async function campaignCharacterIds(token: string, campaignId: number): Promise<{ id: number; name: string; user?: string }[]> {
  const j = await ddbGet(`https://www.dndbeyond.com/api/campaign/stt/active-short-characters/${ddbId(campaignId)}`, token);
  const arr: any[] = Array.isArray(j) ? j : j?.data ?? [];
  return arr.map((c) => ({ id: Number(c.id ?? c.characterId), name: c.name ?? c.characterName, user: c.userName ?? c.username }));
}

export function parseCharacterId(input: string): number | null {
  const m = String(input).match(/(?:characters|character|profile\/[^/]+\/characters)\/(\d+)/) || String(input).match(/^\s*(\d{4,})\s*$/);
  return m ? Number(m[1]) : null;
}

const STAT_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const STAT_SUB = ["strength-score", "dexterity-score", "constitution-score", "intelligence-score", "wisdom-score", "charisma-score"];
const CONDITIONS: Record<number, string> = {
  1: "Blinded", 2: "Charmed", 3: "Deafened", 4: "Exhaustion", 5: "Frightened", 6: "Grappled", 7: "Incapacitated",
  8: "Invisible", 9: "Paralyzed", 10: "Petrified", 11: "Poisoned", 12: "Prone", 13: "Restrained", 14: "Stunned", 15: "Unconscious",
};
const mod = (s: number) => Math.floor((s - 10) / 2);

export function summarize(d: any): CharacterSummary {
  const allMods: any[] = Object.values(d.modifiers ?? {}).flat() as any[];
  const level = (d.classes ?? []).reduce((a: number, c: any) => a + (c.level ?? 0), 0) || 1;
  const prof = Math.ceil(level / 4) + 1;
  const stats: Record<string, number> = {};
  STAT_KEYS.forEach((k, i) => {
    const id = i + 1;
    const override = d.overrideStats?.find((s: any) => s.id === id)?.value;
    let v = d.stats?.find((s: any) => s.id === id)?.value ?? 10;
    v += d.bonusStats?.find((s: any) => s.id === id)?.value ?? 0;
    v += allMods.filter((m) => m.type === "bonus" && m.subType === STAT_SUB[i]).reduce((a, m) => a + (m.value ?? m.fixedValue ?? 0), 0);
    const setTo = allMods.filter((m) => m.type === "set" && m.subType === STAT_SUB[i]).map((m) => m.value ?? 0);
    if (setTo.length) v = Math.max(v, ...setTo);
    stats[k] = override ?? v;
  });
  const conMod = mod(stats.con);
  const hpBonusPerLevel = allMods.filter((m) => m.type === "bonus" && m.subType === "hit-points-per-level").reduce((a, m) => a + (m.value ?? 0), 0);
  const hpMax = d.overrideHitPoints ?? (d.baseHitPoints ?? 0) + (d.bonusHitPoints ?? 0) + (conMod + hpBonusPerLevel) * level;
  const hpCurrent = Math.max(0, hpMax - (d.removedHitPoints ?? 0));

  // Armor class (best effort): equipped armor + shield + dex rules + flat bonuses
  const dexMod = mod(stats.dex);
  const equipped = (d.inventory ?? []).filter((i: any) => i.equipped && i.definition?.armorClass);
  const armor = equipped.find((i: any) => [1, 2, 3].includes(i.definition.armorTypeId));
  const shield = equipped.find((i: any) => i.definition.armorTypeId === 4);
  let ac = 10 + dexMod;
  if (armor) {
    const t = armor.definition.armorTypeId;
    ac = armor.definition.armorClass + (t === 1 ? dexMod : t === 2 ? Math.min(2, dexMod) : 0);
  } else {
    const unarmored = allMods.filter((m) => m.type === "set" && m.subType === "unarmored-armor-class");
    if (unarmored.length) {
      const extra = unarmored.map((m) => (m.statId ? mod(stats[STAT_KEYS[m.statId - 1]]) : 0) + (m.value ?? 0));
      ac = Math.max(ac, 10 + dexMod + Math.max(...extra));
    }
  }
  if (shield) ac += shield.definition.armorClass;
  ac += allMods.filter((m) => m.type === "bonus" && m.subType === "armor-class").reduce((a, m) => a + (m.value ?? 0), 0);
  const acOverride = (d.characterValues ?? []).find((v: any) => v.typeId === 1)?.value;
  if (acOverride) ac = acOverride;

  const percProf = allMods.some((m) => m.type === "proficiency" && m.subType === "perception");
  const percExp = allMods.some((m) => m.type === "expertise" && m.subType === "perception");
  const passivePerception = 10 + mod(stats.wis) + (percExp ? prof * 2 : percProf ? prof : 0) +
    allMods.filter((m) => m.type === "bonus" && m.subType === "passive-perception").reduce((a, m) => a + (m.value ?? 0), 0);
  const initiativeBonus = dexMod + allMods.filter((m) => m.type === "bonus" && m.subType === "initiative").reduce((a, m) => a + (m.value ?? 0), 0);

  return {
    ddbId: d.id,
    name: d.name,
    player: d.username,
    race: d.race?.fullName,
    classes: (d.classes ?? []).map((c: any) => `${c.definition?.name ?? "?"} ${c.level}`).join(" / "),
    level,
    hpMax,
    hpCurrent,
    hpTemp: d.temporaryHitPoints ?? 0,
    ac,
    passivePerception,
    initiativeBonus,
    speed: d.race?.weightSpeeds?.normal?.walk ?? 30,
    avatarUrl: d.decorations?.avatarUrl ?? null,
    conditions: (d.conditions ?? []).map((c: any) => CONDITIONS[c.id] ?? `Condition ${c.id}`),
    stats,
    url: d.readonlyUrl || `https://www.dndbeyond.com/characters/${d.id}`,
    fetchedAt: new Date().toISOString(),
    campaign: d.campaign ? { id: d.campaign.id, name: d.campaign.name } : null,
    actions: characterActions(d, stats, prof),
  };
}

export async function fetchCharacter(id: number, token?: string) {
  const j = await ddbGet(`https://character-service.dndbeyond.com/character/v5/character/${ddbId(id)}`, token);
  return j.data;
}
