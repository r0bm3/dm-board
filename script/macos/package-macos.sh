#!/usr/bin/env bash
# Build "DM Board.app" and a drag-to-Applications disk image for macOS.
#
#   script/macos/package-macos.sh            -> release/DM-Board-<version>-macOS.dmg
#
# The bundle is universal: it carries the official Node.js runtime and the SQLite
# module for both Apple Silicon and Intel, and picks one at launch.
#
# On a Mac it uses what macOS and the Xcode Command Line Tools provide (clang, codesign,
# hdiutil); script/macos/build-on-mac.sh is the one-step way to run it there.
#
# On Linux (no root needed) it uses these tools, looked up on PATH or via the variables:
#   node, npm, python3, curl, tar
#   ZIG         zig compiler for the native launcher stub   (pip install ziglang)
#   RCODESIGN   ad hoc signs the bundle                      (apple-codesign release)
#   MKFS_HFSPLUS, HFSPLUS, DMG   HFS+ image tools            (hfsprogs, mozilla/libdmg-hfsplus)
#   python module ds_store for the Finder window layout      (pip install ds_store)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/script/macos"
NODE_MAJOR="${NODE_MAJOR:-22}"          # Node 22 runs on macOS 11 and later
NODE_ABI="${NODE_ABI:-127}"             # native module ABI of that Node line
VERSION="$(node -p "require('$ROOT/package.json').version")"
SQLITE_VERSION="$(node -p "require('$ROOT/node_modules/better-sqlite3/package.json').version")"
APP_NAME="DM Board"
BUNDLE_ID="com.dmboard.app"
WORK="${WORK:-$ROOT/.package-macos}"
OUT="$ROOT/release"
CACHE="$WORK/cache"
STAGE="$WORK/stage"
APP="$STAGE/$APP_NAME.app"
DMG_OUT="$OUT/DM-Board-$VERSION-macOS.dmg"

ZIG="${ZIG:-python3 -m ziglang}"
RCODESIGN="${RCODESIGN:-rcodesign}"
MKFS_HFSPLUS="${MKFS_HFSPLUS:-mkfs.hfsplus}"
HFSPLUS="${HFSPLUS:-hfsplus}"
DMG="${DMG:-dmg}"

MAC=0; [ "$(uname -s)" = Darwin ] && MAC=1
command -v sha256sum >/dev/null || sha256sum() { shasum -a 256 "$@"; }

step() { printf '\n== %s\n' "$*"; }

step "Building the app ($VERSION)"
cd "$ROOT"
[ "${SKIP_BUILD:-0}" = 1 ] || npm run build
[ -f dist/index.cjs ] && [ -f dist/public/index.html ] || { echo "dist/ is incomplete" >&2; exit 1; }

step "Fetching the macOS runtime"
mkdir -p "$CACHE" "$OUT"
cd "$CACHE"
curl -fsSL "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/SHASUMS256.txt" -o SHASUMS256.txt
NODE_VERSION="$(grep -o "node-v[0-9.]*-darwin-arm64.tar.gz" SHASUMS256.txt | head -1 | sed 's/node-\(v[0-9.]*\)-.*/\1/')"
for arch in arm64 x64; do
  f="node-$NODE_VERSION-darwin-$arch.tar.gz"
  [ -f "$f" ] || curl -fsSLO "https://nodejs.org/dist/$NODE_VERSION/$f"
  grep " $f\$" SHASUMS256.txt | sha256sum -c -
  s="better-sqlite3-v$SQLITE_VERSION-node-v$NODE_ABI-darwin-$arch.tar.gz"
  [ -f "$s" ] || curl -fsSLO "https://github.com/WiseLibs/better-sqlite3/releases/download/v$SQLITE_VERSION/$s"
done

step "Assembling $APP_NAME.app"
rm -rf "$STAGE"
RES="$APP/Contents/Resources"
mkdir -p "$APP/Contents/MacOS" "$RES/app/node_modules" "$RES/LICENSES" "$RES/runtime"

# Server bundle and web client.
cp -R "$ROOT/dist" "$RES/app/dist"
# Modules the server bundle loads at run time (everything else is compiled in).
for m in dotenv bindings file-uri-to-path; do cp -R "$ROOT/node_modules/$m" "$RES/app/node_modules/$m"; done
mkdir -p "$RES/app/node_modules/better-sqlite3"
cp -R "$ROOT/node_modules/better-sqlite3/"{package.json,lib,LICENSE} "$RES/app/node_modules/better-sqlite3/"
missing="$(cd "$RES/app" && node -e '
  const fs = require("fs"), builtin = new Set(require("module").builtinModules);
  const src = fs.readFileSync("dist/index.cjs", "utf8"), out = new Set();
  for (const m of src.matchAll(/require\("([^"./][^"]*)"\)/g)) {
    const name = m[1].startsWith("@") ? m[1].split("/").slice(0, 2).join("/") : m[1].split("/")[0];
    if (!m[1].startsWith("node:") && !builtin.has(name) && !fs.existsSync("node_modules/" + name) && name !== "supports-color") out.add(name);
  }
  console.log([...out].join(" "));')"
[ -z "$missing" ] || { echo "server bundle needs modules that are not packaged: $missing" >&2; exit 1; }

