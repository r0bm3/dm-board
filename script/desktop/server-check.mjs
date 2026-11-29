// Starts the DM Board server by itself and checks the things that differ between
// operating systems and between the two layouts it supports:
//   same machine       browser and server together, plain HTTP on 127.0.0.1
//   separate machines  browser elsewhere, HTTPS on the network address plus an access code
//
//   node script/desktop/server-check.mjs [--node <node>] [--entry <dist/index.cjs>] [--binding <better_sqlite3.node>]
//
// With no arguments it uses the Node running this script and ./dist/index.cjs.
// "Another machine" is stood in for by this machine's own network address: requests sent
// there arrive from a non-loopback address, which is what the server keys on.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const NODE = arg("--node", process.execPath);
const ENTRY = path.resolve(arg("--entry", "dist/index.cjs"));
const BINDING = arg("--binding", "");
const WIN = process.platform === "win32";
const PORT = 8460 + Math.floor(Math.random() * 30);

let failed = 0, count = 0;
const check = (name, ok, detail = "") => {
  count++;
  if (!ok) failed++;
  console.log(`  ${ok ? "ok   " : "FAIL "} ${name}${detail ? ` (${detail})` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LAN = (() => {
  const all = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? [])
    if (!a.internal && a.family === "IPv4") all.push(a.address);
  return all.find((a) => !a.startsWith("169.254.")) ?? all[0] ?? null;
})();

// The data folder deliberately has a dot folder and a space in its path: both are normal
// (~/.var/app/... under Flatpak, "Application Support" on macOS, "DM Board" on Windows).
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "dmboard-check-"));
const DATA = path.join(ROOT, ".var", "app data", "dm-board");
fs.mkdirSync(DATA, { recursive: true });

function request(url, { method = "GET", headers = {}, body, cookie } = {}) {
  const u = new URL(url);
  const lib = u.protocol === "https:" ? https : http;
  const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  const h = { ...headers };
  if (data && !Buffer.isBuffer(body)) h["Content-Type"] = "application/json";
  if (data) h["Content-Length"] = data.length;
  if (cookie) h.Cookie = cookie;
  return new Promise((resolve) => {
    const req = lib.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: h, rejectUnauthorized: false, agent: false, timeout: 15000 }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString("utf8")); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, buf, json, cert: res.socket.getPeerCertificate ? res.socket.getPeerCertificate() : null });
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (e) => resolve({ status: 0, error: e.code || e.message, headers: {}, buf: Buffer.alloc(0), json: null }));
    if (data) req.write(data);
    req.end();
  });
}

let child = null, output = "";
async function start(env = {}) {
  output = "";
  child = spawn(NODE, [ENTRY], {
    cwd: DATA,
    env: { ...process.env, NODE_ENV: "production", DMBOARD_PACKAGED: "1", DMBOARD_VERSION: "check", PORT: String(PORT), HOST: "127.0.0.1",
      ...(BINDING ? { BETTER_SQLITE3_BINDING: path.resolve(BINDING) } : {}), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.exitInfo = null;
  child.stdout.on("data", (d) => { output += d; });
  child.stderr.on("data", (d) => { output += d; });
  child.once("exit", (code, signal) => { child.exitInfo = { code, signal }; });
  for (let i = 0; i < 100; i++) {
    if (child.exitInfo) break;
    if ((await request(`${local}/api/health`)).status === 200) return true;
    await sleep(150);
  }
  console.log(output);
  return false;
}
async function waitExit(c, ms = 8000) {
  for (let i = 0; i < ms / 100 && !c.exitInfo; i++) await sleep(100);
  return c.exitInfo;
}

const local = `http://127.0.0.1:${PORT}`;
const lanHttp = LAN && `http://${LAN}:${PORT}`;
const lanHttps = LAN && `https://${LAN}:${PORT}`;

// A short silent WAV, big enough to ask for a byte range from.
function wav(seconds = 1) {
  const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
  return b;
}

async function main() {
  console.log(`server check on ${process.platform} ${process.arch}, node ${NODE}`);
  console.log(`data folder: ${DATA}`);
  console.log(`network address: ${LAN ?? "none found"}`);

  // ------------------------------------------------------------ same machine
  console.log("\nSame machine (browser and server together)");
  check("server starts", await start());
  const h = await request(`${local}/api/health`);
  const wantOs = WIN ? "windows" : process.platform === "darwin" ? "macos" : "linux";
  check("reports the operating system it runs on", h.json?.os === wantOs && !!h.json?.arch, `${h.json?.os} ${h.json?.arch}`);
  check("reports its data folder to the local browser", h.json?.dataDir && fs.realpathSync.native(h.json.dataDir).toLowerCase() === fs.realpathSync.native(DATA).toLowerCase());
  check("local browser may quit the app", h.json?.canQuit === true);
  check("local browser needs no access code", (await request(`${local}/api/assets?kind=audio`)).status === 200);
  check("database created in the data folder", fs.existsSync(path.join(DATA, "data.db")));

  const clip = wav(2);
  const up = await request(`${local}/api/assets?kind=audio&name=Check%20clip`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: clip });
  check("audio upload is stored", up.status === 200 && up.json?.id > 0, `HTTP ${up.status}`);
  const id = up.json?.id;
  const whole = await request(`${local}/api/assets/${id}/file`);
  check("uploaded audio plays back from a dot folder path", whole.status === 200 && whole.buf.equals(clip), `HTTP ${whole.status}, ${whole.buf.length} bytes`);
  const part = await request(`${local}/api/assets/${id}/file`, { headers: { Range: "bytes=100-199" } });
  check("byte ranges work (seeking and looping)", part.status === 206 && part.buf.equals(clip.subarray(100, 200)), `HTTP ${part.status}`);
  const shell = await request(`${local}/`);
  check("dashboard page is served", shell.status === 200 && /<div id="root"/.test(shell.buf.toString()));
  const pack = await request(`${local}/packs/folk-horror/index.json`);
  const anyStatic = await request(`${local}/favicon.png`);
  check("static files are served", anyStatic.status === 200, `favicon ${anyStatic.status}, pack index ${pack.status}`);

  check("another site's name for 127.0.0.1 is refused (DNS rebinding)", (await request(`${local}/api/health`, { headers: { Host: "evil.example" } })).status === 403);
  check("another site's POST is refused", (await request(`${local}/api/events`, { method: "POST", headers: { Origin: "http://evil.example" }, body: { tableName: "x", text: "y" } })).status === 403);
  if (LAN) check("not reachable on the network address", (await request(`${lanHttp}/api/health`)).status === 0);

  const net0 = await request(`${local}/api/network`);
  check("network access is off to begin with", net0.json?.lan === false && net0.json?.canToggle === true);

  // ------------------------------------------------------------ separate machines
  console.log("\nSeparate machines (browser on another device)");
  const on = await request(`${local}/api/network`, { method: "PUT", body: { lan: true } });
  check("network access can be switched on while running", on.status === 200 && on.json?.lan === true, `HTTP ${on.status} ${on.json?.message ?? ""}`);
  const code = on.json?.code;
  check("an access code exists", /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code ?? ""), code);
  check("the local address still works over plain HTTP", (await request(`${local}/api/assets?kind=audio`)).status === 200);
  check("HTTPS certificate was made", on.json?.tls?.selfSigned === true && fs.existsSync(path.join(DATA, "tls", "cert.pem")));

  let cookie = "";
  if (!LAN) {
    console.log("  skipped: this machine has no network address, so the remote path cannot be exercised");
  } else {
    check("the network address is listed", (on.json?.urls ?? []).includes(`${lanHttps}/`), (on.json?.urls ?? []).join(" "));
    const hs = await request(`${lanHttps}/api/health`);
    check("HTTPS answers on the network address", hs.status === 200 && hs.json?.app === "dm-board", hs.error ?? `HTTP ${hs.status}`);
    const san = hs.cert?.subjectaltname ?? "";
    check("certificate names the network address", san.includes(`IP Address:${LAN}`), san);
    check("plain HTTP answers on the same port", (await request(`${lanHttp}/api/health`)).status === 200);
    check("a remote browser is not told where the files are", hs.json?.dataDir === null && hs.json?.os === undefined);
    const acc = await request(`${lanHttps}/api/access`);
    check("a remote browser is asked for the code", acc.json?.required === true && acc.json?.authorized === false && acc.json?.local === false);
    check("the page itself loads without the code", (await request(`${lanHttps}/`)).status === 200);
    for (const p of ["/api/assets?kind=audio", `/api/assets/${id}/file`, "/api/network", "/api/scenes", "/api/ddb/status", "/api/party"]) {
      const r = await request(`${lanHttps}${p}`);
      check(`without the code ${p.split("?")[0]} is closed`, r.status === 401, `HTTP ${r.status}`);
    }
    check("uploads without the code are refused", (await request(`${lanHttps}/api/assets?kind=audio&name=x`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: clip })).status === 401);
    check("a wrong code is refused", (await request(`${lanHttps}/api/access/login`, { method: "POST", body: { code: "AAAA-AAAA" } })).status === 401);
    const login = await request(`${lanHttps}/api/access/login`, { method: "POST", body: { code: code.toLowerCase().replace("-", " ") } });
    const set = String(login.headers["set-cookie"] ?? "");
    cookie = set.split(";")[0];
    check("the right code signs the device in", login.status === 200 && cookie.startsWith("dmboard_session="), `HTTP ${login.status}`);
    check("the session cookie is HttpOnly, Secure and SameSite=Strict", /HttpOnly/i.test(set) && /Secure/i.test(set) && /SameSite=Strict/i.test(set));
    check("signed in: the library opens", (await request(`${lanHttps}/api/assets?kind=audio`, { cookie })).status === 200);
    const far = await request(`${lanHttps}/api/assets/${id}/file`, { cookie, headers: { Range: "bytes=0-99" } });
    check("signed in: audio streams over HTTPS", far.status === 206 && far.buf.equals(clip.subarray(0, 100)), `HTTP ${far.status}`);
    const up2 = await request(`${lanHttps}/api/assets?kind=audio&name=Remote%20clip`, { method: "POST", cookie, headers: { "Content-Type": "audio/wav", Origin: lanHttps }, body: clip });
    check("signed in: uploads work from the other device", up2.status === 200 && up2.json?.id > 0, `HTTP ${up2.status}`);
    check("signed in: another site's POST is still refused", (await request(`${lanHttps}/api/events`, { method: "POST", cookie, headers: { Origin: "https://evil.example" }, body: { tableName: "x", text: "y" } })).status === 403);
    check("a remote browser cannot stop the server", (await request(`${lanHttps}/api/quit`, { method: "POST", cookie })).status === 403);
    const jn = await request(`${lanHttps}/join?code=${code}&to=player`);
    check("the join link signs a device in and goes to the player screen", jn.status === 302 && jn.headers.location === "/#/player" && /dmboard_session=\S+/.test(String(jn.headers["set-cookie"] ?? "")));
    const jbad = await request(`${lanHttps}/join?code=ZZZZ-ZZZZ`);
    check("a join link with a wrong code signs nobody in", jbad.status === 302 && !jbad.headers["set-cookie"]);
    check("requests relayed by a proxy on this machine are not treated as local",
      (await request(`${local}/api/assets?kind=audio`, { headers: { "X-Forwarded-For": "203.0.113.9" } })).status === 401);
    check("a foreign name for 127.0.0.1 is not treated as local", (await request(`${local}/api/assets?kind=audio`, { headers: { Host: "evil.example" } })).status === 401);
  }

  // ------------------------------------------------------------ restart
  console.log("\nStopping and starting again");
  const first = child;
  if (WIN) {
    check("quit request from the local browser is accepted", (await request(`${local}/api/quit`, { method: "POST" })).status === 200);
  } else {
    first.kill("SIGTERM");
  }
  const ex = await waitExit(first);
  check(WIN ? "server exits cleanly after quit" : "SIGTERM stops the server cleanly", ex && ex.code === 0, JSON.stringify(ex));
  check("database was closed properly (no leftover write-ahead log)", !fs.existsSync(path.join(DATA, "data.db-wal")) || fs.statSync(path.join(DATA, "data.db-wal")).size === 0);
  check("server starts again", await start());
  const net1 = await request(`${local}/api/network`);
  check("network access is remembered", net1.json?.lan === true && net1.json?.code === code);
  if (LAN) {
    check("the signed-in device is remembered", (await request(`${lanHttps}/api/assets?kind=audio`, { cookie })).status === 200);
    const before = crypto.createHash("sha256").update(fs.readFileSync(path.join(DATA, "tls", "cert.pem"))).digest("hex");
    const again = await request(`${lanHttps}/api/health`);
    check("the certificate is reused, so browsers do not warn twice", again.status === 200 && before === crypto.createHash("sha256").update(fs.readFileSync(path.join(DATA, "tls", "cert.pem"))).digest("hex"));
    const fresh = await request(`${local}/api/network/code`, { method: "POST" });
    check("a new code signs other devices out", fresh.json?.code && fresh.json.code !== code && (await request(`${lanHttps}/api/assets?kind=audio`, { cookie })).status === 401);
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await request(`${lanHttps}/api/access/login`, { method: "POST", body: { code: "BBBB-BBBB" } })).status;
    check("repeated wrong codes are slowed down", last === 429, `HTTP ${last}`);
  }
  const off = await request(`${local}/api/network`, { method: "PUT", body: { lan: false } });
  check("network access can be switched off again", off.json?.lan === false && (!LAN || (await request(`${lanHttp}/api/health`)).status === 0));
  check("quit request stops the server", (await request(`${local}/api/quit`, { method: "POST" })).status === 200 && (await waitExit(child))?.code === 0);

  // ------------------------------------------------------------ headless server set up from config
  console.log("\nServer set up from the environment (headless box)");
  check("starts with HOST=0.0.0.0", await start({ HOST: "0.0.0.0" }));
  const cfg = await request(`${local}/api/network`);
  check("network access is on and fixed by configuration", cfg.json?.lan === true && cfg.json?.canToggle === false);
  check("the log gives the address and the access code", /other devices: https:\/\//.test(output) === !!LAN && /access code for other devices: [A-Z0-9]{4}-[A-Z0-9]{4}/.test(output));
  check("switching it off from the page is refused", (await request(`${local}/api/network`, { method: "PUT", body: { lan: false } })).status === 409);
  child.kill(); await waitExit(child);

  check("starts with DMBOARD_ACCESS=strict", await start({ HOST: "0.0.0.0", DMBOARD_ACCESS: "strict" }));
  check("strict: even the local browser needs the code", (await request(`${local}/api/assets?kind=audio`)).status === 401);
  const token = fs.readFileSync(path.join(DATA, "server.token"), "utf8").trim();
  check("strict: a quit without the launcher's token is refused", (await request(`${local}/api/quit`, { method: "POST" })).status === 403);
  check("strict: the launcher's token stops the server", (await request(`${local}/api/quit`, { method: "POST", headers: { "X-DMBoard-Token": token } })).status === 200 && (await waitExit(child))?.code === 0);
  check("the token file is removed on exit", !fs.existsSync(path.join(DATA, "server.token")));

  check("starts with DMBOARD_TLS=off", await start({ HOST: "0.0.0.0", DMBOARD_TLS: "off" }));
  const plain = await request(`${local}/api/network`);
  check("TLS off: addresses are plain HTTP", plain.json?.tls === null && (plain.json?.urls ?? []).every((u) => u.startsWith("http://")));
  if (LAN) check("TLS off: HTTPS is not answered", (await request(`${lanHttps}/api/health`)).status === 0);
  child.kill(); await waitExit(child);
}

try { await main(); }
catch (e) { failed++; console.log(`  FAIL  ${e.stack || e}`); console.log(output); }
finally {
  try { if (child && !child.exitInfo) child.kill(); } catch { /* gone */ }
  await sleep(300);
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch { /* Windows may still hold a file */ }
}
console.log(failed ? `\n${failed} of ${count} failed` : `\nall ${count} passed`);
process.exit(failed ? 1 : 0);
