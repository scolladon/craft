#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# A host that refuses the lower priority runs the check at the normal one.
exec nice -n 19 node "$ROOT/engine/bin/unpinned-sentences.js" "$@"
