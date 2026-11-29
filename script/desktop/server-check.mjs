// Starts the DM Board server by itself and checks the things that differ between
// operating systems and between the two layouts it supports:
//   same machine       browser and server together, HTTPS on 127.0.0.1
//   separate machines  browser elsewhere, HTTPS on the network address plus an access code
//
//   node script/desktop/server-check.mjs [--node <node>] [--entry <dist/index.cjs>] [--binding <better_sqlite3.node>]
//
// With no arguments it uses the Node running this script and ./dist/index.cjs.
// "Another machine" is stood in for by this machine's own network address: requests sent
// there arrive from a non-loopback address, which is what the server keys on.
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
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

function request(url, { method = "GET", headers = {}, body, cookie, timeout = 15000 } = {}) {
  const u = new URL(url);
  const lib = u.protocol === "https:" ? https : http;
  const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  const h = { ...headers };
  if (data && !Buffer.isBuffer(body)) h["Content-Type"] = "application/json";
  if (data) h["Content-Length"] = data.length;
  if (cookie) h.Cookie = cookie;
  return new Promise((resolve) => {
    const req = lib.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: h, rejectUnauthorized: false, agent: false, timeout }, (res) => {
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
    if ((await request(`http://127.0.0.1:${env.PORT ?? PORT}/api/health`)).status === 200) return true;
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

  // HTTPS on this machine: the browser is sent there, the launcher keeps plain HTTP on 127.0.0.1.
  const localHttps = `https://127.0.0.1:${PORT}`;
  const hl = await request(`${localHttps}/api/health`);
  const localSan = hl.cert?.subjectaltname ?? "";
  const localPrint = hl.cert?.fingerprint256;
  check("HTTPS answers on 127.0.0.1 with a certificate for this machine only", hl.status === 200 && hl.json?.app === "dm-board" && localSan.includes("IP Address:127.0.0.1") && localSan.includes("DNS:localhost") && (!LAN || !localSan.includes(LAN)), hl.error ?? localSan);
  const nav = await request(`${local}/?x=1`, { headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" } });
  check("a browser opening the board over plain HTTP is sent to HTTPS", nav.status === 308 && nav.headers.location === `${localHttps}/?x=1`, `HTTP ${nav.status} ${nav.headers.location ?? ""}`);
  check("the page is served over HTTPS", /<div id="root"/.test((await request(`${localHttps}/`, { headers: { Accept: "text/html" } })).buf.toString()));
  check("the local browser is told its address is HTTPS", (await request(`${localHttps}/api/network`)).json?.localUrl === `${localHttps}/`);

  // Appearance: one theme, kept in the database and served as CSS for the first paint.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  const theme0 = await request(`${local}/api/theme`);
  check("appearance: dark with the shipped colours to begin with", theme0.json?.mode === "dark" && theme0.json?.image?.id === null && (await request(`${local}/api/theme.css`)).buf.toString() === "html:root{color-scheme:dark;}");
  const bg = await request(`${local}/api/assets?kind=background&name=bg`, { method: "POST", headers: { "Content-Type": "image/png" }, body: png });
  const themed = { mode: "light", dark: {}, light: { accent: "#3c7a36" }, image: { id: bg.json?.id, dim: 40, blur: 6, panels: 70 } };
  const put = await request(`${local}/api/theme`, { method: "PUT", body: themed });
  const css = (await request(`${local}/api/theme.css`)).buf.toString();
  check("appearance: a saved theme comes back as CSS", put.status === 200 && css.includes("--primary:114.7 ") && css.includes("color-scheme:light") && css.includes(`url("assets/${bg.json?.id}/file")`) && css.includes("blur(6px)"), css.slice(0, 120));
  check("appearance: the background image is not listed as a map", !(await request(`${local}/api/assets?kind=map`)).json?.some((a) => a.id === bg.json?.id));
  for (const [what, bad] of [["a colour that is not hex", { ...themed, light: { accent: "red;}body{display:none" } }], ["an unknown mode", { ...themed, mode: "sepia" }], ["a missing image", { ...themed, image: { ...themed.image, id: 99999 } }], ["a number out of range", { ...themed, image: { ...themed.image, blur: 500 } }]]) {
    check(`appearance: ${what} is refused`, (await request(`${local}/api/theme`, { method: "PUT", body: bad })).status === 400);
  }
  check("appearance: a refused theme changes nothing", (await request(`${local}/api/theme`)).json?.light?.accent === "#3c7a36");

  // Start-up settings: the Settings screen reads and rewrites config.env in the data folder.
  const cfgFile = path.join(DATA, "config.env");
  fs.writeFileSync(cfgFile, "# my notes\nDMBOARD_ACME_DOMAIN=board.example.org\nDMBOARD_ACME_DNS_TOKEN=secret-token\nDMBOARD_PORT=8420   # the usual\n");
  const startup = await request(`${local}/api/config`);
  const field = (r, key) => r.json?.fields?.find((f) => f.key === key);
  check("settings: the local browser may edit them", startup.status === 200 && startup.json?.editable === true && startup.json?.pending === false && startup.json?.fields?.length >= 8, `HTTP ${startup.status}`);
  check("settings: values come from config.env, defaults otherwise", field(startup, "DMBOARD_PORT")?.value === "8420" && field(startup, "DMBOARD_BROWSER")?.value === "auto" && field(startup, "DMBOARD_TLS")?.value === "auto");
  check("settings: other lines are listed, secrets hidden", startup.json?.other?.some((o) => o.key === "DMBOARD_ACME_DOMAIN" && o.value === "board.example.org") && startup.json?.other?.some((o) => o.key === "DMBOARD_ACME_DNS_TOKEN" && o.value === "(hidden)"));
  const browserPath = WIN ? "C:\\Program Files\\Some Browser\\browser.exe" : "/opt/Some Browser/browser";
  const saved = await request(`${local}/api/config`, { method: "PUT", body: { values: { DMBOARD_BROWSER: browserPath, DMBOARD_PORT: "8431", DMBOARD_HOST: "0.0.0.0", DMBOARD_TLS: "off", DMBOARD_ACCESS: "strict" } } });
  const text = fs.readFileSync(cfgFile, "utf8");
  check("settings: a save is written to config.env", saved.status === 200 && text.includes(`DMBOARD_BROWSER='${browserPath}'\n`) && text.includes("DMBOARD_PORT=8431\n") && text.includes("DMBOARD_HOST=0.0.0.0\n") && text.includes("DMBOARD_TLS=off\n") && text.includes("DMBOARD_ACCESS=strict\n"), text.replace(/\n/g, " | "));
  check("settings: comments and other lines are kept", text.startsWith("# my notes\nDMBOARD_ACME_DOMAIN=board.example.org\nDMBOARD_ACME_DNS_TOKEN=secret-token\n"));
  check("settings: a save waits for the next start", saved.json?.pending === true && field(saved, "DMBOARD_BROWSER")?.value === browserPath && field(saved, "DMBOARD_HOST")?.value === "0.0.0.0");
  const wrong = await request(`${local}/api/config`, { method: "PUT", body: { values: { DMBOARD_PORT: "80", DMBOARD_SERVER: "192.168.1.20", DMBOARD_ACCESS: "anyone", DMBOARD_TLS_CERT: path.join(DATA, "data.db") } } });
  check("settings: unusable values are refused, field by field", wrong.status === 400 && !!wrong.json?.errors?.DMBOARD_PORT && !!wrong.json?.errors?.DMBOARD_SERVER && !!wrong.json?.errors?.DMBOARD_ACCESS && !!wrong.json?.errors?.DMBOARD_TLS_KEY && fs.readFileSync(cfgFile, "utf8") === text, JSON.stringify(wrong.json?.errors));
  check("settings: a value cannot smuggle in a second line or a quote", (await request(`${local}/api/config`, { method: "PUT", body: { values: { DMBOARD_BROWSER: "x'; touch /tmp/owned; '" } } })).status === 400
    && (await request(`${local}/api/config`, { method: "PUT", body: { values: { DMBOARD_BROWSER: "a\nDMBOARD_ACCESS=open" } } })).status === 400 && fs.readFileSync(cfgFile, "utf8") === text);
  check("settings: unknown names are refused", (await request(`${local}/api/config`, { method: "PUT", body: { values: { DMBOARD_ACME_DNS_TOKEN: "x" } } })).status === 400);
  const back = await request(`${local}/api/config`, { method: "PUT", body: { values: { DMBOARD_BROWSER: "auto", DMBOARD_PORT: "", DMBOARD_HOST: "127.0.0.1", DMBOARD_TLS: "auto", DMBOARD_ACCESS: "code" } } });
  check("settings: going back to the defaults removes the lines", back.status === 200 && back.json?.pending === false && fs.readFileSync(cfgFile, "utf8") === "# my notes\nDMBOARD_ACME_DOMAIN=board.example.org\nDMBOARD_ACME_DNS_TOKEN=secret-token\n", fs.readFileSync(cfgFile, "utf8").replace(/\n/g, " | "));
  fs.rmSync(cfgFile, { force: true });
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
    const plainLan = await request(`${lanHttp}/api/health`);
    check("plain HTTP from another device is only sent to HTTPS", plainLan.status === 308 && plainLan.headers.location === `${lanHttps}/api/health`, `HTTP ${plainLan.status}`);
    check("a code sent over plain HTTP is not looked at", (await request(`${lanHttp}/api/access/login`, { method: "POST", body: { code: "AAAA-AAAA" } })).json?.code === "HTTPS_REQUIRED");
    check("the certificate for this machine's own browser is a different one and has not changed", (await request(`${localHttps}/api/health`)).cert?.fingerprint256 === localPrint && hs.cert?.fingerprint256 !== localPrint);
    check("a remote browser is not told where the files are", hs.json?.dataDir === null && hs.json?.os === undefined);
    const acc = await request(`${lanHttps}/api/access`);
    check("a remote browser is asked for the code", acc.json?.required === true && acc.json?.authorized === false && acc.json?.local === false);
    check("the page itself loads without the code", (await request(`${lanHttps}/`)).status === 200);
    for (const p of ["/api/assets?kind=audio", `/api/assets/${id}/file`, "/api/network", "/api/scenes", "/api/ddb/status", "/api/party"]) {
      const r = await request(`${lanHttps}${p}`);
      check(`without the code ${p.split("?")[0]} is closed`, r.status === 401, `HTTP ${r.status}`);
    }
    check("without the code the theme cannot be read or changed", (await request(`${lanHttps}/api/theme`)).status === 401 && (await request(`${lanHttps}/api/theme`, { method: "PUT", body: { mode: "dark", dark: {}, light: {}, image: { id: null, dim: 60, blur: 0, panels: 85 } } })).status === 401);
    const openCss = await request(`${lanHttps}/api/theme.css`);
    check("its colours are served for the code prompt", openCss.status === 200 && /^text\/css/.test(openCss.headers["content-type"] ?? "") && openCss.buf.toString().includes("--primary:"));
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
    const farCfg = await request(`${lanHttps}/api/config`, { cookie });
    check("a remote browser can read the start-up settings but not change them", farCfg.status === 200 && farCfg.json?.editable === false
      && (await request(`${lanHttps}/api/config`, { method: "PUT", cookie, headers: { Origin: lanHttps }, body: { values: { DMBOARD_ACCESS: "open" } } })).status === 403 && !fs.existsSync(path.join(DATA, "config.env")));
    check("a remote browser cannot stop the server", (await request(`${lanHttps}/api/quit`, { method: "POST", cookie })).status === 403);
    const jn = await request(`${lanHttps}/join?code=${code}&to=player`);
    check("the join link signs a device in and goes to the table display", jn.status === 302 && jn.headers.location === "/#/player/tv" && /dmboard_session=\S+/.test(String(jn.headers["set-cookie"] ?? "")));

    // ---- players: their own code, their own page, and nothing of the DM's
    console.log("\nPlayers (their own devices)");
    const pcode = (await request(`${local}/api/network`)).json?.playerCode;
    check("players have a code of their own", /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(pcode ?? "") && pcode !== code, pcode);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    const mapUp = async (name) => (await request(`${local}/api/assets?kind=map&name=${name}`, { method: "POST", headers: { "Content-Type": "image/png" }, body: png })).json?.id;
    const shown = await mapUp("Cellar"), secret = await mapUp("Crypt");
    const aria = (await request(`${local}/api/party`, { method: "POST", body: { name: "Aria", data: { hpMax: 30, hpCurrent: 12, ac: 15 } } })).json?.id;
    const bram = (await request(`${local}/api/party`, { method: "POST", body: { name: "Bram" } })).json?.id;
    const setup = await request(`${local}/api/player`, { method: "PUT", body: { mapId: shown, fog: `data:image/png;base64,${png.toString("base64")}`, fogEnabled: true, shareAudio: true, audio: [{ key: `f:${id}`, loop: true, vol: 0.5, startedAt: 1 }],
      tokens: [{ id: "ta", kind: "pc", memberId: aria, name: "Aria", x: 10, y: 10 }, { id: "tb", kind: "pc", memberId: bram, name: "Bram", x: 20, y: 10 }, { id: "gh", kind: "npc", name: "Ghoul", x: 5, y: 5, hidden: true }] } });
    check("the DM puts a map, fog and tokens on the table", setup.status === 200 && setup.json?.tokens?.length === 3, `HTTP ${setup.status}`);
    const plogin = await request(`${lanHttps}/api/access/login`, { method: "POST", body: { code: pcode } });
    const pc = String(plogin.headers["set-cookie"] ?? "").split(";")[0];
    check("the player code signs a device in as a player", plogin.status === 200 && plogin.json?.role === "player" && (await request(`${lanHttps}/api/access`, { cookie: pc })).json?.role === "player");
    for (const p of ["/api/party", "/api/player", "/api/network", "/api/assets?kind=map", "/api/scenes", "/api/ddb/status", "/api/compendium/status"]) {
      const r = await request(`${lanHttps}${p}`, { cookie: pc });
      check(`a player is kept out of ${p.split("?")[0]}`, r.status === 403, `HTTP ${r.status}`);
    }
    check("a player gets the theme and cannot change it", (await request(`${lanHttps}/api/theme`, { cookie: pc })).json?.mode === "light" && (await request(`${lanHttps}/api/theme`, { method: "PUT", cookie: pc, headers: { Origin: lanHttps }, body: { mode: "dark", dark: {}, light: {}, image: { id: null, dim: 60, blur: 0, panels: 85 } } })).status === 403 && (await request(`${local}/api/theme`)).json?.mode === "light");
    check("a player cannot change the table", (await request(`${lanHttps}/api/player`, { method: "PUT", cookie: pc, headers: { Origin: lanHttps }, body: { fogEnabled: false } })).status === 403);
    const tb = await request(`${lanHttps}/api/table`, { cookie: pc });
    check("a player gets the table and the party", tb.status === 200 && tb.json?.role === "player" && tb.json?.mapId === shown && tb.json?.party?.length === 2 && tb.json?.party?.[0]?.hpCurrent === 12 && tb.json?.fog === undefined);
    check("a hidden marker is not sent to players", tb.json?.tokens?.length === 2 && !tb.json.tokens.some((t) => t.id === "gh") && (await request(`${local}/api/table`)).json?.tokens?.length === 3);
    check("shared sounds reach players", tb.json?.audio?.[0]?.key === `f:${id}` && (await request(`${lanHttps}/api/assets/${id}/file`, { cookie: pc })).status === 200);
    const fg = await request(`${lanHttps}/api/table/fog?v=${tb.json?.fogVersion}`, { cookie: pc });
    check("the fog image is served on its own", fg.status === 200 && fg.buf.equals(png) && /image\/png/.test(String(fg.headers["content-type"])));
    check("a player can load the map on the table", (await request(`${lanHttps}/api/assets/${shown}/file`, { cookie: pc })).status === 200);
    check("a player cannot load a map that is not on the table", (await request(`${lanHttps}/api/assets/${secret}/file`, { cookie: pc })).status === 403);
    const move = (tok, cookie = pc, base = lanHttps) => request(`${base}/api/table/tokens/${tok}`, { method: "POST", cookie, headers: { Origin: base }, body: { x: 111, y: 222 } });
    check("no token moves before a character is chosen", (await move("ta")).status === 403);
    check("a player chooses a character", (await request(`${lanHttps}/api/table/claim`, { method: "POST", cookie: pc, headers: { Origin: lanHttps }, body: { memberId: aria } })).json?.you === aria && (await request(`${lanHttps}/api/table`, { cookie: pc })).json?.you === aria);
    const mv = await move("ta");
    check("a player moves their own token", mv.status === 200 && mv.json?.x === 111 && (await request(`${local}/api/table`)).json?.tokens?.find((t) => t.id === "ta")?.y === 222, `HTTP ${mv.status}`);
    check("a player cannot move someone else's token", (await move("tb")).status === 403 && (await move("gh")).status === 403);
    await request(`${local}/api/player`, { method: "PUT", body: { playersMove: false } });
    check("the DM can lock the tokens", (await move("ta")).status === 403 && (await move("tb", "", local)).status === 200);
    await request(`${local}/api/player`, { method: "PUT", body: { playersMove: true } });
    // actions on the map: a token's list, and the animation everyone sees
    const act = (tok, body, cookie = pc, base = lanHttps) => request(`${base}/api/table/tokens/${tok}/fx`, { method: "POST", cookie, headers: { Origin: base }, body });
    const mine = await request(`${lanHttps}/api/table/tokens/ta/sheet`, { cookie: pc });
    check("a player gets their own character's actions", mine.status === 200 && mine.json?.kind === "pc" && mine.json.actions.some((a) => a.id === "basic-melee"), `HTTP ${mine.status}`);
    check("a player cannot open another token's actions", (await request(`${lanHttps}/api/table/tokens/tb/sheet`, { cookie: pc })).status === 403 && (await request(`${lanHttps}/api/table/tokens/gh/sheet`, { cookie: pc })).status === 403);
    check("the DM can open any token's actions", (await request(`${local}/api/table/tokens/gh/sheet`)).json?.kind === "npc");
    const cast = await act("ta", { actionId: "basic-spell", targetId: "tb" });
    const seen = (await request(`${local}/api/table`)).json;
    check("a player's action plays on everyone's map", cast.status === 200 && cast.json?.kind === "bolt" && seen?.fx?.length === 1 && seen.fx[0].label === "Aria: Spell attack" && seen.fx[0].to.x === seen.tokens.find((t) => t.id === "tb").x, `HTTP ${cast.status} ${JSON.stringify(seen?.fx)}`);
    check("a player cannot act for another token", (await act("tb", { actionId: "basic-spell", x: 1, y: 1 })).status === 403 && (await act("gh", { actionId: "basic-melee", x: 1, y: 1 })).status === 403);
    check("an action that is not on the sheet is refused", (await act("ta", { actionId: "nope", x: 1, y: 1 })).status === 404 && (await act("ta", { actionId: "basic-spell" })).status === 400);
    const sneak = await act("gh", { actionId: "basic-melee", targetId: "ta" }, "", local);
    check("a hidden marker's action stays with the DM", sneak.status === 200 && (await request(`${local}/api/table`)).json?.fx?.length === 2 && (await request(`${lanHttps}/api/table`, { cookie: pc })).json?.fx?.length === 1);
    check("the table does not carry every character's action list", !(await request(`${lanHttps}/api/table`, { cookie: pc })).json?.party?.some((m) => "actions" in m));
    const events = await new Promise((resolve) => {
      let text = "";
      const req = https.get(`${lanHttps}/api/table/stream`, { headers: { Cookie: pc }, rejectUnauthorized: false, agent: false }, (res) => {
        res.on("data", (c) => { text += c; });
        setTimeout(() => request(`${lanHttps}/api/table/ping`, { method: "POST", cookie: pc, headers: { Origin: lanHttps }, body: { x: 3, y: 4 } }), 300);
        setTimeout(() => { req.destroy(); resolve({ type: String(res.headers["content-type"]), n: (text.match(/^data: \d+$/gm) ?? []).length }); }, 1200);
      });
      req.on("error", () => resolve({ type: "", n: 0 }));
    });
    check("changes are pushed to the player page as they happen", /text\/event-stream/.test(events.type) && events.n >= 2, JSON.stringify(events));
    check("a ping carries the character's name", (await request(`${lanHttps}/api/table`, { cookie: pc })).json?.ping?.by === "Aria");
    const pj = await request(`${lanHttps}/join?code=${pcode}`);
    check("the player link signs a device in and opens the player page", pj.status === 302 && pj.headers.location === "/#/player" && /dmboard_session=\S+/.test(String(pj.headers["set-cookie"] ?? "")));
    await request(`${local}/api/assets/${shown}`, { method: "DELETE" });
    check("deleting the map clears the table", (await request(`${lanHttps}/api/table`, { cookie: pc })).json?.mapId === null);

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
  check("TLS off: a browser is not sent to HTTPS", (await request(`${local}/`, { headers: { Accept: "text/html" } })).status === 200 && plain.json?.localUrl === `${local}/`);
  if (LAN) check("TLS off: HTTPS is not answered", (await request(`${lanHttps}/api/health`)).status === 0);
  child.kill(); await waitExit(child);
  await port443();
}

// Port 443: the system is asked for what that takes, and the server is then started there.
// The prompt itself cannot be answered here, so on Linux and macOS a sudo that asks for
// nothing stands in for it; on Windows the real request is made (it needs User Account
// Control to be off, as it is on the test machines).
async function port443() {
  const LINUX = process.platform === "linux", FLATPAK = fs.existsSync("/.flatpak-info");
  const host = (cmd, args) => spawnSync(FLATPAK ? "flatpak-spawn" : cmd, FLATPAK ? ["--host", cmd, ...args] : args, { encoding: "utf8", timeout: 20000 });
  const sudo = !WIN && host("sudo", ["-n", "true"]).status === 0;
  const lowest = () => (LINUX ? Number(fs.readFileSync("/proc/sys/net/ipv4/ip_unprivileged_port_start", "utf8")) : 0);
  const before = lowest();
  const taken = await new Promise((r) => { const c = net.connect({ host: "127.0.0.1", port: 443 }); c.once("connect", () => { c.destroy(); r(true); }); c.once("error", () => r(false)); });
  if (taken) return console.log("  skip  port 443 is in use on this machine");
  if (LINUX && before > 443 && !sudo) return console.log("  skip  port 443: nobody here to answer the system's prompt");
  const cfgFile = path.join(DATA, "config.env");
  check("starts for the port 443 checks", await start(sudo ? { DMBOARD_ELEVATE: "sudo" } : {}));
  const chosen = await request(`${local}/api/config`, { method: "PUT", body: { values: { DMBOARD_PORT: "443" } }, timeout: 120000 }); // the system's own step can take a while on Windows
  const written = fs.existsSync(cfgFile) && /^DMBOARD_PORT=443$/m.test(fs.readFileSync(cfgFile, "utf8"));
  check("port 443: choosing it in the settings asks the system and is saved", chosen.status === 200 && written && typeof chosen.json?.note === "string", `HTTP ${chosen.status}: ${chosen.json?.errors?.DMBOARD_PORT ?? chosen.json?.note ?? ""}`);
  if (LINUX && sudo) check("port 443: Linux now lets a program that is not root have it, and says so in /etc/sysctl.d", lowest() <= 443 && (before <= 443 || host("grep", ["-q", "ip_unprivileged_port_start=443", "/etc/sysctl.d/90-dm-board.conf"]).status === 0), `${before} -> ${lowest()}`);
  if (WIN) check("port 443: the Windows Firewall rule is there", /443/.test(spawnSync("netsh", ["advfirewall", "firewall", "show", "rule", "name=DM Board (port 443)"], { encoding: "utf8" }).stdout ?? ""));
  check("port 443: other ports below 1024 cannot be chosen", (await request(`${local}/api/config`, { method: "PUT", body: { values: { DMBOARD_PORT: "80" } } })).status === 400);
  child.kill(); await waitExit(child);
  fs.rmSync(cfgFile, { force: true });

  check("port 443: the server starts on it", await start({ PORT: "443" }));
  const there = await request("https://127.0.0.1/api/health");
  check("port 443: HTTPS answers with no port in the address", there.status === 200 && there.json?.app === "dm-board", there.error);
  check("port 443: a browser asking over plain HTTP is sent on to HTTPS", (await request("http://127.0.0.1:443/", { headers: { Accept: "text/html" } })).headers.location === "https://127.0.0.1:443/");
  if (process.platform === "darwin" && LAN) check("port 443 on macOS: this Mac's network address is not answered while other devices are kept out", (await request(`https://${LAN}/api/health`)).status === 0 && (await request(`http://${LAN}:443/api/health`)).status === 0);
  child.kill(); await waitExit(child);
  if (WIN) spawnSync("netsh", ["advfirewall", "firewall", "delete", "rule", "name=DM Board (port 443)"]);
  if (LINUX && sudo && before > 443) host("sudo", ["-n", "sh", "-c", `rm -f /etc/sysctl.d/90-dm-board.conf; echo ${before} > /proc/sys/net/ipv4/ip_unprivileged_port_start`]);
}

try { await (process.argv.includes("--port-443") ? port443() : main()); }
catch (e) { failed++; console.log(`  FAIL  ${e.stack || e}`); console.log(output); }
finally {
  try { if (child && !child.exitInfo) child.kill(); } catch { /* gone */ }
  await sleep(300);
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch { /* Windows may still hold a file */ }
}
console.log(failed ? `\n${failed} of ${count} failed` : `\nall ${count} passed`);
process.exit(failed ? 1 : 0);
