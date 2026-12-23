---
name: review
description: Craft phase 6 - parallel multi-dimension review with per-dimension convergence; the session applies every fix. Also useful standalone on any branch.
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
   review-phase `context:` files verbatim. Perf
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
3. **Fixes — session-owned:** the **actionable set** is `status ∈ {absent, VERIFIED,
   SUSPECT, PROBE}` — engage each of these (apply the fix, or
   investigate and either fix it or record it as RULED-OUT). **`RULED-OUT` is
   record-only:** write it to the run record as "examined, not a defect" and drop it
   from the fix set. Apply every accepted actionable finding yourself, batched per
   dimension; each batch gates on the targeted checks (`gates.part` over touched
   files) + `gates.review-batch` before its conventional commit (e.g.
   `refactor(<scope>): apply code-review fixes`); `gates.phase` after the round. In a craft run,
   append the round's `GATE(review):` line in the gate's own call or in the next one. A finding
   whose locus is outside the review's diff scope is an impact, not an actionable finding:
   it gets its verdict under the run skill invariant **Impacts: fold or defer at
   discovery**.
   An actionable security finding that opens with `INVARIANT:` is fixed by class, not by input.
   First read the security rule in `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/agents/reviewer.md"`: a search
   you run for it keeps those bounds, and a test you write keeps its containment. Before the fix, pin
   the invariant with a seeded property test beside one case row per reported class. It must fail: one
   that passes does not reach the class. It runs a fixed count of inputs that keeps the gate fast,
   never a fixed time. Then prefer the rule that makes every bad shape harmless over one more refusal.
   The test lands in the fix commit, so the round's gate runs the search before the next cycle.
   A `PROBE` one names no class yet: run its search first. Each class it shows becomes a finding of
   this cycle with its own severity, before any fix. An invariant that holds is recorded as
   `RULED-OUT`, as the reviewer would. A search that the host refuses is a blocker, never forced.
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
   payload carries `RULED-OUT` records too, labelled: do not re-raise a RULED-OUT claim
   unless the fix diff reintroduces the condition. This threaded payload is a **bounded,
   status-tagged findings-state, never an accumulated transcript**. Fresh agent each
   cycle — never continue a reviewer.
   A `BOUNDARY-DUE(review-c<N>):` line can follow the round's green gate. Take that offer before the
   fan-out of cycle N, as step 0 of the run skill's phase walk says; ignore it when no cycle follows.
5. **Security gate:** HIGH/CRITICAL security findings — show the user the fix diff
   BEFORE committing. Everything else: fix-all-then-converge, no user round-trip.
6. Record per-dimension outcomes in the run record.
