// Built-in random-event tables. [[XdY]] gets rolled when the event fires.
export interface EventEntry { text: string; weight?: number; severity?: "calm" | "notable" | "danger"; source?: string }
export interface EventTable { id: string; name: string; entries: EventEntry[] }


// ---- The Deck of Many Things (DMG / SRD 5.1) — weights follow the 22-card d100 table ----
const D = (name: string, text: string, w: number, severity: EventEntry["severity"]) => ({ text: `The ${name} card — ${text}`, weight: w, severity, source: "Deck of Many Things" });
const DECK_CLASSIC: EventEntry[] = [
  D("Balance", "the drawer's alignment flips to its opposite", 5, "notable"),
  D("Comet", "defeat the next hostile foe alone to gain enough XP for a level", 5, "notable"),
  D("Donjon", "the drawer vanishes into an extradimensional prison; no more draws", 4, "danger"),
  D("Euryale", "a medusa-like curse: −2 to saving throws until a god or the Fates lifts it", 4, "danger"),
  D("Fates", "the drawer may later erase one event as if it never happened", 5, "calm"),
  D("Flames", "a powerful devil becomes the drawer's lifelong enemy", 4, "danger"),
  D("Fool", "lose 10,000 XP, discard, and draw again", 4, "danger"),
  D("Gem", "25 pieces of jewelry (2,000 gp each) or 50 gems (1,000 gp each) appear", 5, "calm"),
  D("Jester", "gain 10,000 XP — or draw two extra cards", 5, "notable"),
  D("Key", "a rare-or-better magic weapon appears in the drawer's hands", 5, "calm"),
  D("Knight", "a loyal 4th-level fighter appears to serve the drawer", 5, "calm"),
  D("Moon", "the drawer may cast wish [[1d3]] times", 5, "notable"),
  D("Puzzle", "Intelligence drops by [[1d4+1]]; may draw one extra card", 4, "danger"),
  D("Rogue", "a trusted NPC secretly becomes the drawer's enemy", 4, "danger"),
  D("Ruin", "all non-magical wealth and property is lost", 4, "danger"),
  D("Sage", "within a year, one question asked in meditation gets a true answer", 5, "calm"),
  D("Skull", "an avatar of death appears and must be fought alone", 4, "danger"),
  D("Star", "one ability score rises by 2 (max 24)", 5, "calm"),
  D("Sun", "gain 50,000 XP and a random wondrous item", 5, "calm"),
  D("Talons", "every magic item the drawer carries is destroyed", 4, "danger"),
  D("Throne", "mastery of Persuasion and a keep — currently overrun by monsters", 5, "notable"),
  D("Void", "the drawer's soul is torn out and imprisoned; no more draws", 4, "danger"),
];

