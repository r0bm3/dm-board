// Port 443. What each system wants before a program that is not an administrator may
// serve on it, done through that system's own authorisation prompt so that the system
// decides and keeps the record:
//
//   Linux    ports below 1024 are kept for root. One polkit prompt (pkexec) lowers
//            net.ipv4.ip_unprivileged_port_start to 443 and opens 443/tcp in ufw or
//            firewalld when one of them is running. AppArmor is not in the way of this:
//            with the limit lowered no capability is asked for, and a profile's network
//            rules do not go by port. The bind is tried afterwards all the same, and a
//            refusal names the profile.
//   Windows  any program may use 443. One User Account Control prompt adds a Windows
//            Firewall rule for this program and port on private and domain networks.
//            There is no URL ACL to set: those belong to http.sys, which Node does not use.
//   macOS    a program that is not root may have a port below 1024 only on every
//            interface at once (see network.ts). Only when the firewall is on is there a
//            prompt, to add this program to the ones it lets through.
//
// The commands are fixed text; nothing a browser sends ends up in them.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";

export const PORT_443_RULE = "DM Board (port 443)";
const FLATPAK = !!process.env.FLATPAK_ID || fs.existsSync("/.flatpak-info");
/** For the tests only: a machine where sudo asks for nothing stands in for the prompt nobody is there to answer. */
const SUDO = process.env.DMBOARD_ELEVATE === "sudo";

const LINUX = `set -e
PATH=/usr/sbin:/usr/bin:/sbin:/bin
start=/proc/sys/net/ipv4/ip_unprivileged_port_start
if [ "$(cat $start)" -gt 443 ]; then
  mkdir -p /etc/sysctl.d
  printf '%s\\n' '# Written by DM Board when port 443 was chosen in its settings.' '# Lets programs that are not root listen on ports from 443 up. Delete this file to undo it.' 'net.ipv4.ip_unprivileged_port_start=443' > /etc/sysctl.d/90-dm-board.conf
  echo 443 > $start
fi
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q '^Status: active'; then ufw allow 443/tcp comment 'DM Board' >/dev/null; fi
if command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd -q --state 2>/dev/null; then firewall-cmd -q --permanent --add-port=443/tcp; firewall-cmd -q --add-port=443/tcp; fi
`;
const MAC_FIREWALL = "/usr/libexec/ApplicationFirewall/socketfilterfw";

function run(cmd: string, args: string[], ms = 180000): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    let out = "";
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const timer = setTimeout(() => child.kill(), ms);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.once("error", (e) => { clearTimeout(timer); resolve({ code: 127, out: e.message }); });
    child.once("exit", (code) => { clearTimeout(timer); resolve({ code: code ?? 1, out }); });
  });
}
const lastLine = (s: string) => s.trim().split(/\r?\n/).pop()?.slice(0, 200) || "no reason was given";

