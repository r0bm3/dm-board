#!/usr/bin/env bash
# Exercises launcher.cjs on Linux against a staged program folder (app/ and runtime/).
#
#   STAGE_ONLY=1 script/package-flatpak.sh
#   script/desktop/test-launcher.sh .package-flatpak/stage
#
# firefox, google-chrome and xdg-open are replaced with recording fakes, so the
# launcher logic, the packaged server bundle and the bundled Linux runtime really run.
# It proves nothing about the Flatpak sandbox or about Windows.
set -uo pipefail
STAGE="$(cd "${1:?path to the staged folder}" && pwd)"
T="$(mktemp -d)"
trap 'pkill -f "$T" 2>/dev/null; rm -rf "$T"' EXIT
pass=0; failn=0
ok()  { pass=$((pass + 1)); echo "  ok    $1"; }
bad() { failn=$((failn + 1)); echo "  FAIL  $1"; }
check() { if eval "$2"; then ok "$1"; else bad "$1"; fi; }

# The copy lives under $T so every process it starts can be found and cleaned up.
cp -R "$STAGE" "$T/dm"
mkdir -p "$T/ff" "$T/gc" "$T/xdg" "$T/home"
CALLS="$T/calls"
printf '#!/bin/sh\necho "firefox $*" >> "%s"\n' "$CALLS" > "$T/ff/firefox"
printf '#!/bin/sh\necho "chrome $*" >> "%s"\n' "$CALLS" > "$T/gc/google-chrome"
printf '#!/bin/sh\necho "default $*" >> "%s"\n' "$CALLS" > "$T/xdg/xdg-open"
chmod +x "$T/ff/firefox" "$T/gc/google-chrome" "$T/xdg/xdg-open"

export HOME="$T/home" XDG_DATA_HOME="$T/home/data"
DATA="$XDG_DATA_HOME/dm-board"
LOG="$DATA/logs/server.log"
BASE="/usr/bin:/bin"
launch() { (cd / && PATH="$1:$BASE" "$T/dm/runtime/node" "$T/dm/app/launcher.cjs" "${@:2}"); }
ALL="$T/ff:$T/gc:$T/xdg"
servers() { pgrep -f "$T/dm/app/dist/index.cjs" | wc -l; }
last() { sleep 0.3; tail -1 "$CALLS" 2>/dev/null; }
api() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

echo "first launch"
launch "$ALL"; rc=$?
check "launcher exits cleanly" "[ $rc = 0 ]"
check "one server running" "[ \$(servers) = 1 ]"
check "health reports this version" "curl -s http://127.0.0.1:8420/api/health | grep -q '\"packaged\":true,\"version\":\"$(cat "$T/dm/app/VERSION")\"'"
check "data lives in the data folder" "[ -f '$DATA/data.db' ]"
check "Firefox asked to open the dashboard" "[ \"\$(last)\" = 'firefox http://127.0.0.1:8420/' ]"
check "dashboard page served" "curl -s http://127.0.0.1:8420/ | grep -qi '<div id=\"root\"'"
check "search endpoint answers" "[ \$(api 'http://127.0.0.1:8420/api/compendium/suggest?q=gob') = 200 ]"
check "foreign Host header refused" "[ \$(api -H 'Host: evil.example' http://127.0.0.1:8420/api/health) = 403 ]"

echo "second launch"
launch "$ALL"
check "no second server" "[ \$(servers) = 1 ]"
check "dashboard reopened in Firefox" "[ \$(grep -c '^firefox ' '$CALLS') = 2 ]"

echo "browser choice"
launch "$T/gc:$T/xdg"
check "no Firefox: Google Chrome is used" "[ \"\$(last)\" = 'chrome http://127.0.0.1:8420/' ]"
launch "$T/xdg"
check "neither: the default browser is used" "[ \"\$(last)\" = 'default http://127.0.0.1:8420/' ]"
echo 'DMBOARD_BROWSER=chrome' > "$DATA/config.env"; launch "$ALL"
check "config.env can prefer Chrome" "[ \"\$(last)\" = 'chrome http://127.0.0.1:8420/' ]"
echo 'DMBOARD_BROWSER=default' > "$DATA/config.env"; launch "$ALL"
check "config.env can prefer the default browser" "[ \"\$(last)\" = 'default http://127.0.0.1:8420/' ]"
rm -f "$DATA/config.env"
n=$(wc -l < "$CALLS"); launch "$ALL" --no-browser
check "--no-browser opens nothing" "[ \$(wc -l < '$CALLS') = $n ]"

echo "update to a newer version"
echo 9.9.9 > "$T/dm/app/VERSION"; launch "$ALL"
check "old server replaced" "[ \$(servers) = 1 ] && curl -s http://127.0.0.1:8420/api/health | grep -q '\"version\":\"9.9.9\"'"
check "data kept across the update" "[ -f '$DATA/data.db' ]"

echo "quit"
launch "$ALL" --quit
check "--quit stops the server" "[ \$(servers) = 0 ]"

echo "port taken by another program"
python3 -m http.server 8420 --bind 127.0.0.1 --directory "$T/ff" >/dev/null 2>&1 &
other=$!; sleep 1; launch "$ALL"
check "moves to the next port" "[ \"\$(last)\" = 'firefox http://127.0.0.1:8421/' ] && curl -s http://127.0.0.1:8421/api/health | grep -q dm-board"
launch "$ALL" --quit; kill $other; sleep 0.5

echo "config.env override"
printf 'DMBOARD_PORT=8470\n' > "$DATA/config.env"; launch "$ALL"
check "custom port used" "[ \"\$(last)\" = 'firefox http://127.0.0.1:8470/' ]"
launch "$ALL" --quit; rm "$DATA/config.env"

echo "foreground mode (how the Flatpak runs)"
launch "$ALL" --foreground & fg=$!
for i in $(seq 50); do curl -fs http://127.0.0.1:8420/api/health >/dev/null && break; sleep 0.2; done
check "launcher stays alive with the server" "kill -0 $fg 2>/dev/null && [ \$(servers) = 1 ]"
curl -s -X POST http://127.0.0.1:8420/api/quit >/dev/null
for i in $(seq 25); do kill -0 $fg 2>/dev/null || break; sleep 0.2; done
check "launcher ends when the server quits" "! kill -0 $fg 2>/dev/null && [ \$(servers) = 0 ]"

echo "damaged install"
mv "$T/dm/runtime/better_sqlite3.node" "$T/dm/runtime/x.node"; launch "$ALL" 2>/dev/null; rc=$?
check "refuses to start and records why" "[ $rc = 1 ] && [ \$(servers) = 0 ] && grep -q 'missing' '$DATA/logs/last-error.txt'"

echo
echo "$pass passed, $failn failed"
[ "$failn" = 0 ] || { echo "--- server.log ---"; tail -30 "$LOG"; exit 1; }
