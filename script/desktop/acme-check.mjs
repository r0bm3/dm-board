// Checks the Let's Encrypt option end to end without touching Let's Encrypt.
//
//   node script/desktop/acme-check.mjs [--node <node>] [--entry <dist/index.cjs>] [--binding <better_sqlite3.node>]
//
// The certificate service is Pebble, the small ACME test server that Let's Encrypt
// publishes, with its companion DNS server (pebble-challtestsrv). DuckDNS and Cloudflare
// are stood in for by two tiny HTTP servers here that accept the same requests and write
// the records into that DNS server. So the ACME protocol, the DNS and HTTP proofs, storage,
// renewal and certificate switching are real; the real services' accounts, rate limits and
// public DNS are not exercised.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const NODE = arg("--node", process.execPath);
const ENTRY = path.resolve(arg("--entry", "dist/index.cjs"));
const BINDING = arg("--binding", "");
const WIN = process.platform === "win32";
const PEBBLE_VERSION = "v2.10.3";

const base = 8500 + Math.floor(Math.random() * 40) * 10;
const P = { board: base, acme: base + 1, acmeAdmin: base + 2, dns: base + 3, dnsAdmin: base + 4, duck: base + 5, cf: base + 6, http01: base + 7 };

let failed = 0, count = 0;
const check = (name, ok, detail = "") => {
  count++;
  if (!ok) failed++;
  console.log(`  ${ok ? "ok   " : "FAIL "} ${name}${detail ? ` (${detail})` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LAN = Object.values(os.networkInterfaces()).flat().find((a) => a && !a.internal && a.family === "IPv4")?.address ?? null;

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "dmboard-acme-"));
const DATA = path.join(ROOT, "data dir");
fs.mkdirSync(DATA, { recursive: true });
const children = [];
const servers = [];
const cleanup = () => {
  for (const c of children) { try { c.kill(); } catch { /* gone */ } }
  for (const s of servers) { try { s.close(); } catch { /* closed */ } }
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch { /* still in use on Windows */ }
};

// ---------------------------------------------------------------- Pebble and its DNS server

function tools() {
  const dir = process.env.PEBBLE_DIR || path.join(os.tmpdir(), `pebble-${PEBBLE_VERSION}`);
  const osName = WIN ? "windows" : process.platform === "darwin" ? "darwin" : "linux";
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  const exe = WIN ? ".exe" : "";
  const out = {};
  for (const name of ["pebble", "pebble-challtestsrv"]) {
    const bin = path.join(dir, `${name}${exe}`);
    if (!fs.existsSync(bin)) {
      fs.mkdirSync(dir, { recursive: true });
      const tgz = path.join(dir, `${name}.tar.gz`);
      execFileSync("curl", ["-fsSL", "--retry", "3", "-o", tgz, `https://github.com/letsencrypt/pebble/releases/download/${PEBBLE_VERSION}/${name}-${osName}-${arch}.tar.gz`]);
      execFileSync("tar", ["-xzf", tgz, "-C", dir]);
      const found = fs.readdirSync(dir, { recursive: true }).map(String).find((f) => path.basename(f) === `${name}${exe}`);
      if (!found) throw new Error(`${name} not found in the download`);
      if (path.join(dir, found) !== bin) fs.renameSync(path.join(dir, found), bin);
      if (!WIN) fs.chmodSync(bin, 0o755);
    }
    out[name] = bin;
  }
  return out;
}

/** A throwaway certificate, made with the openssl command so that this script needs nothing but Node. */
function makeCert(commonName, file) {
  const cert = path.join(ROOT, `${file}-cert.pem`), key = path.join(ROOT, `${file}-key.pem`);
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-keyout", key, "-out", cert, "-subj", `/CN=${commonName}`,
    "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], { stdio: "ignore" });
  return { cert, key, pem: fs.readFileSync(cert, "utf8") };
}
const pebbleTls = makeCert("pebble test directory", "pebble");
const pems = { cert: pebbleTls.pem };
const PEBBLE_CERT = pebbleTls.cert, PEBBLE_KEY = pebbleTls.key;
const DIRECTORY = `https://127.0.0.1:${P.acme}/dir`;

