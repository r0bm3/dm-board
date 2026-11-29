import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { CompendiumSyncStatus, DdbCampaign, DdbStatus } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMessage } from "@/lib/api";
import { fmtBytes } from "@/lib/image";
import { detectOS, OUTPUT_HELP } from "@/lib/platform";
import { Panel } from "@/components/Panel";
import { ConfigPanel } from "@/components/ConfigPanel";
import { ThemePanel } from "@/components/ThemePanel";
import { SoundCredits } from "@/components/Sounds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { KeyRound, Database, RefreshCw, Unlink, Loader2, BookOpen, Speaker, CheckCircle2, AlertTriangle, Power, MonitorSmartphone, Network, Copy, Check, ShieldCheck } from "lucide-react";
import { Switch } from "@/components/ui/switch";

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

interface Health { app: string; packaged: boolean; version: string; dataDir: string | null; os?: string; packaging?: string; logFile?: string | null; canQuit?: boolean }

/** How the app is started again differs per system; the server says which one it runs on. */
function desktopNotes(h: Health) {
  if (h.packaging === "windows-installer") return { where: "the Start Menu", about: "DM Board runs in the background and has no window of its own." };
  if (h.packaging === "flatpak") return { where: "the applications menu", about: "DM Board runs in the background inside its Flatpak sandbox and has no window of its own." };
  if (h.packaging === "macos-app") return { where: "Applications", about: "DM Board runs in the background and shows no Dock icon." };
  return { where: "where you started it", about: "DM Board runs in the background and has no window of its own." };
}

/** Only shown for the desktop packages, which run without a window of their own. */
function DesktopApp() {
  const { data: h } = useQuery<Health>({ queryKey: ["/api/health"], retry: false });
  const [stopped, setStopped] = useState(false);
  const quit = useMutation({ mutationFn: () => apiRequest("POST", "/api/quit"), onSuccess: () => setStopped(true) });
  if (!h?.packaged) return null;
  const n = desktopNotes(h);
  return (
    <Panel title="Desktop app" icon={<MonitorSmartphone className="h-4 w-4" />} testId="panel-desktop"
      actions={h.canQuit ? <Button size="sm" variant="destructive" onClick={() => quit.mutate()} disabled={quit.isPending || stopped} data-testid="button-quit"><Power className="mr-1.5 h-3.5 w-3.5" />Quit DM Board</Button> : undefined}>
      {stopped ? (
        <p className="text-sm" data-testid="text-stopped">DM Board has stopped. You can close this tab. Open the app again from {n.where} to restart it.</p>
      ) : (
        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p>Version <span className="font-mono text-foreground" data-testid="text-version">{h.version}</span>. {n.about} Opening it again from {n.where} brings this page back; closing the tab leaves it running until you quit{h.canQuit ? " here" : " on the computer it runs on"}.</p>
          {h.dataDir && <p>Your maps, sounds, and D&amp;D Beyond cache are stored in <span className="break-all font-mono text-foreground" data-testid="text-datadir">{h.dataDir}</span></p>}
          {h.logFile && <p>Log: <span className="break-all font-mono text-foreground" data-testid="text-logfile">{h.logFile}</span></p>}
          {!h.canQuit && <p data-testid="text-remote-quit">You are using this board from another device, so it can only be stopped on the computer it runs on.</p>}
        </div>
      )}
    </Panel>
  );
}

interface NetworkInfo {
  lan: boolean; lanFixedByConfig: boolean; canToggle: boolean; port: number; policy: "open" | "code" | "strict"; hostname: string;
  localUrl: string; urls: string[]; plainUrls: string[]; code: string | null; joinUrls: string[]; playerCode: string | null; playerUrls: string[]; screenUrls: string[];
  tls: { selfSigned: boolean; fingerprint: string; expires: string; names: string[] } | null; devices: number;
  client: { local: boolean; address: string; secure: boolean };
  namedCertificate: string | null;
  acme: {
    available: boolean; configured: boolean; fixedByConfig: boolean; domain: string; email: string; challenge: "duckdns" | "cloudflare" | "http";
    directory: string; setAddress: boolean; hasToken: boolean; httpPort: number; state: "off" | "pending" | "working" | "active" | "error"; step: string; error: string;
    certificate: { issuer: string; expires: string; renewAfter: string; trusted: boolean } | null;
  };
}

function CopyRow({ label, value, testId }: { label: string; value: string; testId: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* not available on plain HTTP; the text can still be selected */ }
  };
  return (
    <div className="flex items-center gap-2">
      <span className="w-28 shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 select-all break-all rounded bg-muted px-2 py-1 font-mono text-xs text-foreground" data-testid={testId}>{value}</span>
      <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={copy} aria-label={`Copy ${label}`} data-testid={`${testId}-copy`}>{done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</Button>
    </div>
  );
}

