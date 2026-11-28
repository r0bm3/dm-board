import type { CompendiumHit } from "@shared/schema";
// D&D Beyond compendium search (monsters, magic items/equipment, spells).
// Anonymous requests return Basic Rules / free content; with the linked
// account's bearer token, D&D Beyond returns everything the account owns
// (plus content shared through the selected campaign).
const UA = "Mozilla/5.0 (DM Board)";
const TTL = 30 * 60 * 1000;

async function get(url: string, token?: string) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (!r.ok) throw Object.assign(new Error(`D&D Beyond returned ${r.status}`), { status: r.status });
  return r.json() as Promise<any>;
}

let config: { at: number; data: any } | null = null;
async function getConfig() {
  if (config && Date.now() - config.at < 6 * 3600_000) return config.data;
  config = { at: Date.now(), data: await get("https://www.dndbeyond.com/api/config/json") };
  return config.data;
}

const lookup = (arr: any[] | undefined, id: any, key = "name") => arr?.find((x) => x.id === id)?.[key];
export const strip = (html?: string | null) => (html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&ndash;/g, "–").replace(/&mdash;/g, "—").replace(/&rsquo;/g, "’").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

function crLabel(v: number | undefined) {
  if (v == null) return "—";
  return v === 0.125 ? "1/8" : v === 0.25 ? "1/4" : v === 0.5 ? "1/2" : String(v);
}

