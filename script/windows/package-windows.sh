#!/usr/bin/env bash
# Build the DM Board installer for Windows (64-bit).
#
#   script/windows/package-windows.sh          -> release/DM-Board-<version>-Windows-x64-Setup.exe
#
# Runs on Linux (no root needed). Tools, looked up on PATH or via the variables:
#   node, npm, python3, curl, tar
#   ZIG        zig compiler for the launcher stub   (pip install ziglang)
#   MAKENSIS   NSIS 3 compiler                      (nsis package); set NSISDIR if it is unpacked somewhere unusual
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/script/windows"
NODE_MAJOR="${NODE_MAJOR:-22}"
NODE_ABI="${NODE_ABI:-127}"
VERSION="$(node -p "require('$ROOT/package.json').version")"
SQLITE_VERSION="$(node -p "require('$ROOT/node_modules/better-sqlite3/package.json').version")"
WORK="${WORK:-$ROOT/.package-windows}"
OUT="$ROOT/release"
CACHE="$WORK/cache"
STAGE="$WORK/stage"
SETUP="$OUT/DM-Board-$VERSION-Windows-x64-Setup.exe"
ZIG="${ZIG:-python3 -m ziglang}"
MAKENSIS="${MAKENSIS:-makensis}"

step() { printf '\n== %s\n' "$*"; }

step "Building the app ($VERSION)"
cd "$ROOT"
[ "${SKIP_BUILD:-0}" = 1 ] || npm run build
[ -f dist/index.cjs ] && [ -f dist/public/index.html ] || { echo "dist/ is incomplete" >&2; exit 1; }

step "Fetching the Windows runtime"
mkdir -p "$CACHE" "$OUT"
cd "$CACHE"
curl -fsSL "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/SHASUMS256.txt" -o SHASUMS256.txt
NODE_VERSION="$(grep -o "node-v[0-9.]*-win-x64.zip" SHASUMS256.txt | head -1 | sed 's/node-\(v[0-9.]*\)-.*/\1/')"
[ -f "node-$NODE_VERSION.exe" ] || curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/win-x64/node.exe" -o "node-$NODE_VERSION.exe"
[ "$(sha256sum "node-$NODE_VERSION.exe" | cut -d' ' -f1)" = "$(grep ' win-x64/node.exe$' SHASUMS256.txt | cut -d' ' -f1)" ] \
  || { echo "node.exe does not match SHASUMS256.txt" >&2; rm -f "node-$NODE_VERSION.exe"; exit 1; }
[ -f "node-$NODE_VERSION-LICENSE" ] || curl -fsSL "https://raw.githubusercontent.com/nodejs/node/$NODE_VERSION/LICENSE" -o "node-$NODE_VERSION-LICENSE"
s="better-sqlite3-v$SQLITE_VERSION-node-v$NODE_ABI-win32-x64.tar.gz"
[ -f "$s" ] || curl -fsSLO "https://github.com/WiseLibs/better-sqlite3/releases/download/v$SQLITE_VERSION/$s"

step "Assembling the program folder"
rm -rf "$STAGE"
mkdir -p "$STAGE/app/node_modules" "$STAGE/runtime" "$STAGE/LICENSES"
"$ROOT/script/desktop/stage-app.sh" "$STAGE/app" "$VERSION"
cp "node-$NODE_VERSION.exe" "$STAGE/runtime/node.exe"
tar xzf "$s" -C "$STAGE/runtime" --strip-components=2 build/Release/better_sqlite3.node
cp "node-$NODE_VERSION-LICENSE" "$STAGE/LICENSES/node.txt"
cp "$ROOT/node_modules/better-sqlite3/LICENSE" "$STAGE/LICENSES/better-sqlite3.txt"
cp "$ROOT/LICENSE" "$STAGE/LICENSES/DM-Board-GPL-3.0.txt"

# Windowed stub with the icon and version details; it runs node.exe hidden.
IFS=. read -r V1 V2 V3 _ <<<"$VERSION.0.0"
mkdir -p "$WORK/stub"
sed "s/@V1@/$V1/; s/@V2@/$V2/; s/@V3@/${V3%%[!0-9]*}/; s/@VERSION@/$VERSION/g" "$SRC/app.rc.in" > "$WORK/stub/app.rc"
cp "$SRC/app.ico" "$WORK/stub/app.ico"
(cd "$WORK/stub" && $ZIG cc -target x86_64-windows-gnu -Os -s -Wl,--subsystem,windows -o "$STAGE/DM Board.exe" "$SRC/stub.c" app.rc -lshell32 -luser32)
rm -f "$STAGE"/*.pdb

step "Checking the program folder"
python3 "$SRC/pe.py" gui "$STAGE/DM Board.exe"
python3 "$SRC/pe.py" console "$STAGE/runtime/node.exe"
python3 "$SRC/pe.py" dll "$STAGE/runtime/better_sqlite3.node"
node --check "$STAGE/app/launcher.cjs"

step "Building the installer"
rm -f "$SETUP"
"$MAKENSIS" -V2 -DVERSION="$VERSION" -DSTAGE="$STAGE" -DOUTFILE="$SETUP" -DSRC="$SRC" \
  -DSIZE_KB="$(du -sk "$STAGE" | cut -f1)" "$SRC/installer.nsi"

step "Done"
ls -lh "$SETUP"
sha256sum "$SETUP"
