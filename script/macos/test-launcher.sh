#!/usr/bin/env bash
# Exercises launch.sh on Linux against a built "DM Board.app".
#
#   script/macos/test-launcher.sh "/path/to/DM Board.app"
#
# The macOS-only commands (open, osascript, sysctl) are replaced with recording
# fakes and the bundled macOS runtime is swapped for this machine's Node, so the
# launcher logic, the packaged server bundle and its module layout really run.
# It cannot prove anything about Gatekeeper, Finder or the native stub.
set -uo pipefail
SRC_APP="${1:?path to DM Board.app}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
T="$(mktemp -d)"
trap 'pkill -f "$T" 2>/dev/null; rm -rf "$T"' EXIT
pass=0; failn=0
ok()  { pass=$((pass + 1)); echo "  ok    $1"; }
bad() { failn=$((failn + 1)); echo "  FAIL  $1"; }
check() { if eval "$2"; then ok "$1"; else bad "$1"; fi; }

cp -R "$SRC_APP" "$T/DM Board.app"
RES="$T/DM Board.app/Contents/Resources"
RT="$RES/runtime/arm64"
mkdir -p "$T/rt" "$T/fake" "$T/home"
cp "$(command -v node)" "$T/rt/node"
cp "$ROOT/node_modules/better-sqlite3/build/Release/better_sqlite3.node" "$T/rt/better_sqlite3.node"
(cd "$T/rt" && sha256sum node better_sqlite3.node) > "$RT/SHA256SUMS"
gzip -1n < "$T/rt/node" > "$RT/node.gz"
gzip -1n < "$T/rt/better_sqlite3.node" > "$RT/better_sqlite3.node.gz"

cat > "$T/fake/open" <<'F'
#!/bin/bash
# FAKE_MISSING lists bundle ids of browsers that are "not installed".
if [ "$1" = "-b" ]; then case " $FAKE_MISSING " in *" $2 "*) exit 1 ;; esac; fi
echo "$*" >> "$FAKE_LOG.open"
# FAKE_SLOW: seconds this browser takes before `open` returns (a cold start).
[ -n "${FAKE_SLOW:-}" ] && sleep "$FAKE_SLOW"
exit 0
F
cat > "$T/fake/osascript" <<'F'
#!/bin/bash
for a in "$@"; do last="$a"; done
echo "$last" | head -1 >> "$FAKE_LOG.dialog"
F
printf '#!/bin/bash\necho 1\n' > "$T/fake/sysctl"
command -v shasum >/dev/null || printf '#!/bin/bash\nshift 2\nexec sha256sum "$@"\n' > "$T/fake/shasum"
command -v nc >/dev/null || printf '#!/bin/bash\n(exec 3<>"/dev/tcp/$2/$3") 2>/dev/null\n' > "$T/fake/nc"
chmod +x "$T/fake/"*

export HOME="$T/home" FAKE_LOG="$T/calls" DMBOARD_TEST_PATH="$T/fake:/usr/bin:/bin"
DATA="$HOME/Library/Application Support/DM Board"
LOG="$HOME/Library/Logs/DM Board/server.log"
launch() { (cd / && bash "$RES/launch.sh"); }
opens() { [ -f "$FAKE_LOG.open" ] && wc -l < "$FAKE_LOG.open" || echo 0; }
servers() { pgrep -f "$T/home/.*/node .*index.cjs" | wc -l; }
api() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