let pebble = null;
async function startPebble(bin, validitySeconds) {
  if (pebble) { pebble.kill(); await new Promise((r) => pebble.once("exit", r)); }
  const cfg = path.join(ROOT, "pebble.json");
  fs.writeFileSync(cfg, JSON.stringify({ pebble: {
    listenAddress: `127.0.0.1:${P.acme}`, managementListenAddress: `127.0.0.1:${P.acmeAdmin}`,
    certificate: PEBBLE_CERT, privateKey: PEBBLE_KEY, httpPort: P.http01, tlsPort: P.http01 + 1,
    ocspResponderURL: "", externalAccountBindingRequired: false, retryAfter: { authz: 1, order: 1 },
    profiles: { default: { description: "test", validityPeriod: validitySeconds } },
  } }));
  pebble = spawn(bin, ["-config", cfg, "-dnsserver", `127.0.0.1:${P.dns}`], { env: { ...process.env, PEBBLE_VA_NOSLEEP: "1", PEBBLE_WFE_NONCEREJECT: "0", PEBBLE_AUTHZREUSE: "0" }, stdio: ["ignore", "ignore", "pipe"] });
  let err = ""; pebble.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
  children.push(pebble);
  for (let i = 0; i < 50; i++) {
    try { await get(DIRECTORY, { ca: pems.cert }); return; } catch { await sleep(200); }
  }
  throw new Error(`Pebble did not start: ${err}`);
}

function get(url, { ca, servername, method = "GET", body, headers = {} } = {}) {
  const u = new URL(url);
  const lib = u.protocol === "https:" ? https : http;
  const data = body === undefined ? null : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = lib.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, ca, servername, rejectUnauthorized: !!ca,
      headers: { ...(data ? { "Content-Type": "application/json", "Content-Length": data.length } : {}), ...headers }, agent: false, timeout: 15000 }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => { const text = Buffer.concat(chunks).toString(); let json = null; try { json = JSON.parse(text); } catch { /* text */ } resolve({ status: res.statusCode, text, json }); });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end(data ?? undefined);
  });
}
const dnsAdmin = (route, body) => get(`http://127.0.0.1:${P.dnsAdmin}/${route}`, { method: "POST", body });

// ---------------------------------------------------------------- stand-ins for DuckDNS and Cloudflare

const duck = { txtSet: 0, txtCleared: 0, address: "", refused: 0 };
const cf = { created: 0, deleted: 0, records: new Map(), refused: 0 };
function standIns() {
  servers.push(http.createServer(async (req, res) => {
    const q = new URL(req.url, "http://x").searchParams;
    const host = `${q.get("domains")}.duckdns.org.`;
    if (q.get("token") !== "duck-good") { duck.refused++; res.end("KO"); return; }
    if (q.has("ip")) { duck.address = q.get("ip"); await dnsAdmin("add-a", { host, addresses: [q.get("ip")] }); }
    else if (q.get("clear") === "true") { duck.txtCleared++; await dnsAdmin("clear-txt", { host: `_acme-challenge.${host}` }); }
    else { duck.txtSet++; await dnsAdmin("set-txt", { host: `_acme-challenge.${host}`, value: q.get("txt") }); }
    res.end("OK");
  }).listen(P.duck, "127.0.0.1"));
  servers.push(http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const send = (code, body) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
      const u = new URL(req.url, "http://x");
      if (req.headers.authorization !== "Bearer cf-good") { cf.refused++; return send(403, { success: false, errors: [{ code: 10000, message: "Authentication error" }], result: null }); }
      if (req.method === "GET" && u.pathname === "/zones") return send(200, { success: true, errors: [], result: u.searchParams.get("name") === "campaign.test" ? [{ id: "zone1", name: "campaign.test" }] : [] });
      const m = /^\/zones\/zone1\/dns_records(?:\/(\w+))?$/.exec(u.pathname);
      if (m && req.method === "POST") {
        const b = JSON.parse(Buffer.concat(chunks).toString());
        if (b.type !== "TXT" || !/^".*"$/.test(b.content)) return send(400, { success: false, errors: [{ code: 9000, message: "bad record" }], result: null });
        const id = `rec${++cf.created}`;
        cf.records.set(id, b.name);
        await dnsAdmin("set-txt", { host: `${b.name}.`, value: b.content.slice(1, -1) });
        return send(200, { success: true, errors: [], result: { id } });
      }
      if (m && m[1] && req.method === "DELETE" && cf.records.has(m[1])) {
        await dnsAdmin("clear-txt", { host: `${cf.records.get(m[1])}.` });
        cf.records.delete(m[1]); cf.deleted++;
        return send(200, { success: true, errors: [], result: { id: m[1] } });
      }
      send(404, { success: false, errors: [{ code: 7003, message: "no route" }], result: null });
    });
  }).listen(P.cf, "127.0.0.1"));
}

// ---------------------------------------------------------------- the board

