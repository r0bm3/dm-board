# macOS packaging

`script/macos/package-macos.sh` builds `release/DM-Board-<version>-macOS.dmg`: a disk image
holding `DM Board.app` and an Applications shortcut. It runs on Linux without root.

## What is in the bundle

```
DM Board.app/Contents/
  Info.plist                 regular app (Dock icon), arm64 preferred, macOS 11+
  MacOS/DM Board             universal native stub (launcher.c): a small AppKit app
                             that runs launch.sh --foreground and stays in the Dock
  Resources/launch.sh        starts the server, opens the browser, waits for the server
  Resources/AppIcon.icns     the d20 icon (script/icons/make-icons.py)
  Resources/app/dist         server bundle (index.cjs) and web client (public/)
  Resources/app/node_modules run-time modules that are not compiled into the bundle
  Resources/runtime/<arch>   node.gz, better_sqlite3.node.gz, SHA256SUMS (arm64 and x64)
  Resources/LICENSES         DM Board (GPL 3), Node.js and better-sqlite3 licences
  _CodeSignature             ad hoc seal
```

On first launch `launch.sh` unpacks the runtime for the Mac's CPU into
`~/Library/Application Support/DM Board/.runtime/`, checks it against `SHA256SUMS`,
and starts the server from `~/Library/Application Support/DM Board` (so `data.db` and
`uploads/` live there). The server binds to `127.0.0.1` on port 8420, or the next
free port up to 8429. Ports 5000 and 7000 are avoided because AirPlay Receiver uses them.
Logs go to `~/Library/Logs/DM Board/server.log`.

Optional `~/Library/Application Support/DM Board/config.env`:

```
DMBOARD_PORT=8420                      # first port to try
DMBOARD_HOST=0.0.0.0                   # this Mac is a server for other devices (HTTPS and an access code)
DMBOARD_BROWSER=auto                   # auto (Firefox, then Chrome, then default) | firefox | chrome | default | none | a bundle id
DMBOARD_SERVER=https://192.168.1.20:8420   # this Mac only opens a board that runs on another machine
```

The remaining settings (`DMBOARD_ACCESS`, `DMBOARD_TLS`, `DMBOARD_TLS_CERT`,
`DMBOARD_TLS_KEY`) are described in the main README.

## Build prerequisites (Linux)

| Tool | Used for | Where to get it |
| --- | --- | --- |
| `node`, `npm`, `python3`, `curl`, `tar` | build and assembly | distribution packages |
| zig (`ZIG`, default `python3 -m ziglang`) | cross-compiles the launcher stub for arm64 and x86_64 | `pip install ziglang` |
| `rcodesign` (`RCODESIGN`) | ad hoc signs the bundle | apple-codesign release from github.com/indygreg/apple-platform-rs |
| `mkfs.hfsplus` (`MKFS_HFSPLUS`) | creates the HFS+ volume | `hfsprogs` package |
| `hfsplus`, `dmg` (`HFSPLUS`, `DMG`) | fill the volume and compress it into a DMG | build github.com/mozilla/libdmg-hfsplus with cmake |
| python module `ds_store` | Finder window layout | `pip install ds_store` |

```
script/macos/package-macos.sh                       # full build
SKIP_BUILD=1 script/macos/package-macos.sh          # reuse the existing dist/
script/macos/test-launcher.sh "<path>/DM Board.app"   # launcher test on Linux
```

## Limits

- The signature is ad hoc. There is no Developer ID and no notarization, so Gatekeeper
  blocks the first launch of a downloaded copy. `xattr -cr "/Applications/DM Board.app"`
  clears the download flag; System Settings > Privacy & Security > Open Anyway also works.
- `macho.py bundle` re-checks the seal (code pages, Info.plist and CodeResources slots,
  every resource hash) because Apple's `codesign --verify` is not available on Linux.
- This script and `test-launcher.sh` run on Linux with stand-ins for the macOS tools.
  The real thing is exercised by `script/ci/test-macos.sh`, which the workflow runs on
  GitHub's macOS runners (Apple Silicon and Intel): it mounts the image, copies the app
  to Applications, launches it and drives the dashboard in Firefox and Chrome. The
  Gatekeeper prompt itself cannot be automated and is not covered.

## Building on a Mac

`script/macos/build-on-mac.sh [--install]` builds the same bundle and disk image on
macOS itself, using `clang`, `codesign` and `hdiutil` in place of the Linux tools.
`dmg.DS_Store` is the Finder window layout written by `dsstore.py`, kept in the
repository so that a Mac needs no extra Python module.
