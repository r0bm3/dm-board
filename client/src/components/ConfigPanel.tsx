import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, Power, RotateCcw, Save, SlidersHorizontal } from "lucide-react";

interface Field {
  key: string; group: string; label: string; help: string; kind: "choice" | "toggle" | "text" | "number"; default: string;
  options?: { value: string; label: string }[]; custom?: { label: string; placeholder: string };
  on?: string; off?: string; placeholder?: string; min?: number; max?: number; warning?: string;
  value: string; set: boolean;
}
interface Config { file: string | null; editable: boolean; reason: string | null; pending: boolean; fields: Field[]; other: { key: string; value: string }[] }

const CUSTOM = "__custom__";
const id = (f: Field) => f.key.replace(/^DMBOARD_/, "").toLowerCase().replace(/_/g, "-");
const listed = (f: Field, v: string) => !!f.options?.some((o) => o.value === v);

/** One setting: a dropdown for a fixed list, a checkbox for on/off, a text box where the value is free. */
function FieldRow({ f, value, custom, error, disabled, onChange, onCustom }: {
  f: Field; value: string; custom: boolean; error?: string; disabled: boolean; onChange: (v: string) => void; onCustom: (on: boolean) => void;
}) {
  const changed = value !== f.default;
  const reset = changed && !disabled && f.kind !== "toggle" && (
    <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
      onClick={() => { onCustom(false); onChange(f.default); }} data-testid={`button-default-${id(f)}`}>
      <RotateCcw className="h-3 w-3" />Use the default
    </button>
  );
  const notes = (
    <>
      <p className="text-xs text-muted-foreground">{f.help}</p>
      {f.warning && changed && <p className="flex gap-1.5 text-xs text-amber-500" data-testid={`text-warning-${id(f)}`}><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{f.warning}</p>}
      {error && <p className="text-xs text-destructive" data-testid={`text-error-${id(f)}`}>{error}</p>}
    </>
  );

  if (f.kind === "toggle") {
    return (
      <div className="flex gap-3" data-testid={`field-${id(f)}`}>
        <Checkbox id={`cfg-${id(f)}`} className="mt-0.5" checked={value === f.on} disabled={disabled} onCheckedChange={(c) => onChange(c === true ? f.on! : f.off!)} data-testid={`checkbox-${id(f)}`} />
        <div className="min-w-0 space-y-1">
          <Label htmlFor={`cfg-${id(f)}`} className="text-sm font-medium leading-5">{f.label}</Label>
          {notes}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5" data-testid={`field-${id(f)}`}>
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={`cfg-${id(f)}`} className="text-sm font-medium">{f.label}</Label>
        {reset}
      </div>
      {f.kind === "choice" ? (
        <>
          <Select value={custom ? CUSTOM : value} disabled={disabled} onValueChange={(v) => { if (v === CUSTOM) { onCustom(true); onChange(""); } else { onCustom(false); onChange(v); } }}>
            <SelectTrigger id={`cfg-${id(f)}`} data-testid={`select-${id(f)}`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {f.options!.map((o) => <SelectItem key={o.value} value={o.value} data-testid={`option-${id(f)}-${o.value}`}>{o.label}{o.value === f.default ? " (default)" : ""}</SelectItem>)}
              {f.custom && <SelectItem value={CUSTOM} data-testid={`option-${id(f)}-custom`}>{f.custom.label}…</SelectItem>}
            </SelectContent>
          </Select>
          {custom && f.custom && <Input value={value} disabled={disabled} placeholder={f.custom.placeholder} onChange={(e) => onChange(e.target.value)} className="font-mono text-xs" spellCheck={false} autoComplete="off" data-testid={`input-${id(f)}`} />}
        </>
      ) : (
        <Input id={`cfg-${id(f)}`} value={value} disabled={disabled} inputMode={f.kind === "number" ? "numeric" : undefined}
          placeholder={f.placeholder ?? f.default} onChange={(e) => onChange(f.kind === "number" ? e.target.value.replace(/[^\d]/g, "") : e.target.value)}
          className={f.kind === "number" ? "w-32 font-mono" : "font-mono text-xs"} spellCheck={false} autoComplete="off" data-testid={`input-${id(f)}`} />
      )}
      {notes}
    </div>
  );
}

export function ConfigPanel({ canQuit }: { canQuit: boolean }) {
  const { toast } = useToast();
  const { data: cfg } = useQuery<Config>({ queryKey: ["/api/config"], retry: false, staleTime: 0 });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stopped, setStopped] = useState(false);

  const load = (c: Config) => {
    setDraft(Object.fromEntries(c.fields.map((f) => [f.key, f.value])));
    setCustom(Object.fromEntries(c.fields.map((f) => [f.key, f.kind === "choice" && !!f.custom && !listed(f, f.value)])));
    setErrors({});
  };
  useEffect(() => { if (cfg) load(cfg); }, [cfg]);

  const changed = (cfg?.fields ?? []).filter((f) => draft[f.key] !== undefined && draft[f.key].trim() !== f.value);
  const save = useMutation({
    mutationFn: () => apiRequest("PUT", "/api/config", { values: Object.fromEntries(changed.map((f) => [f.key, draft[f.key].trim() || f.default])) }),
    onSuccess: async (r) => {
      const saved = await r.json();
      queryClient.setQueryData(["/api/config"], saved);
      toast({ title: "Settings saved", description: saved.note ?? "They take effect the next time DM Board starts." });
    },
    onError: (e) => {
      let body: { message?: string; errors?: Record<string, string> } = {};
      try { body = JSON.parse(String((e as Error).message).replace(/^\d+:\s*/, "")); } catch { body = { message: String((e as Error).message) }; }
      setErrors(body.errors ?? {});
      toast({ title: "Not saved", description: body.message ?? "Something went wrong.", variant: "destructive" });
    },
  });
  const quit = useMutation({ mutationFn: () => apiRequest("POST", "/api/quit"), onSuccess: () => setStopped(true) });

  if (!cfg) return null;
  const groups = cfg.fields.map((f) => f.group).filter((g, i, all) => all.indexOf(g) === i);
  const disabled = !cfg.editable || save.isPending;

  return (
    <Panel title="Start-up settings" icon={<SlidersHorizontal className="h-4 w-4" />} testId="panel-config" className="xl:col-span-2"
      actions={cfg.editable ? (
        <>
          {changed.length > 0 && <Button size="sm" variant="ghost" onClick={() => load(cfg)} disabled={save.isPending} data-testid="button-config-discard">Discard changes</Button>}
          <Button size="sm" onClick={() => save.mutate()} disabled={!changed.length || save.isPending} data-testid="button-config-save"><Save className="mr-1.5 h-3.5 w-3.5" />Save</Button>
        </>
      ) : undefined}>
      <div className="space-y-4">
        <p className="text-xs text-muted-foreground">
          How DM Board starts on this computer. {cfg.file && <>Saved in <span className="break-all font-mono text-foreground" data-testid="text-config-file">{cfg.file}</span>, which can also be edited by hand. </>}
          Changes take effect the next time DM Board starts.
        </p>
        {cfg.reason && <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs" data-testid="text-config-locked">{cfg.reason}</p>}
        {stopped ? (
          <p className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm" data-testid="text-config-stopped">DM Board has stopped. Open it again to start with the new settings; you can close this tab.</p>
        ) : cfg.pending && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2" data-testid="banner-config-pending">
            <p className="text-sm">Saved settings are waiting: quit DM Board and open it again to use them.</p>
            {canQuit && <Button size="sm" variant="secondary" onClick={() => quit.mutate()} disabled={quit.isPending} data-testid="button-config-quit"><Power className="mr-1.5 h-3.5 w-3.5" />Quit DM Board now</Button>}
          </div>
        )}
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
          {groups.map((g) => (
            <fieldset key={g} className="min-w-0 space-y-4" data-testid={`group-${g.toLowerCase().replace(/\s+/g, "-")}`}>
              <legend className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g}</legend>
              {cfg.fields.filter((f) => f.group === g).map((f) => (
                <FieldRow key={f.key} f={f} value={draft[f.key] ?? f.value} custom={!!custom[f.key]} error={errors[f.key]} disabled={disabled}
                  onChange={(v) => { setDraft((d) => ({ ...d, [f.key]: v })); setErrors((e) => { const { [f.key]: _gone, ...rest } = e; return rest; }); }}
                  onCustom={(on) => setCustom((c) => ({ ...c, [f.key]: on }))} />
              ))}
            </fieldset>
          ))}
        </div>
        {cfg.other.length > 0 && (
          <div className="space-y-1 border-t border-border pt-3 text-xs text-muted-foreground" data-testid="list-config-other">
            <p>Also set in the file, and left as they are (Let's Encrypt is set up under Other devices):</p>
            {cfg.other.map((o) => <p key={o.key} className="break-all font-mono text-foreground">{o.key}={o.value}</p>)}
          </div>
        )}
      </div>
    </Panel>
  );
}
