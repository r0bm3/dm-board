import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { CompendiumSyncStatus, DdbCampaign, DdbStatus } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMessage } from "@/lib/api";
import { fmtBytes } from "@/lib/image";
import { detectOS, OUTPUT_HELP } from "@/lib/platform";
import { Panel } from "@/components/Panel";
import { SoundCredits } from "@/components/Sounds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { KeyRound, Database, RefreshCw, Unlink, Loader2, BookOpen, Speaker, CheckCircle2, AlertTriangle, Power, MonitorSmartphone } from "lucide-react";

interface Stats { databaseBytes: number; audioBytes: number; audioCount: number; maps: { count: number; bytes: number }; imageCache: { count: number; bytes: number }; compendium: { count: number; compressedDetailBytes: number; tableBytes: number; indexBytes: number } }

function DdbLink() {
  const { toast } = useToast();
  const { data: st } = useQuery<DdbStatus>({ queryKey: ["/api/ddb/status"] });
  const camps = useQuery<DdbCampaign[]>({ queryKey: ["/api/ddb/campaigns"], enabled: !!st?.linked, retry: false });
  const [cookie, setCookie] = useState("");
  const inv = () => { queryClient.invalidateQueries({ queryKey: ["/api/ddb/status"] }); queryClient.invalidateQueries({ queryKey: ["/api/ddb/campaigns"] }); queryClient.invalidateQueries({ queryKey: ["/api/party"] }); };
  const fail = async (e: unknown) => toast({ title: "D&D Beyond", description: await errMessage(e), variant: "destructive" });
  const link = useMutation({ mutationFn: () => apiRequest("POST", "/api/ddb/link", { cookie }), onSuccess: () => { setCookie(""); inv(); toast({ title: "D&D Beyond account linked" }); }, onError: fail });
  const unlink = useMutation({ mutationFn: () => apiRequest("DELETE", "/api/ddb/link"), onSuccess: inv });
  const pick = useMutation({ mutationFn: (c: DdbCampaign) => apiRequest("POST", "/api/ddb/campaign", { id: c.id, name: c.name }), onSuccess: () => { inv(); toast({ title: "Campaign selected", description: "Characters imported into your party." }); }, onError: fail });
  const sync = useMutation({ mutationFn: () => apiRequest("POST", "/api/ddb/sync"), onSuccess: () => { inv(); toast({ title: "Party synced" }); }, onError: fail });

  return (
    <Panel title="D&D Beyond account" icon={<KeyRound className="h-4 w-4" />} testId="panel-ddb">
      {st?.linked ? (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-[hsl(var(--chart-2))]" />Linked{st.username ? <> as <span className="font-semibold">{st.username}</span></> : null}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={st.campaignId ? String(st.campaignId) : undefined} onValueChange={(v) => { const c = camps.data?.find((x) => String(x.id) === v); if (c) pick.mutate(c); }}>
              <SelectTrigger className="h-9 w-72" data-testid="select-ddb-campaign"><SelectValue placeholder={camps.isLoading ? "Loading campaigns…" : "Choose a campaign"} /></SelectTrigger>
              <SelectContent>{(camps.data ?? []).map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}{c.dmUsername ? ` · DM ${c.dmUsername}` : ""}</SelectItem>)}</SelectContent>
            </Select>
            <Button size="sm" variant="secondary" onClick={() => sync.mutate()} disabled={!st.campaignId || sync.isPending} data-testid="button-ddb-sync">{sync.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}<span className="ml-1">Sync party</span></Button>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => unlink.mutate()} data-testid="button-ddb-unlink"><Unlink className="mr-1 h-4 w-4" />Unlink</Button>
          </div>
          {camps.error && <p className="text-xs text-destructive">Couldn't load campaigns — the session may have expired. Unlink and paste a fresh cookie.</p>}
          {st.lastError && <p className="flex items-center gap-1 text-xs text-destructive"><AlertTriangle className="h-3.5 w-3.5" />{st.lastError}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">D&D Beyond has no public login API, so the app uses your browser session cookie. It's stored only in this app's server database and is never sent back to the browser.</p>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
            <li>In Firefox, sign in at dndbeyond.com.</li>
            <li>Press F12 (⌥⌘I on macOS) → Storage → Cookies → https://www.dndbeyond.com.</li>
            <li>Copy the value of <span className="font-mono text-foreground">CobaltSession</span> and paste it below.</li>
          </ol>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (cookie.trim()) link.mutate(); }}>
            <Input type="password" value={cookie} onChange={(e) => setCookie(e.target.value)} placeholder="CobaltSession value" autoComplete="off" data-testid="input-ddb-cookie" />
            <Button type="submit" disabled={!cookie.trim() || link.isPending} data-testid="button-ddb-link">{link.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Link"}</Button>
          </form>
        </div>
      )}
    </Panel>
  );
}

