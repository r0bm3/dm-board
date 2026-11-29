#!/usr/bin/env bash
# Copies what the packaged server needs into <dest>: the built app, the few modules
# that are not compiled into the server bundle, the launcher and a VERSION file.
#   script/desktop/stage-app.sh <dest> <version>
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="${1:?destination folder}"
VERSION="${2:?version}"

mkdir -p "$DEST/node_modules"
cp -R "$ROOT/dist" "$DEST/dist"
for m in dotenv bindings file-uri-to-path; do cp -R "$ROOT/node_modules/$m" "$DEST/node_modules/$m"; done
mkdir -p "$DEST/node_modules/better-sqlite3"
cp -R "$ROOT/node_modules/better-sqlite3/"{package.json,lib,LICENSE} "$DEST/node_modules/better-sqlite3/"
cp "$ROOT/script/desktop/launcher.cjs" "$DEST/launcher.cjs"
printf '%s\n' "$VERSION" > "$DEST/VERSION"

# Fail the build if the server bundle would look for a module that is not packaged.
missing="$(cd "$DEST" && node -e '
  const fs = require("fs"), builtin = new Set(require("module").builtinModules);
  const src = fs.readFileSync("dist/index.cjs", "utf8"), out = new Set();
  for (const m of src.matchAll(/require\("([^"./][^"]*)"\)/g)) {
    const name = m[1].startsWith("@") ? m[1].split("/").slice(0, 2).join("/") : m[1].split("/")[0];
    if (!m[1].startsWith("node:") && !builtin.has(name) && !fs.existsSync("node_modules/" + name) && name !== "supports-color") out.add(name);
  }
  console.log([...out].join(" "));')"
[ -z "$missing" ] || { echo "server bundle needs modules that are not packaged: $missing" >&2; exit 1; }
