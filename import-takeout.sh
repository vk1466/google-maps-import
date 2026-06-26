#!/usr/bin/env bash
# Backward-compatible wrapper — use import.sh directly.
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/import.sh" "$@"
