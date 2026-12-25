## 0 — Resolve

0-driver. **Driver probe.** Run
   `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/driver-state.sh" active` via Bash. Exit 0 =
   this run is **driven**: an outside driver set `CRAFT_DRIVER_STATE` to a state dir and waits
   for the run's status file there (`docs/contributing/specs/driver.md`). Exit 1 = not driven;
   nothing below changes. Exit 2 = the variable is set but unusable: surface its stderr and
   continue undriven — a broken env never stops a run. Nothing is held in session state: every
   later use re-runs `driver-state.sh active`, so a compaction or a resume loses nothing.

0a. **Parse craft flags from the input** first: strip any `--profile <name>`,
   `--skip <id,…>`, repeatable `--harness <phase>.<knob>=<value>`, and repeatable
   `--policy <action>=<verdict>` tokens (they may appear anywhere — lead or trail;
   comma-split the skip ids; `--harness` and `--policy` may each be repeated for multiple
   knobs/actions). Also strip `--config <name>` when present (at most one occurrence);
   hold the name for manifest-path resolution below. Also strip
   `--boundaries <continue|compact|split>` (at most one occurrence); hold the mode for step 1b.
   Also strip `--join <run-id>`: it routes to the **Join** block below. Any other flag or
   brief text beside `--join` is dropped, with one line naming what was dropped; `--policy` is
   the exception, kept for the join.
   **`--config` is distinct from `--profile`**: `--config` selects *which manifest file
   is read*; `--profile` sets the *execution map inside* that manifest. The two compose —
   both may be present in the same invocation. Hold `--profile`/`--skip`/`--harness`/`--policy`
   for step 1b. The
   **non-flag remainder is the input brief** consumed at step 2 — a flags-only
   input (e.g. `--profile lean`) leaves an empty brief, and step 2 STOPs as
   ambiguous exactly as a zero-argument invocation does. These are per-invocation
   overrides: they win over the manifest's `pipeline.profile`/`pipeline.skip`/`phases.<id>.harness`/`policy:`
   (the bin merges them at highest precedence).

**One call.** Run 0-driver, 0b, 1 and 1b in one Bash call, and print the exit code of each. Stop
at the first that must pass and does not: exit 1 of the driver probe is not a failure.

**Join.** `/craft:run --join <run-id>` takes over a run that stopped at a `split` boundary,
from a new session started in the same directory. These steps replace the rest of §0: the run
already has its input, its slug and its ledger, and step 2 re-runs what a new session needs.

1. Run `run-ledger.sh locate --run <run-id>`. When it prints nothing, STOP with
   `no open run <run-id>`; driven, write `BLOCKED resolve` through `driver-state.sh blocked`
   as any §0 STOP does.
2. Read the ledger. `<next>` is the phase on the ledger's last line, `BOUNDARY(<next>): split`,
   or `BOUNDARY(<next>): compact` when the session that stopped there is gone. Any other last
   line is the STOP of step 4. Take the last `resolve RESOLVE:` line: re-run 0b, 1 and 1b with its
   flags minus `--policy`, then add the joining `--policy` flags when the join had any. Load the
   memory store and the intention view as at 1c-mem and 1c-int.
3. Run the join call, instead of `open`. It is one Bash call. `$ledger` is expanded as in
   **Run ledger**, and the closing `EOF` starts at column 0:

```
ledger="${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/run-ledger.sh"
"$ledger" cross <run-id> <next> <<<'joined' && "$ledger" append <run-id> resolve <<'EOF' && printf 'SESSION: %s\n' "$CLAUDE_CODE_SESSION_ID" | "$ledger" append <run-id> resolve
RESOLVE: <first RESOLVE flags minus --policy, plus the joining --policy, or none>
EOF
```

   The heredoc stays quoted: no flag text is expanded, only the session id. `cross` prints
   `<run-key> <ledger>` as `open` does; never silence it. The `SESSION:` line makes this
   session the one the mod compacts at the next boundary.
4. Exit 3 from `cross` is a STOP, and nothing is appended. The blocker is
   `{ resolve, reason: "run <run-id> is not waiting at a split boundary" | "boundary before <next> already taken by another session", options: stop here }`.
   Never `close`. Any other non-zero exit is a STOP too, with the stderr as the reason, unless
   `cross` printed its line: then this session took the run and only a later append failed.
   Surface that failure and append the missing lines before you go on. Without its `SESSION:`
   line, the run still names the old session as its holder. When that append fails too, STOP.
5. Print the `rebuild` section, then rebuild with steps 3 to 6 of **Rebuild after
   compaction**: run-state, then walk from `next`.

1c. Seed the run record (step 4) with every entry in `Resolution.record[]` as
    its initial lines. Subsequent phase outcomes, skip reasons, no-op
    justifications, probe results, and forced actions are appended.

