#!/usr/bin/env bash
# Take the newest shared Brooks pieces from an ai-rules checkout (the daily Action does the same).
# Usage: scripts/sync-bouwblokken.sh /path/to/ai-rules
set -euo pipefail
node "${1:?path to an ai-rules checkout}/bouwblokken/consumer/apply.mjs" "$(cd "$(dirname "$0")/.." && pwd)"
