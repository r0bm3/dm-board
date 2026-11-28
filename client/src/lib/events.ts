// Built-in random-event tables. [[XdY]] gets rolled when the event fires.
export interface EventEntry { text: string; weight?: number; severity?: "calm" | "notable" | "danger" }
export interface EventTable { id: string; name: string; entries: EventEntry[] }

export const BUILTIN_TABLES: EventTable[] = [
  { id: "wandering", name: "Wandering Encounters", entries: [
    { text: "[[1d4+1]] goblins burst from the brush, demanding a toll", severity: "danger" },
    { text: "A wounded owlbear crashes through the trees, frenzied", severity: "danger" },
    { text: "[[2d4]] bandits set an ambush ahead — DC 14 Perception to spot", severity: "danger" },
    { text: "A pack of [[1d6+2]] wolves circles the party at a distance", severity: "danger" },
    { text: "An ogre lumbers down the road, dragging a cart of stolen goods", severity: "danger" },
    { text: "[[1d3]] giant spiders descend from the canopy on silk lines", severity: "danger" },
    { text: "A lone knight in tarnished armor challenges the strongest party member to a duel", severity: "notable" },
    { text: "A zombie horde of [[2d6]] shambles in from the mist", severity: "danger" },
    { text: "A displacer beast stalks the party for [[1d4]] rounds before striking", severity: "danger" },
    { text: "A young green dragon watches from above — it wants to talk… for now", severity: "notable", weight: 0.4 },
  ]},
  { id: "npc", name: "Strangers & NPCs", entries: [
    { text: "A traveling tinker offers rare goods at [[1d4+1]]× normal price", severity: "calm" },
    { text: "A frightened child begs for help finding their lost goat", severity: "calm" },
    { text: "A hooded courier mistakes a party member for their contact and hands over a sealed letter", severity: "notable" },
    { text: "Pilgrims (×[[2d4]]) heading to a shrine invite the party to share their fire", severity: "calm" },
    { text: "A bounty hunter is tracking someone matching a PC's description", severity: "notable" },
    { text: "A bard asks to travel with the party to 'witness a legend in the making'", severity: "calm" },
    { text: "A disguised noble pays [[2d10]] gp for safe escort to the next town", severity: "notable" },
  ]},
  { id: "weather", name: "Weather Shifts", entries: [
    { text: "Heavy rain: disadvantage on Perception checks relying on sight or hearing", severity: "notable" },
    { text: "Thick fog rolls in — visibility drops to [[1d4*10]] feet", severity: "notable" },
    { text: "A thunderstorm breaks; lightning strikes within 100 ft", severity: "notable" },
    { text: "Clear skies and a warm breeze — party regains morale (advantage on next Charisma check)", severity: "calm" },
    { text: "Bitter cold: DC 10 Constitution save or gain 1 level of exhaustion", severity: "danger" },
    { text: "Strong winds: ranged attacks have disadvantage beyond normal range", severity: "notable" },
    { text: "An eerie red moon rises; undead are restless tonight", severity: "notable" },
  ]},
  { id: "hazard", name: "Hazards & Complications", entries: [
    { text: "The floor gives way — DC 13 Dex save or fall [[1d3*10]] ft", severity: "danger" },
    { text: "A rope bridge frays; each crossing has a 1 in 6 chance to snap", severity: "danger" },
    { text: "A torch gutters out — the party's light source is reduced", severity: "notable" },
    { text: "Rations are spoiled; lose [[1d4]] days of food", severity: "notable" },
    { text: "A rockslide blocks the path; detour costs [[1d4]] hours", severity: "notable" },
    { text: "Poison gas vents from cracks — DC 12 Con save or poisoned for 1 hour", severity: "danger" },
    { text: "A strap snaps: one random PC drops a non-magical item", severity: "calm" },
  ]},
  { id: "wildmagic", name: "Wild Magic Surges", entries: [
    { text: "The caster turns blue for [[1d10]] days", severity: "calm" },
    { text: "A fireball centered on the caster erupts (3rd level)", severity: "danger" },
    { text: "Each creature within 30 ft regains [[2d10]] hit points", severity: "calm" },
    { text: "The caster is surrounded by faint ethereal music for 1 minute", severity: "calm" },
    { text: "[[1d6]] flumphs appear in unoccupied spaces nearby, frightened", severity: "notable" },
    { text: "The caster teleports up to 60 ft to a random visible spot", severity: "notable" },
    { text: "Gravity reverses for the caster for 1 round", severity: "notable" },
    { text: "The caster can only speak in rhyme for the next hour", severity: "calm" },
    { text: "A unicorn appears within 5 ft, then vanishes after 1 minute", severity: "calm" },
  ]},
  { id: "loot", name: "Discoveries & Loot", entries: [
    { text: "A hidden cache: [[3d6]] gp and a potion of healing", severity: "calm" },
    { text: "An old map fragment pointing to a nearby ruin", severity: "notable" },
    { text: "A corpse clutching a ring engraved with a family crest", severity: "notable" },
    { text: "Strange glowing mushrooms — DC 12 Nature to identify (they cure poison)", severity: "calm" },
    { text: "A shrine to a forgotten god; praying grants inspiration to one PC", severity: "calm" },
  ]},
  { id: "dungeon", name: "Dungeon Ambience", entries: [
    { text: "Distant chanting echoes from deeper within", severity: "notable" },
    { text: "Water drips steadily; the stones grow slick", severity: "calm" },
    { text: "A rat swarm pours from a crack in the wall", severity: "danger" },
    { text: "The torches flicker blue for a heartbeat", severity: "notable" },
    { text: "A gelatinous cube glides silently down the corridor", severity: "danger" },
    { text: "Scratching sounds behind a sealed door", severity: "notable" },
    { text: "A mimic disguised as a treasure chest waits in the next room", severity: "danger" },
  ]},
];

export function pickWeighted<T extends { weight?: number }>(items: T[]): T | undefined {
  const total = items.reduce((a, i) => a + (i.weight ?? 1), 0);
  if (!total) return undefined;
  let r = Math.random() * total;
  for (const i of items) { r -= i.weight ?? 1; if (r <= 0) return i; }
  return items[items.length - 1];
}