const FIREWALL: Record<string, string> = {
  windows: "Windows asks once whether Node.js may accept connections. Choose Allow for private networks.",
  macos: "If the macOS firewall is on, allow incoming connections for node when asked (System Settings, Network, Firewall).",
  linux: "If a firewall is active, open the port, for example: sudo ufw allow PORT/tcp",
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

/** A certificate from Let's Encrypt, so that other devices open the board without a warning. */
function TrustedCertificate({ n, done }: { n: NetworkInfo; done: (r: Response) => Promise<unknown> }) {
  const { toast } = useToast();
  const a = n.acme;
  const [open, setOpen] = useState(a.configured);
  const [domain, setDomain] = useState(a.domain);
  const [challenge, setChallenge] = useState<string>(a.challenge);
  const [token, setToken] = useState("");
  const [email, setEmail] = useState(a.email);
  const [directory, setDirectory] = useState(a.directory);
  const [setAddress, setSetAddress] = useState(a.configured ? a.setAddress : true);
  const [agree, setAgree] = useState(a.configured);
  const fail = async (e: unknown) => toast({ title: "Trusted certificate", description: await errMessage(e), variant: "destructive" });
  const save = useMutation({ mutationFn: () => apiRequest("PUT", "/api/network/acme", { domain, challenge, token, email, directory, setAddress, agreeTos: agree }), onSuccess: (r) => { setToken(""); return done(r); }, onError: fail });
  const again = useMutation({ mutationFn: () => apiRequest("POST", "/api/network/acme/request"), onSuccess: done, onError: fail });
  const remove = useMutation({ mutationFn: () => apiRequest("DELETE", "/api/network/acme"), onSuccess: (r) => { setAgree(false); return done(r); }, onError: fail });
  if (!a.available) return null;
  const busy = a.state === "working" || save.isPending;
  const custom = directory !== "production" && directory !== "staging";
  const box = "h-3.5 w-3.5 shrink-0 accent-[hsl(var(--primary))]";
  return (
    <div className="rounded-md border border-border p-3" data-testid="section-acme">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="button-acme-toggle">
        <span className="flex items-center gap-2 text-sm font-medium text-foreground"><ShieldCheck className="h-4 w-4 text-primary" />Trusted certificate from Let's Encrypt</span>
        <span className="text-xs" data-testid="text-acme-state">{a.state === "active" ? `In use for ${a.domain}` : a.state === "working" ? "Working" : a.state === "error" ? "Failed" : a.state === "pending" ? "Waiting" : "Off"}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <p>Free, and it removes the certificate warning on other devices. Let's Encrypt only issues for public domain names, never for addresses such as 192.168.1.20, so you need a name: a free one from duckdns.org works, also when the board is only reachable inside your own network.</p>
          {a.state === "working" && <p className="flex items-center gap-2 text-foreground" data-testid="text-acme-step"><Loader2 className="h-3.5 w-3.5 animate-spin" />{a.step || "Working"}. This can take a minute or two.</p>}
          {a.certificate && <p className="flex gap-2 text-foreground" data-testid="text-acme-certificate"><CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /><span>Certificate from {a.certificate.issuer}, valid until {day(a.certificate.expires)}. It is renewed by itself from {day(a.certificate.renewAfter)} while DM Board is running.{!a.certificate.trusted && " This one comes from a test service, so browsers still show a warning."}</span></p>}
          {a.error && <p className="flex gap-2 text-foreground" data-testid="text-acme-error"><AlertTriangle className="h-4 w-4 shrink-0 text-primary" /><span>{a.error}{a.certificate ? " The certificate above stays in use." : " Other devices keep using the certificate made on this computer."} It is tried again by itself within twelve hours while DM Board is running.</span></p>}
          {a.fixedByConfig ? <p>These settings come from DMBOARD_ACME_DOMAIN in config.env and can only be changed there.</p> : (
            <div className="space-y-2">
              <label className="block space-y-1"><span>Name</span><Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="myboard.duckdns.org" className="h-8 font-mono text-xs" autoCapitalize="none" spellCheck={false} data-testid="input-acme-domain" /></label>
              <label className="block space-y-1"><span>Proof that the name is yours</span>
                <Select value={challenge} onValueChange={setChallenge}>
                  <SelectTrigger className="h-8 text-xs" data-testid="select-acme-challenge"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="duckdns">DuckDNS record (works inside your own network)</SelectItem>
                    <SelectItem value="cloudflare">Cloudflare DNS record (works inside your own network)</SelectItem>
                    <SelectItem value="http">File on port {a.httpPort} (the board must be reachable from the internet)</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              {challenge !== "http" && (
                <label className="block space-y-1"><span>{challenge === "duckdns" ? "DuckDNS token" : "Cloudflare API token (Zone, DNS, Edit)"}</span>
                  <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={a.hasToken && a.challenge === challenge ? "Saved. Leave empty to keep it." : ""} className="h-8 font-mono text-xs" autoComplete="off" data-testid="input-acme-token" /></label>
              )}
              {challenge === "duckdns" && <label className="flex items-start gap-2"><input type="checkbox" className={`${box} mt-0.5`} checked={setAddress} onChange={(e) => setSetAddress(e.target.checked)} data-testid="checkbox-acme-address" /><span>Point the name at this computer's network address, so that it leads here from devices on your network.</span></label>}
              {challenge === "http" && <p>Let's Encrypt fetches a file from http://{domain || "your name"}/ on port 80. Forward port 80 on your router to this computer, either to port {a.httpPort} or to the board's own port {n.port}.</p>}
              <label className="block space-y-1"><span>Email for the Let's Encrypt account (optional)</span><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-8 text-xs" data-testid="input-acme-email" /></label>
              <label className="block space-y-1"><span>Certificate service</span>
                <Select value={custom ? "custom" : directory} onValueChange={(v) => setDirectory(v === "custom" ? "https://" : v)}>
                  <SelectTrigger className="h-8 text-xs" data-testid="select-acme-directory"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="production">Let's Encrypt</SelectItem>
                    <SelectItem value="staging">Let's Encrypt test service (for trying the settings; browsers do not trust it)</SelectItem>
                    <SelectItem value="custom">Another ACME service</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              {custom && <Input value={directory} onChange={(e) => setDirectory(e.target.value)} placeholder="https://example.com/directory" className="h-8 font-mono text-xs" data-testid="input-acme-directory" />}
              <label className="flex items-start gap-2"><input type="checkbox" className={`${box} mt-0.5`} checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="checkbox-acme-agree" /><span>I agree to the <a className="underline" href="https://letsencrypt.org/repository/" target="_blank" rel="noopener noreferrer">Let's Encrypt Subscriber Agreement</a>.</span></label>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" onClick={() => save.mutate()} disabled={busy || !domain || !agree} data-testid="button-acme-save">{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Save and request</Button>
                {a.configured && <Button size="sm" variant="secondary" onClick={() => again.mutate()} disabled={busy || again.isPending} data-testid="button-acme-request"><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{a.certificate ? "Renew now" : "Try again now"}</Button>}
                {a.configured && <Button size="sm" variant="ghost" onClick={() => remove.mutate()} disabled={busy || remove.isPending} data-testid="button-acme-remove">Stop using it</Button>}
              </div>
            </div>
          )}
          <ul className="list-disc space-y-1 pl-4">
            <li>Use the name, not the number, on other devices: the trusted certificate only matches the name.</li>
            <li>Some routers refuse public names that lead to an address inside the network (DNS rebind protection). If the name does not open, allow it in the router or use the numeric address.</li>
            <li>The token is stored unencrypted in DM Board's data folder on this computer.</li>
          </ul>
        </div>
      )}
    </div>
  );
}

