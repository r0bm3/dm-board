import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PlayerViewState } from "@shared/schema";
import { queryClient } from "@/lib/queryClient";
import { MapStage } from "@/components/MapStage";

/** Full-screen view for a TV / second display (HDMI, AirPlay mirroring). No DM controls. */
export default function PlayerView() {
  const { data: ver } = useQuery<{ updatedAt: number }>({ queryKey: ["/api/player/version"], refetchInterval: 1200 });
  const { data: st } = useQuery<PlayerViewState>({ queryKey: ["/api/player"] });
  const [banner, setBanner] = useState<PlayerViewState["banner"]>(null);
  useEffect(() => { if (ver && st && ver.updatedAt !== st.updatedAt) queryClient.invalidateQueries({ queryKey: ["/api/player"] }); }, [ver, st]);
  useEffect(() => {
    if (!st?.banner || Date.now() - st.banner.at > 20000) return;
    setBanner(st.banner);
    const t = setTimeout(() => setBanner(null), 12000);
    return () => clearTimeout(t);
  }, [st?.banner?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="fixed inset-0 bg-black" data-testid="player-view" onDoubleClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>
      {st?.mapId ? (
        <MapStage mapId={st.mapId} fog={st.fog} fogEnabled={st.fogEnabled} fogOpacity={1} grid={st.grid} interactive={false} />
      ) : (
        <div className="grid h-full place-items-center text-center">
          <div>
            <p className="font-display text-xl text-foreground/80">The tale is about to begin…</p>
            <p className="mt-2 text-xs text-muted-foreground">Waiting for the DM to send a map. Double-click for full screen.</p>
          </div>
        </div>
      )}
      {banner && (
        <div className="pointer-events-none absolute inset-x-0 bottom-10 flex justify-center px-6">
          <div className="animate-slidein max-w-3xl rounded-lg border border-primary/50 bg-black/80 px-6 py-4 text-center font-display text-xl text-foreground shadow-2xl" data-testid="player-banner">{banner.text}</div>
        </div>
      )}
    </div>
  );
}
