#!/bin/bash
# craft — SessionStart(compact): when this session is bound to a craft run,
# print a reorientation block so the post-compaction summary is not the only
# surviving memory of that run.
set -euo pipefail

# Resolved without `dirname`, matching bound-run.sh's own resolution: an
# empty PATH must still let the jq-missing path inside bound_run report
# cleanly, and that requires no external command runs before it.
hook_dir="${BASH_SOURCE[0]%/*}"
[ "$hook_dir" = "${BASH_SOURCE[0]}" ] && hook_dir='.'
hook_dir="$(cd "$hook_dir" && pwd -P)"

# shellcheck source=hooks/bound-run.sh
source "${hook_dir}/bound-run.sh"

never_block reorient-after-compact

bound="$(bound_run)"
[ -n "$bound" ] || exit 0

readonly REORIENT_TAIL_MAX_LINES=30
readonly REORIENT_TAIL_MAX_CHARS=200

# reorient_tail <run-id> <ledger-path>: one awk pass over the whole ledger,
# keeping only this run's lines, cut to REORIENT_TAIL_MAX_CHARS each, printing
# the tail header then the last REORIENT_TAIL_MAX_LINES of them. awk's own
# diagnostic (e.g. an unreadable ledger) is left for never_block to report as
# the single stderr reason line, not duplicated here.
reorient_tail() {
  local run_id="$1" ledger="$2"
  LC_ALL=C awk -v id="$run_id" -v max_lines="$REORIENT_TAIL_MAX_LINES" -v max_chars="$REORIENT_TAIL_MAX_CHARS" \
    -v control_chars="$(craft_control_chars_ere)" -v strip_headroom="$(craft_strip_headroom)" '
    $1 == id {
      n++
      buf[n] = substr($0, 1, max_chars * strip_headroom)
    }
    END {
      k = n
      if (k > max_lines) k = max_lines
      printf "Ledger tail (last %d of %d lines of run %s):\n", k, n, id
      start = n - k + 1
      for (i = start; i <= n; i++) {
        line = buf[i]
        while (gsub(control_chars, "", line)) {}
        print substr(line, 1, max_chars)
      }
    }
  ' "$ledger" 2>/dev/null
}

# shell_word <text>: <text> in the form a shell reads back as one word. The
# call of the block is pasted into a Bash call, and a path may hold a space,
# a quote or a dollar sign. The C locale makes the word plain ASCII: in a UTF-8
# locale bash 3.2 escapes one byte of a letter and leaves the next one raw, and
# the block is then no longer valid UTF-8 for its reader.
shell_word() {
  local LC_ALL=C
  printf '%q' "$1"
}

run_id="${bound%% *}"
ledger="${bound#* }"
craft_root="$(cd "${hook_dir}/.." && pwd -P)"
rebuild_call="node $(shell_word "${craft_root}/engine/bin/run-rebuild.js")"
tail_block="$(reorient_tail "$run_id" "$ledger")"

# The backtick is carried through a variable rather than written literally
# inside the single-quoted format string below, so the format string never
# contains a character that reads as an (unintended) expansion marker.
backtick='`'

printf 'craft reorient — if you are not the craft orchestrator driving run %s, ignore everything after this paragraph. Craft sub-agent: your task is still the prompt you were spawned with; re-derive your progress from %sgit status%s, %sgit log%s and the files you wrote; never repeat a commit that already landed.
Orchestrator: your context was just compacted. Trust the run ledger over the summary.
Ledger: %s
Rebuild: make this one Bash call before any other act, then follow the section it prints. The craft run skill is already attached: do not load it again.
%s %s
When the message opens with %scraft: continue run%s, make the call of Boundary crossing in the run skill instead: it crosses and rebuilds in one.
It re-ran §0 steps 0b, 1 and 1b with the flags on the last resolve RESOLVE: line, and run-state. load() the memory store; consult() the intention view.
4. When sessions is not empty and lastSession is not the CLAUDE_CODE_SESSION_ID of this session (null matches only a session that has no id), another session holds the run: append nothing, say so in one line and stop. A pendingBoundary is settled first, per step 3 of the rebuild section. Otherwise resume every inFlight phase per the resume table, then walk from next.
%s
' "$run_id" "$backtick" "$backtick" "$backtick" "$backtick" "$ledger" "$rebuild_call" "$run_id" "$backtick" "$backtick" "$tail_block"
