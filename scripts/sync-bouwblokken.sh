#!/usr/bin/env bash
# Take the newest Brooks measures and skills from brooksmotors/ai-rules (bouwblokken/).
# Usage: scripts/sync-bouwblokken.sh /path/to/ai-rules
# One change in the Brooks app reaches CHEF this way (Brooks 2026-12-10, "overal gelijk trekken").
set -euo pipefail
KIT="${1:?path to an ai-rules checkout}/bouwblokken"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
cp "$KIT/plain/brooks-measures.css" "$HERE/brooks/brooks-measures.css"
# Only the skills this repo already carries are refreshed.
for s in "$KIT"/from-app/.claude/skills/*/; do
  n="$(basename "$s")"; [ -d "$HERE/.claude/skills/$n" ] || continue; rm -rf "$HERE/.claude/skills/$n"; cp -R "$s" "$HERE/.claude/skills/$n"
done
echo "synced from ai-rules, app commit $(cat "$KIT/from-app/APP_COMMIT")"
