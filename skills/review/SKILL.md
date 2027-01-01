---
name: review
description: Craft phase 6 - parallel multi-dimension review with per-dimension convergence; one fixer sub-agent applies the fixes. Also useful standalone on any branch.
---

# craft:review

## Preamble (always runs — non-overridable)

1. Manifest read (lint if standalone). Standalone: scope = current branch vs default
   branch; establish global-context preconditions (checkout root).
2. Probe harness knobs from `phase.harness` (the resolved descriptor the orchestrator
   holds for this phase), each with a strong fallback when the knob is absent:
   `dimensions` (default `code, security, tests, perf` — a repo `context:` may refine
   their definitions); `passes` = reviewers per dimension (default `1`); `max_cycles`
   (default `3`); `convergence` (default `low-only`). Gates as in implementation's
   preamble; `gates.review-batch` optional extra.
3. **Memory read/write surface (advisory).**
   READS: recurring `findings` entries as advisory **watch-items** — prepended to each
   reviewer spawn's injected block so reviewers check these locations first. A cached
   finding pre-empts re-discovery effort; it never replaces the full-diff review.
   WRITES (appended to the run record as produced; saved to the store once at `Done`):
   findings that recurred this run, keyed by `file` + `pattern`, with `severity`. `file`
   MUST be stored repo-RELATIVE
   (strip the repoRoot prefix) — never an absolute path, which would leak `$HOME`/username
   into the committed store. Per R-123 whitelist: no provenance refs, no code snippets,
   no prose explanation body, no PII.
   RETRACTS: the run retracts a `findings` entry when it re-checked that entry's own
   `file` + `pattern` at that location and the pattern is absent — a **mechanical**
   re-check, never a judgment call, and only for the concern this phase owns. Emit
   `MEMORY-RETRACT(findings): <file> <pattern>`, `file` repo-RELATIVE under the same
   rule the WRITES clause states above.

## Procedure (default body — a manifest `override:` replaces everything below)

1. **Round 1 — full scope:** fan out **exactly `phase.harness.reviewPlan.passes`
   read-only craft:reviewer per dimension in parallel (one message,
   `dimensions.length × reviewPlan.passes` spawns)**. This count is engine-emitted and
   binding — the walk MUST spawn exactly that many reviewers per dimension, no more, no
   fewer. A resolved product above eight also lands an advisory record in the run
   record — it never changes this count. Each carries: its dimension + definition;
   the working directory; the diff scope; the design doc path (if any); global +
   review-phase `context:` files verbatim.
   Every reviewer, of this round and of each later cycle, also carries a brief that you write for
   this change. The brief says what the change does, in one or two sentences. It names the files and
   functions that carry the change. It names the limits that the design doc and its rulings already
   accept, so that no reviewer raises one again. With no design doc, it says that no accepted limit
   is known. Write it from the diff, the design doc and its rulings. Open no file to look for a
   defect, and name no finding of your own in it. Perf
   calibrates to the diff — zero findings legitimate. Tests dimension: do NOT run the executing-harness techniques (a dedicated phase owns
   it) — but suspected-benign harness findings MAY be flagged as advisory notes (keep
   them for the validation phase).
2. **Normalize findings:** before applying, pipe each reviewer's raw output through
   `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/normalize-findings.js"` to obtain a
   canonical `Finding[]` (`{file, line, severity, finding, fix?, status?}`). Key on these
   fields — never on whether the reviewer emitted a JSON array or a per-line list.
   - Once every pass of a dimension has returned for the cycle, write that dimension's
     merged canonical `Finding[]` — all its passes — in one Bash call to
     `<dir>/<dimension>.c<cycle>.json`, so a second pass never overwrites the first. `<dir>` is one
     `mktemp -d "${TMPDIR:-/tmp}/craft-review.XXXXXX"` per review phase, reused across
     cycles: out of tree, the same throwaway discipline as validation's `$out`.
   - Append `FINDINGS(<dimension>): c<cycle> <path> n=<count>` via
     `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/run-ledger.sh" append <run-id> review`.
   - After a compaction, a dimension of the current cycle with no `FINDINGS` line for it is
     re-spawned, because its reviewer output may have been lost before it was persisted. The
     dimensions of a cycle are the `dims` of its `CYCLE(review):` line, or all of them when it has
     none or when the run skill's resume table does not trust it.
   - Standalone (no craft run): skip the append; the file still lands.
