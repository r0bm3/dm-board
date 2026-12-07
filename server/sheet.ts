// What a token on the map can do: the attacks, spells and features of a D&D Beyond
// character or of a compendium stat block, each with the look of its animation.
// Everything here is best effort: it reads the sheet, it does not apply every rule.
import type { FxKind, SheetAction } from "@shared/schema";

const text = (h?: string | null, max = 700) => {
  // Tags are removed until none is left, so a tag hidden inside another cannot survive, and
  // "&amp;" is decoded last, so "&amp;lt;" stays the text "&lt;". The result is shown as plain text.
  let bare = String(h ?? "").replace(/<(br|\/p|\/li|\/h\d|\/tr)[^>]*>/gi, "\n");
  for (let before = ""; before !== bare;) { before = bare; bare = bare.replace(/<[^>]*>/g, ""); }
  const t = bare
    .replace(/\{\{[^}]*\}\}/g, "…")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&(rsquo|lsquo|apos|#39);/g, "'").replace(/&(rdquo|ldquo|quot);/g, '"').replace(/&(mdash|ndash);/g, "-").replace(/&(?!amp;)[a-z#0-9]+;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t\r]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const mod = (s: number) => Math.floor((s - 10) / 2);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4]}`;

const DAMAGE = /\b(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\b/i;
const DEALS = new RegExp(`${DAMAGE.source.replace(/\\b/g, "")}\\s+damage`, "i"); // in running text only "fire damage" counts, not "a fire"
const COLOR: Record<string, string> = {
  acid: "#a6e22e", cold: "#8fdcff", fire: "#ff7a1a", force: "#c084fc", lightning: "#ffe94d", necrotic: "#9b6bdf",
  poison: "#5fbf3f", psychic: "#f472b6", radiant: "#ffe9a3", thunder: "#a9bde0",
  bludgeoning: "#ece8e1", piercing: "#ece8e1", slashing: "#ece8e1",
};
const SCHOOL: Record<string, string> = {
  abjuration: "#8fc7ff", conjuration: "#f2b755", divination: "#d5dbe6", enchantment: "#f08ac0",
  evocation: "#ff9a3d", illusion: "#b48cf2", necromancy: "#9b6bdf", transmutation: "#4fd1b5",
};
const HEAL = "#5ee08a", ARCANE = "#7aa7ff";
const PHYSICAL = new Set(["bludgeoning", "piercing", "slashing"]);

interface Hints { range?: string; damage?: string; heal?: boolean; melee?: boolean; ranged?: boolean; school?: string; area?: { shape: string; feet: number } | null }
type Look = Pick<SheetAction, "fx" | "color" | "radius" | "self">;

/** Choose an animation from what an action says about itself. */
export function look(name: string, body: string, h: Hints = {}): Look {
  const t = `${name}. ${body}`.toLowerCase();
  const range = (h.range ?? "").toLowerCase();
  const self = /^self/.test(range);
  const dmg = (h.damage ?? t.match(DEALS)?.[1] ?? "").toLowerCase();
  const magic = COLOR[dmg] && !PHYSICAL.has(dmg);
  const color = COLOR[dmg] ?? SCHOOL[(h.school ?? "").toLowerCase()] ?? ARCANE;
  const fromText = t.match(/(\d+)[- ]f(?:oo|ee)t[- ](?:long[^.]{0,30}?)?(cone|line|radius|cube|emanation|sphere|cylinder)/);
  const area = h.area ?? (fromText ? { shape: fromText[2], feet: Number(fromText[1]) } : null);
  const heals = h.heal ?? (/regains? [^.]{0,40}hit points|\bcure wounds|\bhealing\b|\bheals?\b/.test(t) && !dmg);

  if (h.melee && (!area || area.feet <= 5)) return { fx: "slash", color };
  if (heals) return { fx: "heal", color: HEAL, ...(area && area.feet > 5 ? { radius: area.feet } : {}), ...(self && !h.melee ? { self: true } : {}) };
  if (area && area.feet > 0) {
    const shape = area.shape.toLowerCase();
    if (shape === "cone") return { fx: "cone", color, radius: area.feet };
    if (shape === "line") return { fx: "beam", color, radius: area.feet };
    return { fx: "burst", color, radius: shape === "cube" || shape === "square" ? Math.max(5, area.feet / 2) : area.feet, ...(self ? { self: true } : {}) };
  }
  if (/\bbreath\b/.test(t) && dmg) return { fx: "cone", color, radius: 30 };
  if (h.melee || /\bmultiattack\b/.test(t)) return { fx: "slash", color: h.melee ? color : COLOR.slashing };
  if (h.ranged) return magic ? { fx: /\b(ray|beam|blast)\b/.test(t) ? "beam" : "bolt", color } : { fx: "shot", color };
  if (magic) return { fx: /\b(ray|beam|blast)\b/.test(t) ? "beam" : "bolt", color };
  return { fx: "aura", color, ...(self ? { self: true } : {}) };
}

/** Always there, so a token without a sheet still gets animations. */
export const basicActions = (): SheetAction[] => [
  { id: "basic-melee", name: "Melee attack", group: "basic", fx: "slash", color: COLOR.slashing },
  { id: "basic-ranged", name: "Ranged attack", group: "basic", fx: "shot", color: COLOR.piercing },
  { id: "basic-spell", name: "Spell attack", group: "basic", fx: "bolt", color: ARCANE },
  { id: "basic-area", name: "Area spell", group: "basic", summary: "20 ft. radius", fx: "burst", color: COLOR.fire, radius: 20 },
  { id: "basic-heal", name: "Heal", group: "basic", fx: "heal", color: HEAL },
];

const unique = (list: SheetAction[]) => {
  const seen = new Set<string>();
  return list.filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)));
};

