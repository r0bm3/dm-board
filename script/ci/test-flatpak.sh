#!/bin/bash
# Runs on real Linux (GitHub Actions, Ubuntu 24.04): installs the single-file Flatpak
# bundle for the current user, starts it, and checks that it serves the dashboard.
#   script/ci/test-flatpak.sh <DM-Board-x.y.z-Linux-x86_64.flatpak>
set -uo pipefail
BUNDLE="${1:?path to the .flatpak}"
ID=com.dmboard.DMBoard
DATA="$HOME/.var/app/$ID/data/dm-board"
LOG="$DATA/logs/server.log"
pass=0; failn=0
ok()  { pass=$((pass + 1)); echo "  ok    $1"; }
bad() { failn=$((failn + 1)); echo "  FAIL  $1"; }
check() { if eval "$2"; then ok "$1"; else bad "$1"; fi; }
health() { curl -fsS --max-time 2 http://127.0.0.1:8420/api/health 2>/dev/null; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

# In a subshell: os-release defines ID, which is also the app id used below.
echo "machine: $(. /etc/os-release; echo "$PRETTY_NAME"), $(uname -m)"
sha256sum "$BUNDLE"

echo "setup"
sudo apt-get update -qq
sudo apt-get install -y -qq --no-install-recommends flatpak dbus-daemon >/dev/null
flatpak --version
if ! bwrap --unshare-user --dev-bind / / true 2>/dev/null; then
  echo "::notice::bubblewrap was blocked by AppArmor on this runner; relaxing kernel.apparmor_restrict_unprivileged_userns"
  sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
fi
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo

echo "install"
check "bundle installs for the current user (runtime comes from Flathub)" "flatpak install --user -y --noninteractive '$BUNDLE'"
flatpak info --user "$ID" | sed 's/^/    /'
perms="$(flatpak info --user --show-permissions "$ID")"; echo "$perms" | sed 's/^/    /'
check "sandbox permissions are network only" "[ \"\$(echo '$perms' | grep -v '^\$' | tr -d '\n')\" = '[Context]shared=network;' ]"
exports="$HOME/.local/share/flatpak/exports/share"
check "menu entry exported" "grep -q '^Exec=.*flatpak run.*$ID' '$exports/applications/$ID.desktop'"
check "icon exported" "[ -f '$exports/icons/hicolor/256x256/apps/$ID.png' ]"

# A session bus, as on a desktop. A recording "firefox" stands in for the host browser.
FAKE="$(mktemp -d)"; CALLS="$FAKE/calls"
printf '#!/bin/sh\necho "firefox $*" >> "%s"\n' "$CALLS" > "$FAKE/firefox"; chmod +x "$FAKE/firefox"
export PATH="$FAKE:$PATH"
eval "$(dbus-launch --sh-syntax 2>/dev/null)" || true
if [ -z "${DBUS_SESSION_BUS_ADDRESS:-}" ]; then
  dbus-daemon --session --fork --print-address=3 3>"$FAKE/addr" && export DBUS_SESSION_BUS_ADDRESS="$(cat "$FAKE/addr")"
fi
echo "    session bus: ${DBUS_SESSION_BUS_ADDRESS:-none}"

echo "first launch"
flatpak run "$ID" >"$FAKE/run.log" 2>&1 & run=$!
for i in $(seq 90); do [ -n "$(health)" ] && break; kill -0 $run 2>/dev/null || break; sleep 1; done
h="$(health)"; echo "    $h"
check "server answers on 127.0.0.1:8420" "[ -n '$h' ]"
check "it is the packaged build${VERSION:+ $VERSION}" "echo '$h' | grep -q '\"packaged\":true,\"version\":\"${VERSION:-[0-9.]*}\"'"
check "data folder is the app's own (~/.var/app)" "[ -f '$DATA/data.db' ]"
check "dashboard page served" "curl -fsS http://127.0.0.1:8420/ | grep -qi '<div id=\"root\"'"
check "database answers (search)" "[ \"\$(code 'http://127.0.0.1:8420/api/compendium/suggest?q=gob')\" = 200 ]"
check "a bundled sound is served" "[ \"\$(code http://127.0.0.1:8420/packs/folk-horror/bell.mp3)\" = 200 ]"
check "foreign Host header refused" "[ \"\$(code -H 'Host: evil.example' http://127.0.0.1:8420/api/health)\" = 403 ]"
check "sandbox stays up with the server" "kill -0 $run 2>/dev/null && flatpak ps --columns=application | grep -q '$ID'"
grep '\[launcher\]' "$LOG" | sed 's/^/    /'
echo "    (no desktop on this machine, so no browser can open here; the line above shows what the launcher tried)"

echo "second launch"
flatpak run "$ID" --no-browser; rc=$?
check "second launch finds the running server and exits" "[ $rc = 0 ] && [ \"\$(pgrep -f 'app/dist/index.cjs' | wc -l)\" = 1 ]"

echo "quit"
check "--quit returns" "flatpak run '$ID' --quit"
for i in $(seq 20); do kill -0 $run 2>/dev/null || break; sleep 0.5; done
check "server and sandbox ended" "! kill -0 $run 2>/dev/null && [ -z \"\$(health)\" ]"

echo "this machine as the server for other devices"
IP="$(ip -4 -o addr show scope global | awk '{print $4}' | cut -d/ -f1 | head -1)"
echo "    network address: ${IP:-none}"
printf 'DMBOARD_HOST=0.0.0.0\nDMBOARD_BROWSER=none\n' > "$DATA/config.env"
flatpak run "$ID" >>"$FAKE/run.log" 2>&1 & run=$!
for i in $(seq 60); do [ -n "$(health)" ] && break; sleep 1; done
check "starts with DMBOARD_HOST=0.0.0.0 inside the sandbox" "[ -n \"\$(health)\" ]"
check "the log gives the access code" "grep -q 'access code for other devices: ....-....' '$LOG'"
if [ -n "$IP" ]; then
  check "HTTPS answers on the network address" "curl -ksf --max-time 5 https://$IP:8420/api/health | grep -q dm-board"
  check "a request from the network address needs the access code" "[ \"\$(code -k --max-time 5 https://$IP:8420/api/party)\" = 401 ]"
  CODE="$(grep -o 'access code for other devices: ....-....' "$LOG" | tail -1 | awk '{print $NF}')"
  check "the access code signs that address in" "curl -ks -c '$FAKE/jar' -H 'Content-Type: application/json' -d '{\"code\":\"$CODE\"}' https://$IP:8420/api/access/login | grep -q ok && [ \"\$(code -k -b '$FAKE/jar' https://$IP:8420/api/party)\" = 200 ]"
  # An upload lands in ~/.var/app/...: a path with a dot folder, which the server must still be able to send back.
  printf 'RIFF%0200d' 0 > "$FAKE/clip.wav"
  aid="$(curl -ks -b "$FAKE/jar" -H 'Content-Type: audio/wav' -H "Origin: https://$IP:8420" --data-binary "@$FAKE/clip.wav" "https://$IP:8420/api/assets?kind=audio&name=clip" | grep -o '"id":[0-9]*' | cut -d: -f2)"
  check "audio uploaded from the other device plays back" "[ -n '$aid' ] && [ \"\$(code -k -b '$FAKE/jar' -H 'Range: bytes=0-9' https://$IP:8420/api/assets/$aid/file)\" = 206 ]"
fi
check "--quit returns" "flatpak run '$ID' --quit"
for i in $(seq 20); do kill -0 $run 2>/dev/null || break; sleep 0.5; done
rm -f "$DATA/config.env"

echo "full server check inside the sandbox (same machine and separate machines)"
flatpak run --command=/app/lib/dm-board/runtime/node --filesystem="$PWD/script/desktop:ro" "$ID" "$PWD/script/desktop/server-check.mjs" \
  --entry /app/lib/dm-board/app/dist/index.cjs --binding /app/lib/dm-board/runtime/better_sqlite3.node
check "server check passed" "[ $? = 0 ]"

echo "opt-in: let the launcher pick Firefox on the host"
flatpak override --user --talk-name=org.freedesktop.Flatpak "$ID"
flatpak run "$ID" >>"$FAKE/run.log" 2>&1 & run=$!
for i in $(seq 60); do [ -n "$(health)" ] && break; sleep 1; done
sleep 2
grep '\[launcher\] opened' "$LOG" | tail -1 | sed 's/^/    /'
check "host Firefox was asked to open the dashboard" "grep -qx 'firefox http://127.0.0.1:8420/' '$CALLS'"
flatpak run "$ID" --quit
for i in $(seq 20); do kill -0 $run 2>/dev/null || break; sleep 0.5; done

echo "opt-in: port 443 chosen in the settings (sudo stands in for the password prompt)"
out="$(flatpak run --command=/app/lib/dm-board/runtime/node --filesystem="$PWD/script/desktop:ro" "$ID" "$PWD/script/desktop/server-check.mjs" --port-443 \
  --entry /app/lib/dm-board/app/dist/index.cjs --binding /app/lib/dm-board/runtime/better_sqlite3.node 2>&1)"; rc=$?
echo "$out" | sed 's/^/    /'
check "port 443 is set up from inside the sandbox and served there" "[ $rc = 0 ] && echo '$out' | grep -q 'ok    port 443: the server starts on it' && echo '$out' | grep -q 'says so in /etc/sysctl.d'"
flatpak override --user --reset "$ID"

echo "uninstall"
check "uninstalls" "flatpak uninstall --user -y --noninteractive '$ID'"
check "campaign data kept" "[ -f '$DATA/data.db' ]"

echo
echo "$pass passed, $failn failed"
[ "$failn" = 0 ] || { echo "--- run.log ---"; cat "$FAKE/run.log"; echo "--- server.log ---"; tail -40 "$LOG"; exit 1; }