# One Node.js runtime and one native SQLite module per CPU type, stored gzipped and
# unpacked into the user's data folder on first launch. That keeps them exact copies
# of the official builds (Node keeps its Developer ID signature and JIT entitlements;
# re-signing the bundle would otherwise replace it) and free of the quarantine flag.
printf 'node-%s_sqlite-%s\n' "$NODE_VERSION" "$SQLITE_VERSION" > "$RES/runtime/ID"
for arch in arm64 x64; do
  rt="$RES/runtime/$arch"; tmp="$WORK/rt-$arch"
  rm -rf "$tmp"; mkdir -p "$rt" "$tmp"
  tar xzf "node-$NODE_VERSION-darwin-$arch.tar.gz" -C "$tmp" --strip-components=2 "node-$NODE_VERSION-darwin-$arch/bin/node"
  tar xzf "better-sqlite3-v$SQLITE_VERSION-node-v$NODE_ABI-darwin-$arch.tar.gz" -C "$tmp" --strip-components=2 build/Release/better_sqlite3.node
  python3 "$SRC/macho.py" verify "$tmp/node" "$tmp/better_sqlite3.node"
  (cd "$tmp" && sha256sum node better_sqlite3.node) > "$rt/SHA256SUMS"
  gzip -9n < "$tmp/node" > "$rt/node.gz"
  gzip -9n < "$tmp/better_sqlite3.node" > "$rt/better_sqlite3.node.gz"
done
tar xzf "node-$NODE_VERSION-darwin-arm64.tar.gz" -O "node-$NODE_VERSION-darwin-arm64/LICENSE" > "$RES/LICENSES/node.txt"
cp "$ROOT/node_modules/better-sqlite3/LICENSE" "$RES/LICENSES/better-sqlite3.txt"
cp "$ROOT/LICENSE" "$RES/LICENSES/DM-Board-GPL-3.0.txt"

cp "$SRC/launch.sh" "$RES/launch.sh"
cp "$SRC/AppIcon.icns" "$RES/AppIcon.icns"
printf '%s\n' "$VERSION" > "$RES/VERSION"

# Native stub as the main executable (a script there makes Apple Silicon ask for Rosetta).
if [ "$MAC" = 1 ]; then
  xcrun clang -arch arm64 -arch x86_64 -mmacosx-version-min=11.0 -Os -o "$APP/Contents/MacOS/$APP_NAME" "$SRC/launcher.c"
else
  $ZIG cc -target aarch64-macos.11.0 -Os -o "$WORK/stub-arm64" "$SRC/launcher.c"
  $ZIG cc -target x86_64-macos.10.15 -Os -o "$WORK/stub-x64" "$SRC/launcher.c"
  python3 "$SRC/macho.py" fat "$APP/Contents/MacOS/$APP_NAME" "$WORK/stub-arm64" "$WORK/stub-x64"
fi

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundleExecutable</key><string>$APP_NAME</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.entertainment</string>
  <key>LSArchitecturePriority</key><array><string>arm64</string><string>x86_64</string></array>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSHumanReadableCopyright</key><string>DM Board is free software under the GNU GPL version 3 or later. Bundles Node.js and third-party sounds; see Resources/LICENSES and the in-app credits.</string>
</dict>
</plist>
PLIST
printf 'APPL????' > "$APP/Contents/PkgInfo"

find "$APP" -type d -exec chmod 755 {} +
find "$APP" -type f -exec chmod 644 {} +
chmod 755 "$APP/Contents/MacOS/$APP_NAME" "$RES/launch.sh"

step "Signing (ad hoc)"
# Seals the bundle so macOS reports an unverified developer instead of a damaged app.
# Not a Developer ID signature and not notarized: Gatekeeper still asks on first launch.
if [ "$MAC" = 1 ]; then codesign --force --sign - "$APP" 2>&1 | sed 's/^/  /'
else $RCODESIGN sign "$APP" 2>&1 | sed 's/^/  /'; fi

step "Checking the bundle"
python3 -c "import plistlib,sys; p=plistlib.load(open(sys.argv[1],'rb')); print('Info.plist ok:', p['CFBundleIdentifier'], p['CFBundleShortVersionString'])" "$APP/Contents/Info.plist"
bash -n "$RES/launch.sh"
if [ "$MAC" = 1 ]; then codesign --verify --strict --verbose=2 "$APP" && lipo -archs "$APP/Contents/MacOS/$APP_NAME"
else python3 "$SRC/macho.py" bundle "$APP"; fi

step "Building the disk image"
rm -f "$DMG_OUT"
if [ "$MAC" = 1 ]; then
  # The window layout is the same file dsstore.py writes, kept in the repository so that
  # a Mac needs no extra Python module.
  cp "$SRC/dmg.DS_Store" "$STAGE/.DS_Store"
  ln -s /Applications "$STAGE/Applications"
  hdiutil create -quiet -volname "$APP_NAME" -srcfolder "$STAGE" -fs HFS+ -format UDZO -ov "$DMG_OUT"
  rm -f "$STAGE/Applications" "$STAGE/.DS_Store"
else
  python3 "$SRC/dsstore.py" "$STAGE/.DS_Store" "$APP_NAME.app"
  IMG="$WORK/dmboard.hfs"
  rm -f "$IMG"
  size_mb=$(( $(du -sm "$STAGE" | cut -f1) * 104 / 100 + 24 ))
  truncate -s "${size_mb}M" "$IMG"
  "$MKFS_HFSPLUS" -v "$APP_NAME" "$IMG" >/dev/null
  "$HFSPLUS" --special-modes no "$IMG" addall "$STAGE" / >/dev/null
  "$HFSPLUS" "$IMG" symlink /Applications /Applications
  python3 "$SRC/dsstore.py" --open-on-mount "$IMG"
  "$DMG" build "$IMG" "$DMG_OUT" >/dev/null
  rm -f "$IMG"
fi

step "Done"
ls -lh "$DMG_OUT"
sha256sum "$DMG_OUT"