// ---------------------------------------------------------------- D&D Beyond characters

const ACTIVATION: Record<number, string> = { 1: "Action", 3: "Bonus action", 4: "Reaction", 6: "1 minute", 7: "10 minutes", 8: "Special" };
const STAT_NAMES = ["Str", "Dex", "Con", "Int", "Wis", "Cha"];

/** Attacks, spells and features from a D&D Beyond character (the service's v5 JSON). */
export function characterActions(d: any, stats: Record<string, number>, prof: number): SheetAction[] {
  const out: SheetAction[] = [];
  const str = mod(stats.str ?? 10), dex = mod(stats.dex ?? 10);
  const byId = [stats.str, stats.dex, stats.con, stats.int, stats.wis, stats.cha].map((v) => mod(v ?? 10));

  // weapons: the equipped ones, or all of them when nothing is marked as equipped
  const weapons = (d.inventory ?? []).filter((i: any) => i.definition?.filterType === "Weapon");
  const worn = weapons.filter((i: any) => i.equipped);
  for (const i of worn.length ? worn : weapons) {
    const w = i.definition;
    const props: string[] = (w.properties ?? []).map((p: any) => String(p.name));
    const ranged = w.attackType === 2;
    const ability = ranged ? dex : props.includes("Finesse") ? Math.max(str, dex) : str;
    const magic = (w.grantedModifiers ?? []).filter((m: any) => m.type === "bonus" && m.subType === "magic").reduce((a: number, m: any) => a + (m.value ?? 0), 0);
    const type = String(w.damageType ?? "").toLowerCase();
    const dice = w.damage?.diceString ? `${w.damage.diceString}${ability + magic ? signed(ability + magic) : ""}` : `${Math.max(1, 1 + ability + magic)}`;
    const thrown = !ranged && props.includes("Thrown");
    const reach = ranged || thrown ? `range ${w.range}/${w.longRange} ft.` : `reach ${props.includes("Reach") ? 10 : 5} ft.`;
    out.push({
      id: `w-${slug(w.name)}`, name: w.name, group: "attack",
      summary: `${signed(prof + ability + magic)} to hit · ${dice} ${type} · ${reach}`,
      text: props.length ? props.join(", ") : undefined,
      ...look(w.name, "", { damage: type, melee: !ranged, ranged }), ...(thrown ? { thrown: true } : {}),
    });
  }
  out.push({ id: "w-unarmed-strike", name: "Unarmed Strike", group: "attack", summary: `${signed(prof + str)} to hit · ${Math.max(1, 1 + str)} bludgeoning · reach 5 ft.`, fx: "slash", color: COLOR.bludgeoning });

  // spells: cantrips and what is prepared (everything known when nothing is marked as prepared)
  const level = (d.classes ?? []).reduce((a: number, c: any) => a + (c.level ?? 0), 0) || 1;
  const castWith = (classId?: number, own?: number | null) => {
    const c = (d.classes ?? []).find((x: any) => x.id === classId);
    const id = own ?? c?.subclassDefinition?.spellCastingAbilityId ?? c?.definition?.spellCastingAbilityId
      ?? (d.classes ?? []).map((x: any) => x.definition?.spellCastingAbilityId).find(Boolean);
    return id ? byId[id - 1] : null;
  };
  const known: Array<{ s: any; ability: number | null }> = [];
  for (const c of d.classSpells ?? []) for (const s of c.spells ?? []) known.push({ s, ability: castWith(c.characterClassId, s.spellCastingAbilityId) });
  for (const list of Object.values(d.spells ?? {}) as any[]) for (const s of list ?? []) known.push({ s: { ...s, alwaysPrepared: true }, ability: castWith(undefined, s.spellCastingAbilityId) });
  const ready = known.filter(({ s }) => s.definition && (s.definition.level === 0 || s.prepared || s.alwaysPrepared));
  const use = ready.some(({ s }) => s.definition.level > 0) || !known.some(({ s }) => s.definition?.level > 0) ? ready : known.filter(({ s }) => s.definition);
  const spells: SheetAction[] = [];
  for (const { s, ability } of use) {
    const f = s.definition;
    const r = s.range ?? f.range ?? {};
    const range = (r.rangeValue ? `${r.rangeValue} ft.` : String(r.origin ?? "")) + (r.aoeType && r.aoeValue ? ` (${r.aoeValue} ft. ${String(r.aoeType).toLowerCase()})` : "");
    const hit = (f.modifiers ?? []).find((m: any) => m.type === "damage");
    let dice: string | undefined = hit?.die?.diceString ?? undefined;
    if (f.level === 0) for (const step of hit?.atHigherLevels?.higherLevelDefinitions ?? []) if (step.level <= level && step.dice?.diceString) dice = step.dice.diceString;
    const heal = !hit && ((f.tags ?? []).includes("Healing") || !!f.healing);
    const bits = [f.level === 0 ? "Cantrip" : `${ordinal(f.level)} level`, range || null];
    if (ability != null && f.requiresAttackRoll) bits.push(`${signed(prof + ability)} to hit`);
    if (ability != null && f.requiresSavingThrow) bits.push(`DC ${s.overrideSaveDc ?? 8 + prof + ability}${f.saveDcAbilityId ? ` ${STAT_NAMES[f.saveDcAbilityId - 1]}` : ""} save`);
    if (hit) bits.push(`${dice ? `${dice} ` : ""}${hit.subType ?? ""}`.trim());
    if (f.concentration) bits.push("concentration");
    spells.push({
      id: `s-${f.id ?? slug(f.name)}`, name: f.name, group: "spell", level: f.level, summary: bits.filter(Boolean).join(" · "), text: text(f.description),
      ...look(f.name, hit || heal ? "" : text(f.description, 2000), {
        range, damage: hit?.subType, heal, school: f.school, melee: f.attackType === 1, ranged: f.attackType === 2,
        area: r.aoeType && r.aoeValue ? { shape: String(r.aoeType), feet: Number(r.aoeValue) } : hit || heal ? null : undefined,
      }),
    });
  }
  spells.sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name));
  out.push(...spells);

  // class, species and feat features that are used as an action, bonus action or reaction
  for (const a of (Object.values(d.actions ?? {}) as any[]).flat()) {
    if (!a?.name || ![1, 3, 4].includes(a.activation?.activationType)) continue;
    const body = text(a.snippet || a.description);
    const uses = a.limitedUse?.maxUses ? `${Math.max(0, a.limitedUse.maxUses - (a.limitedUse.numberUsed ?? 0))}/${a.limitedUse.maxUses} uses` : null;
    const dice = a.dice?.diceString ? String(a.dice.diceString) : null;
    out.push({
      id: `f-${slug(a.name)}`, name: a.name, group: "feature", summary: [ACTIVATION[a.activation.activationType], dice, uses].filter(Boolean).join(" · "), text: body || undefined,
      ...look(a.name, body, { melee: a.attackTypeRange === 1 && !!dice, ranged: a.attackTypeRange === 2 && !!dice }),
    });
  }
  return unique(out).slice(0, 120);
}

