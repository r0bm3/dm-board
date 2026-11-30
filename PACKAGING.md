# Desktop packages

One codebase, three packages. Each one carries its own Node.js runtime and SQLite
module, starts a local server on `127.0.0.1:8420`, and opens the dashboard in a browser.

| System | File | Built by |
| --- | --- | --- |
| macOS 11+ (Apple Silicon and Intel) | `DM-Board-<version>-macOS.dmg` | `script/macos/package-macos.sh` |
| Windows 10/11, 64-bit | `DM-Board-<version>-Windows-x64-Setup.exe` | `script/windows/package-windows.sh` |
| Linux, 64-bit (Flatpak) | `DM-Board-<version>-Linux-x86_64.flatpak` | `script/linux/package-flatpak.sh` |

All three scripts run on Linux. `.github/workflows/packages.yml` runs them and then
installs and starts every package on its own operating system.

## Browsers

Firefox is the browser DM Board is built for; Google Chrome is the supported
alternative. The launcher opens the first one it finds, in that order, and falls back
to the system default browser.

- Firefox picks an audio output with its own chooser ("Choose output").
- Chrome has no such chooser. "List outputs" asks for microphone access once, because
  that is the only way Chrome will name the speakers; the microphone is released at once.

`config.env` in the data folder changes the defaults:

```
DMBOARD_PORT=8420        # first port to try (the next nine are tried after it)
DMBOARD_HOST=0.0.0.0     # this machine is a server for other devices on the network
DMBOARD_BROWSER=auto     # auto | firefox | chrome | default | none
                         # or a bundle id (macOS) / full path to a browser (Windows, Linux)
DMBOARD_SERVER=          # https://address:8420 of a board on another machine (client only)
DMBOARD_ACCESS=code      # code | strict | open: who has to enter the access code
DMBOARD_TLS=auto         # auto | off; DMBOARD_TLS_CERT and DMBOARD_TLS_KEY name your own PEM files
```

## Server and client

The server part is the same code on all three systems; what differs between them is
kept in `server/platform.ts`. `server/network.ts` decides where the server listens
and who gets in:

- **Same machine** (default): bound to `127.0.0.1`, no access code.
- **Separate machines**: switched on under Settings > Other devices or with
  `DMBOARD_HOST=0.0.0.0`. The port serves HTTPS, and plain HTTP on it only sends
  browsers on to HTTPS; other devices enter an access code once, and the server's own
  browser stays exempt. Port 443 can be chosen in the settings (`server/lowport.ts`).
- **Client only**: `DMBOARD_SERVER=<address>` makes the launcher open a browser at a
  board on another machine without starting a server.

The README section "Same machine or separate machines" is the user-facing guide.

## Where things live

| | Program | Data (`data.db`, `uploads/`, `tls/`, `config.env`) | Log |
| --- | --- | --- | --- |
| macOS | `/Applications/DM Board.app` | `~/Library/Application Support/DM Board` | `~/Library/Logs/DM Board/server.log` |
| Windows | `%LOCALAPPDATA%\Programs\DM Board` | `%LOCALAPPDATA%\DM Board` | `%LOCALAPPDATA%\DM Board\logs\server.log` |
| Flatpak | managed by Flatpak | `~/.var/app/com.dmboard.DMBoard/data/dm-board` | `…/dm-board/logs/server.log` |

Updating or removing the program never touches the data folder.

## Installing

**macOS.** Open the disk image and drag DM Board to Applications. The build is not
signed with an Apple Developer ID, so the first launch is blocked: either run
`xattr -cr "/Applications/DM Board.app"` once, or try to open it and then choose
System Settings > Privacy & Security > Open Anyway.

**Windows.** Run the setup program. It installs for the current user and does not ask
for administrator rights. The build is not code-signed, so SmartScreen shows
"Windows protected your PC": choose More info > Run anyway. Remove it from
Settings > Apps > Installed apps.

**Linux.** Flatpak and the Flathub remote are needed (both are set up out of the box on
Linux Mint):

```
flatpak install --user DM-Board-<version>-Linux-x86_64.flatpak   # pulls the runtime from Flathub
flatpak run com.dmboard.DMBoard                                  # or use the menu entry
flatpak run com.dmboard.DMBoard --quit                           # stop it (or Settings > Quit DM Board)
flatpak uninstall --user com.dmboard.DMBoard
```

The sandbox has network access and nothing else, so it cannot name a browser: the
dashboard opens in the system default browser. To let it pick Firefox or Chrome
itself, allow it to start programs on the host (this lifts the sandbox for that purpose):

```
flatpak override --user --talk-name=org.freedesktop.Flatpak com.dmboard.DMBoard
```

In every package the server keeps running after the browser tab is closed. Open the
app again to get the dashboard back; stop it from Settings > Quit DM Board.

## How each package starts

- **macOS**: a universal native stub (`script/macos/launcher.c`) is a small AppKit app. It
  runs `Resources/launch.sh --foreground`, stays in the Dock while the server runs, reopens
  the dashboard when its icon is clicked, and stops the server when it is quit (see
  `script/macos/README.md`).
- **Windows**: `DM Board.exe` is a small windowed stub (`script/windows/stub.c`) that runs
  `runtime\node.exe app\launcher.cjs --foreground` hidden and shows an icon in the
  notification area: left click opens the dashboard, the right-click menu has
  **Quit DM Board**, which stops the server. A second start only reopens the dashboard.
  With arguments (`--quit`, `--no-browser`) it passes them to the launcher and returns.
- **Flatpak**: `/app/bin/dm-board` runs the same `launcher.cjs`, which stays in the
  foreground because a Flatpak sandbox ends with its first process. There is no window
  and no tray icon (that would need a D-Bus StatusNotifier implementation); the menu
  entry has the actions **Open Dashboard** and **Quit DM Board** instead.

The icon is a d20 drawn by `python3 script/icons/make-icons.py` (needs Pillow and a
Chromium to rasterise), which writes `script/icons/d20.svg` and every icon file the
packages and the web client use. The generated files are committed; the package scripts
do not run it.

`script/desktop/launcher.cjs` is shared by Windows and Linux. A second launch finds the
running server through `/api/health` and only opens the browser; a server from another
version is stopped and replaced.

## Building

```
npm ci
script/macos/package-macos.sh       # needs zig, rcodesign, hfsprogs, libdmg-hfsplus, python ds_store
script/windows/package-windows.sh   # needs zig and NSIS (makensis)
script/linux/package-flatpak.sh     # needs flatpak and flatpak-builder with the Flathub remote
```

`SKIP_BUILD=1` reuses an existing `dist/`. The workflow file lists the exact tool
versions and how they are installed on Ubuntu 24.04.

Tests that run on Linux without the target system:

```
script/macos/test-launcher.sh ".package-macos/stage/DM Board.app"
STAGE_ONLY=1 script/linux/package-flatpak.sh && script/desktop/test-launcher.sh .package-flatpak/stage
node script/desktop/server-check.mjs          # both layouts against dist/index.cjs
node script/desktop/acme-check.mjs            # Let's Encrypt option against Pebble (downloads it; needs curl, tar, openssl)
node script/desktop/browser-smoke.mjs http://127.0.0.1:8420 firefox,chrome
```

Tests that need the target system are in `script/ci/` and run from the workflow.

## Licence

DM Board is released under the GNU General Public License, version 3 or later
(`LICENSE`). Each package carries that text in its `LICENSES` folder next to the
licences of Node.js and better-sqlite3.