// ---- The Book of Many Things (2023): Deck of Many More Things — 44 new cards (summaries) ----
const M = (name: string, text: string, severity: EventEntry["severity"]) => ({ text: `The ${name} card — ${text}`, severity, source: "The Book of Many Things" });
const DECK_MORE: EventEntry[] = [
  M("Aberration", "the drawer gains telepathy", "calm"),
  M("Beast", "the drawer is transformed into a beast for [[2d12]] days", "danger"),
  M("Book", "the drawer learns [[1d6+2]] new languages", "calm"),
  M("Bridge", "the drawer can cast time stop [[1d3]] times", "notable"),
  M("Campfire", "the drawer instantly gains the benefits of a long rest", "calm"),
  M("Cavern", "the drawer gains a climbing speed and can walk on walls and ceilings", "calm"),
  M("Celestial", "luminous feathered wings sprout — 30 ft flying speed", "calm"),
  M("Construct", "a homunculus appears and treats the drawer as its creator", "calm"),
  M("Corpse", "the drawer drops to 0 HP and starts making death saves", "danger"),
  M("Crossroads", "the drawer ages or grows younger by [[1d10]] years", "notable"),
  M("Door", "the drawer can open a gate [[1d4]] times", "notable"),
  M("Dragon", "a dragon egg hatches into a loyal wyrmling", "calm"),
  M("Elemental", "the drawer gains immunity to one elemental damage type", "calm"),
  M("Expert", "Dexterity increases by 2", "calm"),
  M("Fey", "the drawer is pulled into the Feywild; no more draws", "danger"),
  M("Fiend", "a fiend appears and offers a bargain", "notable"),
  M("Giant", "the drawer grows [[2d10]] inches and gains 20 max HP", "calm"),
  M("Humanoid", "the drawer may stop drawing right now", "calm"),
  M("Lance", "every ability score increases by 1", "calm"),
  M("Mage", "Intelligence increases by 2", "calm"),
  M("Map", "within a year, learn the exact location of something or someone familiar", "calm"),
  M("Maze", "the drawer gains [[1d3]] levels of exhaustion", "danger"),
  M("Mine", "a pile of [[2d6]] gems (5,000 gp each) and [[1d10]] chunks of ore appear", "calm"),
  M("Monstrosity", "a hostile Large monstrosity (CR 10 or lower) appears and attacks", "danger"),
  M("Ooze", "a gelatinous cube appears and engulfs the drawer", "danger"),
  M("Path", "walking speed increases by 10 ft", "calm"),
  M("Pit", "a pit opens — fall [[3d6*10]] ft", "danger"),
  M("Plant", "the drawer can speak with plants once per long rest", "calm"),
  M("Priest", "Wisdom increases by 2", "calm"),
  M("Prisoner", "glowing chains bind the drawer, suppressing magic; no more draws", "danger"),
  M("Ring", "a rare-or-better magic ring appears on the drawer's finger", "calm"),
  M("Shield", "a rare-or-better suit of magic armor appears", "calm"),
  M("Ship", "the drawer gains proficiency in three skills", "calm"),
  M("Staff", "a rare-or-better rod, staff, or wand appears", "calm"),
  M("Stairway", "reduce remaining draws by two, or take a rare wondrous item", "notable"),
  M("Statue", "the drawer is turned to marble", "danger"),
  M("Tavern", "Charisma increases by 2", "calm"),
  M("Temple", "a deity grants one guaranteed divine intervention", "notable"),
  M("Tomb", "within a year, the drawer can cast true resurrection once", "notable"),
  M("Tower", "draw two extra cards and keep only one", "notable"),
  M("Tree", "the drawer's skin turns to bark: AC 15 + Dex, vulnerable to fire", "notable"),
  M("Undead", "a revenant rises and hunts the drawer for a year", "danger"),
  M("Warrior", "Strength increases by 2", "calm"),
  M("Well", "the drawer learns three cantrips from any list", "calm"),
];

// ---- The Book of Many Things: Inspiration Deck (free D&D Beyond handout) — in-combat boons ----
const I = (name: string, text: string) => ({ text: `A random PC draws ${name} (inspiration) — ${text}`, severity: "calm" as const, source: "The Book of Many Things" });
const DECK_INSPIRATION: EventEntry[] = [
  I("Balance", "after dealing damage, spend a Hit Die to heal"),
  I("Comet", "mark a chosen foe — it's vulnerable to your damage until someone else hits it"),
  I("Donjon", "blink into an empty demiplane until the end of your next turn"),
  I("Euryale", "force a creature to roll a saving throw with disadvantage"),
  I("Fates", "reroll a d20 you just rolled (must use the new roll)"),
  I("Flames", "add 1d6 fire damage to a hit"),
  I("Fool", "reaction: knock prone the creature that just damaged you"),
  I("Gem", "take an additional action on your turn"),
  I("Jester", "Disengage as a bonus action"),
  I("Key", "bonus action: teleport 30 ft to a space you can see"),
  I("Knight", "reaction: impose disadvantage on an attack roll"),
  I("Moon", "bonus action: regain a 1st-level slot or one daily ability use"),
  I("Puzzle", "advantage on a saving throw"),
  I("Rogue", "advantage on an attack roll"),
  I("Ruin", "a creature has disadvantage on ability checks until its next turn ends"),
  I("Sage", "Help or Search as a bonus action"),
  I("Skull", "a shroud of death deals 1d6 necrotic to foes ending turns adjacent to you"),
  I("Star", "advantage on an ability check"),
  I("Sun", "reaction: blind a creature that hits you in melee"),
  I("Talons", "bonus action: reduce an adjacent creature's speed to 0"),
  I("Throne", "reaction: frighten the creature that damaged you"),
  I("Void", "reaction: resistance to the damage you just took"),
];

export const BUILTIN_TABLES: EventTable[] = [
  { id: "deck", name: "Deck of Many Things", entries: DECK_CLASSIC },
  { id: "deck-more", name: "Book of Many Things: Deck of Many More Things", entries: DECK_MORE },
  { id: "deck-inspiration", name: "Book of Many Things: Inspiration Deck", entries: DECK_INSPIRATION },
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
