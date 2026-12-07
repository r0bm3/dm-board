// Optional: a certificate from Let's Encrypt, so that browsers on other devices open the
// board without a certificate warning.
//
// Let's Encrypt only issues for public domain names, never for private addresses such as
// 192.168.x.x, so this needs a name you control. Proof of control is one of:
//   duckdns      DNS record through a free DuckDNS name. Works for a board that is only
//                reachable inside your own network; nothing has to be opened to the internet.
//   cloudflare   DNS record in a Cloudflare zone, same property.
//   http         a file served on port 80, which Let's Encrypt fetches from the internet.
//
// The certificate is used for connections that ask for that name. Connections by numeric
// address keep using the certificate made on this machine, so nothing stops working when
// issuance fails.
import crypto from "node:crypto";
import dns from "node:dns";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { Express } from "express";
import * as acme from "acme-client";
import { storage } from "./storage";
import { DATA_DIR, reachableAddresses } from "./platform";

export type AcmeChallenge = "duckdns" | "cloudflare" | "http";
export interface AcmeConfig {
  domain: string;
  email: string;
  agreeTos: boolean;
  challenge: AcmeChallenge;
  /** DuckDNS token or Cloudflare API token. Kept on this machine, never sent to a browser. */
  token: string;
  /** production | staging | the address of another ACME directory */
  directory: string;
  /** DuckDNS only: point the name at this machine's network address. */
  setAddress: boolean;
}

const DIR = path.join(DATA_DIR, "tls", "acme");
const DIRECTORIES: Record<string, string> = {
  production: "https://acme-v02.api.letsencrypt.org/directory",
  staging: "https://acme-staging-v02.api.letsencrypt.org/directory",
};
const directoryUrl = (d: string) => DIRECTORIES[d] ?? d;

// Overridable so that the checks can run against stand-ins instead of the real services.
const DUCKDNS_API = (process.env.DMBOARD_ACME_DUCKDNS_API || "https://www.duckdns.org").replace(/\/+$/, "");
const CLOUDFLARE_API = (process.env.DMBOARD_ACME_CLOUDFLARE_API || "https://api.cloudflare.com/client/v4").replace(/\/+$/, "");
const DNS_RESOLVERS = (process.env.DMBOARD_ACME_DNS_RESOLVER || "1.1.1.1,8.8.8.8").split(",").map((s) => s.trim()).filter(Boolean);
const HTTP_PORT = parseInt(process.env.DMBOARD_ACME_HTTP_PORT || "80", 10);
const TLS_OFF = (process.env.DMBOARD_TLS || "").toLowerCase() === "off";

const HOUR = 3600e3;
const CHECK_MS = (parseInt(process.env.DMBOARD_ACME_CHECK_SECONDS || "", 10) || 12 * 3600) * 1000;
const yes = (v: unknown) => v === true || /^(1|yes|true|on)$/i.test(String(v ?? ""));

// ---------------------------------------------------------------- settings

const PRIVATE_NAME = /(^localhost$|\.local$|\.localhost$|\.lan$|\.internal$|\.home\.arpa$|\.home$)/;

function validate(input: Record<string, unknown>, previous: AcmeConfig | null): AcmeConfig {
  const domain = String(input.domain ?? "").trim().toLowerCase().replace(/\.$/, "");
  const challenge = String(input.challenge ?? "").trim().toLowerCase().replace(/^dns-/, "") as AcmeChallenge;
  const directory = String(input.directory ?? "production").trim() || "production";
  const email = String(input.email ?? "").trim();
  const given = typeof input.token === "string" ? input.token.trim() : "";
  const token = given || (previous && previous.challenge === challenge ? previous.token : "");

  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(domain))
    throw new Error("Enter a full domain name such as myboard.duckdns.org. Addresses such as 192.168.1.20 and wildcard names cannot be used.");
  if (PRIVATE_NAME.test(domain)) throw new Error(`Let's Encrypt only issues certificates for public domain names, and ${domain} is a private one.`);
  if (!["duckdns", "cloudflare", "http"].includes(challenge)) throw new Error("Choose how to prove control of the name: duckdns, cloudflare or http.");
  if (challenge === "duckdns" && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.duckdns\.org$/.test(domain)) throw new Error("With DuckDNS the name has to end in .duckdns.org.");
  if (challenge !== "http" && !token) throw new Error(challenge === "duckdns" ? "Enter the token shown on your DuckDNS page." : "Enter a Cloudflare API token that may edit DNS records for this zone.");
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email))) throw new Error("That email address does not look right. It is optional: leave it empty to register without one.");
  if (!DIRECTORIES[directory] && !/^https:\/\/[^\s]+$/.test(directory)) throw new Error("The certificate service must be production, staging or an https:// address.");
  if (!yes(input.agreeTos)) throw new Error("You need to agree to the Let's Encrypt Subscriber Agreement before a certificate can be requested.");
  return { domain, email, agreeTos: true, challenge, token: challenge === "http" ? "" : token, directory, setAddress: challenge === "duckdns" && yes(input.setAddress) };
}

