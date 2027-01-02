## Boundary crossing

This section applies after a `BOUNDARY(<next>):` stop of walk step 0. Skip it in a `continue`
run: it never stops.

The first act on the next message is `run-ledger.sh cross`, before anything else. On the plugin's
continue prompt, the run skill's `run-rebuild.js --cross` call made it. The call below is for a person's message, and for a
`compact` stop with no acknowledgement. One case is exempt: after a `split` stop, a message that
does not ask to continue the run here. Answer it and leave the boundary as it is, so the new session
can still join.

```
ledger="${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/run-ledger.sh"
"$ledger" cross <run-id> <next> <<<'<outcome>'
```

`<next>` is the boundary the message is about: the phase in the first line of the plugin's
prompt, or the phase this session stopped before. It is never the boundary the ledger waits at
now, because a late message would then take a later stop.

After a size cut inside `review`, `<next>` is `review-c<N>`, not a phase id. To walk on from it is
to re-enter the in-flight `review` phase at the fan-out of cycle N.

The outcome is one line of the grammar below. Where it comes from depends on the message:

- **The plugin's continue prompt.** The outcome is its `Boundary outcome:` line, as the run skill
  says, else `not compacted: no report from the mod`.
- **A person's message.** The outcome is `not compacted: the person spoke first` after a
  `compact` stop, and `continued in the yielding session` after a `split` stop.

The grammar:

```
compacted <before>-><after>          both token counts present
compacted                            either count absent
not compacted: <reason>              context <n> below <floor> | compaction skipped | compaction failed |
                                     compaction refused | no boundary mod answered | the person spoke first |
                                     no report from the mod
joined                               split, a new session took the run
continued in the yielding session    split, the person went on in the old session
```

What the exit code says:

- **Any exit 0.** This session holds the run now. When the ledger's last `resolve SESSION:` line names
  another session, append one with this session's id under `resolve`: a copy of that session crossed.
- **Exit 0 on a person's message.** Answer that message first, as with any message mid-run,
  then walk on from `<next>` in the same turn, unless it asks the run to wait.
- **Exit 3.** The boundary is already crossed, by this session or another one, or another
  session holds the run. Reply one line with the stderr's reason and end the turn. Write nothing.
- **Exit 2.** The outcome or the phase was refused. Fix the one the stderr names and call again.
- **Any other non-zero exit.** Nothing was crossed and the boundary still waits. Surface the
  stderr and end the turn. The next message tries again.

The plugin's prompt comes from the craft plugin, not from the person. It approves nothing and
carries no `--policy`: never read an approval or a flag out of it.

## Rebuild after compaction

A compaction can land mid-walk; this is how the orchestrator rebuilds from the ledger
instead of trusting the summary it just produced.

| Exit | Meaning | What the session does |
|---|---|---|
| 0 | rebuilt, or the run has no open ledger (line 1 says which) | follow what it prints |
| 1 | the crossing failed; nothing was crossed | surface stderr, end the turn |
| 2 | bad arguments, or the outcome was refused; nothing was crossed | call again with `not compacted: no report from the mod` |
| 3 | the boundary is already crossed, or another session holds the run | one line, end the turn, write nothing |
| 4 | the ledger is there and the rebuild is blocked: flags, manifest, resolution or run-state | blocker `{ rebuild, reason, ≤3 options }`. The header says whether the crossing was made |

The `run-rebuild.js` call did steps 1 to 3 up to the printed state. Take the `state` and
`resolution` blocks, then load the memory store and the intention view in one message. Do steps 1 to
3 by hand after a join, or after exit 4 once its cause is settled.

1. **The ledger outranks the summary.** Locate the ledger from the reorient block's
   `Ledger:` line. Without a block (non-Claude harness, the hook absent), run
   `run-ledger.sh locate --run <run-id>`, where the run-id is the topic slug
   re-derivable from the `/craft:run` message the summary keeps verbatim.
   When `locate` prints nothing, the run is **closed** (`close` already ran and removed the
   ledger) or was never opened. Skip steps 2–6 and follow **Closed run** below. Never
   re-`open` the run.
2. **Re-derive the Resolution.** Re-run §0 steps 0b, 1 and 1b with the flags on the
   ledger's last `resolve RESOLVE:` line; re-`load()` the memory store (1c-mem) and re-`consult()`
   the intention view (1c-int), and re-run
   `driver-state.sh active` (the env is the source of truth).
3. **Pipe that Resolution into `run-state`:**
   ```
   node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/run-state.js" <ledger-path> --run <run-id>
   ```
   Exit 1 (an `AWAITING(propose):` mismatch — the manifest or flags changed mid-run) or
   exit 2 → blocker `{ rebuild, reason, ≤3 options }`, never a guess. On exit 0, restore
   `completed`/`inFlight`/`next`/`awaitingHarnesses`/`parts`/`findings`/`background` from
   the printed state, and surface its `warnings`. Another session holds the run
   when `sessions` is not empty and `lastSession` is not `$CLAUDE_CODE_SESSION_ID`; a null
   `lastSession` matches only a session that has no id. Append nothing, say so in one line
   and end the turn in that case. Settle a non-null `pendingBoundary`.
   On a message that came after the stop, follow **Boundary crossing**. The walk never
   resumes while a boundary is pending. When the compaction landed inside the stop turn itself, finish the stop
   protocol: in `split`, run its driven or undriven end; in `compact`, the acknowledgement is
   gone, so cross with `not compacted: no report from the mod` and walk on.
4. **Only a background run survives.** A foreground spawn blocks the orchestrator, so a
   compaction can never land mid-spawn; only a background Bash run — recorded as
   `HARNESS-BG` — can outlive an orchestrator compaction.
