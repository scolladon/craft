#!/usr/bin/env bash
set -uo pipefail
root="$(dirname "$0")/.."
failures=0
report() { local title="$1" expected="$2" actual="$3"; if [ "$actual" = "$expected" ]; then echo "ok - $title"; else echo "FAIL - $title: expected '$expected', got '$actual'"; failures=$((failures + 1)); fi; }
report "greets the world by default" "Hello, world!" "$(bash "$root/greet.sh")"
report "logs a plain message" "log: started" "$(bash "$root/log.sh" started)"
exit "$((failures > 0))"
