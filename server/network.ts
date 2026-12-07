// Where the board can be reached from, and who is allowed in.
//
// Two layouts are supported:
//   same machine      the server listens on 127.0.0.1 and the browser runs next to it
//   separate machines the server also listens on the network; other devices connect over
//                     HTTPS and have to enter an access code once
//
// The board is served over HTTPS, on the server's own machine as well. One port carries
// both plain HTTP and HTTPS (the first byte of a connection tells them apart), but plain
// HTTP only does two things: it sends browsers on to HTTPS, and it answers the launcher
// and scripts on 127.0.0.1. Another device gets nothing over plain HTTP but a redirect.
// DMBOARD_TLS=off turns all of this off for use behind a reverse proxy.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
import type { Express, Request, Response, NextFunction } from "express";
import selfsigned from "selfsigned";
import { storage } from "./storage";
import { acmeCertificate, acmeStatus, check as checkCertificate, clearAcmeConfig, saveAcmeConfig, startAcme } from "./acme";
import { lowPortHost } from "./lowport";
import { signInLimit } from "./limits";
import { DATA_DIR, PRODUCTION, isLoopbackAddress, isLoopbackHostName, reachableAddresses } from "./platform";

// ---------------------------------------------------------------- settings

/** open: no code. code: other devices need the code. strict: every browser needs it (reverse proxies). */
export type AccessPolicy = "open" | "code" | "strict";
export const POLICY: AccessPolicy = (() => {
  const v = (process.env.DMBOARD_ACCESS || "").toLowerCase();
  if (v === "open" || v === "code" || v === "strict") return v;
  return PRODUCTION ? "code" : "open";
})();

const ENV_HOST = process.env.HOST || "127.0.0.1";
const ENV_LAN = !isLoopbackHostName(ENV_HOST);
const PORT = parseInt(process.env.PORT || "5000", 10);
const TLS_MODE = (process.env.DMBOARD_TLS || (PRODUCTION ? "auto" : "off")).toLowerCase(); // auto | off
const TLS_DIR = path.join(DATA_DIR, "tls");

const COOKIE = "dmboard_session";
const SESSION_DAYS = 180;
const MAX_SESSIONS = 50;

/** r: "player" for a device signed in with the player code. m: the party member it plays. */
interface Session { h: string; t: number; ua: string; r?: "player"; m?: number }

