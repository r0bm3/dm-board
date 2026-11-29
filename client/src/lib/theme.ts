import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { themeCss, type Theme } from "@shared/theme";
import { fileUrl } from "./api";

let current: Theme["mode"] = "dark";
const light = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
const setClass = () => {
  const dark = current === "dark" || (current === "system" && !light?.matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.classList.toggle("light", !dark);
};
light?.addEventListener?.("change", setClass);

/** Put a theme on the page. Used for the saved theme and for the preview while editing. */
export function applyTheme(theme: Theme) {
  let el = document.getElementById("theme-live") as HTMLStyleElement | null;
  if (!el) { el = document.createElement("style"); el.id = "theme-live"; document.head.appendChild(el); }
  el.textContent = themeCss(theme, fileUrl);
  // The stylesheet that painted the first frame may be older than this theme.
  document.getElementById("theme-css")?.remove();
  current = theme.mode;
  setClass();
}

/** Keeps the page in the saved theme. */
export function ThemeHost() {
  const { data } = useQuery<Theme>({ queryKey: ["/api/theme"], retry: false });
  useEffect(() => { if (data) applyTheme(data); }, [data]);
  return null;
}
