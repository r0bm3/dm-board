#!/usr/bin/env bash
# Build DM Board as a single-file Flatpak bundle for 64-bit Linux.
#
#   script/linux/package-flatpak.sh            -> release/DM-Board-<version>-Linux-x86_64.flatpak
#   STAGE_ONLY=1 script/linux/package-flatpak.sh   only collect the files (no Flatpak tools needed)
#
# Needs node, npm, curl, tar and xz; the bundle step also needs flatpak and
# flatpak-builder with the Flathub remote set up for the current user:
#   flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/script/linux"
APP_ID="com.dmboard.DMBoard"
NODE_MAJOR="${NODE_MAJOR:-22}"
NODE_ABI="${NODE_ABI:-127}"
VERSION="$(node -p "require('$ROOT/package.json').version")"
SQLITE_VERSION="$(node -p "require('$ROOT/node_modules/better-sqlite3/package.json').version")"
WORK="$ROOT/.package-flatpak"            # the manifest refers to this folder
OUT="$ROOT/release"
CACHE="${CACHE:-$WORK/cache}"
STAGE="$WORK/stage"
BUNDLE="$OUT/DM-Board-$VERSION-Linux-x86_64.flatpak"

step() { printf '\n== %s\n' "$*"; }

step "Building the app ($VERSION)"
cd "$ROOT"
[ "${SKIP_BUILD:-0}" = 1 ] || npm run build
[ -f dist/index.cjs ] && [ -f dist/public/index.html ] || { echo "dist/ is incomplete" >&2; exit 1; }

step "Fetching the Linux runtime"
mkdir -p "$CACHE" "$OUT"
cd "$CACHE"
curl -fsSL "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/SHASUMS256.txt" -o SHASUMS256.txt
f="$(grep -o "node-v[0-9.]*-linux-x64.tar.xz" SHASUMS256.txt | head -1)"
NODE_VERSION="$(echo "$f" | sed 's/node-\(v[0-9.]*\)-.*/\1/')"
[ -f "$f" ] || curl -fsSLO "https://nodejs.org/dist/$NODE_VERSION/$f"
grep " $f\$" SHASUMS256.txt | sha256sum -c -
s="better-sqlite3-v$SQLITE_VERSION-node-v$NODE_ABI-linux-x64.tar.gz"
[ -f "$s" ] || curl -fsSLO "https://github.com/WiseLibs/better-sqlite3/releases/download/v$SQLITE_VERSION/$s"

step "Collecting files"
rm -rf "$STAGE"
mkdir -p "$STAGE/app" "$STAGE/runtime" "$STAGE/LICENSES"
"$ROOT/script/desktop/stage-app.sh" "$STAGE/app" "$VERSION"
tar xJf "$f" -C "$STAGE/runtime" --strip-components=2 "node-$NODE_VERSION-linux-x64/bin/node"
tar xJf "$f" -O "node-$NODE_VERSION-linux-x64/LICENSE" > "$STAGE/LICENSES/node.txt"
tar xzf "$s" -C "$STAGE/runtime" --strip-components=2 build/Release/better_sqlite3.node
cp "$ROOT/node_modules/better-sqlite3/LICENSE" "$STAGE/LICENSES/better-sqlite3.txt"
cp "$ROOT/LICENSE" "$STAGE/LICENSES/DM-Board-GPL-3.0.txt"
chmod 755 "$STAGE/runtime/node"
cp "$SRC/dm-board.sh" "$SRC/$APP_ID.desktop" "$SRC"/icon-*.png "$STAGE/"
sed "s/@VERSION@/$VERSION/; s/@DATE@/$(date -u +%Y-%m-%d)/" "$SRC/$APP_ID.metainfo.xml" > "$STAGE/$APP_ID.metainfo.xml"
du -sh "$STAGE"

if [ "${STAGE_ONLY:-0}" = 1 ]; then echo "staged in $STAGE"; exit 0; fi

step "Building the Flatpak"
cd "$WORK"
flatpak-builder --user --force-clean --disable-rofiles-fuse --install-deps-from=flathub \
  --state-dir="$WORK/state" --repo="$WORK/repo" "$WORK/build" "$SRC/$APP_ID.yml"

step "Writing the single-file bundle"
rm -f "$BUNDLE"
flatpak build-bundle --runtime-repo=https://dl.flathub.org/repo/flathub.flatpakrepo "$WORK/repo" "$BUNDLE" "$APP_ID"

step "Done"
ls -lh "$BUNDLE"
sha256sum "$BUNDLE"
