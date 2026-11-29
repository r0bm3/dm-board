import { useEffect, useState } from "react";

/**
 * Full screen for the map. Where the browser allows it the whole page goes full screen; where
 * it does not (an embedded page, an iPhone) `on` still flips, so the map can fill the window.
 */
export function useFullscreen() {
  const [on, setOn] = useState(false);
  const native = typeof document !== "undefined" && !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen;
  useEffect(() => {
    const left = () => { if (!document.fullscreenElement) setOn(false); };
    document.addEventListener("fullscreenchange", left);
    return () => { document.removeEventListener("fullscreenchange", left); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, []);
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.fullscreenElement) setOn(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [on]);
  const toggle = () => {
    if (on) { setOn(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
    else { setOn(true); if (native) document.documentElement.requestFullscreen().catch(() => {}); }
  };
  return { on, toggle, native };
}
