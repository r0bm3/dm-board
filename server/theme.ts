// Appearance: one theme for the whole board, kept in the settings table.
import type { Express } from "express";
import { DEFAULT_THEME, themeCss, themeSchema, type Theme } from "@shared/theme";
import { storage } from "./storage";
import { roleOf } from "./network";

function read(): Theme {
  const p = themeSchema.safeParse(storage.getSetting("theme"));
  const t = p.success ? p.data : DEFAULT_THEME;
  // The image may have been deleted since.
  if (t.image.id && storage.getAsset(t.image.id)?.kind !== "background") return { ...t, image: { ...t.image, id: null } };
  return t;
}

export function registerTheme(app: Express) {
  app.get("/api/theme", (_req, res) => res.json(read()));

  // Linked from index.html so the first paint already has the right colours. Open to
  // devices that have not signed in yet (it holds colours, nothing else), which also
  // themes the access-code prompt.
  app.get("/api/theme.css", (_req, res) => {
    res.type("text/css");
    res.setHeader("Cache-Control", "no-cache");
    res.send(themeCss(read(), (id) => `assets/${id}/file`));
  });

  app.put("/api/theme", (req, res) => {
    // Players may read the theme (their page uses its colours), not change it.
    if (roleOf(req) === "player") return res.status(403).json({ message: "Only the DM can do that.", code: "DM_ONLY" });
    const p = themeSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ message: "That is not a valid theme: " + p.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ") });
    const theme = p.data;
    if (theme.image.id && storage.getAsset(theme.image.id)?.kind !== "background") return res.status(400).json({ message: "The background image was not found. Upload it again." });
    storage.setSetting("theme", theme);
    // Only the image in use is kept.
    for (const a of storage.listAssets("background")) if (a.id !== theme.image.id) storage.deleteAsset(a.id);
    res.json(theme);
  });
}