echo "first launch"
launch; check "launcher exits 0" "[ $? = 0 ]"
check "one server running" "[ \$(servers) = 1 ]"
check "runtime unpacked into the data folder" "[ -x '$DATA'/.runtime/*-arm64/node ] && [ -f '$DATA'/.runtime/*-arm64/.ok ]"
check "database created in the data folder" "[ -f '$DATA/data.db' ]"
check "uploads folder in the data folder" "[ -d '$DATA/uploads' ]"
check "nothing written into the bundle" "diff -rq '$SRC_APP/Contents/Resources/app' '$RES/app' >/dev/null"
check "Firefox asked to open the dashboard" "grep -qx -- '-b org.mozilla.firefox http://127.0.0.1:8420/' '$FAKE_LOG.open'"
check "health reports the packaged build" "curl -s http://127.0.0.1:8420/api/health | grep -q '\"packaged\":true,\"version\":\"$(cat "$RES/VERSION")\"'"
check "dashboard page served" "curl -s http://127.0.0.1:8420/ | grep -qi '<div id=\"root\"'"
check "bundled sound served" "[ \$(api http://127.0.0.1:8420/packs/folk-horror/\$(ls '$RES/app/dist/public/packs/folk-horror' | head -1)) = 200 ]"
check "listens on loopback only" "ss -ltn | grep ':8420 ' | grep -q '127.0.0.1:8420'"
check "foreign Host header refused" "[ \$(api -H 'Host: evil.example' http://127.0.0.1:8420/api/health) = 403 ]"
check "cross-site POST refused" "[ \$(api -X POST -H 'Origin: http://evil.example' http://127.0.0.1:8420/api/quit) = 403 ] && [ \$(servers) = 1 ]"
curl -s -X POST --data-binary 'RIFFtest' -H 'Content-Type: audio/wav' "http://127.0.0.1:8420/api/assets?kind=audio&name=t&filename=t.wav" >/dev/null
check "search endpoint answers" "[ \$(api 'http://127.0.0.1:8420/api/compendium/suggest?q=gob') = 200 ]"

echo "second launch"
before=$(opens); launch
check "no second server" "[ \$(servers) = 1 ]"
check "dashboard reopened" "[ \$(opens) = $((before + 1)) ]"

echo "browser slow to start"
before=$(opens); t0=$(date +%s)
FAKE_SLOW=25 launch; rc=$?; took=$(( $(date +%s) - t0 ))
check "launcher does not wait for a slow browser (${took}s)" "[ $rc = 0 ] && [ $took -lt 12 ]"
check "the browser was still asked once" "[ \$(opens) = $((before + 1)) ]"
check "the log records it" "tail -3 '$HOME/Library/Logs/DM Board/server.log' | grep -q 'opened http://127.0.0.1:8420/ in org.mozilla.firefox'"

echo "no Firefox installed"
FAKE_MISSING="org.mozilla.firefox" launch
check "falls back to Google Chrome" "tail -1 '$FAKE_LOG.open' | grep -qx -- '-b com.google.Chrome http://127.0.0.1:8420/'"

echo "neither Firefox nor Chrome installed"
FAKE_MISSING="org.mozilla.firefox com.google.Chrome" launch
check "falls back to the default browser" "tail -1 '$FAKE_LOG.open' | grep -qx 'http://127.0.0.1:8420/'"

echo "Chrome preferred in config.env"
echo 'DMBOARD_BROWSER=chrome' > "$DATA/config.env"; launch
check "Chrome asked first" "tail -1 '$FAKE_LOG.open' | grep -qx -- '-b com.google.Chrome http://127.0.0.1:8420/'"
echo 'DMBOARD_BROWSER=default' > "$DATA/config.env"; launch
check "default browser honoured" "tail -1 '$FAKE_LOG.open' | grep -qx 'http://127.0.0.1:8420/'"
rm -f "$DATA/config.env"

echo "update to a newer version"
echo 1.0.1 > "$RES/VERSION"; launch
check "old server replaced" "[ \$(servers) = 1 ] && curl -s http://127.0.0.1:8420/api/health | grep -q '\"version\":\"1.0.1\"'"
check "data kept across the update" "[ -f '$DATA/data.db' ]"

echo "quit from the app"
check "quit accepted" "[ \$(api -X POST http://127.0.0.1:8420/api/quit) = 200 ]"
sleep 1
check "server stopped" "[ \$(servers) = 0 ]"

echo "port taken by another program"
python3 -m http.server 8420 --bind 127.0.0.1 --directory "$T/fake" >/dev/null 2>&1 &
other=$!; sleep 1; launch
check "moves to the next port" "tail -1 '$FAKE_LOG.open' | grep -q 'http://127.0.0.1:8421/' && curl -s http://127.0.0.1:8421/api/health | grep -q dm-board"
curl -s -X POST http://127.0.0.1:8421/api/quit >/dev/null; kill $other; sleep 1

echo "config.env override"
printf 'DMBOARD_PORT=8470\nDMBOARD_BROWSER=com.apple.Safari\n' > "$DATA/config.env"; launch
check "custom port and browser used" "tail -1 '$FAKE_LOG.open' | grep -qx -- '-b com.apple.Safari http://127.0.0.1:8470/'"
curl -s -X POST http://127.0.0.1:8470/api/quit >/dev/null; rm "$DATA/config.env"; sleep 1

