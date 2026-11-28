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

export const DEFAULT_SCENES: ScenesState = { version: 1, campaigns: [CROOKED_MOON], activeCampaign: CROOKED_MOON.id, activeScene: CROOKED_MOON.scenes[0].id };
export const sceneUid = () => Math.random().toString(36).slice(2, 9);
