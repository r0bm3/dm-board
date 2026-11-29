import { API_BASE } from "./queryClient";

export const fileUrl = (id: number) => `${API_BASE}/api/assets/${id}/file`;

export async function uploadAsset(file: File, kind: "map" | "audio" | "background", opts: { name?: string; category?: string; loop?: boolean } = {}) {
  const qs = new URLSearchParams({ kind, name: opts.name || file.name.replace(/\.[^.]+$/, ""), category: opts.category || "Custom", loop: opts.loop ? "1" : "0" });
  const res = await fetch(`${API_BASE}/api/assets?${qs}`, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.message || res.statusText);
  return res.json();
}

export async function errMessage(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  const json = m.replace(/^\d+:\s*/, "");
  try { return JSON.parse(json).message ?? json; } catch { return json; }
}
