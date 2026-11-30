// Soundboard scenes: a campaign is a list of scenes (chapters / locations).
// Each scene has music beds (one plays at a time), ambience layers (stackable loops)
// and trigger pads (one-shots). Sound refs: "p:<pack id>", "b:<builtin id>", "f:<asset id>".
export interface Scene {
  id: string;
  name: string;
  note?: string;
  music: string[];
  ambience: string[];
  triggers: string[];
  autoplay: string[]; // refs started by "Start scene"
  vol?: Record<string, number>; // per-pad volume 0..1.5
}
export interface Campaign { id: string; name: string; scenes: Scene[] }
export interface ScenesState { version: 1; campaigns: Campaign[]; activeCampaign: string; activeScene: string }

const P = (...ids: string[]) => ids.map((i) => `p:${i}`);
const sc = (id: string, name: string, note: string, music: string[], ambience: string[], triggers: string[], auto = 2): Scene => ({
  id, name, note, music: P(...music), ambience: P(...ambience), triggers: P(...triggers), autoplay: P(music[0], ...ambience.slice(0, auto)),
});

export const CROOKED_MOON: Campaign = {
  id: "crooked-moon",
  name: "The Crooked Moon",
  scenes: [
    sc("ghostlight", "The Ghostlight Express", "Spectral train into Druskenvald", ["m-mary-celeste", "m-ossuary-6---air"], ["train", "storm", "whispers"], ["whistle", "bell", "chains", "door", "scream", "hit"]),
    sc("wickermoor", "Wickermoor Village", "Home base · market & moor", ["m-heavy-heart", "m-moorland"], ["crow-field", "moor-wind", "campfire", "crowd"], ["sheep", "bell", "raven", "knock", "child-laugh", "dice"]),
    sc("crooked-house", "The Crooked House", "The Weasel Hag's haunt", ["m-this-house", "m-come-play-with-me"], ["old-house", "whispers", "musicbox", "storm"], ["door", "knock", "child-laugh", "cackle", "twig", "scream", "violins", "hit"]),
    sc("fields-crow", "Fields of the Crow", "Foxwillow · the Harvest Terror", ["m-gathering-darkness", "m-myst-on-the-moor"], ["crow-field", "moor-wind", "bonfire"], ["crow-flock", "raven", "twig", "leaves", "growl", "scream", "hit"]),
    sc("crimson", "The Crimson Monastery", "Dawn's Gate · the Crimson Abbot", ["m-oppressive-gloom", "m-angevin"], ["chant", "drone", "heartbeat"], ["bell", "gong", "chains", "gore", "scream", "violins"]),
    sc("crossroads", "The Drowned Crossroads", "Murkwater Bend · the Grinning Sinner", ["m-southern-gothic", "m-baba-yaga"], ["bayou", "crickets", "flies"], ["dice", "bones", "cackle", "growl", "twig", "thunder"]),
    sc("skitterdeep", "Skitterdeep Mine", "The Centipede Hag", ["m-drums-of-the-deep", "m-unseen-horrors"], ["mine", "swarm", "drone"], ["chains", "bones", "gore", "growl", "scream", "hit"]),
    sc("memorys-rest", "Memory's Rest", "Sanatorium · the Weeping Widow", ["m-come-play-with-me", "m-this-house"], ["musicbox", "whispers", "heartbeat", "storm"], ["door", "knock", "child-laugh", "chains", "scream", "violins"]),
    sc("hartsblight", "Hartsblight Forest", "The Beast of Blight", ["m-magic-forest", "m-unseen-horrors"], ["forest-night", "flies", "moor-wind"], ["wolf", "owl", "twig", "leaves", "growl", "gore"]),
    sc("maidenmist", "Maidenmist Cemetery", "The Gravedigger", ["m-ossuary-6---air", "m-gathering-darkness"], ["crickets", "moor-wind", "whispers"], ["dig", "bell", "owl", "bones", "chains", "scream"]),
    sc("rookery", "The Roving Rookery", "The Pigeon Hag · Walking Dovecote", ["m-baba-yaga", "m-heavy-heart"], ["pigeons", "crowd", "moor-wind"], ["crow-flock", "raven", "cackle", "bell", "scream", "hit"]),
    sc("fools-day", "Fool's Day", "Festival & Parade of Fools", ["m-waltz-of-the-carnies", "m-angevin"], ["crowd", "campfire"], ["jester", "cackle", "child-laugh", "gong", "dice", "scream"]),
    sc("nightmare", "The Crooked Nightmare", "Return of the Crooked House", ["m-unseen-horrors", "m-this-house"], ["drone", "whispers", "heartbeat", "old-house"], ["cackle", "door", "child-laugh", "violins", "scream", "hit"]),
    sc("wickers-vigil", "Wicker's Vigil", "Across the moors · the Wicker Man", ["m-moorland", "m-drums-of-the-deep"], ["moor-wind", "bonfire", "chant"], ["gong", "bell", "crow-flock", "sheep", "thunder", "scream"]),
    sc("crooked-tree", "The Crooked Tree", "The Wytchwood · the Crooked Queen", ["m-myst-on-the-moor", "m-oppressive-gloom"], ["forest-night", "storm", "drone"], ["growl", "wolf", "thunder", "cackle", "gong", "hit"]),
    sc("moonfall", "Moonfall", "Endgame · legendary foes", ["m-oppressive-gloom", "m-drums-of-the-deep", "m-gathering-darkness"], ["storm", "drone", "heartbeat"], ["horse", "thunder", "growl", "bell", "scream", "hit"]),
    sc("roads", "Druskenvald Roads", "Travel between chapters", ["m-moorland", "m-myst-on-the-moor"], ["moor-wind", "forest-night", "crickets"], ["wolf", "owl", "raven", "horse", "twig", "leaves"], 1),
    { ...sc("combat", "Folk-Horror Combat", "Drop in for any fight", ["m-drums-of-the-deep", "m-unseen-horrors"], ["heartbeat", "storm"], ["growl", "scream", "gore", "hit", "thunder"], 0), triggers: ["b:sword", "b:arrow", ...P("growl", "scream", "gore", "hit", "thunder")] },
  ],
};