3. **Triage, then one fixer:** the **actionable set** is `status ∈ {absent, VERIFIED,
   SUSPECT, PROBE}` — each of these goes to the fixer, is recorded as RULED-OUT, or is deferred.
   **`RULED-OUT` is record-only:** write it to the run record as "examined, not a defect" and drop it
   from the fix set. A finding deferred through **Found gap** is closed and leaves the set: no fixer
   gets it, it never becomes a blocker, and it does not count for convergence.
   - **Triage.** Judge each finding from its text and from what you already hold. Open no file to
     check one: the fixer does. Edit no file of the change in this step.
   - **Impact.** A finding whose locus is outside the review's diff scope is an impact, not an
     actionable finding: it gets its verdict under the run skill invariant **Impacts: fold or
     defer at discovery**. When the run skill is not in the context, print that rule first:
     ```
     "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" run | awk '/^- \*\*/ { on = /Impacts: fold or defer/ } on'
     ```
   - **Spawn one `craft:fixer`** in the foreground, for all dimensions of the round. With zero
     findings to hand over, spawn none. `<before>` is `HEAD` before the first spawn of the round. The
     contract block is the one of `implementation`: the one of `review` forbids an edit.
     ```
     node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/contract-assemble.js" --descriptor-id implementation [--manifest <manifest-path>]
     ```
     Chain it to the call that appends the last `FINDINGS` line of the cycle. One print serves every
     fixer of the phase.
     The prompt names the findings by path and never copies their text:
     ```
     <contract block, with the lessons hint of this phase>
     Working directory: <abs>
     Range: <base>...HEAD    Design: <path>
     Findings: <dir>/code.c1.json, <dir>/tests.c1.json, <dir>/security.c1.json
     Not yours: tests#2 (RULED-OUT), code#4 (impact), code#5 (deferred)
     Held: security#1
     Held files: <path> <path>
     Directions: security#1 — invariant: <sentence>; prefer <rule>
     Gate: <gates.part> [&& <gates.review-batch>]
     Commits: refactor(<scope>): apply <dimension>-review fixes
     Security rule: ${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/agents/reviewer.md
     ```
     `Held` lists every HIGH or CRITICAL security finding. `Held files` is there only for a later
     fixer of the round: the files of a held fix that still waits, and of the security fixes the user
     approved in this round. `Security rule` is an absolute path, there only with an `INVARIANT:` or a
     `PROBE` security finding. Leave out `Not yours`, `Held`, `Held files`, `Directions` and
     `Security rule` when empty. The model is `models.fixer`, else the agent's own pin.
     `Gate` is the whole gate of the fixer. A full gate that the run's brief, the ledger or the repo's
     docs ask for before a commit is the round gate below: it binds you, never a commit of the fixer,
     and no prompt line asks for it.
   - **Directions** carry your judgment. One states the invariant: check the sentence of each
     `INVARIANT:` finding. When a class comes back from an earlier cycle, restate the invariant yourself
     before the spawn.
   - **Check the hand-back** in one Bash call: `git status --porcelain --untracked-files=all`,
     `git log --format='%h %G? %s' --name-only <before>..HEAD`,
     `git merge-base --is-ancestor <before> HEAD`, and `git merge-base --is-ancestor <sha> HEAD` for a
     sha the log does not list. All of these must hold: every finding handed over has its line; every
     `FIXED` sha is an ancestor of `HEAD`, and so is `<before>`; every commit of the range is named by
     a line, and none is unsigned where the repo signs its commits: an `N` is unsigned only when
     `git cat-file commit <sha>` shows no `gpgsig` header; no HIGH or CRITICAL security finding reads
     `FIXED` with a commit the user has not approved; the changed files of the tree are exactly the
     files of the `HELD` lines that still wait; no commit of a later fixer touches a file of its
     `Held files` line. A second fixer or a gate fixer is checked the same way, over the commits
     since its own spawn.
   - **Answers.**
     - A finding with no line, or `FIXED` with a sha that is not in `HEAD`, is not done, and never reads
       as fixed.
     - `REFUTED`: accept it from its text, but open the evidence yourself for a HIGH, a CRITICAL or a
       security finding. Accepted, it gets its `RULED-OUT` record and stops counting for convergence.
       Rejected, it needs a direction.
     - `BLOCKED`: when the fix needs a choice, triage it by **Found gap** of `craft:decisions`, printed
       with `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" decisions found-gap`. For any
       other reason, decide or ask the user.
     - `FOUND`: Append it at the end of the cycle's findings file: it counts for convergence, and from
       then on its id is its place in that file.
     - A finding you raise yourself gets its scope verdict before any fixer gets it. Judge it by the
       rule that **Impact** names, even when its locus is inside the diff scope. Inside that scope and
       not deferred, append it like a `FOUND` one. Any other is an impact.
     - `HELD`: step 5, before any other fixer of the round.
     - A HIGH or CRITICAL security finding that reads `FIXED` with a commit the user has not approved:
       show the user that commit whole (`git show --no-ext-diff <sha>`) before anything else. Without
       approval, revert it, and the user chooses as in step 5. Every other finding whose line names
       that commit is open again. A revert that git refuses is a blocker.
     - A changed file that no `HELD` line names never goes into a commit of yours.

     Everything left open then goes to one second fixer, with your direction or decision; a held fix
     the user refused stays on its `Held` line. Its `Held files` line names the files it never
     stages: a fix that lands in one comes back `HELD`. What is still open after it is a blocker.
   - **Read the last round.** When no cycle follows, read `git diff --no-ext-diff <before>..HEAD` before
     the gate: each fix does what its line says, no test a finding asked for is missing, no phase,
     ruling or backlog reference sits in source or tests. When a cycle follows, its reviewers read that
     delta.
   - **Round gate.** Run `gates.phase` once, after the answers and the commits of step 5. The fixer
     never gets that command. In a craft run, append the round's `GATE(review):` line in the gate's own
     call or in the next one. A red gate goes to one fresh fixer as the finding `gate#1`, with the
     path of the gate's output file and its `Held files` line. Check its hand-back the same way, and
     read its diff yourself when no cycle follows. A second red is a blocker.
   - **Resume.** A compaction can lose the hand-back while its commits are there: spawn a fixer on the
     same files. It answers `FIXED` for what the tree already holds. Uncommitted work found then is
     never committed as it is: it goes to that fixer, and a held finding stays held. `<before>` is
     then the commit the reviewers of the cycle read.
   - With `inline` execution, follow `agents/fixer.md` yourself. Standalone: same procedure, no ledger
     line.