function CompendiumSync() {
  const { data: st } = useQuery<CompendiumSyncStatus>({ queryKey: ["/api/compendium/status"], refetchInterval: (q) => (q.state.data?.state === "syncing" ? 1000 : false) });
  const start = useMutation({ mutationFn: () => apiRequest("POST", "/api/compendium/sync"), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/compendium/status"] }) });
  const busy = st?.state === "syncing";
  return (
    <Panel title="Compendium cache" icon={<BookOpen className="h-4 w-4" />} testId="panel-compendium-sync">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">Copies monsters, items and spells you can access on D&D Beyond into the local SQLite database for instant search. Link your account first to include purchased books (like The Crooked Moon).</p>
        <p className="font-mono text-xs">{st?.counts ? `${st.counts.monster.toLocaleString()} monsters · ${st.counts.item.toLocaleString()} items · ${st.counts.spell.toLocaleString()} spells` : "—"}{st?.access ? ` · ${st.access === "account" ? "your account" : "free content"}` : ""}</p>
        {busy && <><Progress value={(st?.progress ?? 0) * 100} /><p className="text-xs text-muted-foreground">{st?.phase}</p></>}
        {st?.error && <p className="text-xs text-destructive">{st.error}</p>}
        <Button size="sm" className="self-start" onClick={() => start.mutate()} disabled={busy} data-testid="button-compendium-sync">{busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />}{busy ? "Syncing…" : "Sync now"}</Button>
      </div>
    </Panel>
  );
}

function StoragePanel() {
  const { data: s } = useQuery<Stats>({ queryKey: ["/api/storage"] });
  const vac = useMutation({ mutationFn: () => apiRequest("POST", "/api/storage/vacuum"), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/storage"] }) });
  const row = (k: string, v: string) => <div className="flex justify-between gap-4 border-b border-border py-1.5 text-sm last:border-0"><span className="text-muted-foreground">{k}</span><span className="font-mono">{v}</span></div>;
  return (
    <Panel title="Storage" icon={<Database className="h-4 w-4" />} testId="panel-storage" actions={<Button size="sm" variant="secondary" onClick={() => vac.mutate()} disabled={vac.isPending} data-testid="button-vacuum">Compact</Button>}>
      {s ? <div>
        {row("Database file", fmtBytes(s.databaseBytes))}
        {row(`Maps (${s.maps.count}, WebP)`, fmtBytes(s.maps.bytes))}
        {row(`Compendium (${s.compendium.count.toLocaleString()})`, `${fmtBytes(s.compendium.tableBytes)} + ${fmtBytes(s.compendium.indexBytes)} index`)}
        {row(`Image cache (${s.imageCache.count})`, fmtBytes(s.imageCache.bytes))}
        {row(`Uploaded audio (${s.audioCount})`, fmtBytes(s.audioBytes))}
      </div> : <Loader2 className="h-4 w-4 animate-spin" />}
    </Panel>
  );
}

function AudioHelp() {
  const os = detectOS(); const h = OUTPUT_HELP[os === "macos" || os === "linux" ? os : "macos"];
  const other = OUTPUT_HELP[os === "linux" ? "macos" : "linux"];
  return (
    <Panel title="Audio output (USB-C · HDMI · AirPlay)" icon={<Speaker className="h-4 w-4" />} testId="panel-audio-help" actions={<SoundCredits />}>
      <div className="grid gap-4 sm:grid-cols-2">
        {[h, other].map((x) => (
          <div key={x.title}><p className="mb-1 text-sm font-semibold">{x.title}</p><ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{x.steps.map((s) => <li key={s}>{s}</li>)}</ul></div>
        ))}
      </div>
    </Panel>
  );
}

interface Health { app: string; packaged: boolean; version: string; dataDir: string | null }

/** Only shown inside the desktop bundle, which runs without a Dock icon. */
function DesktopApp() {
  const { data: h } = useQuery<Health>({ queryKey: ["/api/health"], retry: false });
  const [stopped, setStopped] = useState(false);
  const quit = useMutation({ mutationFn: () => apiRequest("POST", "/api/quit"), onSuccess: () => setStopped(true) });
  if (!h?.packaged) return null;
  return (
    <Panel title="Desktop app" icon={<MonitorSmartphone className="h-4 w-4" />} testId="panel-desktop"
      actions={<Button size="sm" variant="destructive" onClick={() => quit.mutate()} disabled={quit.isPending || stopped} data-testid="button-quit"><Power className="mr-1.5 h-3.5 w-3.5" />Quit DM Board</Button>}>
      {stopped ? (
        <p className="text-sm" data-testid="text-stopped">DM Board has stopped. You can close this tab. Open the app again from Applications to restart it.</p>
      ) : (
        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p>Version <span className="font-mono text-foreground" data-testid="text-version">{h.version}</span>. DM Board runs in the background and shows no Dock icon. Opening it again from Applications brings this page back; closing the tab leaves it running until you quit here.</p>
          {h.dataDir && <p>Your maps, sounds, and D&amp;D Beyond cache are stored in <span className="break-all font-mono text-foreground" data-testid="text-datadir">{h.dataDir}</span></p>}
        </div>
      )}
    </Panel>
  );
}

export default function SettingsPage() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <DdbLink />
      <CompendiumSync />
      <AudioHelp />
      <StoragePanel />
      <DesktopApp />
    </div>
  );
}