const ENV_CONFIG: { config: AcmeConfig | null; error: string } | null = (() => {
  const e = process.env;
  if (!e.DMBOARD_ACME_DOMAIN) return null;
  try {
    return { config: validate({ domain: e.DMBOARD_ACME_DOMAIN, email: e.DMBOARD_ACME_EMAIL, agreeTos: e.DMBOARD_ACME_AGREE_TOS, challenge: e.DMBOARD_ACME_CHALLENGE, token: e.DMBOARD_ACME_DNS_TOKEN, directory: e.DMBOARD_ACME_DIRECTORY, setAddress: e.DMBOARD_ACME_SET_ADDRESS }, null), error: "" };
  } catch (err: any) {
    return { config: null, error: `config.env: ${err.message}` };
  }
})();

export const acmeFixedByConfig = () => ENV_CONFIG !== null;
export function acmeConfig(): AcmeConfig | null {
  if (ENV_CONFIG) return ENV_CONFIG.config;
  return storage.getSetting<AcmeConfig>("acme.config") ?? null;
}

export function saveAcmeConfig(input: Record<string, unknown>) {
  if (ENV_CONFIG) throw new Error("The certificate is set up by DMBOARD_ACME_DOMAIN in config.env. Change it there.");
  const next = validate(input, acmeConfig());
  storage.setSetting("acme.config", next);
  storage.setSetting("acme.failure", null);
  cached = undefined;
  status.error = "";
  changed();
  void check(true);
}

/** Stops using the certificate. The files stay in the data folder so it can be switched back on. */
export function clearAcmeConfig() {
  if (ENV_CONFIG) throw new Error("The certificate is set up by DMBOARD_ACME_DOMAIN in config.env. Remove it there.");
  storage.setSetting("acme.config", null);
  storage.setSetting("acme.failure", null);
  cached = undefined;
  status.error = "";
  changed();
}

// ---------------------------------------------------------------- the stored certificate

export interface AcmeCertificate { domain: string; key: string; cert: string; issuer: string; issued: number; expires: number; renewAfter: number; fingerprint: string }
let cached: AcmeCertificate | null | undefined;

const files = (domain: string) => ({ key: path.join(DIR, `${domain}.key.pem`), cert: path.join(DIR, `${domain}.cert.pem`), meta: path.join(DIR, `${domain}.json`) });

/** The certificate for the configured name, if one is stored, came from the configured service and has not run out. */
export function acmeCertificate(): AcmeCertificate | null {
  if (cached !== undefined) return cached && cached.expires > Date.now() ? cached : null;
  cached = null;
  const cfg = acmeConfig();
  if (!cfg || TLS_OFF) return null;
  try {
    const f = files(cfg.domain);
    const meta = JSON.parse(fs.readFileSync(f.meta, "utf8"));
    if (meta.directory !== directoryUrl(cfg.directory)) return null;
    const cert = fs.readFileSync(f.cert, "utf8"), key = fs.readFileSync(f.key, "utf8");
    const x = new crypto.X509Certificate(cert);
    if (!x.checkHost(cfg.domain)) return null;
    const issued = new Date(x.validFrom).getTime(), expires = new Date(x.validTo).getTime();
    const issuer = /(?:^|\n)O=([^\n]+)/.exec(x.issuer)?.[1] ?? /(?:^|\n)CN=([^\n]+)/.exec(x.issuer)?.[1] ?? x.issuer;
    // Let's Encrypt asks for renewal about two thirds of the way through the lifetime.
    cached = { domain: cfg.domain, key, cert, issuer, issued, expires, renewAfter: issued + ((expires - issued) * 2) / 3, fingerprint: x.fingerprint256 };
  } catch { /* nothing stored yet */ }
  return cached && cached.expires > Date.now() ? cached : null;
}

