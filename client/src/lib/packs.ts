import pack from "@/data/folk-horror.json";
import { BUILTIN_SOUNDS, audio, playBuiltin } from "@/lib/audio";
import { fileUrl } from "@/lib/api";
import type { AssetMeta } from "@shared/schema";

export type SoundGroup = "Music" | "Ambience" | "Creatures" | "Foley" | "Stingers";
export interface PackSound { id: string; name: string; group: SoundGroup; loop: boolean; file: string; duration: number | string; credit: { title: string; author: string; url: string; license: string } }
export const PACK: PackSound[] = pack as PackSound[];
export const PACK_NAME = "Folk Horror Pack";
export const packUrl = (file: string) => `./packs/folk-horror/${file}`;

export interface SoundRef { ref: string; name: string; kind: "Music" | "Ambience" | "Trigger"; loop: boolean; source: string; group: string }

const builtinKind = (g: string, loop: boolean): SoundRef["kind"] => (loop ? "Ambience" : "Trigger");

/** Every sound the board knows about, as refs */
export function allSounds(files: AssetMeta[]): SoundRef[] {
  return [
    ...PACK.map((p) => ({ ref: `p:${p.id}`, name: p.name, loop: p.loop, kind: p.group === "Music" ? "Music" as const : p.loop ? "Ambience" as const : "Trigger" as const, source: PACK_NAME, group: p.group })),
    ...BUILTIN_SOUNDS.map((b) => ({ ref: `b:${b.id}`, name: b.name, loop: b.loop, kind: builtinKind(b.group, b.loop), source: "Synth (built-in)", group: b.group })),
    ...files.map((f) => ({ ref: `f:${f.id}`, name: f.name, loop: !!f.loop, kind: (/music/i.test(f.category) ? "Music" : f.loop ? "Ambience" : "Trigger") as SoundRef["kind"], source: "Your uploads", group: f.category })),
  ];
}

export function resolve(ref: string, files: AssetMeta[]): SoundRef | null {
  const [t, id] = [ref.slice(0, 1), ref.slice(2)];
  if (t === "p") { const p = PACK.find((x) => x.id === id); return p ? { ref, name: p.name, loop: p.loop, kind: p.group === "Music" ? "Music" : p.loop ? "Ambience" : "Trigger", source: PACK_NAME, group: p.group } : null; }
  if (t === "b") { const b = BUILTIN_SOUNDS.find((x) => x.id === id); return b ? { ref, name: b.name, loop: b.loop, kind: builtinKind(b.group, b.loop), source: "Synth (built-in)", group: b.group } : null; }
  if (t === "f") { const f = files.find((x) => String(x.id) === id); return f ? { ref, name: f.name, loop: !!f.loop, kind: f.loop ? "Ambience" : "Trigger", source: "Your uploads", group: f.category } : null; }
  return null;
}

/** Start a ref (always starts; for loops use toggle) */
export function startRef(ref: string, files: AssetMeta[], vol = 1, fadeIn = 0) {
  const t = ref.slice(0, 1), id = ref.slice(2);
  if (t === "b") { if (!audio.isPlaying(ref)) playBuiltin(id, vol); return; }
  if (t === "p") { const p = PACK.find((x) => x.id === id); if (p) audio.playFile(ref, p.name, packUrl(p.file), p.loop, vol, { fadeIn }); return; }
  if (t === "f") { const f = files.find((x) => String(x.id) === id); if (f) audio.playFile(ref, f.name, fileUrl(f.id), !!f.loop, vol, { fadeIn }); }
}
export function toggleRef(ref: string, files: AssetMeta[], vol = 1, fadeIn = 0) {
  const s = resolve(ref, files);
  if (s?.loop && audio.isPlaying(ref)) { audio.stop(ref); return; }
  startRef(ref, files, vol, fadeIn);
}