// ---------------------------------------------------------------- compendium stat blocks

/** Split a stat block section into its named entries: "<p><em><strong>Bite.</strong></em> …</p>". */
function entries(html?: string | null) {
  const list: Array<{ name: string; body: string }> = [];
  for (const block of String(html ?? "").split(/<\/p>|<br\s*\/?>\s*<br\s*\/?>/i)) {
    const m = block.match(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/i);
    const before = m ? text(block.slice(0, m.index)) : "x";
    const name = m ? text(m[2]).replace(/[.:]+$/, "").trim() : "";
    if (m && !before && list.length && LISTED.test(name)) list[list.length - 1].body += `\n${text(block)}`; // "At Will: …" under Spellcasting
    else if (m && !before && name && name.length <= 70) list.push({ name, body: text(block.slice(m.index! + m[0].length)).replace(/^[.:\s]+/, "") });
    else if (list.length && text(block)) list[list.length - 1].body += `\n${text(block)}`;
  }
  return list;
}

const LISTED = /^(at will|\d+\/day|cantrips?\b|\d(st|nd|rd|th)[- ]level)/i;
/** Spells named in plain text: "At Will: Detect Magic, Scorching Ray" and "1/Day Each: Fireball". */
const listedSpells = (body: string) => {
  const names: string[] = [];
  const re = /(?:^|\n)\s*(?:at will|\d+\/day(?: each)?|cantrips?[^:\n]*|\d(?:st|nd|rd|th)[- ]level[^:\n]*)\s*:\s*([^\n]+)/gi;
  for (let m = re.exec(body); m; m = re.exec(body)) for (const n of m[1].split(/[,;]/)) { const name = n.replace(/\([^)]*\)/g, "").replace(/[*.]+/g, "").trim(); if (name && name.length <= 40) names.push(name); }
  return names;
};

