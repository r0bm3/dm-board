#!/bin/bash
# Runs on a real Mac (GitHub Actions): installs DM Board from the disk image the way a
# person would, starts it, and checks that it serves the dashboard.
#   script/ci/test-macos.sh <DM-Board-x.y.z-macOS.dmg>     (VERSION and ARCH may be set)
set -uo pipefail
DMG="${1:?path to the .dmg}"
APP="/Applications/DM Board.app"
DATA="$HOME/Library/Application Support/DM Board"
LOG="$HOME/Library/Logs/DM Board/server.log"
EV="$PWD/evidence"; mkdir -p "$EV"
pass=0; failn=0
ok()  { pass=$((pass + 1)); echo "  ok    $1"; }
bad() { failn=$((failn + 1)); echo "  FAIL  $1"; }
check() { if eval "$2"; then ok "$1"; else bad "$1"; fi; }
health() { curl -fsS --max-time 2 http://127.0.0.1:8420/api/health 2>/dev/null; }
servers() { pgrep -f "app/dist/index.cjs" | wc -l | tr -d ' '; }
# The program in the Dock. It stays for as long as the server runs.
appup() { pgrep -x "DM Board" >/dev/null; }
appgone() { for i in $(seq 40); do appup || return 0; sleep 0.5; done; return 1; }
opened() { local n; n="$(grep -c '\[launcher\] opened http://127.0.0.1:8420/' "$LOG" 2>/dev/null)"; echo "${n:-0}"; }
shot() { screencapture -x "$EV/$1.png" 2>/dev/null || true; }

echo "machine: $(sw_vers -productName) $(sw_vers -productVersion), $(uname -m)"
shasum -a 256 "$DMG"

echo "disk image"
# Mark it the way a browser download is marked, so the quarantine path is the real one.
xattr -w com.apple.quarantine "0083;$(printf '%x' "$(date +%s)");Firefox;$(uuidgen)" "$DMG"
check "image passes hdiutil verify" "hdiutil verify -quiet '$DMG'"
MNT="$(mktemp -d)/vol"
check "image mounts" "hdiutil attach '$DMG' -nobrowse -readonly -mountpoint '$MNT' >/dev/null"
ls -la "$MNT"
check "volume holds the app" "[ -d '$MNT/DM Board.app' ]"
check "volume has the Applications shortcut" "[ \"\$(readlink '$MNT/Applications')\" = /Applications ]"
check "volume has a Finder layout" "[ -f '$MNT/.DS_Store' ]"

echo "install (copy to Applications)"
rm -rf "$APP"
check "app copies to /Applications" "ditto '$MNT/DM Board.app' '$APP'"
hdiutil detach "$MNT" -quiet || true
xattr -l "$APP" | sed 's/^/    /'
if xattr -p com.apple.quarantine "$APP" >/dev/null 2>&1; then echo "    (the copy carries the download quarantine flag)"; fi

echo "bundle"
check "codesign accepts the ad hoc seal" "codesign --verify --deep --strict --verbose=2 '$APP'"
codesign -dv --verbose=2 "$APP" 2>&1 | sed 's/^/    /'
archs="$(lipo -archs "$APP/Contents/MacOS/DM Board")"
check "launcher is universal ($archs)" "echo '$archs' | grep -q arm64 && echo '$archs' | grep -q x86_64"
check "Info.plist is valid" "plutil -lint '$APP/Contents/Info.plist' >/dev/null"
echo "    Gatekeeper's verdict on the unsigned app (a rejection is expected):"
spctl --assess --type execute -vv "$APP" 2>&1 | sed 's/^/      /'

# The runner's own browsers were installed by a script and still carry the download
# flag, so macOS would stop to ask about Firefox itself. A person's browser has been
# opened before; put the runner's in the same state.
for b in Firefox "Google Chrome"; do
  [ -d "/Applications/$b.app" ] && { xattr -dr com.apple.quarantine "/Applications/$b.app" 2>/dev/null || sudo xattr -dr com.apple.quarantine "/Applications/$b.app" 2>/dev/null; }
done

echo "first launch"
# The documented step for an unsigned download; without it macOS shows the Open Anyway prompt.
xattr -cr "$APP"
check "quarantine flag cleared by xattr -cr" "! xattr -p com.apple.quarantine '$APP' >/dev/null 2>&1"
check "open starts the app" "open '$APP'"
for i in $(seq 90); do [ -n "$(health)" ] && break; sleep 1; done
h="$(health)"; echo "    $h"
check "server answers on 127.0.0.1:8420" "[ -n '$h' ]"
check "it is the packaged build${VERSION:+ $VERSION}" "echo '$h' | grep -q '\"packaged\":true,\"version\":\"${VERSION:-[0-9.]*}\"'"
check "data folder is in Application Support" "[ -f '$DATA/data.db' ]"
rt="$(ls -d "$DATA"/.runtime/*-"${ARCH:-*}" 2>/dev/null | head -1)"
check "runtime unpacked for this CPU ($(basename "${rt:-none}"))" "[ -x '$rt/node' ]"
codesign -dvv "$rt/node" 2>&1 | grep -E 'Authority|TeamIdentifier' | sed 's/^/    /'
check "Node.js kept its Developer ID signature" "codesign --verify --strict '$rt/node' && codesign -dvv '$rt/node' 2>&1 | grep -q 'Authority=Developer ID Application'"
check "running natively ($("$rt/node" -p process.arch 2>/dev/null))" "[ \"\$('$rt/node' -p process.arch)\" = '${ARCH:-$("$rt/node" -p process.arch)}' ]"
check "dashboard page served" "curl -fsS http://127.0.0.1:8420/ | grep -qi '<div id=\"root\"'"
check "database answers (search)" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' 'http://127.0.0.1:8420/api/compendium/suggest?q=gob')\" = 200 ]"
check "a bundled sound is served" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8420/packs/folk-horror/bell.mp3)\" = 200 ]"
# The launcher gives the browser up to four seconds before it writes this line.
for i in $(seq 20); do grep -q '\[launcher\] opened http://127.0.0.1:8420/' "$LOG" && break; sleep 1; done
grep '\[launcher\]' "$LOG" | sed 's/^/    /'
check "launcher opened a browser" "grep -q '\[launcher\] opened http://127.0.0.1:8420/' '$LOG'"
check "the app stays running with the server" "appup"
lsappinfo info -only ApplicationType "DM Board" 2>&1 | sed 's/^/    /'
lsappinfo list 2>/dev/null | grep -A6 '"DM Board"' | sed 's/^/    /'
# grep -c reads to the end; grep -q stops early, which fails the pipeline under pipefail.
check "it is a regular app with a Dock icon" "lsappinfo info -only ApplicationType 'DM Board' 2>/dev/null | grep -ci foreground >/dev/null"
sleep 15; shot dashboard
echo "    browsers running: $(pgrep -lf -i 'firefox|Google Chrome' | awk '{print $2}' | sort -u | tr '\n' ' ')"

