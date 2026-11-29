import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { MapToken, TableCharacter, TableState } from "@shared/schema";
import { API_BASE, queryClient } from "@/lib/queryClient";
import { imgProxy } from "@/components/Compendium";
import type { StageToken } from "@/components/MapStage";

export const fogUrl = (t?: Pick<TableState, "fogVersion"> | null) => (t ? `${API_BASE}/api/table/fog?v=${t.fogVersion}` : null);

/**
 * The shared table, kept current. The server pushes a line down an event stream on every
 * change; if the stream cannot be opened (some proxies hold it back) the page asks every
 * two seconds instead.
 */
export function useTable() {
  const [live, setLive] = useState(false);
  const { data } = useQuery<TableState>({ queryKey: ["/api/table"], refetchInterval: live ? 20000 : 2000 });
  useEffect(() => listen(setLive), []);
  return data;
}

// One stream per page, however many components read the table.
let stream: EventSource | null = null;
const listeners = new Set<(live: boolean) => void>();
function listen(fn: (live: boolean) => void) {
  listeners.add(fn);
  if (!stream && typeof EventSource !== "undefined") {
    stream = new EventSource(`${API_BASE}/api/table/stream`);
    stream.onmessage = () => { listeners.forEach((l) => l(true)); queryClient.invalidateQueries({ queryKey: ["/api/table"] }); };
    stream.onerror = () => listeners.forEach((l) => l(false));
  }
  return () => { listeners.delete(fn); if (!listeners.size) { stream?.close(); stream = null; } };
}

const hpOf = (c?: TableCharacter | null) => (c && c.hpMax ? Math.max(0, Math.min(1, (c.hpCurrent ?? c.hpMax) / c.hpMax)) : null);

/** Tokens as the map draws them. Characters sit above the fog; everything else below it. */
export function stageTokens(t: TableState, opts: { mine?: number | null; canMove: (tok: MapToken) => boolean; canSelect?: (tok: MapToken) => boolean }): StageToken[] {
  return t.tokens.map((tok) => {
    const c = tok.kind === "pc" ? t.party.find((p) => p.id === tok.memberId) : null;
    return {
      id: tok.id, name: c?.name ?? tok.name, x: tok.x, y: tok.y, img: imgProxy(c?.avatarUrl), color: tok.color,
      above: tok.kind === "pc", mine: tok.kind === "pc" && tok.memberId === opts.mine, movable: opts.canMove(tok), selectable: opts.canSelect?.(tok) ?? false, dim: !!tok.hidden, hp: hpOf(c),
    };
  });
}