let board = null, boardLog = "";
async function startBoard(extra = {}) {
  await stopBoard();
  boardLog = "";
  board = spawn(NODE, [ENTRY], {
    cwd: DATA,
    env: { ...process.env, NODE_ENV: "production", HOST: "0.0.0.0", PORT: String(P.board), DMBOARD_ACCESS: "open", NODE_EXTRA_CA_CERTS: PEBBLE_CERT,
      DMBOARD_ACME_DUCKDNS_API: `http://127.0.0.1:${P.duck}`, DMBOARD_ACME_CLOUDFLARE_API: `http://127.0.0.1:${P.cf}`,
      DMBOARD_ACME_DNS_RESOLVER: `127.0.0.1:${P.dns}`, DMBOARD_ACME_HTTP_PORT: String(P.http01),
      ...(BINDING ? { BETTER_SQLITE3_BINDING: path.resolve(BINDING) } : {}), ...extra },
    stdio: ["ignore", "pipe", "pipe"],
  });
  board.stdout.on("data", (d) => { boardLog += d; });
  board.stderr.on("data", (d) => { boardLog += d; });
  children.push(board);
  for (let i = 0; i < 100; i++) {
    try { if ((await get(`http://127.0.0.1:${P.board}/api/health`)).status === 200) return; } catch { /* not up yet */ }
    await sleep(150);
  }
  throw new Error(`the board did not start:\n${boardLog}`);
}
async function stopBoard() {
  if (!board) return;
  const b = board; board = null;
  if (b.exitCode === null) { b.kill(); await new Promise((r) => b.once("exit", r)); }
}
const api = (method, route, body) => get(`http://127.0.0.1:${P.board}${route}`, { method, body });
const info = async () => (await api("GET", "/api/network")).json;
async function settle(seconds = 90) {
  let n = null;
  for (let i = 0; i < seconds * 4; i++) { n = await info(); if (n.acme.state !== "working") return n; await sleep(250); }
  return n;
}
/** The certificate a browser gets when it asks for `servername` (or for a numeric address when omitted). */
function presented(servername) {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ host: "127.0.0.1", port: P.board, servername, rejectUnauthorized: false }, () => {
      const c = s.getPeerX509Certificate();
      resolve({ names: c.subjectAltName ?? "", issuer: c.issuer.replace(/\n/g, ", "), subject: c.subject, fingerprint: c.fingerprint256, lifetime: (new Date(c.validTo) - new Date(c.validFrom)) / 1000 });
      s.end();
    });
    s.on("error", reject);
  });
}

// ---------------------------------------------------------------- checks