export const CURSE_OF_STRAHD: Campaign = {
  id: "curse-of-strahd",
  name: "Curse of Strahd",
  scenes: [
    sc("mists", "Into the Mists", "The Svalich Road · gates of Barovia", ["m-dark-times", "m-myst-on-the-moor"], ["forest-night", "moor-wind", "whispers"], ["wolf", "raven", "twig", "horse", "thunder", "hit"]),
    sc("death-house", "Death House", "The Durst house", ["m-darkest-child", "m-this-house", "m-come-play-with-me"], ["old-house", "whispers", "musicbox", "storm"], ["door", "knock", "child-laugh", "chains", "scream", "violins", "hit"]),
    sc("barovia-village", "Village of Barovia", "Blood of the Vine · the burgomaster's house", ["m-dark-times", "m-heavy-heart"], ["storm", "moor-wind", "crickets"], ["bell", "knock", "door", "dig", "raven", "scream"]),
    sc("tser-pool", "Tser Pool Encampment", "Madam Eva · the card reading", ["m-folk-round", "m-teller-of-the-tales", "m-dance-of-deception"], ["campfire", "crickets", "crowd"], ["horse", "owl", "raven", "cackle", "dice", "hit"]),
    sc("bonegrinder", "Old Bonegrinder", "The windmill · Morgantha", ["m-baba-yaga", "m-come-play-with-me"], ["old-house", "moor-wind", "crow-field"], ["cackle", "child-laugh", "bones", "gore", "raven", "door"]),
    sc("vallaki", "Town of Vallaki", "Blue Water Inn · the festivals", ["m-minstrel-guild", "m-teller-of-the-tales", "m-folk-round"], ["crowd", "storm", "campfire"], ["bell", "jester", "knock", "door", "dice", "scream"]),
    sc("ravenloft", "Castle Ravenloft", "Strahd's home", ["m-toccata", "m-unseen-horrors", "m-oppressive-gloom", "m-dance-of-deception"], ["storm", "old-house", "whispers", "heartbeat"], ["door", "chains", "bell", "wolf", "thunder", "scream", "violins", "hit"]),
    sc("argynvostholt", "Argynvostholt", "Order of the Silver Dragon", ["m-ossuary-6---air", "m-gathering-darkness"], ["moor-wind", "old-house", "whispers"], ["growl", "chains", "door", "bones", "bell", "hit"]),
    sc("krezk", "Village of Krezk", "The Abbey of Saint Markovia", ["m-rites", "m-angevin", "m-heavy-heart"], ["chant", "moor-wind", "storm"], ["bell", "knock", "door", "cackle", "gore", "scream"]),
    sc("tsolenka", "Tsolenka Pass", "The mountain road", ["m-lost-frontier", "m-gathering-darkness"], ["moor-wind", "storm"], ["raven", "growl", "thunder", "horse", "scream", "hit"]),
    sc("berez", "Ruins of Berez", "Baba Lysaga", ["m-baba-yaga", "m-ritual"], ["bayou", "crickets", "crow-field"], ["cackle", "bones", "crow-flock", "growl", "gore", "scream"]),
    sc("tower", "Van Richten's Tower", "Lake Baratok", ["m-myst-on-the-moor", "m-teller-of-the-tales"], ["bayou", "moor-wind", "old-house"], ["door", "thunder", "wolf", "horse", "knock", "hit"]),
    sc("winery", "The Wizard of Wines", "The Martikovs · the blights", ["m-magic-forest", "m-moorland"], ["forest-night", "storm", "crow-field"], ["raven", "crow-flock", "twig", "leaves", "growl", "scream"]),
    sc("amber-temple", "The Amber Temple", "Mount Ghakis · the vestiges", ["m-lost-frontier", "m-oppressive-gloom", "m-unseen-horrors"], ["drone", "moor-wind", "whispers"], ["gong", "chains", "bones", "growl", "scream", "hit"]),
    sc("yester-hill", "Yester Hill", "The druids · the Gulthias tree", ["m-ritual", "m-drums-of-the-deep"], ["moor-wind", "storm", "chant", "bonfire"], ["thunder", "gong", "twig", "growl", "crow-flock", "scream"]),
    sc("werewolf-den", "Werewolf Den", "The cave in the hills", ["m-drums-of-the-deep", "m-unseen-horrors"], ["mine", "forest-night", "campfire"], ["wolf", "growl", "chains", "gore", "scream", "hit"]),
    sc("strahd", "Strahd von Zarovich", "When the Devil himself appears", ["m-unholy-knight", "m-toccata", "m-five-armies"], ["storm", "heartbeat", "whispers"], ["thunder", "wolf", "growl", "violins", "scream", "hit"], 1),
    sc("barovia-roads", "Barovian Roads", "Travel between chapters", ["m-myst-on-the-moor", "m-dark-times", "m-lost-frontier"], ["forest-night", "moor-wind", "crickets"], ["wolf", "owl", "raven", "horse", "twig", "leaves"], 1),
    { ...sc("barovia-combat", "Barovian Combat", "Drop in for any fight", ["m-five-armies", "m-unholy-knight", "m-drums-of-the-deep"], ["heartbeat", "storm"], ["growl", "scream", "gore", "hit", "thunder"], 0), triggers: ["b:sword", "b:arrow", ...P("growl", "scream", "gore", "hit", "thunder")] },
  ],
};

/** The campaigns that come with DM Board. */
export const PRESETS: Campaign[] = [CROOKED_MOON, CURSE_OF_STRAHD];
export const presetOf = (id: string) => PRESETS.find((p) => p.id === id);
/** Saved scenes from an older version do not know the newer ready-made campaigns: add the ones that are missing. */
export function withPresets(saved: ScenesState): ScenesState {
  const missing = PRESETS.filter((p) => !saved.campaigns.some((c) => c.id === p.id));
  return missing.length ? { ...saved, campaigns: [...saved.campaigns, ...missing] } : saved;
}

export const DEFAULT_SCENES: ScenesState = { version: 1, campaigns: PRESETS, activeCampaign: CROOKED_MOON.id, activeScene: CROOKED_MOON.scenes[0].id };
export const sceneUid = () => Math.random().toString(36).slice(2, 9);