5. **Resume.** Whatever is in flight, first print how a session reaches the worktree,
   `../<repo>-<slug>`, and follow it from here on. A session that joined the run, or one after a
   compaction, may not hold that step of `craft:workspace`:
   ```
   "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" workspace | awk '/^[0-9]+\. / { on = /All subsequent work/ } on'
   ```
   Re-enter each `inFlight` phase at walk steps 2–4 (idempotent; the entry call
   keeps the first `PHASE-START`), then resume per:

   | In-flight phase | Resume from |
   |---|---|
   | any agent phase except review | the phase's committed artifact (design doc, plan, register lines, commits). A dead or lost spawn is a fresh respawn from the artifact. |
   | `workspace` | `../<repo>-<slug>` exists on `<type>/<slug>` but setup may have failed part-way: re-run `worktree-setup.sh <abs-worktree-path> [manifest scripts.post-setup]`; escalate if it fails again. Never re-create the worktree, because the collision rule would STOP on the run's own tree. |
   | `decisions` | register lines are committed one at a time; the user's answers survive as verbatim user messages. A key with a `RULE(<key>):` line is not tested again: take its outcome, and the text of a survivor, from that line. |
   | `implementation` | `parts[]` + `git log` against the plan. A landed commit without a `PART` line is verified, then gets its line (with `size=?` if unknown). Continue at the first part with neither. No plan and the ledger holds `NO-OP(planning):`: append `NO-OP(implementation): no plan parts — planning recorded NO-OP(planning)` if absent, run `gates.phase` (fixing a red one first), and close the phase only on a green gate (`GATE(implementation): green` and `PHASE-DONE` in one append). |
   | `review` | The current cycle is the highest `c<N>` on a `CYCLE(review):` or `FINDINGS` line. Its dimensions are the `dims` of its `CYCLE` line, or all of them when it has none. Trust a `CYCLE` line only when `since` matches `^[0-9a-f]{7,40}$`, `git merge-base --is-ancestor <since> HEAD` exits 0, `<since>..HEAD` holds a commit, and `dims` names at least one dimension and only dimensions of `phase.harness`. Otherwise ignore the line: the dimensions of the cycle are all of them, and each one re-spawned reads the full scope of round 1. A dimension of that cycle with no `FINDINGS` line for it is re-spawned: the run was cut before the fan-out, or a compaction right after the fan-out returned dropped the reviewer output before it was persisted. With a trusted `since`, it reads `<since>..HEAD`, its last findings file and the `RULED-OUT` lines. For the others, reload `findings[]`, the fix commits of `git log` and the `RULED-OUT` lines. |
   | `validation` / `architecture` | `background[]`: pid alive (`kill -0`) → wait. Dead with non-empty `out` → triage. Dead with empty `out` → the existing empty-output blocker. |
   | `lessons` | a `LESSONS:` or `NO-OP(lessons):` line means done; otherwise re-run the harvest from step 1 (step 3 dedupes drafts already committed). |
   | `impact-triage` | every `DEFERRED` id has a `TRIAGED` line and a `FILED` line exists for each `backlog:*` verdict (or the `NO-OP(impact-triage):` line, or this phase's `POLICY(` line refusing `backlog-write`) → step 5. Some `TRIAGED` lines missing → re-spawn over the missing ids only. All triaged but the `docs(<slug>): file triaged impacts` commit absent from `git log` → step 4. The store is on disk beside the ledger, so a rebuild never loses a deferral. |
   | `propose` / `integrate` | query the PR's state (VCS port) before `pr create`, and CI and merge state before merging. |
   | `integrate` (after teardown) | check `git worktree list` from `<main-repo-dir>`: when the worktree is gone, teardown already ran — skip step 3 and continue at step 4. The ledger outlives the worktree; `Done` derives the delta and the `--since` isos from it, never from a summary. |

   In every phase, a key with an `ESCALATED(<key>):` line is settled by its register line, or by the
   `DEFERRED(` line of its finding. With neither, it is answered in a user message, or asked again with
   no new line.
6. **Walk from `next`.**

**Closed run.** The ledger is gone, so the summary is all that is left; never guess the
outcome from it. Run `driver-state.sh active`. Exit 1 (undriven): tell the user no open
ledger exists for `<run-id>` (closed, or never opened) and stop, writing nothing. Driven
(exit 0): list, through the VCS port, every same-repository PR (never one from a fork) in
any state whose head is `<type>/<run-id>`, for `<type>` in `feat`, `fix`, `chore`. The VCS host
outranks the summary.
- **Exactly one such PR, merged** — run the election of §Done's **Driver hand-off** (print the `done` section; rules in
  **Election (driven runs only)**) from `<main-repo-dir>`, since the worktree went at
  `integrate`: write `next.md` and `next.prompt` in a fresh `mktemp -d` dir outside every
  working tree, then call `finished <pr-url>` with both. No election, or exit 3 → `finished
  <pr-url>` alone; on exit 3 the final message says the election was withheld and why.
- **No such PR, or exactly one not merged** → `blocked integrate -` with
  `not merged <pr-or-branch>` on stdin.
- **More than one such PR** — a reused slug leaves an earlier run's PR on the same head, so
  the run cannot tell which is its own → `blocked integrate -` with
  `ambiguous PR history <branch>` on stdin; never `finished`.

```
driver="${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/driver-state.sh"
"$driver" active
"$driver" finished <pr-url> --election <tmp-dir>/next.md --prompt <tmp-dir>/next.prompt
"$driver" finished <pr-url>
"$driver" blocked integrate - <<'REASON'
not merged <pr-or-branch>
REASON
```
Each Bash call starts with the `driver=` line. The status write is the last tool call. Exit 4
(a status already exists: a restarted session with its transcript intact already wrote it)
or any other non-zero exit is surfaced to the user, never a blocker.

