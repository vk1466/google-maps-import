#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${CHROME_DEBUG_PORT:-9222}"
PROFILE="$DIR/.chrome-debug-profile"

mkdir -p "$PROFILE"

echo "Starting Chrome with remote debugging on port $PORT..."
echo "Sign in to Google in this window, then run ./import.sh in another terminal."
echo

exec /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port="$PORT" \
  --user-data-dir="$PROFILE" \
  --no-first-run \
  --no-default-browser-check