echo "this Mac as the server for other devices (config.env)"
printf 'DMBOARD_HOST=0.0.0.0\nDMBOARD_BROWSER=none\n' > "$DATA/config.env"; before=$(opens); launch
check "listens on every address" "ss -ltn | grep -q '0.0.0.0:8420 '"
check "DMBOARD_BROWSER=none opens nothing" "[ \$(opens) = $before ]"
check "HTTPS answers on the same port as HTTP" "curl -ksf https://127.0.0.1:8420/api/health | grep -q dm-board && curl -sf http://127.0.0.1:8420/api/health | grep -q dm-board"
check "the log gives the access code" "grep -q 'access code for other devices: ....-....' '$LOG'"
check "the server knows where its log is" "curl -s http://127.0.0.1:8420/api/health | grep -q '\"logFile\":\"$LOG\"'"
curl -s -X POST http://127.0.0.1:8420/api/quit >/dev/null; sleep 1
printf 'DMBOARD_HOST=0.0.0.0\nDMBOARD_ACCESS=strict\nDMBOARD_BROWSER=none\n' > "$DATA/config.env"; launch
check "strict access: a plain quit request is refused" "[ \$(api -X POST http://127.0.0.1:8420/api/quit) = 403 ] && [ \$(servers) = 1 ]"
check "strict access: the launcher's token stops it" "[ \$(api -X POST -H \"X-DMBoard-Token: \$(cat '$DATA/server.token')\" http://127.0.0.1:8420/api/quit) = 200 ]"
sleep 1

echo "this Mac as a client only (config.env)"
printf 'DMBOARD_SERVER=https://192.0.2.10:8420\n' > "$DATA/config.env"; launch; rc=$?
check "browser pointed at the other machine" "[ $rc = 0 ] && tail -1 '$FAKE_LOG.open' | grep -qx -- '-b org.mozilla.firefox https://192.0.2.10:8420/'"
check "no server started here" "[ \$(servers) = 0 ]"
rm -f "$DATA/config.env"

echo "the app in the Dock (--foreground, --open, --quit)"
up() { for i in $(seq 60); do curl -sf http://127.0.0.1:8420/api/health >/dev/null 2>&1 && return 0; sleep 0.25; done; return 1; }
gone() { for i in $(seq 40); do kill -0 "$1" 2>/dev/null || return 0; sleep 0.25; done; return 1; }
(cd / && exec bash "$RES/launch.sh" --foreground) & fg=$!
up; sleep 1
check "stays for as long as the server runs" "kill -0 $fg 2>/dev/null && [ \$(servers) = 1 ]"
before=$(opens); (cd / && bash "$RES/launch.sh" --open)
check "--open brings the dashboard back and starts nothing" "[ \$(opens) = $((before + 1)) ] && [ \$(servers) = 1 ]"
kill -TERM $fg; gone $fg; sleep 0.5
check "ending it stops the server" "! kill -0 $fg 2>/dev/null && [ \$(servers) = 0 ]"
(cd / && exec bash "$RES/launch.sh" --foreground) & fg=$!
up; sleep 1
(cd / && bash "$RES/launch.sh" --quit); gone $fg
check "--quit stops the server, and the waiting launcher ends" "! kill -0 $fg 2>/dev/null && [ \$(servers) = 0 ]"
before=$(opens); (cd / && bash "$RES/launch.sh" --open)
check "--open with nothing running starts nothing" "[ \$(opens) = $before ] && [ \$(servers) = 0 ]"
launch
(cd / && exec bash "$RES/launch.sh" --foreground) & fg=$!
sleep 3
check "joins a server that is already running" "kill -0 $fg 2>/dev/null && [ \$(servers) = 1 ]"
kill -TERM $fg; gone $fg; sleep 0.5
check "and stops it when ended" "[ \$(servers) = 0 ]"

echo "damaged runtime"
rm -rf "$DATA/.runtime"; echo junk | gzip > "$RT/node.gz"; launch; rc=$?
check "refuses to start and tells the user" "[ $rc = 1 ] && [ \$(servers) = 0 ] && grep -q 'integrity check' '$FAKE_LOG.dialog'"

echo
echo "$pass passed, $failn failed"
[ "$failn" = 0 ] || { echo "--- server.log ---"; tail -20 "$LOG"; exit 1; }