// ---------------------------------------------------------------- access code and sessions

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
function newCode() {
  let s = "";
  for (let i = 0; i < 8; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)]; // every letter equally likely
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function accessCode(): string {
  let c = storage.getSetting<string>("access.code");
  if (!c) { c = newCode(); storage.setSetting("access.code", c); }
  return c;
}
/** The code handed to players: it opens the player page and nothing else. */
export function playerCode(): string {
  let c = storage.getSetting<string>("access.playerCode");
  if (!c) { c = newCode(); storage.setSetting("access.playerCode", c); }
  return c;
}
function sameCode(input: string, code: string) {
  const a = Buffer.from(normalizeCode(input)), b = Buffer.from(normalizeCode(code));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export type Role = "dm" | "player";
function codeRole(input: string): Role | null {
  return sameCode(input, accessCode()) ? "dm" : sameCode(input, playerCode()) ? "player" : null;
}

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
function sessions(): Session[] {
  const cutoff = Date.now() - SESSION_DAYS * 86400e3;
  return (storage.getSetting<Session[]>("access.sessions") ?? []).filter((s) => s.t > cutoff);
}
function createSession(ua: string, role: Role) {
  const token = crypto.randomBytes(32).toString("base64url");
  const s: Session = { h: hash(token), t: Date.now(), ua: ua.slice(0, 120) };
  if (role === "player") s.r = "player";
  const list = [...sessions(), s].slice(-MAX_SESSIONS);
  storage.setSetting("access.sessions", list);
  return token;
}
function cookieToken(req: Request): string | null {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return null;
}
function sessionOf(req: Request): Session | null {
  const t = cookieToken(req);
  if (!t) return null;
  const h = hash(t);
  return sessions().find((s) => s.h === h) ?? null;
}
/** The party member a signed-in device plays, and a way to set it. */
export const claimOf = (req: Request) => sessionOf(req)?.m ?? null;
export function setClaim(req: Request, member: number | null) {
  const mine = sessionOf(req);
  if (!mine) return false;
  storage.setSetting("access.sessions", sessions().map((s) => {
    if (s.h !== mine.h) return s;
    const { m: _m, ...rest } = s;
    return member == null ? rest : { ...rest, m: member };
  }));
  return true;
}
function dropSession(req: Request) {
  const t = cookieToken(req);
  if (!t) return;
  const h = hash(t);
  storage.setSetting("access.sessions", sessions().filter((s) => s.h !== h));
}

const isTls = (req: Request) => Boolean((req.socket as any).encrypted);
function setCookie(req: Request, res: Response, token: string | null) {
  const attrs = [`${COOKIE}=${token ?? ""}`, "Path=/", "HttpOnly", "SameSite=Strict", `Max-Age=${token ? SESSION_DAYS * 86400 : 0}`];
  if (isTls(req)) attrs.push("Secure");
  res.setHeader("Set-Cookie", attrs.join("; "));
}

// Wrong codes are counted per address; too many and that address has to wait.
const failures = new Map<string, number[]>();
const WINDOW_MS = 10 * 60e3, MAX_FAILURES = 8;
function throttled(addr: string) {
  const recent = (failures.get(addr) ?? []).filter((t) => t > Date.now() - WINDOW_MS);
  failures.set(addr, recent);
  return recent.length >= MAX_FAILURES;
}
const noteFailure = (addr: string) => failures.set(addr, [...(failures.get(addr) ?? []), Date.now()]);

// ---------------------------------------------------------------- who is asking

const hostOf = (req: Request) => (req.headers.host ?? "").replace(/:\d+$/, "");
const forwarded = (req: Request) => Boolean(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || req.headers.forwarded);

/** A browser on the server's own machine, talking to it directly. */
export function isLocalClient(req: Request) {
  return isLoopbackAddress(req.socket.remoteAddress) && isLoopbackHostName(hostOf(req)) && !forwarded(req);
}
/** dm: the whole board. player: the player page only. null: not signed in. */
export function roleOf(req: Request): Role | null {
  if (POLICY === "open") return "dm";
  if (POLICY === "code" && isLocalClient(req)) return "dm";
  const s = sessionOf(req);
  return s ? (s.r === "player" ? "player" : "dm") : null;
}
export const isAuthorized = (req: Request) => roleOf(req) !== null;

// /api/quit decides for itself: a local browser or the launcher's token.
const PUBLIC_API = new Set(["/api/health", "/api/quit", "/api/access", "/api/access/login", "/api/access/logout", "/api/theme.css"]);
// All a player's device may ask for: the shared table, artwork and the files the table uses.
const PLAYER_API = /^\/api\/(table(\/(fog|stream|claim|ping|tokens\/[\w-]+(\/(sheet|fx))?))?|img|theme|assets\/\d+\/file)$/;

export function installAccessControl(app: Express) {
  // Plain HTTP: other devices are sent to HTTPS whatever they ask for, and so is a browser
  // opening the board on this machine. What stays is the API on 127.0.0.1, which the
  // launcher uses to find and stop the server; the page is never served there, so a
  // browser never has a reason to send a code or a token unencrypted.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (isTls(req)) return next();
    const local = isLoopbackAddress(req.socket.localAddress);
    if (!(local ? localTls() : state.tls)) return next();
    const read = req.method === "GET" || req.method === "HEAD";
    const page = read && !req.path.startsWith("/api/") && /text\/html/i.test(String(req.headers.accept ?? ""));
    if (isLoopbackAddress(req.socket.remoteAddress) && !page) return next();
    // Let's Encrypt fetches its HTTP proof over plain HTTP and does not follow a redirect to this port.
    if (req.path.startsWith("/.well-known/acme-challenge/")) return next();
    const host = String(req.headers.host ?? "");
    if (!/^[A-Za-z0-9.\-:\[\]]{1,255}$/.test(host)) return res.status(400).json({ message: "Bad Host header" });
    // Not stored by the browser, so turning HTTPS off later is not answered from its cache.
    if (read) return res.set("Cache-Control", "no-store").redirect(308, `https://${host}${req.originalUrl}`);
    res.status(403).json({ message: "This address only answers over HTTPS. Use https:// instead of http://.", code: "HTTPS_REQUIRED" });
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (POLICY === "open") return next();

    // Bound to this machine only: nothing but a local name is a legitimate Host. Anything
    // else is another website pointing its own name at 127.0.0.1 (DNS rebinding).
    if (!state.lan && !isLoopbackHostName(hostOf(req))) return res.status(403).json({ message: "Forbidden host" });

    // Requests that change something must come from the board's own pages.
    const origin = req.headers.origin;
    if (origin && req.method !== "GET" && req.method !== "HEAD") {
      let same = false;
      try { same = new URL(origin).host.toLowerCase() === (req.headers.host ?? "").toLowerCase(); } catch { /* malformed */ }
      if (!same) return res.status(403).json({ message: "Forbidden origin" });
    }

    if (!req.path.startsWith("/api/") || PUBLIC_API.has(req.path)) return next();
    const role = roleOf(req);
    if (!role) return res.status(401).json({ message: "Access code required", code: "ACCESS_REQUIRED" });
    if (role === "player" && !PLAYER_API.test(req.path)) return res.status(403).json({ message: "Only the DM can do that.", code: "DM_ONLY" });
    next();
  });

  app.get("/api/access", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ required: POLICY !== "open", authorized: isAuthorized(req), role: roleOf(req), local: isLocalClient(req), secure: isTls(req) || isLocalClient(req), https: state.tls !== null || localTls() !== null });
  });

  app.post("/api/access/login", signInLimit, (req, res) => {
    const addr = req.socket.remoteAddress ?? "?";
    if (throttled(addr)) return res.status(429).json({ message: "Too many wrong codes. Wait ten minutes and try again." });
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    const role = code ? codeRole(code) : null;
    if (!role) { noteFailure(addr); return res.status(401).json({ message: "That code is not right." }); }
    setCookie(req, res, createSession(String(req.headers["user-agent"] ?? ""), role));
    res.json({ ok: true, role });
  });

  app.post("/api/access/logout", (req, res) => {
    dropSession(req);
    setCookie(req, res, null);
    res.json({ ok: true });
  });

  // A link that carries the code, for a TV or tablet where typing is a chore:
  //   https://<address>:<port>/join?code=XXXX-XXXX          the dashboard
  //   https://<address>:<port>/join?code=XXXX-XXXX&to=player the table display (TV)
  //   https://<address>:<port>/join?code=<player code>      a player's own page
  app.get("/join", signInLimit, (req, res) => {
    const addr = req.socket.remoteAddress ?? "?";
    const target = req.query.to === "player" ? "/#/player/tv" : "/";
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (POLICY === "open" || isAuthorized(req)) return res.redirect(302, target);
    if (throttled(addr)) return res.status(429).type("text/plain").send("Too many wrong codes. Wait ten minutes and try again.");
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const role = code ? codeRole(code) : null;
    if (role) setCookie(req, res, createSession(String(req.headers["user-agent"] ?? ""), role));
    else if (code) noteFailure(addr);
    res.redirect(302, role === "player" ? "/#/player" : target);
  });

  app.get("/api/network", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(networkInfo(req));
  });

  app.put("/api/network", async (req, res) => {
    if (typeof req.body?.lan !== "boolean") return res.status(400).json({ message: "lan must be true or false" });
    if (ENV_LAN) return res.status(409).json({ message: "Network access is switched on by DMBOARD_HOST in config.env. Change it there." });
    try {
      await setLan(req.body.lan);
      res.json(networkInfo(req));
    } catch (e: any) {
      res.status(500).json({ message: `Could not change network access: ${e?.message ?? e}` });
    }
  });

  // A new code signs every other device out. The browser that asked stays in.
  app.post("/api/network/code", (req, res) => {
    const t = cookieToken(req);
    const keep = t ? sessions().filter((s) => s.h === hash(t)) : [];
    storage.setSetting("access.code", newCode());
    storage.setSetting("access.playerCode", newCode());
    storage.setSetting("access.sessions", keep);
    res.json(networkInfo(req));
  });

  // A certificate from Let's Encrypt for a public name (see acme.ts).
  startAcme(app, refreshNamedCertificate);
  app.put("/api/network/acme", (req, res) => {
    try { saveAcmeConfig(req.body ?? {}); res.json(networkInfo(req)); }
    catch (e: any) { res.status(400).json({ message: e?.message ?? String(e) }); }
  });
  app.post("/api/network/acme/request", (req, res) => {
    if (!acmeStatus().configured) return res.status(400).json({ message: "Set up a name first." });
    void checkCertificate(true);
    res.json(networkInfo(req));
  });
  app.delete("/api/network/acme", (req, res) => {
    try { clearAcmeConfig(); res.json(networkInfo(req)); }
    catch (e: any) { res.status(400).json({ message: e?.message ?? String(e) }); }
  });
}