4. **Converge per dimension, up to `max_cycles` cycles** (default 3), per
   `phase.harness.reviewPlan.stop_rule` (engine-emitted, binding). Both rules below
   count only **actionable** findings (Step 3) — a `RULED-OUT` record never blocks
   convergence:
   - `low-only` → converged once only LOW-severity actionable findings remain; NO relaunch.
   - `none` → no convergence loop; single pass only.
   - `non-low-count<=<n>` → stop when the count of remaining non-LOW actionable findings
     (severity ≥ MEDIUM, off the normalized `Finding[]`) is ≤ n. The threshold n is
     read directly from the rule string — no re-derivation.
   MEDIUM+ → fresh reviewer scoped to the FIX DELTA only (prior findings + fix
   commits' diff; mission: verify resolutions + review the fix diff). The prior-findings
   payload carries `RULED-OUT` and deferred records too, labelled: do not re-raise one of these
   claims unless the fix diff reintroduces the condition. This threaded payload is a **bounded,
   status-tagged findings-state, never an accumulated transcript**. Fresh agent each
   cycle — never continue a reviewer.
   A `BOUNDARY-DUE(review-c<N>):` line can follow the round's green gate. Take that offer before the
   fan-out of cycle N, as step 0 of the run skill's phase walk says; ignore it when no cycle follows.
5. **Security gate:** a HIGH or CRITICAL security fix is never committed before the user has seen its
   diff. The fixer hands it back `HELD`: uncommitted and green on the targeted check. Settle it before
   any other fixer of the round. Show the user every file of the `HELD` line:
   `git diff --no-ext-diff <before> -- <files>`, which also shows a part that is staged or already
   committed in the round, and the whole of a file git does not track yet
   (`git diff --no-ext-diff --no-index /dev/null <file>`). On approval, commit exactly the files
   shown yourself, by path, before the round gate, so that the gate covers it. Without approval the
   user chooses: another direction for the second fixer, or drop the change. A refusal after the second
   fixer is a blocker. Never commit it without approval. Everything else: fix-all-then-converge, no
   user round-trip.
6. Record per-dimension outcomes in the run record.