// ---------------------------------------------------------------- status

const status = { working: false, step: "", error: "", lastAttempt: 0 };
let changed: () => void = () => {};

export function acmeStatus() {
  const cfg = acmeConfig();
  const cert = acmeCertificate();
  const failure = storage.getSetting<{ at: number; message: string; domain: string } | null>("acme.failure");
  const error = ENV_CONFIG?.error || status.error || (cfg && failure && failure.domain === cfg.domain ? failure.message : "");
  return {
    available: !TLS_OFF,
    configured: !!cfg,
    fixedByConfig: ENV_CONFIG !== null,
    domain: cfg?.domain ?? "",
    email: cfg?.email ?? "",
    challenge: cfg?.challenge ?? "duckdns",
    directory: cfg?.directory ?? "production",
    setAddress: cfg?.setAddress ?? false,
    hasToken: !!cfg?.token,
    httpPort: HTTP_PORT,
    state: status.working ? "working" : cert ? "active" : error ? "error" : cfg ? "pending" : "off",
    step: status.working ? status.step : "",
    error: status.working ? "" : error,
    lastAttempt: status.lastAttempt || failure?.at || 0,
    certificate: cert ? { issuer: cert.issuer, expires: new Date(cert.expires).toISOString(), renewAfter: new Date(cert.renewAfter).toISOString(), fingerprint: cert.fingerprint, trusted: cfg?.directory === "production" } : null,
  };
}

// ---------------------------------------------------------------- proving control of the name

async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  return { ok: res.ok, status: res.status, text: await res.text() };
}

// DuckDNS keeps one TXT value per name, and sub-names share it.
const duckName = (domain: string) => domain.replace(/\.duckdns\.org$/, "").split(".").pop() as string;
async function duckdns(cfg: AcmeConfig, query: string) {
  const r = await call(`${DUCKDNS_API}/update?domains=${encodeURIComponent(duckName(cfg.domain))}&token=${encodeURIComponent(cfg.token)}&${query}`);
  if (!r.ok || !r.text.trim().startsWith("OK")) throw new Error(`DuckDNS refused the update for ${duckName(cfg.domain)}. Check the name and the token on your DuckDNS page.`);
}

