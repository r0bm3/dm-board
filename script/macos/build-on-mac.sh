#!/bin/bash
# Build DM Board on a Mac, from this checkout.
#
#   script/macos/build-on-mac.sh             -> release/DM-Board-<version>-macOS.dmg
#   script/macos/build-on-mac.sh --install   also puts DM Board.app into /Applications
#
# Needs the Xcode Command Line Tools (xcode-select --install) and an internet connection.
# Node.js 20 or later is used if it is installed; otherwise a private copy is downloaded
# into .package-macos/tools inside this folder. Nothing is installed system-wide.
#
# An app built on the Mac it runs on carries no download flag, so it opens without the
# "unidentified developer" prompt. The disk image is the same kind the release provides.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TOOLS="$ROOT/.package-macos/tools"
[ "$(uname -s)" = Darwin ] || { echo "This script is for macOS. On Linux use script/macos/package-macos.sh." >&2; exit 1; }
xcode-select -p >/dev/null 2>&1 || { echo "The Xcode Command Line Tools are needed. Run: xcode-select --install" >&2; exit 1; }

have_node=0
if command -v node >/dev/null && command -v npm >/dev/null && [ "$(node -p 'Number(process.versions.node.split(".")[0]) >= 20 ? 1 : 0')" = 1 ]; then have_node=1; fi
[ "${DMBOARD_PRIVATE_NODE:-0}" = 1 ] && have_node=0
if [ "$have_node" = 0 ]; then
  arch=arm64; [ "$(uname -m)" = x86_64 ] && arch=x64
  mkdir -p "$TOOLS"; cd "$TOOLS"
  curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt -o SHASUMS256.txt
  f="$(grep -o "node-v[0-9.]*-darwin-$arch.tar.gz" SHASUMS256.txt | head -1)"
  if [ ! -x "$TOOLS/${f%.tar.gz}/bin/node" ]; then
    echo "== Fetching a private copy of Node.js (${f%.tar.gz})"
    curl -fsSLO "https://nodejs.org/dist/latest-v22.x/$f"
    grep " $f\$" SHASUMS256.txt | shasum -a 256 -c -
    tar xzf "$f" && rm -f "$f"
  fi
  export PATH="$TOOLS/${f%.tar.gz}/bin:$PATH"
fi
echo "== Using Node.js $(node --version) from $(command -v node)"

cd "$ROOT"
echo "== Installing the project's packages (npm ci)"
npm ci --no-audit --no-fund
script/macos/package-macos.sh

if [ "${1:-}" = --install ]; then
  APP="/Applications/DM Board.app"
  echo "== Installing into /Applications"
  rm -rf "$APP"   # a server that is still running is replaced by the launcher at the next start
  ditto "$ROOT/.package-macos/stage/DM Board.app" "$APP"
  echo "Installed. Open DM Board from Applications or Launchpad."
fi