/** Runs the privileged part. null when it was done or there was nothing to do, otherwise why not. */
async function elevate(): Promise<string | null> {
  if (process.platform === "linux") {
    const cmd = [...(FLATPAK ? ["flatpak-spawn", "--host", "--directory=/"] : []), ...(SUDO ? ["sudo", "-n"] : ["pkexec"]), "/bin/sh", "-c", LINUX];
    const r = await run(cmd[0], cmd.slice(1));
    if (r.code === 0) return null;
    if (FLATPAK && /portal|org\.freedesktop\.Flatpak|ServiceUnknown|AccessDenied|not allowed/i.test(r.out)) {
      return `the Flatpak sandbox could not ask the system (${lastLine(r.out)}). Allow that once with "flatpak override --user --talk-name=org.freedesktop.Flatpak com.dmboard.DMBoard" and start DM Board again, or run the commands yourself`;
    }
    return r.code === 126 || r.code === 127 ? "the password prompt was cancelled or could not be shown" : lastLine(r.out);
  }
  if (process.platform === "win32") {
    const encoded = (s: string) => Buffer.from(s, "utf16le").toString("base64");
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
    const inner = `$ErrorActionPreference='Stop'; Get-NetFirewallRule -DisplayName ${q(PORT_443_RULE)} -ErrorAction SilentlyContinue | Remove-NetFirewallRule; `
      + `New-NetFirewallRule -DisplayName ${q(PORT_443_RULE)} -Description 'Lets devices on a private network reach DM Board on port 443. Added from the DM Board settings.' `
      + `-Direction Inbound -Action Allow -Protocol TCP -LocalPort 443 -Profile Private,Domain -Program ${q(process.execPath)} | Out-Null`;
    const outer = `$ErrorActionPreference='Stop'; $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru `
      + `-ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encoded(inner)}'; exit $p.ExitCode`;
    const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded(outer)]);
    return r.code === 0 ? null : "Windows did not add the firewall rule (the approval prompt was declined?)";
  }
  if (process.platform === "darwin") {
    const state = await run(MAC_FIREWALL, ["--getglobalstate"], 10000);
    if (state.code !== 0 || !/State = [12]|is enabled/i.test(state.out)) return null; // the firewall is off
    const sh = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
    const script = `${MAC_FIREWALL} --add ${sh(process.execPath)} && ${MAC_FIREWALL} --unblockapp ${sh(process.execPath)}`;
    const quoted = `"${script.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    const r = SUDO ? await run("sudo", ["-n", "/bin/sh", "-c", script])
      : await run("/usr/bin/osascript", ["-e", `do shell script ${quoted} with prompt "DM Board wants to be let through the macOS firewall, so that other devices can reach it." with administrator privileges`]);
    return r.code === 0 ? null : "macOS did not change its firewall (the password prompt was cancelled?)";
  }
  return null;
}

/** macOS hands out a port below 1024 only on every interface at once. */
export const lowPortHost = (host: string) => (process.platform === "darwin" && process.getuid?.() !== 0 ? "0.0.0.0" : host);

function tryBind(): Promise<string | null> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", (e: NodeJS.ErrnoException) => resolve(e.code ?? "ERROR"));
    s.listen({ port: 443, host: lowPortHost("127.0.0.1") }, () => s.close(() => resolve(null)));
  });
}

/** The AppArmor profile this process is held to, when there is one that is enforced. */
function appArmorProfile(): string | null {
  for (const f of ["/proc/self/attr/apparmor/current", "/proc/self/attr/current"]) {
    try {
      const v = fs.readFileSync(f, "utf8").replace(/\0/g, "").trim();
      if (v) return /\((enforce|kill)\)$/.test(v) ? v : null;
    } catch { /* not this system */ }
  }
  return null;
}

const README = 'The section "Port 443" of the README lists the commands to run by hand.';

/** Asks the system for what port 443 needs, then proves it by taking the port for a moment. */
export async function allowPort443(): Promise<{ error?: string; note?: string }> {
  const failed = await elevate();
  const refused = await tryBind();
  if (refused === "EADDRINUSE") return { error: "Port 443 is in use by another program on this computer." };
  if (refused) {
    if (failed) return { error: `This computer does not let DM Board use port 443 yet: ${failed}. ${README}` };
    const profile = process.platform === "linux" ? appArmorProfile() : null;
    return { error: profile
      ? `The system setting is in place, but port 443 is still refused, and DM Board runs under the AppArmor profile ${profile}. That profile has to allow "network inet stream," and must not deny "capability net_bind_service,". ${README}`
      : `Port 443 is still refused (${refused}). ${README}` };
  }
  if (failed) return { note: `Port 443 can be used from the next start. The firewall was not changed: ${failed}.` };
  return { note: process.platform === "linux" ? "Port 443 is allowed from the next start: programs that are not root may listen on ports from 443 up, and 443/tcp is open in ufw or firewalld if one is running."
    : process.platform === "win32" ? "Port 443 is used from the next start. A Windows Firewall rule lets devices on private networks reach it."
    : "Port 443 is used from the next start." };
}