echo "second launch"
before=$(opened)
open "$APP"; sleep 6
check "still exactly one server and one app" "[ \"\$(servers)\" = 1 ] && [ \"\$(pgrep -x 'DM Board' | wc -l | tr -d ' ')\" = 1 ]"
check "the dashboard was opened again ($before -> $(opened))" "[ \"\$(opened)\" -gt $before ]"

echo "quit"
check "quit request accepted" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:8420/api/quit)\" = 200 ]"
appgone
check "server stopped" "[ \"\$(servers)\" = 0 ] && [ -z \"\$(health)\" ]"
check "the app left the Dock with it" "! appup"

echo "quit from the Dock"
open "$APP"
for i in $(seq 30); do [ -n "$(health)" ] && break; sleep 1; done
check "starts again" "[ -n \"\$(health)\" ] && appup"
# What Quit in the Dock menu, Cmd-Q and logging out send.
osascript -e 'with timeout of 30 seconds' -e 'tell application "DM Board" to quit' -e 'end timeout' 2>&1 | sed 's/^/    /'
appgone
check "quitting the app stops the server" "[ \"\$(servers)\" = 0 ] && [ -z \"\$(health)\" ]"
check "and the app ends" "! appup"

echo "the app is told to end (kill)"
open "$APP"
for i in $(seq 30); do [ -n "$(health)" ] && break; sleep 1; done
check "starts again" "[ -n \"\$(health)\" ] && appup"
pkill -TERM -x "DM Board"; appgone
check "the server is stopped on the way out" "[ \"\$(servers)\" = 0 ] && [ -z \"\$(health)\" ] && ! appup"

