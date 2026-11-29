// DM Board launcher for Windows and Linux (the macOS app uses script/macos/launch.sh).
//
// Starts the bundled server if it is not already running and opens the dashboard in the
// browser. Running the app again just brings the dashboard back.
// On Windows the stub (script/windows/stub.c) runs this with --foreground and shows the
// notification-area icon; inside a Flatpak the launcher stays in the foreground as
// well, because the sandbox ends as soon as its first process does.
//
//   launcher.cjs               start (or find) the server and open the dashboard
//   launcher.cjs --no-browser  the same, without opening a browser
//   launcher.cjs --open        open the dashboard only if a server is already running
//   launcher.cjs --quit        stop a running server
//   launcher.cjs --foreground  keep running until the server stops; stopping this
//                              process stops the server
//
// Two layouts, chosen in <data>/config.env:
//   this machine runs the server (default); DMBOARD_HOST=0.0.0.0 lets other devices in
//   DMBOARD_SERVER=https://address:8420 makes this machine a client only: no server is
//   started here and the browser is pointed at the DM Board running on that machine
//
// Layout it expects, relative to this file:
//   ./dist/index.cjs  ./dist/public  ./node_modules  ./VERSION
//   ../runtime/better_sqlite3.node   (and the node binary that runs this file)
"use strict";

const fs = require("fs");
const path = require("path");
const http = require("http");
const net = require("net");
const os = require("os");
const cp = require("child_process");

const APP_DIR = __dirname;
const WIN = process.platform === "win32";
const FLATPAK = !WIN && fs.existsSync("/.flatpak-info");
const ARGS = new Set(process.argv.slice(2));
const VERSION = (() => {
  try { return fs.readFileSync(path.join(APP_DIR, "VERSION"), "utf8").trim() || "unknown"; } catch { return "unknown"; }
})();

// Where data.db, uploads/ and the logs live. Updating the app never touches this folder.
const DATA = WIN
  ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "DM Board")
  : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "dm-board");
const LOGDIR = path.join(DATA, "logs");
const LOG = path.join(LOGDIR, "server.log");
const LAST_ERROR = path.join(LOGDIR, "last-error.txt");

fs.mkdirSync(LOGDIR, { recursive: true });

function say(msg) {
  const line = `${new Date().toISOString().replace("T", " ").slice(0, 19)} [launcher] ${msg}\n`;
  try { fs.appendFileSync(LOG, line); } catch { /* the log is best effort */ }
  if (process.stderr.isTTY) process.stderr.write(line);
}