interface _UnusedHit {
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

function sourceName(cfg: any, sources: any[] | undefined, sourceId?: number) {
  const id = sources?.[0]?.sourceId ?? sourceId;
  return lookup(cfg.sources, id, "description") ?? "";
}

export async function searchMonsters(q: string, token?: string, take = 20): Promise<CompendiumHit[]> {
  const cfg = await getConfig();
  const j = await get(`https://monster-service.dndbeyond.com/v1/Monster?search=${encodeURIComponent(q)}&skip=0&take=${take}&showHomebrew=f`, token);
  return (j.data ?? []).map((m: any) => mapMonster(m, cfg));
}

export async function fetchAllMonsters(token: string | undefined, onProgress: (done: number, total: number) => void): Promise<CompendiumHit[]> {
  const cfg = await getConfig();
  const take = 100;
  const first = await get(`https://monster-service.dndbeyond.com/v1/Monster?search=&skip=0&take=${take}&showHomebrew=f`, token);
  const total = first.pagination?.total ?? first.data?.length ?? 0;
  const out: any[] = [...(first.data ?? [])];
  onProgress(out.length, total);
  const skips: number[] = [];
  for (let s = take; s < total; s += take) skips.push(s);
  const worker = async () => {
    while (skips.length) {
      const s = skips.shift()!;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const j = await get(`https://monster-service.dndbeyond.com/v1/Monster?search=&skip=${s}&take=${take}&showHomebrew=f`, token);
          out.push(...(j.data ?? []));
          break;
        } catch (e) { if (attempt === 2) throw e; await new Promise((r) => setTimeout(r, 800)); }
      }
      onProgress(out.length, total);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out.map((m) => mapMonster(m, cfg));
}

export async function fetchAllItems(token?: string, campaignId?: number | null) {
  const cfg = await getConfig();
  return (await allItems(token, campaignId)).map((i: any) => mapItem(i, cfg));
}
export async function fetchAllSpells(token?: string, campaignId?: number | null) {
  const cfg = await getConfig();
  return (await allSpells(token, campaignId)).map((s: any) => mapSpell(s, cfg));
}

function mapMonster(m: any, cfg: any): CompendiumHit {
  {
    const cr = cfg.challengeRatings?.find((c: any) => c.id === m.challengeRatingId);
    const size = lookup(cfg.creatureSizes, m.sizeId) ?? "";
    const type = lookup(cfg.monsterTypes, m.typeId) ?? "";
    const align = lookup(cfg.alignments, m.alignmentId) ?? "";
    const stats: Record<string, number> = {};
    ["str", "dex", "con", "int", "wis", "cha"].forEach((k, i) => (stats[k] = m.stats?.find((s: any) => s.statId === i + 1)?.value ?? 10));
    const speeds = (m.movements ?? []).map((mv: any) => `${lookup(cfg.movements, mv.movementId, "description")?.toLowerCase() ?? "walk"} ${mv.speed} ft.`).join(", ");
    return {
      kind: "monster",
      id: m.id,
      name: m.name,
      subtitle: `${size} ${type}${align ? `, ${align.toLowerCase()}` : ""} · CR ${crLabel(cr?.value)}`,
      source: sourceName(cfg, m.sources, m.sourceId),
      owned: !!m.isReleased,
      url: m.url,
      avatarUrl: m.avatarUrl || m.basicAvatarUrl || null,
      snippet: strip(m.actionsDescription).slice(0, 160),
      detail: {
        ac: m.armorClass, acDesc: m.armorClassDescription, hp: m.averageHitPoints, hpDice: m.hitPointDice?.diceString,
        cr: crLabel(cr?.value), xp: cr?.xp, pb: cr?.proficiencyBonus, initiativeBonus: m.initiativeBonus ?? Math.floor((stats.dex - 10) / 2),
        speed: speeds, stats, passivePerception: m.passivePerception,
        senses: m.sensesHtml, skills: m.skillsHtml, languages: m.languageDescription, conditionImmunities: m.conditionImmunitiesHtml,
        traits: m.specialTraitsDescription, actions: m.actionsDescription, bonusActions: m.bonusActionsDescription,
        reactions: m.reactionsDescription, legendary: m.legendaryActionsDescription, mythic: m.mythicActionsDescription,
        lair: m.lairDescription, isLegendary: m.isLegendary,
      },
    };
  }
}

// --- items & spells: fetched once per access level, cached, then filtered locally
const cache = new Map<string, { at: number; data: any[] }>();
async function cached(key: string, fn: () => Promise<any[]>) {
  const c = cache.get(key);
  if (c && Date.now() - c.at < TTL) return c.data;
  const data = await fn();
  cache.set(key, { at: Date.now(), data });
  return data;
}
const accessKey = (token?: string, campaignId?: number | null) => `${token ? token.slice(-16) : "anon"}:${campaignId ?? ""}`;

async function allItems(token?: string, campaignId?: number | null) {
  return cached(`items:${accessKey(token, campaignId)}`, async () => {
    const qs = new URLSearchParams({ sharingSetting: "2" });
    if (campaignId) qs.set("campaignId", String(campaignId));
    return (await get(`https://character-service.dndbeyond.com/character/v5/game-data/items?${qs}`, token)).data ?? [];
  });
}

async function allSpells(token?: string, campaignId?: number | null) {
  return cached(`spells:${accessKey(token, campaignId)}`, async () => {
    const cfg = await getConfig();
    const casters = (cfg.classConfigurations ?? []).filter((c: any) => (c.spellRules?.levelSpellSlots ?? []).some((lvl: number[]) => lvl.some((n) => n > 0)) && !/archived/i.test(c.name));
    const byId = new Map<number, any>();
    await Promise.all(casters.map(async (c: any) => {
      for (const ep of ["spells", "always-known-spells"]) {
        const qs = new URLSearchParams({ classId: String(c.id), classLevel: "20", sharingSetting: "2" });
        if (campaignId) qs.set("campaignId", String(campaignId));
        try {
          const j = await get(`https://character-service.dndbeyond.com/character/v5/game-data/${ep}?${qs}`, token);
          for (const s of j.data ?? []) {
            const d = s.definition; if (!d) continue;
            const ex = byId.get(d.id);
            if (ex) { if (!ex._classes.includes(c.name)) ex._classes.push(c.name); }
            else byId.set(d.id, { ...d, _classes: [c.name] });
          }
        } catch { /* some classes 404 without the source */ }
      }
    }));
    return Array.from(byId.values());
  });
}

const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

function rank(name: string, q: string) {
  const n = name.toLowerCase();
  return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(` ${q}`) ? 2 : 3;
}

export async function searchItems(q: string, token?: string, campaignId?: number | null, take = 20): Promise<CompendiumHit[]> {
  const cfg = await getConfig();
  const ql = q.toLowerCase();
  const items = (await allItems(token, campaignId)).filter((i: any) => i.name?.toLowerCase().includes(ql));
  items.sort((a: any, b: any) => rank(a.name, ql) - rank(b.name, ql) || a.name.localeCompare(b.name));
  return items.slice(0, take).map((i: any) => mapItem(i, cfg));
}

function mapItem(i: any, cfg: any): CompendiumHit {
  return ({
    kind: "item",
    id: i.id,
    name: i.name,
    subtitle: [i.type ?? i.filterType, i.rarity, i.canAttune ? `requires attunement${i.attunementDescription ? ` ${i.attunementDescription}` : ""}` : null].filter(Boolean).join(" · "),
    source: sourceName(cfg, i.sources, i.sourceId),
    owned: true,
    url: `https://www.dndbeyond.com/${i.magic ? "magic-items" : "equipment"}/${i.id}-${i.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    avatarUrl: i.avatarUrl,
    snippet: strip(i.snippet || i.description).slice(0, 160),
    detail: {
      description: i.description, rarity: i.rarity, type: i.type, weight: i.weight, cost: i.cost,
      ac: i.armorClass, damage: i.damage?.diceString, damageType: i.damageType,
      properties: (i.properties ?? []).map((p: any) => p.name), range: i.range ? `${i.range}${i.longRange ? `/${i.longRange}` : ""} ft.` : null,
      attunement: i.canAttune, magic: i.magic,
    },
  });
}

export async function searchSpells(q: string, token?: string, campaignId?: number | null, take = 20): Promise<CompendiumHit[]> {
  const cfg = await getConfig();
  const ql = q.toLowerCase();
  const spells = (await allSpells(token, campaignId)).filter((s: any) => s.name?.toLowerCase().includes(ql));
  spells.sort((a: any, b: any) => rank(a.name, ql) - rank(b.name, ql) || a.name.localeCompare(b.name));
  return spells.slice(0, take).map((s: any) => mapSpell(s, cfg));
}

function mapSpell(s: any, cfg: any): CompendiumHit {
  {
    const act = s.activation ? `${s.activation.activationTime ?? ""} ${lookup(cfg.activationTypes, s.activation.activationType) ?? ""}`.trim() : "";
    const range = s.range ? (s.range.rangeValue ? `${s.range.rangeValue} ft.` : s.range.origin) + (s.range.aoeType ? ` (${s.range.aoeValue} ft. ${s.range.aoeType})` : "") : "";
    const comps = (s.components ?? []).map((c: number) => ["V", "S", "M"][c - 1]).join(", ") + (s.componentsDescription ? ` (${s.componentsDescription})` : "");
    const dur = s.duration ? (s.duration.durationType === "Instantaneous" ? "Instantaneous" : `${s.concentration ? "Concentration, up to " : ""}${s.duration.durationInterval ?? ""} ${s.duration.durationUnit ?? s.duration.durationType}`.trim()) : "";
    return {
      kind: "spell",
      id: s.id,
      name: s.name,
      subtitle: `${s.level === 0 ? `${s.school} cantrip` : `${ordinal(s.level)}-level ${s.school.toLowerCase()}`}${s.ritual ? " (ritual)" : ""}`,
      source: sourceName(cfg, s.sources, s.sourceId) + (s.isLegacy ? " · Legacy" : ""),
      owned: true,
      url: `https://www.dndbeyond.com/spells/${s.id}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      avatarUrl: null,
      snippet: strip(s.snippet || s.description).slice(0, 160),
      detail: { castingTime: act, range, components: comps, duration: dur, classes: s._classes, description: s.description, atHigherLevels: s.atHigherLevels, level: s.level, concentration: s.concentration },
    };
  }
}

export function clearCompendiumCache() { cache.clear(); }
