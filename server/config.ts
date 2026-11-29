// The start-up settings in <data folder>/config.env, and the Settings screen's access to them.
//
// The launchers read this file before the server exists (port, browser, which machine is
// the server), so it stays a plain KEY=value file that can also be edited by hand. On
// macOS the launcher reads it as shell, so values are written the way a shell would
// read them back unchanged.
import fs from "node:fs";
import path from "node:path";
import type { Express, Request } from "express";
import { DATA_DIR, PACKAGED } from "./platform";
import { allowPort443 } from "./lowport";

export const CONFIG_FILE = path.join(DATA_DIR, "config.env");

type Option = { value: string; label: string };
interface Field {
  key: string; group: string; label: string; help: string;
  /** choice: a fixed list (plus, where `custom` is set, a value typed by hand). toggle: on or off. */
  kind: "choice" | "toggle" | "text" | "number";
  /** What applies when the file does not set it. Saving this value removes the line. */
  default: string;
  options?: Option[];
  custom?: { label: string; placeholder: string };
  on?: string; off?: string;
  placeholder?: string; min?: number; max?: number;
  warning?: string;
  check?: (v: string) => string | null;
}

const MAC = process.platform === "darwin";
const WIN = process.platform === "win32";

function isFile(v: string) { try { return fs.statSync(v).isFile() ? null : "That is not a file."; } catch { return "No file was found at that path on the computer DM Board runs on."; } }