1d. `Resolution.gateDecisions` is an ARRAY of `{ phaseId, gate, codeProducing }`
    (the `propose` entry also carries `awaitingHarnesses[]`). Find the entry whose
    `phaseId === "propose"` and store its `awaitingHarnesses[]` in-session as the
    executing-harness ids that must land before `propose` starts `pr create`
    (a missing entry or absent field = the empty set); also emit
    `AWAITING(propose): <ids comma-joined, or none>` (appended at step 4).

1e. Surface `Resolution.waivers[]` in the run record. The engine pre-formats a
    `WAIVER: …` line into `record[]` **only for executing-harness skips**
    (`proposeGateReleased: true` — e.g. `validation`/`architecture`); those arrive
    via step 1c. For every OTHER waiver (a skipped `review`/`refactoring`,
    `proposeGateReleased: false` — the engine writes no record line), append your own
    loud waiver notice to the run record so **every** skip is visible (R-005).
    Use `waivers[]` for the gate-release decision (each `proposeGateReleased: true`
    releases that phase's `propose`-gate).

2. Classify the input (the non-flag remainder from step 0a): **backlog id** (matches the
   repo's backlog convention — only if the manifest declares `backlog:`; look the entry
   up there) | **file path** (read it) | **free-text brief** (use verbatim). Empty or
   ambiguous → STOP and ask. For the per-source `resolve` mechanism see
   `docs/contributing/specs/backlog.md`: for `source: file`, classify by the repo's backlog
   convention (prose-judgment) and resolve by reading the entry; for `source: custom`,
   the script owns the id-form and resolve runs `ref` with argv `["resolve", id]` —
   `id` is untrusted, passed as a discrete argument (never spliced into a shell string)
   and validated against the source's id-form before invoking (see the spec's safe-invocation
   note). Id-not-found, an id failing the id-form, or an unreachable `custom` source is a
   **runtime blocker** (never a guessed brief).
3. Derive a kebab-case topic slug (≤6 words). Print:
   `Resolved → topic: <slug>, brief: <one line>` for user confirmation.
4. Open the **run record**, the ledger that **Run ledger** describes.

   Open the ledger by running `run-ledger.sh open <run-id>` — spelled below as
   `"$ledger" open` — and append the seeded §0 lines in the **same** Bash call:

   ```
   ledger="${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/run-ledger.sh"
   "$ledger" open <run-id> && "$ledger" append <run-id> resolve <<'EOF'
   RESOLVE: <craft flags verbatim, or none>
   EFFECTIVE: <Resolution.effective[].id comma-joined>
   <Resolution.record[] lines>
   <config/load notes from steps 0b and 1c-mem/1c-int>
   <waivers from step 1e>
   AWAITING(propose): <ids comma-joined, or none>
   EOF
   ```

   When `Resolution.boundaries.mode` is not `continue`, the same Bash call also appends the
   session id, by adding this to the end of the heredoc opener line (after `<<'EOF'`):

   ```
    && printf 'SESSION: %s\n' "$CLAUDE_CODE_SESSION_ID" | "$ledger" append <run-id> resolve
   ```

   The `BOUNDARIES:` line already arrives through `<Resolution.record[] lines>`. In `continue`
   mode nothing changes: no extra line and no extra call.

   Never silence `open`'s stdout: the run-key it prints into this session's transcript
   is what binds the compaction hooks to this run. `open` also creates the run's
   discovered-impacts store `<run-id>.impacts.md` beside the ledger, written only through
   `run-ledger.sh defer` and `run-ledger.sh verdict` (see the invariant **Impacts: fold or
   defer at discovery**).

   **A refused `open` is a STOP.** `open` exits 3 when the run-id is already open: another
   run of this topic is live, or crashed without `close`. This is not a failed append:
   continuing would append this run's lines to that run's ledger under the same run-id,
   and the `&&` above already keeps the seeded lines out of it. STOP with the blocker
   `{ resolve, reason: "run-id <slug> already open since <iso>", options }`:

   1. **Stop here.** The run is live: continue it in its own session.
   2. **Discard it.** The run is dead: run `run-ledger.sh close <run-id>`, then re-run
      this step's call unchanged. A leftover `../<repo>-<slug>` worktree or `*/<slug>`
      branch still hits `craft:workspace`'s collision STOP.
   3. **Re-slug.** Re-run step 3 with a different topic slug.

   Never run `close` without the user choosing option 2. Until then, append nothing for
   this run and never continue the walk.

   The §0 lines produced before the run-id exists — steps 0b–1e, which all run before
   step 3 derives the topic slug — are the only in-session hold: bounded to §0 itself,
   and re-derivable by simply re-running §0.