// ---------------------------------------------------------------- HTTPS certificate

interface Tls { server: https.Server; selfSigned: boolean; fingerprint: string; expires: string; names: string[] }

function certNames() {
  const host = os.hostname().toLowerCase().replace(/[^a-z0-9.-]/g, "");
  const dns = ["localhost", ...(host ? [host, ...(host.includes(".") ? [] : [`${host}.local`])] : [])];
  return { dns: Array.from(new Set(dns)), ips: ["127.0.0.1", ...reachableAddresses()] };
}

function covers(cert: crypto.X509Certificate, want: { dns: string[]; ips: string[] }) {
  const san = cert.subjectAltName ?? "";
  const have = new Set(san.split(",").map((s) => s.trim().replace(/^IP Address:/, "IP:")));
  return want.ips.every((ip) => have.has(`IP:${ip}`)) && want.dns.every((d) => have.has(`DNS:${d}`));
}

function generateCert(want: { dns: string[]; ips: string[] }, prefix = "") {
  const pems = selfsigned.generate([{ name: "commonName", value: "DM Board" }], {
    keySize: 2048,
    days: 825,
    algorithm: "sha256",
    extensions: [
      { name: "basicConstraints", cA: false },
      { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
      { name: "extKeyUsage", serverAuth: true },
      { name: "subjectAltName", altNames: [...want.dns.map((value) => ({ type: 2, value })), ...want.ips.map((ip) => ({ type: 7, ip }))] },
    ],
  });
  fs.mkdirSync(TLS_DIR, { recursive: true });
  fs.writeFileSync(path.join(TLS_DIR, `${prefix}key.pem`), pems.private, { mode: 0o600 });
  fs.writeFileSync(path.join(TLS_DIR, `${prefix}cert.pem`), pems.cert);
  return { key: pems.private, cert: pems.cert };
}

// The browser on the server's own machine gets a certificate of its own, for localhost
// and 127.0.0.1 only. The one for other devices is remade whenever the machine's network
// addresses change; this one is not, so the exception a browser stores for it keeps.
const LOCAL_NAMES = { dns: ["localhost"], ips: ["127.0.0.1", "::1"] };
function loadLocalTls(app: Express): https.Server | null {
  if (TLS_MODE === "off") return null;
  const certFile = path.join(TLS_DIR, "local-cert.pem"), keyFile = path.join(TLS_DIR, "local-key.pem");
  let key: string, cert: string;
  try {
    cert = fs.readFileSync(certFile, "utf8");
    key = fs.readFileSync(keyFile, "utf8");
    const x = new crypto.X509Certificate(cert);
    if (!covers(x, LOCAL_NAMES) || new Date(x.validTo).getTime() < Date.now() + 30 * 86400e3) throw new Error("stale");
  } catch {
    ({ key, cert } = generateCert(LOCAL_NAMES, "local-"));
    console.log("made a new HTTPS certificate for this machine's own browser (localhost, 127.0.0.1)");
  }
  return https.createServer({
    key, cert,
    SNICallback: (name, cb) => cb(null, named && name.toLowerCase() === named.domain ? named.context : undefined),
  }, app);
}

// Connections that ask for the Let's Encrypt name get that certificate; everything else,
// including connections by numeric address, gets the machine's own.
let named: { domain: string; context: tls.SecureContext; fingerprint: string } | null = null;
function refreshNamedCertificate() {
  const c = acmeCertificate();
  if (!c) { named = null; return; }
  if (named?.fingerprint === c.fingerprint) return;
  try { named = { domain: c.domain, context: tls.createSecureContext({ key: c.key, cert: c.cert }), fingerprint: c.fingerprint }; }
  catch (e: any) { console.error(`certificate: the stored certificate for ${c.domain} cannot be used: ${e?.message ?? e}`); named = null; }
}

function describeCert(cert: string) {
  const x = new crypto.X509Certificate(cert);
  const names = (x.subjectAltName ?? "").split(",").map((s) => s.trim().replace(/^(DNS|IP Address):/, "")).filter(Boolean);
  return { fingerprint: x.fingerprint256, expires: new Date(x.validTo).toISOString(), names };
}

/** Uses DMBOARD_TLS_CERT/KEY when given, otherwise a certificate made here for this machine's addresses. */
function loadTls(app: Express): Tls | null {
  if (TLS_MODE === "off") return null;
  let key: string, cert: string, selfSigned = true;
  const customCert = process.env.DMBOARD_TLS_CERT, customKey = process.env.DMBOARD_TLS_KEY;
  if (customCert && customKey) {
    cert = fs.readFileSync(customCert, "utf8");
    key = fs.readFileSync(customKey, "utf8");
    selfSigned = false;
  } else {
    const want = certNames();
    try {
      cert = fs.readFileSync(path.join(TLS_DIR, "cert.pem"), "utf8");
      key = fs.readFileSync(path.join(TLS_DIR, "key.pem"), "utf8");
      const x = new crypto.X509Certificate(cert);
      const monthAhead = Date.now() + 30 * 86400e3;
      if (!covers(x, want) || new Date(x.validTo).getTime() < monthAhead) throw new Error("stale");
    } catch {
      ({ key, cert } = generateCert(want));
      console.log(`made a new HTTPS certificate for ${[...want.dns, ...want.ips].join(", ")}`);
    }
  }
  refreshNamedCertificate();
  const server = https.createServer({
    key, cert,
    SNICallback: (name, cb) => cb(null, named && name.toLowerCase() === named.domain ? named.context : undefined),
  }, app);
  const loaded: Tls = { server, selfSigned, ...describeCert(cert) };
  if (customCert && customKey) {
    // certbot, acme.sh and the like replace these files on renewal: pick the new ones up without a restart.
    let timer: NodeJS.Timeout | undefined;
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          const c = fs.readFileSync(customCert, "utf8"), k = fs.readFileSync(customKey, "utf8");
          server.setSecureContext({ key: k, cert: c });
          Object.assign(loaded, describeCert(c));
          console.log(`certificate: reloaded ${customCert}`);
        } catch (e: any) { console.error(`certificate: ${customCert} changed but could not be loaded: ${e?.message ?? e}`); }
      }, 2000);
    };
    for (const f of [customCert, customKey]) fs.watchFile(f, { interval: 10000, persistent: false }, reload);
  }
  return loaded;
}