const FIELDS: Field[] = [
  {
    key: "DMBOARD_BROWSER", group: "Starting up", label: "Browser for the dashboard", kind: "choice", default: "auto",
    help: "The browser DM Board opens when it starts.",
    options: [
      { value: "auto", label: "Automatic: Firefox, then Google Chrome, then the system default" },
      { value: "firefox", label: "Firefox" },
      { value: "chrome", label: "Google Chrome" },
      { value: "default", label: "The system's default browser" },
      { value: "none", label: "Do not open a browser" },
    ],
    custom: MAC
      ? { label: "Another browser", placeholder: "Bundle id, for example com.brave.Browser" }
      : { label: "Another browser", placeholder: WIN ? "Full path, for example C:\\Program Files\\Vivaldi\\Application\\vivaldi.exe" : "Full path, for example /usr/bin/chromium" },
  },
  {
    key: "DMBOARD_PORT", group: "Starting up", label: "Port", kind: "choice", default: "8420",
    options: [{ value: "8420", label: "8420" }, { value: "443", label: "443 (the standard HTTPS port)" }],
    custom: { label: "Another port", placeholder: "1024 to 65525" },
    check: (v) => (v === "443" || (/^\d+$/.test(v) && Number(v) >= 1024 && Number(v) <= 65525) ? null : "Must be 443 or a number from 1024 to 65525."),
    help: "The first port to try. When it is taken by another program, the next nine are tried. With 443, addresses need no port number (https://192.168.1.20/). "
      + (MAC ? "macOS asks for no password for the port itself, but hands it out only on every network interface at once, so DM Board listens there and closes every connection from another device itself unless other devices are let in. If the macOS firewall is on, saving asks for an administrator password to add DM Board to the programs it lets through."
        : WIN ? "Windows lets any program use that port. Saving asks for administrator approval (User Account Control) to add a Windows Firewall rule that lets devices on private networks reach DM Board on it."
        : "Linux keeps ports below 1024 for the administrator. Saving asks for an administrator password (polkit) to let programs that are not root listen on ports from 443 up, on this whole computer and not only for DM Board, and to open 443/tcp in ufw or firewalld if one is running. AppArmor needs no change for this."),
  },
  {
    key: "DMBOARD_SERVER", group: "Starting up", label: "Use a DM Board on another machine", kind: "text", default: "", placeholder: "https://192.168.1.20:8420",
    help: "Leave empty to run DM Board on this computer. With an address here, this computer starts nothing itself and only opens a browser at that address.",
    warning: "After this is saved, DM Board no longer starts on this computer, so this screen is not available here either. To undo it, remove the DMBOARD_SERVER line from the settings file by hand.",
    check: (v) => (/^https?:\/\/[^\s/]+/i.test(v) ? null : "The address must look like https://192.168.1.20:8420"),
  },
  {
    key: "DMBOARD_HOST", group: "Other devices", label: "Always let other devices connect", kind: "toggle", default: "127.0.0.1", on: "0.0.0.0", off: "127.0.0.1",
    help: "Does the same as the switch under Other devices, but fixed: that switch is then locked on.",
  },
  {
    key: "DMBOARD_ACCESS", group: "Other devices", label: "Who needs the access code", kind: "choice", default: "code",
    help: "Open is only for a network you fully control.",
    options: [
      { value: "code", label: "Other devices (this computer does not)" },
      { value: "strict", label: "Every browser, this computer included (for use behind a reverse proxy)" },
      { value: "open", label: "Nobody" },
    ],
  },
  {
    key: "DMBOARD_TLS", group: "Other devices", label: "HTTPS", kind: "toggle", default: "auto", on: "auto", off: "off",
    help: "On: the board is served over HTTPS, to this computer's own browser and to other devices, with a certificate DM Board makes itself unless one is given below or set up with Let's Encrypt. A browser that asks over plain HTTP is sent on to HTTPS. Off: plain HTTP only, for use behind a reverse proxy that adds HTTPS itself.",
  },
  {
    key: "DMBOARD_TLS_CERT", group: "Other devices", label: "Your own certificate", kind: "text", default: "", placeholder: MAC ? "/Users/you/certs/board.pem" : WIN ? "C:\\certs\\board.pem" : "/home/you/certs/board.pem",
    help: "Path to a certificate file (PEM) on this computer. Leave empty to let DM Board make one.", check: isFile,
  },
  {
    key: "DMBOARD_TLS_KEY", group: "Other devices", label: "Its private key", kind: "text", default: "", placeholder: MAC ? "/Users/you/certs/board.key" : WIN ? "C:\\certs\\board.key" : "/home/you/certs/board.key",
    help: "Path to the private key (PEM) that belongs to the certificate.", check: isFile,
  },
  {
    key: "DMBOARD_ACME_HTTP_PORT", group: "Other devices", label: "Port for the Let's Encrypt HTTP proof", kind: "number", default: "80", min: 1, max: 65535,
    help: "This port is opened only while a certificate is requested with the HTTP proof of Let's Encrypt, which Let's Encrypt only accepts over plain HTTP on port 80. It carries the proof and nothing else: no page, no codes, no tokens. The DuckDNS and Cloudflare proofs do not use it. The rest of Let's Encrypt is set up under Other devices.",
  },
];
const KNOWN = new Map(FIELDS.map((f) => [f.key, f]));
const LINE = /^\s*(?:export\s+)?(DMBOARD_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/;
const SECRET = /TOKEN|SECRET|PASSWORD/;

/** Reads a value the way the launchers do. */
function unquote(v: string) {
  return /^(".*"|'.*')$/.test(v) ? v.slice(1, -1) : v.replace(/\s+#.*$/, "");
}
function quote(v: string) {
  return /^[A-Za-z0-9_.\/:@%+,=-]*$/.test(v) ? v : `'${v}'`;
}

function readLines(): string[] {
  try { return fs.readFileSync(CONFIG_FILE, "utf8").split(/\r?\n/); } catch { return []; }
}
function parse(lines: string[]) {
  const out = new Map<string, string>();
  for (const raw of lines) {
    const m = raw.match(LINE);
    if (!m) continue;
    const v = unquote(m[2]);
    if (v !== "") out.set(m[1], v);
  }
  return out;
}

const valueOf = (f: Field, file: Map<string, string>) => {
  const v = file.get(f.key) ?? f.default;
  return f.kind === "toggle" ? (v === f.on ? f.on! : f.off!) : v;
};
const snapshot = (file: Map<string, string>) => JSON.stringify(FIELDS.map((f) => valueOf(f, file)));
/** What the file said when this server started: anything different now waits for a restart. */
const AT_START = snapshot(parse(readLines()));

const canEdit = (req: Request, local: (req: Request) => boolean) => PACKAGED && local(req);

function describe(req: Request, local: (req: Request) => boolean) {
  const file = parse(readLines());
  const editable = canEdit(req, local);
  return {
    file: PACKAGED ? CONFIG_FILE : null,
    editable,
    reason: editable ? null : !PACKAGED
      ? "DM Board was started from source, where these are set with environment variables (see the README). This screen manages them for the installed app."
      : "These can only be changed in a browser on the computer DM Board runs on.",
    pending: PACKAGED && snapshot(file) !== AT_START,
    fields: FIELDS.map(({ check: _check, ...f }) => ({ ...f, value: valueOf(f as Field, file), set: file.has(f.key) })),
    other: Array.from(file).filter(([k]) => !KNOWN.has(k)).map(([key, v]) => ({ key, value: SECRET.test(key) ? "(hidden)" : v })),
  };
}

function validate(f: Field, v: string): string | null {
  if (/[\r\n\0]/.test(v) || v.length > 2000) return "That value is not usable.";
  if (v.includes("'") || v.includes('"')) return "Quotation marks and apostrophes cannot be used here.";
  if (v === f.default) return null;
  if (f.kind === "toggle") return v === f.on || v === f.off ? null : "Must be on or off.";
  if (f.kind === "number") {
    const n = Number(v);
    return /^\d+$/.test(v) && n >= (f.min ?? 0) && n <= (f.max ?? Infinity) ? null : `Must be a number from ${f.min} to ${f.max}.`;
  }
  if (f.kind === "choice" && !f.custom) return f.options!.some((o) => o.value === v) ? null : "Pick one of the listed choices.";
  return f.check ? f.check(v) : null;
}

/** Rewrites the file: known settings are replaced in place, everything else is kept as it is. */
function write(values: Map<string, string>) {
  const out: string[] = [];
  const done = new Set<string>();
  for (const raw of readLines()) {
    const m = raw.match(LINE);
    if (!m || !values.has(m[1])) { out.push(raw); continue; }
    if (done.has(m[1])) continue;
    done.add(m[1]);
    const f = KNOWN.get(m[1])!, v = values.get(m[1])!;
    if (v !== f.default) out.push(`${m[1]}=${quote(v)}`);
  }
  while (out.length && out[out.length - 1].trim() === "") out.pop();
  if (!out.length) out.push("# DM Board start-up settings. Written by the Settings screen; it can also be edited by hand.", "# Changes take effect the next time DM Board starts.");
  for (const [k, v] of Array.from(values)) if (!done.has(k) && v !== KNOWN.get(k)!.default) out.push(`${k}=${quote(v)}`);
  const tmp = `${CONFIG_FILE}.tmp`;
  fs.writeFileSync(tmp, out.join("\n") + "\n", { mode: 0o600 });
  fs.renameSync(tmp, CONFIG_FILE);
}

export function registerConfig(app: Express, local: (req: Request) => boolean) {
  app.get("/api/config", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(describe(req, local));
  });

  app.put("/api/config", async (req, res) => {
    if (!canEdit(req, local)) return res.status(403).json({ message: describe(req, local).reason });
    const input = req.body?.values;
    if (!input || typeof input !== "object") return res.status(400).json({ message: "Nothing to save." });
    const values = new Map<string, string>();
    const errors: Record<string, string> = {};
    for (const [key, raw] of Object.entries(input)) {
      const f = KNOWN.get(key);
      if (!f) return res.status(400).json({ message: `${key} is not a setting this screen manages.` });
      const v = (raw === null || raw === undefined ? "" : String(raw)).trim() || f.default;
      const problem = validate(f, v);
      if (problem) errors[key] = problem; else values.set(key, v);
    }
    const file = parse(readLines());
    const after = (k: string) => values.get(k) ?? file.get(k) ?? "";
    if (!errors.DMBOARD_TLS_CERT && !errors.DMBOARD_TLS_KEY && !!after("DMBOARD_TLS_CERT") !== !!after("DMBOARD_TLS_KEY")) {
      errors[after("DMBOARD_TLS_CERT") ? "DMBOARD_TLS_KEY" : "DMBOARD_TLS_CERT"] = "A certificate and its private key go together: fill in both or neither.";
    }
    // Port 443, newly chosen: the system is asked for what that takes before the choice is written down.
    let note: string | undefined;
    if (!Object.keys(errors).length && values.get("DMBOARD_PORT") === "443" && file.get("DMBOARD_PORT") !== "443" && process.env.PORT !== "443") {
      const asked = await allowPort443();
      if (asked.error) errors.DMBOARD_PORT = asked.error; else note = asked.note;
    }
    if (Object.keys(errors).length) return res.status(400).json({ message: "Some settings need another look.", errors });
    try { write(values); } catch (e: any) { return res.status(500).json({ message: `Could not write ${CONFIG_FILE}: ${e?.message ?? e}` }); }
    res.json({ ...describe(req, local), note });
  });
}