const spellNames = (html: string) => {
  const names = new Set<string>();
  const re = /<a[^>]+(?:spell-tooltip|\/spells\/)[^>]*>([\s\S]*?)<\/a>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) { const n = text(m[1]); if (n) names.add(n); }
  return Array.from(names);
};

export interface SpellInfo { name: string; level?: number; range?: string; description?: string; school?: string }

/** Actions from a compendium monster. `findSpell` looks a spell up by name in the compendium. */
export function monsterActions(detail: Record<string, any>, findSpell: (name: string) => SpellInfo | undefined): SheetAction[] {
  const out: SheetAction[] = [];
  const sections: Array<[string, string | null]> = [[detail.actions, null], [detail.bonusActions, "Bonus action"], [detail.reactions, "Reaction"], [detail.legendary, "Legendary"], [detail.mythic, "Mythic"]];
  for (const [html, tag] of sections) {
    for (const e of entries(html)) {
      const b = e.body;
      const attack = /\b(melee|ranged)\b[^.:]{0,30}\battack/i.test(b);
      const melee = /\bmelee\b/i.test(b.slice(0, 60)), ranged = /\branged\b/i.test(b.slice(0, 60));
      const toHit = b.match(/([+-]\d+)(?: to hit|\b(?=, reach|, range))/i)?.[1] ?? b.match(/attack roll:\s*([+-]\d+)/i)?.[1];
      const dmg = b.match(/\((\d+d\d+(?: ?[+-] ?\d+)?)\)\s+(\w+) damage/i);
      const reach = b.match(/\b(reach \d+ ft\.?|range \d+(?:\/\d+)? ft\.?)/i)?.[1];
      const save = b.match(/\bDC (\d+) (\w+) saving throw/i) ?? b.match(/(\w+) saving throw: DC (\d+)/i);
      const bits = [tag, toHit ? `${toHit} to hit` : null, dmg ? `${dmg[1].replace(/\s/g, "")} ${dmg[2].toLowerCase()}` : null, reach ?? null, save ? `DC ${/^\d+$/.test(save[1]) ? `${save[1]} ${save[2].slice(0, 3)}` : `${save[2]} ${save[1].slice(0, 3)}`} save` : null];
      out.push({
        id: `m-${slug(`${tag ?? "a"}-${e.name}`)}`, name: e.name, group: attack || dmg || /^multiattack/i.test(e.name) ? "attack" : "feature", summary: bits.filter(Boolean).join(" · ") || undefined, text: b || undefined,
        ...look(e.name, b, { damage: dmg?.[2], melee: attack && melee, ranged: attack && ranged && !melee }), ...(attack && melee && ranged ? { thrown: true } : {}),
      });
    }
  }
  const html = `${detail.traits ?? ""}</p>${detail.actions ?? ""}</p>${detail.bonusActions ?? ""}</p>${detail.reactions ?? ""}`;
  const linked = spellNames(html);
  const listed = entries(html).filter((e) => /spellcasting/i.test(e.name)).flatMap((e) => listedSpells(e.body));
  for (const name of Array.from(new Set([...linked, ...listed])).slice(0, 60)) {
    const s = findSpell(name);
    if (!s && !linked.includes(name)) continue; // plain text that is not a spell the compendium knows
    const title = s?.name ?? name.replace(/\b\w/g, (c) => c.toUpperCase());
    out.push({
      id: `s-${slug(name)}`, name: title, group: "spell", level: s?.level,
      summary: s ? [s.level === 0 ? "Cantrip" : s.level != null ? `${ordinal(s.level)} level` : null, s.range].filter(Boolean).join(" · ") : undefined,
      text: s ? text(s.description) : undefined,
      ...look(title, text(s?.description, 2000), { range: s?.range, school: s?.school, ranged: /ranged spell attack/i.test(s?.description ?? ""), melee: /melee spell attack/i.test(s?.description ?? "") }),
    });
  }
  return unique(out).slice(0, 120);
}