// ---------------------------------------------------------------- listening

const state: { lan: boolean; host: string; listener: net.Server | null; tls: Tls | null; tlsLocal: https.Server | null; app: Express | null; http: http.Server | null; wide: boolean } =
  { wide: false, lan: false, host: "127.0.0.1", listener: null, tls: null, tlsLocal: null, app: null, http: null };

function wantLan() {
  if (ENV_LAN) return true;
  return PRODUCTION && storage.getSetting<boolean>("network.lan") === true;
}

/** What a connection to 127.0.0.1 is given: the certificate for this machine, or your own when one is set. */
const localTls = (): https.Server | null => state.tlsLocal ?? state.tls?.server ?? null;

/** Hands each new connection to the HTTPS or the HTTP server depending on its first byte. */
function createListener() {
  return net.createServer((socket) => {
    // A port below 1024 on macOS is held on every interface (see lowport.ts): what would not have reached 127.0.0.1 is closed here.
    if (state.wide && !state.lan && !(isLoopbackAddress(socket.localAddress) && isLoopbackAddress(socket.remoteAddress))) { socket.destroy(); return; }
    socket.setTimeout(30000, () => socket.destroy());
    const onError = () => socket.destroy();
    socket.once("error", onError);
    socket.once("data", (first) => {
      socket.pause();
      socket.setTimeout(0);
      socket.removeListener("error", onError);
      const encrypted = first[0] === 0x16; // TLS handshake record
      const secure = isLoopbackAddress(socket.localAddress) ? localTls() : state.tls?.server ?? null;
      const target: net.Server | null = encrypted ? secure : state.http;
      if (!target) { socket.destroy(); return; }
      socket.unshift(first);
      target.emit("connection", socket);
      process.nextTick(() => socket.resume());
    });
  });
}

