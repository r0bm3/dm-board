#!/bin/bash
# DM Board launcher (macOS). Started by the native stub in Contents/MacOS.
#
# Starts the bundled server in the background if it is not already running, then
# opens the dashboard in the browser. Written for the bash 3.2 that ships with macOS.
#
#   launch.sh                start the server if needed, open the dashboard, exit
#   launch.sh --foreground   the same, then stay until the server stops; ending this
#                            script (TERM, INT, HUP) stops the server. The app in the
#                            Dock runs this, so quitting the app stops everything.
#   launch.sh --open         open the dashboard of a running DM Board; start nothing
#   launch.sh --quit         stop every DM Board server of this user

MODE="${1:-}"
PATH="${DMBOARD_TEST_PATH:-/usr/bin:/bin:/usr/sbin:/sbin}"   # the override exists for the Linux test harness
export PATH

RES="$(cd "$(dirname "$0")" && pwd)"
VERSION="$(cat "$RES/VERSION" 2>/dev/null || echo unknown)"

DATA="$HOME/Library/Application Support/DM Board"
LOGDIR="$HOME/Library/Logs/DM Board"
LOG="$LOGDIR/server.log"
mkdir -p "$DATA" "$LOGDIR"

# Optional overrides, one KEY=value per line:
#   DMBOARD_PORT=8420            first port to try
#   DMBOARD_HOST=127.0.0.1       set to 0.0.0.0 to reach the board from other devices
#   DMBOARD_BROWSER=auto         auto | firefox | chrome | default | none | a bundle id
#   DMBOARD_SERVER=              address of a DM Board on another machine: this Mac is then
#                                a client only and starts no server (https://192.168.1.20:8420)
#   DMBOARD_ACCESS, DMBOARD_TLS, DMBOARD_TLS_CERT, DMBOARD_TLS_KEY and DMBOARD_ACME_* are
#   passed to the server
DMBOARD_PORT=8420
DMBOARD_HOST=127.0.0.1
DMBOARD_BROWSER=auto
DMBOARD_SERVER=
[ -f "$DATA/config.env" ] && . "$DATA/config.env"
export DMBOARD_ACCESS DMBOARD_TLS DMBOARD_TLS_CERT DMBOARD_TLS_KEY
export DMBOARD_ACME_DOMAIN DMBOARD_ACME_EMAIL DMBOARD_ACME_AGREE_TOS DMBOARD_ACME_CHALLENGE DMBOARD_ACME_DNS_TOKEN DMBOARD_ACME_DIRECTORY DMBOARD_ACME_SET_ADDRESS DMBOARD_ACME_HTTP_PORT

say() { echo "$(date '+%Y-%m-%d %H:%M:%S') [launcher] $*" >>"$LOG"; }

fail() {
  say "ERROR: $1"
  osascript -e 'on run argv' \
    -e 'display dialog (item 1 of argv) with title "DM Board" buttons {"OK"} default button 1 with icon stop' \
    -e 'end run' "$1

Log: $LOG" >/dev/null 2>&1
  exit 1
}

# `open` does not return until the browser has taken the address, and a browser that is
# starting cold can keep it waiting for minutes. While this script waits, macOS counts
# DM Board as running and ignores further clicks on it. So: a browser that is not
# installed fails at once and the next one is tried; one that is merely slow is left
# to finish on its own after four seconds.
try_open() {
  local pid i
  open "$@" >/dev/null 2>&1 &
  pid=$!
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16; do
    if ! kill -0 "$pid" 2>/dev/null; then wait "$pid"; return $?; fi
    sleep 0.25
  done
  disown "$pid" 2>/dev/null
  return 0
}

# Firefox is the browser DM Board is built for; Google Chrome is the supported
# alternative. Whichever is installed is used, in that order, before the default browser.
open_dashboard() {
  local url b
  case "$1" in http://* | https://*) url="$1" ;; *) url="http://127.0.0.1:$1/" ;; esac
  case "$DMBOARD_BROWSER" in
    none) say "dashboard is at $url"; return 0 ;;
    default) set -- ;;
    chrome | com.google.Chrome) set -- com.google.Chrome org.mozilla.firefox ;;
    auto | firefox | org.mozilla.firefox | "") set -- org.mozilla.firefox com.google.Chrome ;;
    *) set -- "$DMBOARD_BROWSER" org.mozilla.firefox com.google.Chrome ;;
  esac
  for b in "$@"; do
    if try_open -b "$b" "$url"; then say "opened $url in $b"; return 0; fi
  done
  if try_open "$url"; then say "opened $url in the default browser"; else say "could not open a browser; the dashboard is at $url"; fi
}

# Prints the health reply when a DM Board server answers on the port.
probe() {
  curl -fsS --max-time 2 "http://127.0.0.1:$1/api/health" 2>/dev/null | grep '"app":"dm-board"'
}

port_busy() { nc -z 127.0.0.1 "$1" >/dev/null 2>&1; }

# Asks the server on the port to stop and waits for the port to be free.
# The token file is rewritten by the server on every start; it proves this request is local.
stop_server() {
  local n=0
  curl -fsS --max-time 2 -X POST -H "X-DMBoard-Token: $(cat "$DATA/server.token" 2>/dev/null)" "http://127.0.0.1:$1/api/quit" >/dev/null 2>&1
  while [ "$n" -lt 25 ] && port_busy "$1"; do sleep 0.2; n=$((n + 1)); done
}

