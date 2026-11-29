import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BASE_COLORS, COLOR_KEYS, DEFAULT_THEME, PRESETS, contrast, colorsFor, type ColorKey, type Theme, type ThemeMode } from "@shared/theme";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMessage, fileUrl, uploadAsset } from "@/lib/api";
import { compressImage } from "@/lib/image";
import { applyTheme } from "@/lib/theme";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, ImagePlus, Loader2, Palette, RotateCcw, Save, Trash2 } from "lucide-react";

const LABELS: Record<ColorKey, { label: string; help: string }> = {
  accent: { label: "Highlight", help: "Buttons, the active page, whatever is playing or selected." },
  background: { label: "Background", help: "The page behind the panels. The sidebar is a shade of it." },
  panel: { label: "Panels", help: "Panels, menus and fields. Borders are worked out from it." },
  text: { label: "Text", help: "Lettering. Secondary text is a softer shade of it." },
};
const CUSTOM = "custom";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const presetOf = (t: Theme) => PRESETS.find((p) => same(colorsFor({ ...t, dark: p.dark, light: p.light }, "dark"), colorsFor(t, "dark")) && same(colorsFor({ ...t, dark: p.dark, light: p.light }, "light"), colorsFor(t, "light")))?.id ?? CUSTOM;

/** One colour: a swatch that opens the system colour picker, and the hex value to type or paste. */
function ColorField({ mode, name, value, overridden, onChange, onReset }: { mode: ThemeMode; name: ColorKey; value: string; overridden: boolean; onChange: (v: string) => void; onReset: () => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const id = `${mode}-${name}`;
  const bad = !/^#[0-9a-fA-F]{6}$/.test(text);
  return (
    <div className="space-y-1" data-testid={`field-color-${id}`}>
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={`theme-${id}`} className="text-sm font-medium">{LABELS[name].label}</Label>
        {overridden && (
          <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={onReset} data-testid={`button-default-${id}`}>
            <RotateCcw className="h-3 w-3" />Use the default
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${LABELS[name].label}, ${mode} mode: pick a colour`}
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1" data-testid={`input-swatch-${id}`} />
        <Input id={`theme-${id}`} value={text} spellCheck={false} maxLength={7} aria-invalid={bad} className="w-28 font-mono text-sm"
          onChange={(e) => { const v = e.target.value.trim(); setText(v); if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v.toLowerCase()); }}
          onBlur={() => setText(value)} data-testid={`input-color-${id}`} />
      </div>
      <p className="text-xs text-muted-foreground">{LABELS[name].help}</p>
    </div>
  );
}

function Range({ id, label, value, min, max, unit, help, onChange }: { id: string; label: string; value: number; min: number; max: number; unit: string; help: string; onChange: (v: number) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-sm font-medium">{label}</Label>
        <span className="tabular font-mono text-xs text-muted-foreground" data-testid={`text-${id}`}>{value}{unit}</span>
      </div>
      <Slider value={[value]} min={min} max={max} step={1} onValueChange={([v]) => onChange(v)} aria-label={label} data-testid={`slider-${id}`} />
      <p className="text-xs text-muted-foreground">{help}</p>
    </div>
  );
}

export function ThemePanel() {
  const { toast } = useToast();
  const { data: saved } = useQuery<Theme>({ queryKey: ["/api/theme"], retry: false });
  const [draft, setDraft] = useState<Theme | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const theme = draft ?? saved ?? DEFAULT_THEME;
  const dirty = !!draft && !!saved && !same(draft, saved);

  // What is being edited shows straight away in this browser; leaving without saving puts the saved look back.
  useEffect(() => { if (draft) applyTheme(draft); }, [draft]);
  const latest = useRef(saved);
  latest.current = saved;
  useEffect(() => () => { if (latest.current) applyTheme(latest.current); }, []);

  const save = useMutation({
    mutationFn: async () => (await apiRequest("PUT", "/api/theme", theme)).json() as Promise<Theme>,
    onSuccess: (t) => { queryClient.setQueryData(["/api/theme"], t); setDraft(null); toast({ title: "Appearance saved", description: "Other devices pick it up the next time they load the board." }); },
    onError: async (e) => toast({ title: "Could not save", description: await errMessage(e), variant: "destructive" }),
  });

  const setColor = (mode: ThemeMode, key: ColorKey, value: string | undefined) => {
    const next = { ...theme[mode] };
    if (value === undefined || value === BASE_COLORS[mode][key]) delete next[key]; else next[key] = value;
    setDraft({ ...theme, [mode]: next });
  };
  const setImage = (patch: Partial<Theme["image"]>) => setDraft({ ...theme, image: { ...theme.image, ...patch } });

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const { file: small } = await compressImage(f, 2560, 0.82);
      const a = await uploadAsset(small, "background", { name: f.name.replace(/\.[^.]+$/, "") });
      setImage({ id: a.id });
    } catch (e) { toast({ title: "Could not add the image", description: await errMessage(e), variant: "destructive" }); }
    finally { setBusy(false); if (file.current) file.current.value = ""; }
  };

  const shown: ThemeMode = theme.mode === "system" ? (document.documentElement.classList.contains("dark") ? "dark" : "light") : theme.mode;
  const columns: ThemeMode[] = ["dark", "light"];

  return (
    <Panel title="Appearance" icon={<Palette className="h-4 w-4" />} testId="panel-theme" className="xl:col-span-2"
      actions={<>
        {dirty && <Button size="sm" variant="ghost" onClick={() => { setDraft(null); if (saved) applyTheme(saved); }} data-testid="button-theme-discard">Discard changes</Button>}
        <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()} data-testid="button-theme-save">
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save
        </Button>
      </>}>
      <p className="mb-4 text-xs text-muted-foreground">
        Colours, light or dark, and a picture behind the board. Changes show here as you make them; <strong className="font-medium text-foreground">Save</strong> keeps
        them for every device that opens this board. The player page and the table display always use the dark colours,
        because the map sits on black.
      </p>
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-3">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">Mode</Label>
            <Select value={theme.mode} onValueChange={(v) => setDraft({ ...theme, mode: v as Theme["mode"] })}>
              <SelectTrigger data-testid="select-theme-mode"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="dark" data-testid="option-theme-mode-dark">Dark</SelectItem>
                <SelectItem value="light" data-testid="option-theme-mode-light">Light</SelectItem>
                <SelectItem value="system" data-testid="option-theme-mode-system">Same as the device</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Same as the device follows each device's own light or dark setting.</p>
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">Colour set</Label>
            <Select value={presetOf(theme)} onValueChange={(v) => { const p = PRESETS.find((x) => x.id === v); if (p) setDraft({ ...theme, dark: { ...p.dark }, light: { ...p.light } }); }}>
              <SelectTrigger data-testid="select-theme-preset"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PRESETS.map((p) => <SelectItem key={p.id} value={p.id} data-testid={`option-theme-preset-${p.id}`}>{p.label}</SelectItem>)}
                <SelectItem value={CUSTOM} disabled data-testid="option-theme-preset-custom">Your own colours</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Fills in the colours for both modes. Change any of them afterwards.</p>
          </div>
          <div className="space-y-2 border-t border-border pt-4">
            <Label className="text-sm font-medium">Background image</Label>
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} data-testid="input-theme-image" />
            <div className="flex items-center gap-3">
              {theme.image.id
                ? <img src={fileUrl(theme.image.id)} alt="Current background" className="h-14 w-24 rounded-md border border-border object-cover" data-testid="img-theme-image" />
                : <div className="flex h-14 w-24 items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">None</div>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => file.current?.click()} data-testid="button-theme-image">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{theme.image.id ? "Replace" : "Choose an image"}
                </Button>
                {theme.image.id && <Button size="sm" variant="ghost" onClick={() => setImage({ id: null })} data-testid="button-theme-image-remove"><Trash2 className="h-4 w-4" />Remove</Button>}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Shown behind the DM's screens. It is stored in the database as WebP, at most 2560 pixels wide.</p>
          </div>
          {theme.image.id && (
            <div className="space-y-4">
              <Range id="theme-dim" label="Dim" value={theme.image.dim} min={0} max={95} unit="%" help="How much of the background colour is laid over the image." onChange={(v) => setImage({ dim: v })} />
              <Range id="theme-blur" label="Blur" value={theme.image.blur} min={0} max={30} unit=" px" help="Softens the image so it does not compete with the text." onChange={(v) => setImage({ blur: v })} />
              <Range id="theme-panels" label="Panel opacity" value={theme.image.panels} min={20} max={100} unit="%" help="Lower values let the image show through panels and the sidebar." onChange={(v) => setImage({ panels: v })} />
            </div>
          )}
        </div>
        {columns.map((mode) => {
          const c = colorsFor(theme, mode);
          const low = contrast(c.text, c.panel) < 4.5 || contrast(c.text, c.background) < 4.5;
          return (
            <div key={mode} className="space-y-4" data-testid={`group-theme-${mode}`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{mode === "dark" ? "Dark mode colours" : "Light mode colours"}</h3>
                {shown === mode && <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground" data-testid={`badge-theme-shown-${mode}`}>showing now</span>}
              </div>
              {COLOR_KEYS.map((k) => (
                <ColorField key={k} mode={mode} name={k} value={c[k]} overridden={!!theme[mode][k]} onChange={(v) => setColor(mode, k, v)} onReset={() => setColor(mode, k, undefined)} />
              ))}
              {low && (
                <p className="flex gap-1.5 text-xs text-amber-500" data-testid={`text-theme-contrast-${mode}`}>
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />The text colour is close to the background or the panels and will be hard to read.
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-5 border-t border-border pt-3">
        <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
          disabled={same(theme, DEFAULT_THEME)} onClick={() => setDraft({ ...DEFAULT_THEME, image: { ...DEFAULT_THEME.image } })} data-testid="button-theme-reset">
          <RotateCcw className="h-3 w-3" />Back to how DM Board came
        </button>
      </div>
    </Panel>
  );
}