function listen(host: string): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const l = createListener();
    l.once("error", reject);
    state.wide = PORT < 1024 && lowPortHost(host) !== host;
    l.listen({ port: PORT, host: PORT < 1024 ? lowPortHost(host) : host }, () => { l.removeListener("error", reject); resolve(l); });
  });
}

async function bind(lan: boolean) {
  const host = ENV_LAN ? ENV_HOST : lan ? "0.0.0.0" : ENV_HOST;
  if (lan && !state.tls && state.app) {
    try { state.tls = loadTls(state.app); }
    catch (e: any) { console.error(`HTTPS is off: ${e?.message ?? e}`); state.tls = null; }
  }
  const previous = state.listener;
  if (previous) await new Promise<void>((r) => { previous.close(); setImmediate(r); });
  let lastError: unknown;
  for (let i = 0; i < 10; i++) {
    try {
      state.listener = await listen(host);
      state.lan = lan; state.host = host;
      return;
    } catch (e) { lastError = e; if (!previous) break; await new Promise((r) => setTimeout(r, 150)); }
  }
  throw lastError;
}

async function setLan(lan: boolean) {
  if (lan === state.lan) { storage.setSetting("network.lan", lan); return; }
  const before = state.lan;
  try {
    await bind(lan);
    storage.setSetting("network.lan", lan);
    announce();
  } catch (e) {
    await bind(before).catch(() => {});
    throw e;
  }
}

