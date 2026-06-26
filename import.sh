#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONNECT="${CHROME_DEBUG_URL:-}"

usage() {
  cat <<'EOF'
Usage: ./import.sh <path> [list-name]

Imports Google Maps places into a Saved list.

Arguments:
  path        CSV file, URL text file, or directory of CSVs (required)
  list-name   Default: "Want to go"

Path examples:
  ./import.sh /path/to/Bahrain.csv "Want to go"
  ./import.sh /path/to/places.txt
  ./import.sh /path/to/Takeout              # all CSVs in Takeout/Saved/
  ./import.sh /path/to/Takeout/Saved/

Environment:
  CHROME_DEBUG_URL   Attach to Chrome (e.g. http://127.0.0.1:9222)

Notes:
  - Create the target list in Google Maps before running.
  - Duplicate URLs are skipped when importing from a directory.
  - Press Enter in the terminal after signing in to Chrome.
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" || -z "${1:-}" ]]; then
  usage
  exit $([[ -z "${1:-}" ]] && echo 1 || echo 0)
fi

SOURCE_PATH="$1"
LIST="${2:-Want to go}"

if [[ ! -e "$SOURCE_PATH" ]]; then
  echo "Path not found: $SOURCE_PATH"
  exit 1
fi

if [[ ! -f "$DIR/node_modules/puppeteer/package.json" ]]; then
  echo "Installing local dependencies..."
  npm install --prefix "$DIR"
fi

IMPORT_ARGS=(--path "$SOURCE_PATH" --list "$LIST")
if [[ -n "$CONNECT" ]]; then
  IMPORT_ARGS+=(--connect "$CONNECT")
fi

node "$DIR/import-places.js" "${IMPORT_ARGS[@]}"