const cloudflareRecords = new Map<string, { zone: string; id: string }>();
async function cloudflare(cfg: AcmeConfig, method: string, route: string, body?: unknown) {
  const r = await call(`${CLOUDFLARE_API}${route}`, { method, headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  let json: any = null;
  try { json = JSON.parse(r.text); } catch { /* not JSON */ }
  if (!r.ok || !json?.success) throw new Error(`Cloudflare refused the request (${json?.errors?.[0]?.message ?? `HTTP ${r.status}`}). The API token needs the Zone / DNS / Edit permission for this zone.`);
  return json.result;
}
async function cloudflareZone(cfg: AcmeConfig) {
  const labels = cfg.domain.split(".");
  for (let i = 0; i <= labels.length - 2; i++) {
    const zones = await cloudflare(cfg, "GET", `/zones?name=${encodeURIComponent(labels.slice(i).join("."))}`);
    if (Array.isArray(zones) && zones[0]?.id) return zones[0].id as string;
  }
  throw new Error(`No Cloudflare zone for ${cfg.domain} is visible to this API token.`);
}

/** Waits until public DNS shows the record, so that Let's Encrypt is not asked to look too early. */
async function waitForTxt(name: string, value: string) {
  const resolver = new dns.promises.Resolver({ timeout: 4000, tries: 1 });
  resolver.setServers(DNS_RESOLVERS);
  const until = Date.now() + 120e3;
  while (Date.now() < until) {
    try {
      const records = await resolver.resolveTxt(name);
      if (records.some((parts) => parts.join("") === value)) return true;
    } catch { /* not there yet, or the resolver cannot be reached */ }
    await new Promise((r) => setTimeout(r, 4000));
  }
  return false;
}

const httpTokens = new Map<string, string>();
let httpNote = "";
function answerChallenge(req: http.IncomingMessage, res: http.ServerResponse) {
  const m = /^\/\.well-known\/acme-challenge\/([A-Za-z0-9_-]+)$/.exec((req.url ?? "").split("?")[0]);
  const body = m ? httpTokens.get(m[1]) : undefined;
  if (!body) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Not found"); return; }
  res.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" });
  res.end(body);
}
/** Port 80 for the length of one request. If it cannot be opened the board's own port still answers, which is enough behind a port forward. */
function listenForChallenge(port: number): Promise<http.Server | null> {
  return new Promise((resolve) => {
    const server = http.createServer(answerChallenge);
    server.once("error", (e: NodeJS.ErrnoException) => {
      httpNote = e.code === "EACCES" ? ` DM Board is not allowed to open port ${port} on this system; forward port 80 on your router to the board's own port instead.`
        : e.code === "EADDRINUSE" ? ` Port ${port} is in use by another program on this machine.` : ` Port ${port} could not be opened (${e.code ?? e.message}).`;
      resolve(null);
    });
    server.listen(port, () => resolve(server));
  });
}

// ---------------------------------------------------------------- issuing

async function syncAddress(cfg: AcmeConfig) {
  if (cfg.challenge !== "duckdns" || !cfg.setAddress) return;
  const address = reachableAddresses()[0];
  if (!address || address === lastAddress) return;
  await duckdns(cfg, `ip=${encodeURIComponent(address)}`);
  lastAddress = address;
  console.log(`certificate: ${cfg.domain} now points at ${address}`);
}
let lastAddress = "";

function explain(e: any, cfg: AcmeConfig) {
  let m = String(e?.message ?? e).replace(/\s+/g, " ").trim();
  if (/rateLimited|too many/i.test(m)) m += " Let's Encrypt limits how often a name can be tried; wait before trying again.";
  if (cfg.challenge === "http") m += ` Let's Encrypt has to reach http://${cfg.domain}/ on port 80 from the internet.${httpNote}`;
  return m.slice(0, 600);
}

async function issue(cfg: AcmeConfig, retried = false): Promise<void> {
  fs.mkdirSync(DIR, { recursive: true });
  const url = directoryUrl(cfg.directory);
  // One account per certificate service. Its address is kept next to the key so that later
  // requests use the account directly instead of registering again.
  const accountFile = path.join(DIR, `account-${crypto.createHash("sha256").update(url).digest("hex").slice(0, 12)}.json`);
  let account: { key: string; url?: string };
  try { account = JSON.parse(fs.readFileSync(accountFile, "utf8")); }
  catch { account = { key: (await acme.crypto.createPrivateEcdsaKey()).toString() }; }
  const known = !!account.url;

  status.step = "Contacting the certificate service";
  const client = new acme.Client({ directoryUrl: url, accountKey: account.key, accountUrl: account.url });
  if (!account.url) {
    try { await client.createAccount({ termsOfServiceAgreed: true, ...(cfg.email ? { contact: [`mailto:${cfg.email}`] } : {}) }); }
    catch (e) { try { client.getAccountUrl(); } catch { throw e; } } // the key was registered before: the address is known now
    account.url = client.getAccountUrl();
    fs.writeFileSync(accountFile, JSON.stringify(account), { mode: 0o600 });
  }
  const [key, csr] = await acme.crypto.createCsr({ altNames: [cfg.domain] }, await acme.crypto.createPrivateEcdsaKey());
  httpNote = "";
  let listener: http.Server | null = null;
  try {
    const cert = await client.auto({
      csr,
      email: cfg.email || undefined,
      termsOfServiceAgreed: true,
      skipChallengeVerification: true, // done below with resolvers of our choosing
      challengePriority: [cfg.challenge === "http" ? "http-01" : "dns-01"],
      challengeCreateFn: async (authz, challenge, keyAuthorization) => {
        if (challenge.type === "http-01") {
          status.step = `Answering on port ${HTTP_PORT}`;
          httpTokens.set(challenge.token, keyAuthorization);
          if (!listener && HTTP_PORT > 0 && String(HTTP_PORT) !== process.env.PORT) listener = await listenForChallenge(HTTP_PORT);
          return;
        }
        const record = `_acme-challenge.${authz.identifier.value}`;
        status.step = "Setting the DNS record";
        if (cfg.challenge === "duckdns") await duckdns(cfg, `txt=${encodeURIComponent(keyAuthorization)}`);
        else {
          const zone = await cloudflareZone(cfg);
          const created = await cloudflare(cfg, "POST", `/zones/${zone}/dns_records`, { type: "TXT", name: record, content: `"${keyAuthorization}"`, ttl: 60 });
          cloudflareRecords.set(keyAuthorization, { zone, id: created.id });
        }
        status.step = "Waiting for the DNS record to appear";
        if (!(await waitForTxt(record, keyAuthorization))) console.log(`certificate: ${record} is not visible on ${DNS_RESOLVERS.join(", ")} yet; trying anyway`);
        status.step = "Waiting for Let's Encrypt to check the name";
      },
      challengeRemoveFn: async (_authz, challenge, keyAuthorization) => {
        try {
          if (challenge.type === "http-01") httpTokens.delete(challenge.token);
          else if (cfg.challenge === "duckdns") await duckdns(cfg, "txt=removed&clear=true");
          else {
            const r = cloudflareRecords.get(keyAuthorization);
            cloudflareRecords.delete(keyAuthorization);
            if (r) await cloudflare(cfg, "DELETE", `/zones/${r.zone}/dns_records/${r.id}`);
          }
        } catch (e: any) { console.log(`certificate: could not tidy up the proof (${e?.message ?? e})`); }
      },
    });
    const f = files(cfg.domain);
    fs.writeFileSync(f.key, key, { mode: 0o600 });
    fs.writeFileSync(f.cert, cert);
    fs.writeFileSync(f.meta, JSON.stringify({ domain: cfg.domain, directory: url, issued: new Date().toISOString() }));
  } catch (e: any) {
    // The service no longer knows the stored account (test services are emptied now and then): register again, once.
    if (known && !retried && /account/i.test(String(e?.message)) && /not found|does not exist|doesNotExist/i.test(String(e?.message))) {
      fs.rmSync(accountFile, { force: true });
      return issue(cfg, true);
    }
    throw e;
  } finally {
    (listener as http.Server | null)?.close();
    httpTokens.clear();
  }
}

let running: Promise<void> | null = null;

/** Requests or renews when due. `force` is a person asking; otherwise a failure is not retried within the hour. */
export function check(force = false): Promise<void> {
  const cfg = acmeConfig();
  if (!cfg || TLS_OFF) return Promise.resolve();
  if (running) return running;
  const have = acmeCertificate();
  if (!force) {
    const failure = storage.getSetting<{ at: number; domain: string } | null>("acme.failure");
    const due = !have || Date.now() >= have.renewAfter;
    if (!due || (failure && failure.domain === cfg.domain && Date.now() - failure.at < HOUR)) {
      return syncAddress(cfg).catch((e) => console.log(`certificate: ${e?.message ?? e}`));
    }
  }
  status.working = true; status.error = ""; status.step = "Starting"; status.lastAttempt = Date.now();
  running = (async () => {
    try {
      await syncAddress(cfg);
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([issue(cfg), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("No answer from the certificate service after five minutes.")), 300e3); })]).finally(() => clearTimeout(timer));
      storage.setSetting("acme.failure", null);
      cached = undefined;
      const c = acmeCertificate();
      console.log(`certificate: ${have ? "renewed" : "issued"} for ${cfg.domain} by ${c?.issuer ?? "?"}, valid until ${c ? new Date(c.expires).toISOString().slice(0, 10) : "?"}`);
    } catch (e: any) {
      status.error = explain(e, cfg);
      storage.setSetting("acme.failure", { at: Date.now(), message: status.error, domain: cfg.domain });
      console.error(`certificate: request for ${cfg.domain} failed: ${status.error}`);
    } finally {
      status.working = false; status.step = ""; running = null;
      changed();
    }
  })();
  return running;
}

/** Starts the renewal clock. `onChange` is called whenever the certificate in use may have changed. */
export function startAcme(app: Express, onChange: () => void) {
  changed = onChange;
  // Also answered on the board's own port, for a router that forwards port 80 to it.
  app.get("/.well-known/acme-challenge/:token", (req, res) => answerChallenge(req, res));
  if (TLS_OFF) return;
  if (ENV_CONFIG?.error) console.error(`certificate: ${ENV_CONFIG.error}`);
  setTimeout(() => void check(), 1500).unref();
  setInterval(() => void check(), CHECK_MS).unref();
}
