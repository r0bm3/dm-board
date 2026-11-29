// What the server knows about the machine and the way it was started. Everything that
// differs between macOS, Windows and Linux on the server side goes through here.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PACKAGED = process.env.DMBOARD_PACKAGED === "1";
export const APP_VERSION = process.env.DMBOARD_VERSION || "dev";
export const PRODUCTION = process.env.NODE_ENV === "production";
/** The launchers start the server with the data folder as its working directory. */
export const DATA_DIR = process.cwd();
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

export type Packaging = "macos-app" | "windows-installer" | "flatpak" | "source";

export function packaging(): Packaging {
  if (!PACKAGED) return "source";
  if (process.env.FLATPAK_ID || fs.existsSync("/.flatpak-info")) return "flatpak";
  if (process.platform === "darwin") return "macos-app";
  if (process.platform === "win32") return "windows-installer";
  return "source";
}

export function runtimeInfo() {
  return {
    os: process.platform === "darwin" ? "macos" : process.platform === "win32" ? "windows" : process.platform === "linux" ? "linux" : process.platform,
    arch: process.arch,
    packaging: packaging(),
    node: process.versions.node,
    hostname: os.hostname(),
    dataDir: DATA_DIR,
    logFile: process.env.DMBOARD_LOG || null,
  };
}

/** IPv4 addresses other devices on the network can reach this machine on. */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.internal || a.family !== "IPv4" || a.address.startsWith("169.254.")) continue;
      if (!out.includes(a.address)) out.push(a.address);
    }
  }
  return out;
}

/** Addresses to offer other devices: routable ones, or link-local ones when that is all there is (a direct cable). */
export function reachableAddresses(): string[] {
  const routable = lanAddresses();
  if (routable.length) return routable;
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) if (!a.internal && a.family === "IPv4" && !out.includes(a.address)) out.push(a.address);
  }
  return out;
}

// The launchers send this back to stop the server. Being able to read the file proves the
// caller is the same user on the same machine, whatever access policy is in force.
let localToken = "";
export function writeLocalToken() {
  localToken = crypto.randomBytes(24).toString("hex");
  try { fs.writeFileSync(path.join(DATA_DIR, "server.token"), localToken + "\n", { mode: 0o600 }); } catch { localToken = ""; }
}
export function isLocalToken(value: unknown) {
  if (!localToken || typeof value !== "string" || value.length !== localToken.length) return false;
  return crypto.timingSafeEqual(Buffer.from(value), Buffer.from(localToken));
}
export function removeLocalToken() { try { fs.rmSync(path.join(DATA_DIR, "server.token"), { force: true }); } catch { /* fine */ } }

export function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  const a = addr.replace(/^::ffff:/i, "");
  return a === "::1" || /^127\.\d+\.\d+\.\d+$/.test(a);
}

export const isLoopbackHostName = (h: string) => ["127.0.0.1", "localhost", "::1", "[::1]"].includes(h.toLowerCase());

/**
 * Express refuses to send a file when any folder in an absolute path starts with a dot,
 * which is every data folder on Linux (~/.var/app/..., ~/.local/share/...). Sending the
 * file relative to its own folder avoids that on every system.
 */
export function sendFileOptions(file: string) {
  return { name: path.basename(file), options: { root: path.dirname(file), dotfiles: "allow" as const, acceptRanges: true } };
}

/** Windows keeps a file locked while it is being streamed, so deleting can need a second try. */
export function removeFile(file: string, attempt = 0) {
  fs.rm(file, { force: true }, (err) => {
    if (err && attempt < 5 && ["EBUSY", "EPERM", "EACCES"].includes((err as NodeJS.ErrnoException).code ?? "")) {
      setTimeout(() => removeFile(file, attempt + 1), 500 * (attempt + 1)).unref();
    }
  });
}

const cleanups: Array<() => void> = [];
let stopping = false;
export function onShutdown(fn: () => void) { cleanups.push(fn); }
export function shutdown(reason: string, code = 0) {
  if (stopping) return;
  stopping = true;
  console.log(`stopping (${reason})`);
  for (const fn of cleanups.reverse()) { try { fn(); } catch { /* keep going */ } }
  process.exit(code);
}
/** Ctrl-C, service managers, log-off and Flatpak all end the server through one path. */
export function installSignalHandlers() {
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as NodeJS.Signals[]) {
    try { process.on(sig, () => shutdown(sig)); } catch { /* signal not available here */ }
  }
}