/** Same machine, or server here and browsers elsewhere. */
function NetworkPanel() {
  const { toast } = useToast();
  const { data: n } = useQuery<NetworkInfo>({ queryKey: ["/api/network"], retry: false, staleTime: 0, refetchInterval: (q) => (q.state.data?.acme?.state === "working" ? 1500 : false) });
  const { data: h } = useQuery<Health>({ queryKey: ["/api/health"], retry: false });
  const done = (r: Response) => r.json().then((j) => queryClient.setQueryData(["/api/network"], j));
  const fail = async (e: unknown) => toast({ title: "Other devices", description: await errMessage(e), variant: "destructive" });
  const toggle = useMutation({ mutationFn: (lan: boolean) => apiRequest("PUT", "/api/network", { lan }), onSuccess: done, onError: fail });
  const renew = useMutation({ mutationFn: () => apiRequest("POST", "/api/network/code"), onSuccess: (r) => { done(r); toast({ title: "New codes", description: "Every other device has been signed out." }); }, onError: fail });
  if (!n) return null;
  const fw = FIREWALL[h?.os ?? ""]?.replace("PORT", String(n.port));
  return (
    <Panel title="Other devices" icon={<Network className="h-4 w-4" />} testId="panel-network"
      actions={n.canToggle ? (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          {toggle.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{n.lan ? "On" : "Off"}
          <Switch checked={n.lan} disabled={toggle.isPending} onCheckedChange={(v) => toggle.mutate(v)} aria-label="Let other devices use this board" data-testid="switch-lan" />
        </label>
      ) : undefined}>
      <div className="space-y-3 text-xs text-muted-foreground">
        <p data-testid="text-network-mode">
          {n.lan
            ? <>DM Board is reachable from other devices on your network. {n.client.local ? "You are on the computer it runs on." : <>You are connected from <span className="font-mono text-foreground">{n.client.address}</span>.</>}</>
            : <>DM Board only answers on this computer. Switch this on to run the board here and use it from a laptop, tablet or TV elsewhere on your network.</>}
        </p>
        {n.lanFixedByConfig && <p>Network access is set by DMBOARD_HOST in config.env, so it cannot be switched off here.</p>}
        {n.lan && n.urls.length === 0 && <p className="flex gap-2 text-foreground"><AlertTriangle className="h-4 w-4 shrink-0 text-primary" />This computer has no network address right now. Connect it to a network and reload this page.</p>}
        {n.lan && n.urls.length > 0 && (
          <div className="space-y-1.5">
            {n.urls.map((u, i) => <CopyRow key={u} label={i === 0 ? "Address" : ""} value={u} testId={`text-lan-url-${i}`} />)}
            {n.code && <CopyRow label="Access code" value={n.code} testId="text-access-code" />}
            <CopyRow label={n.code ? "Link with code" : "Dashboard"} value={n.joinUrls[0]} testId="text-join-url" />
            {n.playerCode && <CopyRow label="Player code" value={n.playerCode} testId="text-player-code" />}
            <CopyRow label="Player link" value={n.playerUrls[0]} testId="text-player-url" />
            <CopyRow label="Table display" value={n.screenUrls[0]} testId="text-screen-url" />
          </div>
        )}
        {n.lan && (
          <ul className="list-disc space-y-1 pl-4">
            {n.code
              ? <li>Each device is asked for a code once. The access code opens the whole board; the player code and player link open only the player page (the map, their character and the party). Give players the player link, and keep the access code and the other links to yourself. {n.devices > 0 ? `${n.devices} device${n.devices === 1 ? " is" : "s are"} signed in.` : "No other device is signed in yet."}</li>
              : <li className="text-foreground">No access code is required (DMBOARD_ACCESS=open): anyone who can reach the address can use the board.</li>}
            {n.policy === "strict" && <li>Strict access is on: browsers on this computer need the code as well.</li>}
            {n.namedCertificate && <li className="text-foreground">https://{n.namedCertificate}:{n.port}/ has a trusted certificate and opens without a warning.</li>}
            {n.tls?.selfSigned && <li>{n.namedCertificate ? "The numeric addresses are" : "The connection is"} encrypted with a certificate made on this computer, so each browser shows a warning the first time. Choose Advanced, then accept or proceed. The certificate ends in <span className="font-mono text-foreground">{n.tls.fingerprint.slice(-17)}</span>.</li>}
            {n.tls && !n.tls.selfSigned && <li>The connection uses the certificate from DMBOARD_TLS_CERT.</li>}
            {!n.tls && <li>HTTPS is off, so other devices can play sound but cannot choose a sound output from the page.</li>}
            {n.tls && n.plainUrls.length > 0 && <li>For a device that refuses the certificate, such as some TV browsers, {n.plainUrls[0]} also works. It is not encrypted and cannot choose a sound output.</li>}
            <li>Sound plays on the device whose browser shows the board, not on this computer.</li>
            {fw && <li>{fw}</li>}
          </ul>
        )}
        {n.lan && <TrustedCertificate n={n} done={done} />}
        {n.lan && n.code && (
          <Button size="sm" variant="secondary" onClick={() => renew.mutate()} disabled={renew.isPending} data-testid="button-new-code"><RefreshCw className="mr-1.5 h-3.5 w-3.5" />New code, sign other devices out</Button>
        )}
      </div>
    </Panel>
  );
}

export default function SettingsPage() {
  const { data: h } = useQuery<Health>({ queryKey: ["/api/health"], retry: false });
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ThemePanel />
      <DdbLink />
      <CompendiumSync />
      <AudioHelp />
      <StoragePanel />
      <NetworkPanel />
      <DesktopApp />
      <ConfigPanel canQuit={!!h?.canQuit} />
    </div>
  );
}