echo "relaunch keeps data"
open "$APP"
for i in $(seq 30); do [ -n "$(health)" ] && break; sleep 1; done
check "starts again with the same data" "[ -n \"\$(health)\" ] && [ -f '$DATA/data.db' ]"
curl -s -X POST http://127.0.0.1:8420/api/quit >/dev/null; appgone

echo "this Mac as the server for other devices"
IP="$("$rt/node" -p 'const a=Object.values(require("os").networkInterfaces()).flat().filter(a=>!a.internal&&a.family==="IPv4").map(a=>a.address);a.find(x=>!x.startsWith("169.254."))||a[0]||""')"
echo "    network address: ${IP:-none}"
printf 'DMBOARD_HOST=0.0.0.0\nDMBOARD_BROWSER=none\n' > "$DATA/config.env"
open "$APP"
for i in $(seq 30); do [ -n "$(health)" ] && break; sleep 1; done
check "starts with DMBOARD_HOST=0.0.0.0" "[ -n \"\$(health)\" ]"
grep -E 'other devices|certificate' "$LOG" | sed 's/access code for other devices: .*/access code for other devices: (hidden)/' | tail -4 | sed 's/^/    /'
check "the log gives the access code" "grep -q 'access code for other devices: ....-....' '$LOG'"
if [ -n "$IP" ]; then
  check "HTTPS answers on the network address" "curl -ksf --max-time 5 https://$IP:8420/api/health | grep -q dm-board"
  check "a request from the network address needs the access code" "[ \"\$(curl -ks -o /dev/null -w '%{http_code}' --max-time 5 https://$IP:8420/api/party)\" = 401 ]"
  CODE="$(grep -o 'access code for other devices: ....-....' "$LOG" | tail -1 | awk '{print $NF}')"
  check "the access code signs that address in" "curl -ks -c '$EV/../jar' -H 'Content-Type: application/json' -d '{\"code\":\"$CODE\"}' https://$IP:8420/api/access/login | grep -q ok && [ \"\$(curl -ks -b '$EV/../jar' -o /dev/null -w '%{http_code}' https://$IP:8420/api/party)\" = 200 ]"
  rm -f "$EV/../jar"
fi
check "the launcher's token stops the server" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' -X POST -H \"X-DMBoard-Token: \$(cat \"$DATA/server.token\")\" http://127.0.0.1:8420/api/quit)\" = 200 ]"
rm -f "$DATA/config.env"; appgone
check "the app has ended" "! appup"

echo "full server check with the shipped runtime (same machine and separate machines)"
"$rt/node" script/desktop/server-check.mjs --entry "$APP/Contents/Resources/app/dist/index.cjs" --binding "$rt/better_sqlite3.node"
check "server check passed" "[ $? = 0 ]"

echo "Let's Encrypt option with the shipped runtime, against the Pebble test server"
"$rt/node" script/desktop/acme-check.mjs --entry "$APP/Contents/Resources/app/dist/index.cjs" --binding "$rt/better_sqlite3.node"
check "certificate check passed" "[ $? = 0 ]"

echo "Finder window of the disk image"
xattr -d com.apple.quarantine "$DMG" 2>/dev/null
open "$DMG" && sleep 8 && shot dmg-window
hdiutil detach "/Volumes/DM Board" -quiet 2>/dev/null || true

cp "$LOG" "$EV/server.log" 2>/dev/null
echo
echo "$pass passed, $failn failed"
[ "$failn" = 0 ] || { echo "--- server.log ---"; tail -40 "$LOG"; exit 1; }
