## Done

The ledger at `craft-runs/<run-id>.md` outlives `integrate`'s `worktree-teardown.sh`:
appends continue after teardown until `close` ends the run. Every call after teardown —
`run-ledger.sh`, `emit-metrics.sh` — runs from `<main-repo-dir>`, since the worktree it
would otherwise run from is gone.

**Memory save (once per run).** `delta` is derived from the ledger's lines carrying this
run's run-id, **as concern-keyed facts** — the store's per-concern schema and its
leak guardrails still bind (`docs/contributing/specs/memory.md`): paths repo-RELATIVE
never absolute, gate commands stored BARE with any env/secret assignment prefix
stripped. The ledger is run-local, but the store it feeds is committed, so the scrub
happens here on the way in. Derive the `delta` here, from the ledger file itself — it
outlives the worktree (`docs/contributing/specs/run-record.md`) — never from a summary.
A `MEMORY-RETRACT(<concern>): <merge-key>` line derives to `{ concern, payload, retract:
true }` rather than to a plain observation; for the `findings` concern the `<merge-key>`
is the payload split on the first run of whitespace, first field `file`, remainder
`pattern` (see the spec's Token vocabulary). Resolve the store path from `memory.ref` (default
`.claude/craft-memory.md`) rooted at the repo ROOT, same as `load` (the engine joins
`ref` under the repo root and refuses a path that escapes it). Call
`save(repoRoot, view, delta, deps)` **once**, atomically — `view` is the run-start
`MemoryView` (so non-re-observed entries decay rather than vanish) and `deps` carries
`writeStore`/`validators`/`caps`/`run`/`ref` — the same validate-on-read map `load` took, so
an observation that breaks the store's schema (e.g. an upper-case finding `severity`) is dropped
rather than written. A failed save is a recorded
warning in the run record — **never a blocker** (R-120); no locking (last-flush-wins).
Writes are buffered all run and flushed once here, so a phase that blocked mid-run leaves
the store unchanged (atomicity; Req 6).

A failed ledger append (anywhere in the walk) is surfaced to the user in-session and the
run continues; it is **not** recorded into the ledger itself (that would be circular) —
same posture as a failed `save` above.

**Metrics ledger (separate, append-only).** Call
`bash "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/emit-metrics.sh" --run <run-id> --session "$CLAUDE_CODE_SESSION_ID"` once
from `<main-repo-dir>`; it groups this session's sub-agent transcripts by phase, appends one
row per agent-spawned phase to `.claude/craft-metrics.md`, and prints what it appended.
When run-state `sessions[]` is empty (a `continue` run, or a run whose sessions have no id), that single call is all there is.
Otherwise make the same call once per id, with `--session <sid>`, and relay each printed
`Compactions:` line.
When this session compacted, it then prints one advisory line,
`Compactions: <n> (main <m>, sub-agent <s>) — estimated summary-call cost <lo>k–<hi>k equiv (estimate; not in totals)`
— stdout only, never a ledger row. A phase that ran twice in
one session (a revision round, or validation and architecture sharing one role) needs its
own call with `--phase <phase-id> --since <iso8601> --session "$CLAUDE_CODE_SESSION_ID"`, where `--since` is the iso `run-ledger.sh` stamped on that
phase's latest `PHASE-START(<phase>):` line in the ledger, or its
row re-counts the first run of that phase; a `--phase` call never prints the `Compactions:`
line. A phase with no transcript records
`transcript=na`. Never hand-assemble a row; never write metrics into the learnings store
`.claude/craft-memory.md`.

`run-ledger.sh close <run-id>` — the last ledger action, once the run record has been read for
the final message: it removes the pointer, the ledger and the impacts store. On an already-closed run it is a
silent exit 0, so a session restarted after its process died re-runs it and loses nothing.

**Driver hand-off.** Once `close` has run, run `driver-state.sh active`; exit 1 skips this
paragraph. Driven (exit 0):
- **PR merged** — elect the next item (below), write the rationale to `next.md` and the
  ready-to-paste prompt to `next.prompt` in a fresh `mktemp -d` dir outside the working tree,
  then call `driver-state.sh finished` with both. No election → `finished <pr-url>` alone.
  Exit 3 (the prompt still held a token that reads as `--policy` — the bare flag, or a variant with invisible characters, Unicode dashes, homoglyphs, another case or glued punctuation) → re-run `finished <pr-url>` alone
  and say in the final message that the election was withheld and why.
- **No merge** (`integrate` resolved to `never`, the merge ask declined, `integrate`
  skipped, or no remote) → `driver-state.sh blocked integrate -` with `not merged <pr-or-branch>` on stdin,
  no election.

```
driver="${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/driver-state.sh"
"$driver" active
"$driver" finished <pr-url> --election <tmp-dir>/next.md --prompt <tmp-dir>/next.prompt
"$driver" finished <pr-url>
"$driver" blocked integrate - <<'REASON'
not merged <pr-or-branch>
REASON
```
Each Bash call starts with the `driver=` line. The status write is the run's last tool call:
nothing follows it but the final message. Exit 4 (a status already exists) or any other
non-zero exit is surfaced to the user, never a blocker.

**Election (driven runs only).** With `backlog: { source: file }`: the first open entry
top-down in the backlog file that is unblocked — no unmet dependency, no paid eval, no
interactive-only step — with the context a cold session needs (decision points, gates, known
traps). The prompt is `/craft:run <entry>`; the script strips any `--policy` flag, because
pre-approval belongs to the driver, per entry. `source: custom` (no list operation) or no
`backlog:` key: no election, the status alone. An undriven run elects nothing.

Final message: the PR URL (or branch name if no remote) + one-line summary + the run
record + the `Compactions:` line verbatim when the run-level `emit-metrics` call printed
one.