# Foreground mode: stay for as long as the server does, and stop it when told to end.
SERVER_PID=""
finish() {
  trap - TERM INT HUP
  say "stopping DM Board on port $1"
  stop_server "$1"
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null
  exit 0
}
attend() {
  [ "$MODE" = "--foreground" ] || exit 0
  trap "finish $1" TERM INT HUP
  # `wait` returns as soon as a signal arrives; a plain `sleep` would hold the trap back.
  while port_busy "$1"; do sleep 1 & wait $!; done
  say "the server on port $1 has stopped"
  exit 0
}

if [ "$MODE" = "--quit" ]; then
  p=$DMBOARD_PORT
  last=$((DMBOARD_PORT + 9))
  while [ "$p" -le "$last" ]; do
    if [ -n "$(probe "$p")" ]; then say "stopping DM Board on port $p"; stop_server "$p"; fi
    p=$((p + 1))
  done
  exit 0
fi

# Client only: the server is on another machine, so just show it.
if [ -n "$DMBOARD_SERVER" ]; then
  case "$DMBOARD_SERVER" in
    http://?* | https://?*) ;;
    *) fail "DMBOARD_SERVER in \"$DATA/config.env\" must look like https://192.168.1.20:8420" ;;
  esac
  say "client only: using the DM Board at $DMBOARD_SERVER"
  open_dashboard "${DMBOARD_SERVER%/}/"
  exit 0
fi

if [ "$MODE" = "--open" ]; then
  p=$DMBOARD_PORT
  last=$((DMBOARD_PORT + 9))
  while [ "$p" -le "$last" ]; do
    if [ -n "$(probe "$p")" ]; then open_dashboard "$p"; exit 0; fi
    p=$((p + 1))
  done
  exit 0
fi

# Keep the log from growing without bound.
if [ -f "$LOG" ] && [ "$(wc -c <"$LOG" | tr -d ' ')" -gt 5242880 ]; then
  mv -f "$LOG" "$LOG.1"
fi

# 1. Already running? Just show it. Otherwise take the first free port.
#    A server left over from an older version of the app is stopped and replaced.
PORT=""
p=$DMBOARD_PORT
last=$((DMBOARD_PORT + 9))
while [ "$p" -le "$last" ]; do
  health="$(probe "$p")"
  if [ -n "$health" ]; then
    case "$health" in
      *"\"version\":\"$VERSION\""*) open_dashboard "$p"; attend "$p" ;;
    esac
    say "replacing an older DM Board server on port $p"
    stop_server "$p"
  fi
  if [ -z "$PORT" ] && ! port_busy "$p"; then PORT=$p; fi
  p=$((p + 1))
done
[ -n "$PORT" ] || fail "Ports $DMBOARD_PORT to $last are all in use by other programs. Set DMBOARD_PORT in \"$DATA/config.env\" and try again."

# 2. Pick the runtime for this Mac. hw.optional.arm64 stays 1 even under Rosetta.
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ]; then ARCH=arm64; else ARCH=x64; fi
PACKED="$RES/runtime/$ARCH"
[ -f "$PACKED/node.gz" ] || fail "The bundled runtime for $ARCH is missing. Reinstall DM Board from the disk image."

# 3. Unpack Node.js and the SQLite module on first launch (and after an update).
#    They ship compressed so the files that actually run are exact copies of the
#    official builds, signature included, and carry no download quarantine flag.
RT="$DATA/.runtime/$(cat "$RES/runtime/ID")-$ARCH"
if [ ! -f "$RT/.ok" ] || [ ! -x "$RT/node" ]; then
  say "unpacking runtime into $RT"
  rm -rf "$DATA/.runtime"
  mkdir -p "$RT" || fail "Could not create \"$RT\"."
  gunzip -c "$PACKED/node.gz" >"$RT/node" && gunzip -c "$PACKED/better_sqlite3.node.gz" >"$RT/better_sqlite3.node" \
    || fail "Could not unpack the runtime. Check free disk space (about 120 MB is needed)."
  ( cd "$RT" && shasum -a 256 -c "$PACKED/SHA256SUMS" >/dev/null 2>&1 ) || fail "The unpacked runtime failed its integrity check. Reinstall DM Board from the disk image."
  chmod 755 "$RT/node"
  : >"$RT/.ok"
fi
NODE="$RT/node"

# 4. Start the server detached, with the data folder as its working directory
#    (data.db and uploads/ live there, so updating the app never touches them).
say "starting DM Board $VERSION ($ARCH) on $DMBOARD_HOST:$PORT"
cd "$DATA" || fail "Could not open \"$DATA\"."
DMBOARD_PACKAGED=1 DMBOARD_VERSION="$VERSION" DMBOARD_LOG="$LOG" NODE_ENV=production \
HOST="$DMBOARD_HOST" PORT="$PORT" BETTER_SQLITE3_BINDING="$RT/better_sqlite3.node" \
  nohup "$NODE" "$RES/app/dist/index.cjs" >>"$LOG" 2>&1 </dev/null &
PID=$!
disown "$PID" 2>/dev/null
SERVER_PID=$PID
[ "$MODE" = "--foreground" ] && trap "finish $PORT" TERM INT HUP

# 5. Wait until it answers, then open the dashboard.
i=0
while [ "$i" -lt 100 ]; do
  if [ -n "$(probe "$PORT")" ]; then open_dashboard "$PORT"; attend "$PORT"; fi
  kill -0 "$PID" 2>/dev/null || fail "DM Board stopped while starting up."
  sleep 0.2
  i=$((i + 1))
done
fail "DM Board did not answer within 20 seconds."
