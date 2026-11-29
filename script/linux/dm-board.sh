#!/bin/sh
# Entry point inside the Flatpak.
exec /app/lib/dm-board/runtime/node /app/lib/dm-board/app/launcher.cjs "$@"