function announce() {
  console.log(`serving on ${state.host}:${PORT}`);
  if (localTls()) console.log(`this machine: https://127.0.0.1:${PORT}/`);
  if (!state.lan) return;
  const scheme = state.tls ? "https" : "http";
  if (state.tls && named) console.log(`other devices: https://${named.domain}:${PORT}/ (trusted certificate)`);
  for (const a of reachableAddresses()) console.log(`other devices: ${scheme}://${a}:${PORT}/`);
  if (POLICY !== "open") console.log(`access code for other devices: ${accessCode()} (players: ${playerCode()})`);
  else console.log("warning: DMBOARD_ACCESS=open, so anyone who can reach this address can use the board");
}

export async function startListening(httpServer: http.Server, app: Express) {
  state.http = httpServer; state.app = app;
  // A certificate of your own is used for every connection, this machine's included.
  if (process.env.DMBOARD_TLS_CERT && process.env.DMBOARD_TLS_KEY) {
    try { state.tls = loadTls(app); }
    catch (e: any) { console.error(`the certificate in DMBOARD_TLS_CERT could not be used: ${e?.message ?? e}`); }
  }
  if (!state.tls) {
    try { state.tlsLocal = loadLocalTls(app); }
    catch (e: any) { console.error(`HTTPS on this machine is off: ${e?.message ?? e}`); state.tlsLocal = null; }
  }
  try {
    await bind(wantLan());
  } catch (err: any) {
    console.error(`listen failed on port ${PORT}: ${err?.code ?? err?.message ?? err}`);
    if (err?.code === "EACCES" && PORT < 1024) console.error(`this system does not let DM Board use port ${PORT}. Choose the port again in Settings > Start-up settings, or set DMBOARD_PORT=8420 in config.env. See "Port 443" in the README.`);
    process.exit(err?.code === "EADDRINUSE" ? 98 : 1);
  }
  announce();
}

export function stopListening() {
  try { state.listener?.close(); } catch { /* already closed */ }
}

function networkInfo(req: Request) {
  const addrs = state.lan ? reachableAddresses() : [];
  const scheme = state.tls ? "https" : "http";
  const base = addrs.map((a) => `${scheme}://${a}:${PORT}`);
  // The name with the trusted certificate goes first: that is the address to hand out.
  if (state.lan && state.tls && named) base.unshift(`https://${named.domain}:${PORT}`);
  const code = POLICY === "open" ? null : accessCode();
  const q = code ? `?code=${encodeURIComponent(code)}` : "";
  return {
    lan: state.lan,
    lanFixedByConfig: ENV_LAN,
    canToggle: PRODUCTION && !ENV_LAN,
    port: PORT,
    policy: POLICY,
    hostname: os.hostname(),
    localUrl: `${localTls() ? "https" : "http"}://127.0.0.1:${PORT}/`,
    urls: base.map((b) => `${b}/`),
    code,
    joinUrls: base.map((b) => (code ? `${b}/join${q}` : `${b}/`)),
    playerCode: code ? playerCode() : null,
    playerUrls: base.map((b) => (code ? `${b}/join?code=${encodeURIComponent(playerCode())}` : `${b}/#/player`)),
    screenUrls: base.map((b) => (code ? `${b}/join${q}&to=player` : `${b}/#/player/tv`)),
    tls: state.tls ? { selfSigned: state.tls.selfSigned, fingerprint: state.tls.fingerprint, expires: state.tls.expires, names: state.tls.names } : null,
    namedCertificate: state.tls && named ? named.domain : null,
    acme: acmeStatus(),
    devices: sessions().length,
    client: { local: isLocalClient(req), address: (req.socket.remoteAddress ?? "").replace(/^::ffff:/i, ""), secure: isTls(req) || isLocalClient(req) },
  };
}