// Optional overrides in <data>/config.env, one KEY=value per line:
//   DMBOARD_PORT=8420        first port to try
//   DMBOARD_HOST=127.0.0.1   set to 0.0.0.0 to reach the board from other devices
//   DMBOARD_BROWSER=auto     auto | firefox | chrome | default | none | path to a browser
//   DMBOARD_SERVER=          address of a DM Board on another machine (client only)
//   DMBOARD_ACCESS, DMBOARD_TLS, DMBOARD_TLS_CERT, DMBOARD_TLS_KEY and DMBOARD_ACME_* are
//   passed to the server
function readConfig() {
  const cfg = { DMBOARD_PORT: "8420", DMBOARD_HOST: "127.0.0.1", DMBOARD_BROWSER: "auto" };
  let text = "";
  try { text = fs.readFileSync(path.join(DATA, "config.env"), "utf8"); } catch { return cfg; }
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(/^\s*(?:export\s+)?(DMBOARD_[A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if (/^(".*"|'.*')$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "");
    if (v !== "") cfg[m[1]] = v;
  }
  return cfg;
}
const CFG = readConfig();
const FIRST_PORT = (() => {
  const n = parseInt(CFG.DMBOARD_PORT, 10);
  return n >= 1024 && n <= 65525 ? n : 8420;
})();
const LAST_PORT = FIRST_PORT + 9;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The server writes a fresh token here on every start. Sending it back proves the
// request comes from this user account, whatever access policy is in force.
function quitToken() {
  try { return fs.readFileSync(path.join(DATA, "server.token"), "utf8").trim(); } catch { return ""; }
}

function request(method, port, urlPath, timeout = 2000) {
  return new Promise((resolve) => {
    const headers = { "content-length": 0 };
    if (method === "POST") headers["x-dmboard-token"] = quitToken();
    const req = http.request({ host: "127.0.0.1", port, path: urlPath, method, timeout, headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { if (body.length < 65536) body += d; });
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    req.end();
  });
}

// The health reply when a DM Board server answers on the port, otherwise null.
async function probe(port) {
  const res = await request("GET", port, "/api/health");
  if (!res || res.status !== 200) return null;
  try {
    const j = JSON.parse(res.body);
    return j && j.app === "dm-board" ? j : null;
  } catch { return null; }
}

function portBusy(port) {
  return new Promise((resolve) => {
    const s = net.connect({ host: "127.0.0.1", port });
    const done = (busy) => { s.destroy(); resolve(busy); };
    s.setTimeout(700, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}

async function stopServer(port) {
  await request("POST", port, "/api/quit");
  for (let i = 0; i < 40 && (await portBusy(port)); i++) await sleep(200);
  return !(await portBusy(port));
}

// ---------------------------------------------------------------- browser

// The browser outlives the launcher. It is started from the home folder, not from the
// program folder: on Windows a folder cannot be removed while it is some running
// program's working directory, which would leave the uninstaller unable to finish.
function spawnDetached(cmd, args) {
  return new Promise((resolve) => {
    let child;
    try { child = cp.spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false, cwd: os.homedir() }); }
    catch { return resolve(false); }
    child.once("error", () => resolve(false));
    child.once("spawn", () => { child.unref(); resolve(true); });
  });
}

function regAppPath(exe) {
  for (const hive of ["HKCU", "HKLM"]) {
    try {
      const out = cp.execFileSync("reg", ["query", `${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`, "/ve"],
        { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"], timeout: 5000 });
      const m = out.match(/REG_SZ\s+(.+?)\s*$/m);
      if (m) {
        const p = m[1].replace(/^"|"$/g, "");
        if (fs.existsSync(p)) return p;
      }
    } catch { /* not registered in this hive */ }
  }
  return null;
}

function firstExisting(paths) {
  for (const p of paths) if (p && fs.existsSync(p)) return p;
  return null;
}

function onPath(names) {
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  for (const n of names) for (const d of dirs) {
    const p = path.join(d, n);
    try { fs.accessSync(p, fs.constants.X_OK); return p; } catch { /* keep looking */ }
  }
  return null;
}

// Firefox is the browser DM Board is built for; Google Chrome is the supported alternative.
function findBrowser(kind) {
  const env = process.env;
  if (WIN) {
    const pf = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA];
    if (kind === "firefox") return regAppPath("firefox.exe") || firstExisting(pf.map((d) => d && path.join(d, "Mozilla Firefox", "firefox.exe")));
    return regAppPath("chrome.exe") || firstExisting(pf.map((d) => d && path.join(d, "Google", "Chrome", "Application", "chrome.exe")));
  }
  return kind === "firefox" ? onPath(["firefox"]) : onPath(["google-chrome", "google-chrome-stable"]);
}

// Inside a Flatpak the only way to name a browser is to ask the host, which needs
//   flatpak override --user --talk-name=org.freedesktop.Flatpak com.dmboard.DMBoard
// Without that permission the dashboard opens in the system default browser.
function flatpakHostAllowed() {
  try { return /^org\.freedesktop\.Flatpak\s*=\s*talk\s*$/m.test(fs.readFileSync("/.flatpak-info", "utf8")); } catch { return false; }
}
const HOST_OPEN = `
url="$1"; shift
for want in "$@"; do
  case "$want" in
    firefox)
      if command -v firefox >/dev/null 2>&1; then firefox "$url" >/dev/null 2>&1 & echo firefox; exit 0; fi
      if flatpak info org.mozilla.firefox >/dev/null 2>&1; then flatpak run org.mozilla.firefox "$url" >/dev/null 2>&1 & echo "firefox (flatpak)"; exit 0; fi ;;
    chrome)
      for c in google-chrome google-chrome-stable; do
        if command -v "$c" >/dev/null 2>&1; then "$c" "$url" >/dev/null 2>&1 & echo chrome; exit 0; fi
      done
      if flatpak info com.google.Chrome >/dev/null 2>&1; then flatpak run com.google.Chrome "$url" >/dev/null 2>&1 & echo "chrome (flatpak)"; exit 0; fi ;;
  esac
done
exit 1`;

async function openDashboard(port) {
  const url = typeof port === "string" ? port : `http://127.0.0.1:${port}/`;
  const pref = CFG.DMBOARD_BROWSER.trim();
  const key = pref.toLowerCase();
  if (ARGS.has("--no-browser") || key === "none") { say(`dashboard is at ${url}`); return; }
  const order = key === "default" ? [] : key === "chrome" ? ["chrome", "firefox"] : ["firefox", "chrome"];

  if (FLATPAK) {
    if (order.length && flatpakHostAllowed()) {
      try {
        const out = cp.execFileSync("flatpak-spawn", ["--host", "sh", "-c", HOST_OPEN, "sh", url, ...order],
          { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 }).trim();
        if (out) { say(`opened ${url} in ${out} on the host`); return; }
      } catch { /* neither browser found on the host */ }
    }
    // Here xdg-open only hands the address to the desktop portal, so it returns at once.
    const r = cp.spawnSync("xdg-open", [url], { stdio: "ignore", timeout: 15000 });
    say(r.status === 0 ? `opened ${url} in the default browser` : `could not open a browser; the dashboard is at ${url}`);
    return;
  }

  if (!["auto", "firefox", "chrome", "default", "none"].includes(key) && fs.existsSync(pref) && (await spawnDetached(pref, [url]))) {
    say(`opened ${url} with ${pref}`);
    return;
  }
  for (const kind of order) {
    const exe = findBrowser(kind);
    if (exe && (await spawnDetached(exe, [url]))) { say(`opened ${url} in ${kind} (${exe})`); return; }
  }
  const ok = WIN ? await spawnDetached("rundll32", ["url.dll,FileProtocolHandler", url]) : await spawnDetached("xdg-open", [url]);
  say(ok ? `opened ${url} in the default browser` : `could not open a browser; the dashboard is at ${url}`);
}

// ---------------------------------------------------------------- errors

function fail(msg) {
  say(`ERROR: ${msg}`);
  const text = `${msg}\n\nLog: ${LOG}`;
  // The Windows stub shows this file in a message box when the launcher exits with an error.
  try { fs.writeFileSync(LAST_ERROR, text); } catch { /* nothing more to do */ }
  if (!WIN) {
    process.stderr.write(`DM Board: ${text}\n`);
    try {
      cp.spawnSync("gdbus", ["call", "--session", "--dest", "org.freedesktop.portal.Desktop",
        "--object-path", "/org/freedesktop/portal/desktop", "--method", "org.freedesktop.portal.Notification.AddNotification",
        "dmboard-error", `{'title': <'DM Board could not start'>, 'body': <'${msg.replace(/['\\]/g, " ")}'>}`],
        { stdio: "ignore", timeout: 3000 });
    } catch { /* no notification service */ }
  }
  process.exit(1);
}

// ---------------------------------------------------------------- main

// Stays until the server on the port has stopped; being told to end stops it.
async function attend(port) {
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { stopServer(port); });
  while (await portBusy(port)) await sleep(1000);
  say(`the server on port ${port} has stopped`);
}

async function main() {
  try { fs.rmSync(LAST_ERROR, { force: true }); } catch { /* fine */ }

  if (ARGS.has("--quit")) {
    let stopped = 0;
    for (let p = FIRST_PORT; p <= LAST_PORT; p++) {
      if (await probe(p)) { say(`stopping DM Board on port ${p}`); if (await stopServer(p)) stopped++; }
    }
    if (!stopped) say("no running DM Board to stop");
    return 0;
  }

  // Client only: the server is on another machine, so just show it.
  const remote = (CFG.DMBOARD_SERVER || "").trim();
  if (remote) {
    if (!/^https?:\/\/[^\s/]+/i.test(remote)) fail(`DMBOARD_SERVER in "${path.join(DATA, "config.env")}" must look like https://192.168.1.20:8420`);
    say(`client only: using the DM Board at ${remote}`);
    await openDashboard(remote.replace(/\/*$/, "/"));
    return 0;
  }

  // Bring back the dashboard of a DM Board that is running; start nothing.
  if (ARGS.has("--open")) {
    for (let p = FIRST_PORT; p <= LAST_PORT; p++) {
      if (await probe(p)) { await openDashboard(p); break; }
    }
    return 0;
  }

  // Keep the log from growing without bound.
  try { if (fs.statSync(LOG).size > 5 * 1024 * 1024) fs.renameSync(LOG, LOG + ".1"); } catch { /* no log yet */ }

  // 1. Already running? Just show it. Otherwise take the first free port.
  //    A server left over from another version of the app is stopped and replaced.
  let port = 0;
  for (let p = FIRST_PORT; p <= LAST_PORT; p++) {
    const health = await probe(p);
    if (health) {
      if (health.version === VERSION) {
        await openDashboard(p);
        // Asked to stay (the icon in the notification area): keep that server company.
        if (ARGS.has("--foreground")) await attend(p);
        return 0;
      }
      say(`replacing DM Board ${health.version} on port ${p}`);
      await stopServer(p);
    }
    if (!port && !(await portBusy(p))) port = p;
  }
  if (!port) fail(`Ports ${FIRST_PORT} to ${LAST_PORT} are all in use by other programs. Set DMBOARD_PORT in "${path.join(DATA, "config.env")}" and try again.`);

  // 2. Start the server with the data folder as its working directory.
  const entry = path.join(APP_DIR, "dist", "index.cjs");
  const binding = path.join(APP_DIR, "..", "runtime", "better_sqlite3.node");
  if (!fs.existsSync(entry) || !fs.existsSync(binding)) fail("Part of DM Board is missing. Install it again.");
  const foreground = FLATPAK || ARGS.has("--foreground");
  say(`starting DM Board ${VERSION} (${process.platform} ${process.arch}${FLATPAK ? ", flatpak" : ""}) on ${CFG.DMBOARD_HOST}:${port}`);
  const logFd = fs.openSync(LOG, "a");
  let exited = null;
  const child = cp.spawn(process.execPath, [entry], {
    cwd: DATA,
    env: Object.assign({}, process.env, CFG, {
      DMBOARD_PACKAGED: "1", DMBOARD_VERSION: VERSION, DMBOARD_LOG: LOG, NODE_ENV: "production",
      HOST: CFG.DMBOARD_HOST, PORT: String(port), BETTER_SQLITE3_BINDING: binding,
    }),
    stdio: ["ignore", logFd, logFd],
    detached: !foreground,
    windowsHide: true,
  });
  child.once("error", (e) => { exited = `could not start (${e.message})`; });
  child.once("exit", (code, signal) => { exited = signal ? `stopped by ${signal}` : `exited with code ${code}`; });
  fs.closeSync(logFd);

  // 3. Wait until it answers, then open the dashboard.
  let up = false;
  for (let i = 0; i < 150 && !up && exited === null; i++) {
    up = !!(await probe(port));
    if (!up) await sleep(200);
  }
  if (!up) {
    if (exited === null) { try { child.kill(); } catch { /* already gone */ } }
    fail(exited !== null ? `DM Board stopped while starting up: it ${exited}.` : "DM Board did not answer within 30 seconds.");
  }
  await openDashboard(port);

  if (!foreground) { child.unref(); return 0; }

  // 4. Foreground mode: live exactly as long as the server does.
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { try { child.kill("SIGTERM"); } catch { /* already gone */ } });
  if (exited === null) await new Promise((r) => child.once("exit", r));
  say(`server ${exited}`);
  return 0;
}

main().then((code) => process.exit(code), (e) => fail(e && e.stack ? e.stack : String(e)));