async function main() {
  const bins = tools();
  const dnsSrv = spawn(bins["pebble-challtestsrv"], ["-defaultIPv4", "127.0.0.1", "-defaultIPv6", "", "-dnsserver", `127.0.0.1:${P.dns}`, "-management", `127.0.0.1:${P.dnsAdmin}`, "-http01", "", "-https01", "", "-tlsalpn01", "", "-doh", ""], { stdio: "ignore" });
  children.push(dnsSrv);
  standIns();
  await startPebble(bins.pebble, 90 * 86400);
  const root = (await get(`https://127.0.0.1:${P.acmeAdmin}/roots/0`, { ca: pems.cert })).text;
  const trusted = (name) => get(`https://127.0.0.1:${P.board}/api/health`, { ca: root, servername: name }).then((r) => r.status === 200, (e) => e.code ?? e.message);
  console.log(`Pebble ${PEBBLE_VERSION} on ${process.platform} ${process.arch}, Node ${execFileSync(NODE, ["--version"]).toString().trim()}`);

  console.log("\nsetting up");
  await startBoard();
  let n = await info();
  check("the option is offered and off to begin with", n.acme.available === true && n.acme.state === "off" && n.namedCertificate === null);
  const duckCfg = { domain: "dmtest.duckdns.org", challenge: "duckdns", token: "duck-good", directory: DIRECTORY, setAddress: true, agreeTos: true, email: "" };
  let r = await api("PUT", "/api/network/acme", { ...duckCfg, agreeTos: false });
  check("refused without agreeing to the subscriber agreement", r.status === 400 && /agree/i.test(r.json?.message ?? ""), r.json?.message);
  r = await api("PUT", "/api/network/acme", { ...duckCfg, domain: "192.168.1.20" });
  check("an address instead of a name is refused", r.status === 400);
  r = await api("PUT", "/api/network/acme", { ...duckCfg, domain: "board.local", challenge: "http" });
  check("a private name is refused", r.status === 400 && /public/i.test(r.json?.message ?? ""), r.json?.message);
  r = await api("PUT", "/api/network/acme", { ...duckCfg, domain: "board.example.com" });
  check("DuckDNS needs a duckdns.org name", r.status === 400);
  r = await api("PUT", "/api/network/acme", { ...duckCfg, token: "" });
  check("DNS proof needs a token", r.status === 400);
  check("nothing was requested by the refused settings", duck.txtSet === 0 && (await info()).acme.state === "off");

  console.log("\nDNS proof through DuckDNS");
  r = await api("PUT", "/api/network/acme", duckCfg);
  check("settings accepted", r.status === 200 && ["working", "active"].includes(r.json?.acme?.state), `${r.status} ${r.json?.acme?.state ?? r.text.slice(0, 200)}`);
  check("the token is not sent back to the browser", !r.text.includes("duck-good") && r.json?.acme?.hasToken === true);
  n = await settle();
  check("certificate issued", n.acme.state === "active" && !n.acme.error, n.acme.error || n.acme.state);
  let first = await presented("dmtest.duckdns.org");
  check("served to browsers that ask for the name", /DNS:dmtest\.duckdns\.org/.test(first.names) && /Pebble/i.test(first.issuer), `${first.names}; ${first.issuer}`);
  check("and it verifies against the issuer's root", (await trusted("dmtest.duckdns.org")) === true, String(await trusted("dmtest.duckdns.org")));
  const byAddress = await presented(undefined);
  check("connections by numeric address keep the machine's own certificate", /DM Board/.test(byAddress.subject) && byAddress.fingerprint !== first.fingerprint, byAddress.subject.replace(/\n/g, ", "));
  check("the name is listed first for other devices", n.urls[0] === `https://dmtest.duckdns.org:${P.board}/` && n.joinUrls[0].startsWith("https://dmtest.duckdns.org:") && n.namedCertificate === "dmtest.duckdns.org", n.urls[0]);
  check("the DNS record was set once and removed afterwards", duck.txtSet === 1 && duck.txtCleared === 1, `set ${duck.txtSet}, cleared ${duck.txtCleared}`);
  if (LAN) check("the name was pointed at this machine's network address", duck.address === LAN, `${duck.address} vs ${LAN}`);
  check("renewal is planned at two thirds of the lifetime", Math.abs((new Date(n.acme.certificate.renewAfter) - Date.now()) / 86400e3 - 60) < 1, n.acme.certificate.renewAfter);
  const keyFile = path.join(DATA, "tls", "acme", "dmtest.duckdns.org.key.pem");
  check("key and certificate are in the data folder", fs.existsSync(keyFile) && fs.existsSync(path.join(DATA, "tls", "acme", "dmtest.duckdns.org.cert.pem")));
  if (!WIN) check("the private key is readable by its owner only", (fs.statSync(keyFile).mode & 0o077) === 0, (fs.statSync(keyFile).mode & 0o777).toString(8));

  console.log("\nrestart, renewal on request, failure");
  await startBoard();
  n = await settle();
  let again = await presented("dmtest.duckdns.org");
  check("a restart reuses the stored certificate without asking again", n.acme.state === "active" && again.fingerprint === first.fingerprint && duck.txtSet === 1, `requests ${duck.txtSet}`);
  r = await api("POST", "/api/network/acme/request");
  // the request is answered before the work starts: wait for it to begin, then to end
  for (let i = 0; i < 120 && duck.txtSet < 2; i++) await sleep(250);
  n = await settle();
  again = await presented("dmtest.duckdns.org");
  check("a new certificate on request is in use without a restart", r.status === 200 && n.acme.state === "active" && again.fingerprint !== first.fingerprint && duck.txtSet === 2, `requests ${duck.txtSet}`);
  r = await api("PUT", "/api/network/acme", { ...duckCfg, token: "duck-wrong" });
  n = await settle();
  const still = await presented("dmtest.duckdns.org");
  check("a failed renewal is reported", /DuckDNS/.test(n.acme.error) && duck.refused > 0, n.acme.error);
  check("and the certificate already in place keeps being served", still.fingerprint === again.fingerprint && n.acme.state === "active");

  console.log("\nDNS proof through Cloudflare");
  r = await api("PUT", "/api/network/acme", { domain: "board.campaign.test", challenge: "cloudflare", token: "cf-wrong", directory: DIRECTORY, agreeTos: true });
  n = await settle();
  check("a wrong API token is reported and nothing is served for the name", n.acme.state === "error" && /Cloudflare/.test(n.acme.error) && n.namedCertificate === null, n.acme.error);
  const refusedBefore = cf.refused;
  await startBoard();
  await sleep(4000);
  n = await settle();
  check("a failure is not retried automatically within the hour, also after a restart", cf.refused === refusedBefore && n.acme.state === "error" && /Cloudflare/.test(n.acme.error), `refused ${cf.refused}/${refusedBefore}`);
  r = await api("PUT", "/api/network/acme", { domain: "board.campaign.test", challenge: "cloudflare", token: "cf-good", directory: DIRECTORY, agreeTos: true });
  n = await settle();
  let c = await presented("board.campaign.test");
  check("certificate issued", n.acme.state === "active" && /DNS:board\.campaign\.test/.test(c.names) && (await trusted("board.campaign.test")) === true, n.acme.error || c.names);
  check("the record was created in the zone and deleted afterwards", cf.created === 1 && cf.deleted === 1 && cf.records.size === 0, `created ${cf.created}, deleted ${cf.deleted}`);
  check("the old name is no longer answered with a named certificate", /DM Board/.test((await presented("dmtest.duckdns.org")).subject));

  console.log("\nHTTP proof");
  r = await api("PUT", "/api/network/acme", { domain: "web.campaign.test", challenge: "http", directory: DIRECTORY, agreeTos: true });
  n = await settle();
  c = await presented("web.campaign.test");
  check("certificate issued", n.acme.state === "active" && /DNS:web\.campaign\.test/.test(c.names) && (await trusted("web.campaign.test")) === true, n.acme.error || c.names);
  r = await get(`http://127.0.0.1:${P.board}/.well-known/acme-challenge/unknown`);
  check("unknown challenge files are not answered", r.status === 404);

  console.log("\nswitching it off");
  r = await api("DELETE", "/api/network/acme");
  n = await info();
  check("the name is no longer offered or served", r.status === 200 && n.acme.state === "off" && n.namedCertificate === null && !n.urls.some((u) => u.includes("campaign.test")) && /DM Board/.test((await presented("web.campaign.test")).subject));

  console.log("\nset in config.env, automatic renewal, certificate files from another client");
  await stopBoard();
  await startPebble(bins.pebble, 24); // certificates that last 24 seconds, so renewal is due after 16
  const root2 = (await get(`https://127.0.0.1:${P.acmeAdmin}/roots/0`, { ca: pems.cert })).text;
  const ownCert = path.join(ROOT, "own-cert.pem"), ownKey = path.join(ROOT, "own-key.pem");
  makeCert("first external", "own");
  const setBefore = duck.txtSet;
  await startBoard({ DMBOARD_ACME_DOMAIN: "renew.duckdns.org", DMBOARD_ACME_CHALLENGE: "dns-duckdns", DMBOARD_ACME_DNS_TOKEN: "duck-good", DMBOARD_ACME_AGREE_TOS: "yes",
    DMBOARD_ACME_DIRECTORY: DIRECTORY, DMBOARD_ACME_CHECK_SECONDS: "3", DMBOARD_TLS_CERT: ownCert, DMBOARD_TLS_KEY: ownKey });
  await sleep(2500);
  n = await settle();
  first = await presented("renew.duckdns.org");
  check("issued from config.env settings", n.acme.state === "active" && n.acme.fixedByConfig === true && first.lifetime < 60, `${n.acme.error || n.acme.state}, lifetime ${first.lifetime}s`);
  r = await api("PUT", "/api/network/acme", duckCfg);
  check("and those settings cannot be changed from the page", r.status === 400 && /config\.env/.test(r.json?.message ?? ""));
  check("certificate files from another client are used for everything else", /first external/.test((await presented(undefined)).subject));
  makeCert("second external", "own");
  let renewed = null, reloaded = false;
  for (let i = 0; i < 100 && !(renewed && reloaded); i++) {
    await sleep(500);
    const now = await presented("renew.duckdns.org");
    if (now.fingerprint !== first.fingerprint) renewed = now;
    reloaded = /second external/.test((await presented(undefined)).subject);
  }
  check("renewed by itself once two thirds of the lifetime had passed", !!renewed && duck.txtSet > setBefore + 1, `proofs ${duck.txtSet - setBefore}`);
  check("after registering again with a service that had forgotten the account", /certificate: issued for renew\.duckdns\.org/.test(boardLog));
  check("the renewed certificate verifies", !!renewed && (await get(`https://127.0.0.1:${P.board}/api/health`, { ca: root2, servername: "renew.duckdns.org" }).then((x) => x.status === 200, () => false)));
  check("replaced certificate files are picked up without a restart", reloaded);
  await stopBoard();

  console.log(`\n${count - failed} of ${count} passed`);
  if (failed) console.log(`\nboard log:\n${boardLog.slice(-3000)}`);
}

main().catch((e) => { failed++; console.error(`\nFAILED: ${e?.stack ?? e}\n${boardLog.slice(-3000)}`); }).finally(() => { cleanup(); process.exit(failed ? 1 : 0); });
