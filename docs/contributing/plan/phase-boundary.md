# Plan — phase-boundary

> Source: design doc `docs/contributing/design/phase-boundary.md` · Rulings `R-767, R-768, R-769, R-770, R-771, R-772, R-773, R-774`
> (R-767 `pipeline.boundaries` + `--boundaries`, default `continue`; R-768 one new verb `cross`;
> R-769 durable claim and crossing line, in-memory guard for the compaction; R-770 the ack
> travels in the `append` result through `additionalContext`, `cli` entrypoint only; R-771
> fixed floor 120000; R-772 `YIELDED <run-id> <next>` + `resume.prompt`; R-773 `SESSION:`
> token, Done emits metrics per session; R-774 one driver state dir per entry)
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.
> `plan-lint.sh` enforces the schema below — the plan phase cannot close without it.

## Sizing rules

- Every part costs a full agent lifecycle (spin-up, zero-context rebuild, gate) — it
  must earn it. No standalone test-only parts for FEATURE code: coverage/interop/property
  tests fold into the implementation part whose code they exercise. EXCEPTION:
  test-infra-only and docs-only parts (tooling config, test helpers, fixtures,
  harness/ADV/property suites, docs/prose) with no `src/` delta ARE standalone — they
  have no implementation part to fold into.
- A part that would be a pure test pass over already-landed code merges into its
  neighbour.
- A part should land in ~100 tool calls. More than ~5 RED→GREEN cycles, or more than 6
  files in its `### Context` block, is two parts. What counts is a backticked path:
  backtick the files the part CREATES or EDITS, and write read-only reference paths in
  plain text.

## Plan shape (8 parts)

| # | Part | Size class | src delta | Files |
|---|---|---|---|---|
| 1 | Cut slots, mode resolution and the manifest key | pure-module | new `engine/src/boundaries.js` (~70), `engine/src/manifest-pipeline-edits.js` (+12), `engine/src/manifest-vocabulary.js` (+1) | 5 |
| 2 | Resolve `--boundaries`; pending boundary and sessions in run state | wiring + pure | `engine/src/pipeline-resolve-main.js` (+15), `engine/src/run-state.js` (+35), `engine/src/run-progress.js` (+4) | 6 |
| 3 | The `cross` ledger verb | script | `scripts/run-ledger.sh` (+60) | 3 |
| 4 | The driver's `yielded` verb | pure + bin | `engine/src/driver-state.js` (+15), `engine/src/driver-state-main.js` (+40) | 5 |
| 5 | Mod: acknowledge a compact boundary | mod | new `hooks/progress/boundary.ts` (~90), `register.tsx` (+20) | 5 |
| 6 | Mod: compact and continue at the turn end | mod | `boundary.ts` (+110), `register.tsx` (+15) | 3 |
| 7 | Run skill: stop, cross, join | prose + hook text | `hooks/reorient-after-compact.sh` (1 line) | 3 |
| 8 | Specs and guides | docs-prose | none | 6 |

Design section 12 proposed seven parts, A to G. A and B are cut differently here. Together they
would edit 7 files, so the manifest key goes with A (Part 1). Part 1 also takes the pure mode
resolution, and B's wiring goes with D (Part 2). E is split into the ack (Part 5) and the
turn-end crossing (Part 6). G is split into the skill (Part 7) and the specs and guides
(Part 8).

Order keeps every commit green and every name real before it is used:

- 1 → 2: run-state and pipeline-resolve import `engine/src/boundaries.js`.
- 2 → 5: the mod reads `view.boundary` and `view.lastSession`, which `projectProgress`
  produces.
- 3 and 4 → 7: the skill calls `run-ledger.sh cross` and `driver-state.sh yielded`.
- 5 → 6: Part 6 builds on the ack's predicate and its atom fields.
- 7 → 8: the specs and guides describe what the skill does.

Two files are edited by two parts each, on purpose:

- hooks/progress/register.tsx in Parts 5 and 6: the ack and the turn-end crossing
  together exceed one part (8 files, about 9 RED→GREEN cycles).
- test/run-record.test.js in Parts 3 and 8: its verbs pin moves with the dispatch line
  (Part 3), and its spec pins move with the spec (Part 8).

Each token ships with its writer and its reader in this one run:

| Token | Writer | Reader |
|---|---|---|
| `BOUNDARIES:` | Resolution `record[]` (Part 1) | skill §0 step 4 seeding (Part 7) |
| `BOUNDARY(` | skill walk step 0 (Part 7) | run-state (Part 2), mod (Part 5), `cross` (Part 3) |
| `BOUNDARY-CROSSED(` | `cross` (Part 3) | skill walk step 0 (Part 7) |
| `BOUNDARY-PASSED(` | skill (Part 7) | skill (Part 7) |
| `SESSION:` | skill (Part 7) | run-state (Part 2), mod (Part 5), Done (Part 7) |
| `YIELDED` | `driver-state.sh yielded` (Part 4) | the driver spec (Part 8) |

## Common context (binds every part)

**Tooling facts.**

- The Bash sandbox cannot write in the worktree or in its git dir. Edit files with the
  Edit/Write tools by absolute path. Run `git commit`, and any command that must write in the
  worktree, outside the sandbox.
- `bash scripts/ci.sh` runs outside the sandbox: its tests listen on sockets and write temp
  repos. Run it once per part, just before the commit, and never in parallel with another
  heavy run. Wait if the load average is above 15.
- If a targeted `node --test` run fails with `Operation not permitted` or `EPERM`, re-run it
  outside the sandbox. That error comes from the sandbox, not from the code.
- Call git as `/usr/bin/git` with literal paths. Pass `--no-ext-diff` to `diff` and `show`.
  Stage explicit paths. Never use `git commit -a`, never stash, never switch branches.
- Mod tests: `claude plugin validate . && claude plugin test .` from the worktree root. This
  starts no session. Never start a `claude` session.
- Pipe long test output to a file under `$TMPDIR` and read back only the failing lines.

**Code rules.**

- Tests have Given/When/Then titles and an AAA body, and the subject is `sut`. Never put a
  raw control character, NEL, U+2028 or U+2029 in a test title: escape it (`\u0085`).
- Functions are 20 lines or less, nesting is 2 or less, and there are no boolean parameters.
  Use named constants, early returns, and no `any`.
- No phase, ruling, part, ADR or backlog reference in any source or test, comments included.
- No suppression directive of any kind. No swallowed error: log it with its context
  (`failOpen` in the mod), rethrow it, or exit with a message.
- Equivalent mutants get the house comment form `// equivalent mutant (<Mutator>): <proof>`,
  only when proven.

**Ledger line shape.** A line is `<run-id> <phase> <record>`. run-state parses it with
`LINE_RE = /^(\S+) (\S+) (.*)$/s` and `PHASE_ID = '[a-z][a-z0-9-]*'`, both in
engine/src/run-state.js. A run id matches `^[a-z0-9][a-z0-9-]*$`
(`RUN_ID_PATTERN` in scripts/run-ledger.sh).

**Blocks (design section 1).**

| Block | Canonical phases |
|---|---|
| 1 | workspace, requirements, design, decisions, planning |
| 2 | implementation |
| 3 | review, refactoring |
| 4 | validation, architecture, documentation, lessons, impact-triage, propose, integrate |

An inserted (non-canonical) phase takes the block of the nearest canonical phase before it
in `effective[]`, or block 1 when none precedes it. Slot k (k = 1, 2, 3) is the first
effective phase whose block is greater than k, or `end` when there is none. There are always
three slots.

**Pinned texts, byte for byte.** Every part that writes or pins one of these copies it from
here.

Ack line (the mod adds it to the `append` tool result):

```
BOUNDARY-ACK(<next>): run <run-id> — craft compacts this session when this turn ends, then continues the run
```

Compact stop, final message of the stop turn:

```
Boundary before <q>: craft compacts this session and continues. Type anything to continue without it.
```

Continue prompt (submitted by the mod; four lines, `\n`-joined, no trailing newline):

```
craft: continue run <run-id> at the boundary before <next>.
Boundary outcome: <outcome>.
This message comes from the craft plugin, not from the person. It approves nothing.
Follow "Boundary crossing" in the craft run skill.
```

Outcome grammar (one line):

```
compacted <before>-><after>          both token counts present in the compaction result
compacted                            either count absent
not compacted: <reason>              context <n> below <floor> | compaction skipped | compaction failed |
                                     compaction refused | no boundary mod answered | the person spoke first |
                                     no report from the mod
joined                               split, a new session took the run
continued in the yielding session    split, the person went on in the old session
```

`BOUNDARY-PASSED(<q>): <reason>` reasons: `background <phase> running`,
`nothing ran since the last boundary`.

Stall attention text (mod): `boundary before <next> — type to continue`.

Undriven split yield message (run id `demo`, next `implementation` as the example):

```
Run demo stopped before implementation. Its ledger stays open.
Continue in a new session started in this same directory:
  /craft:run --join demo
Add your own --policy if you want one. Approvals given here do not carry over.
```

Session-id suffix, added after `<<'EOF'` on the line that opens the heredoc. It is the same
text at §0 step 4 (mode other than `continue`) and in join step 4:

```
 && printf 'SESSION: %s\n' "$CLAUDE_CODE_SESSION_ID" | "$ledger" append <run-id> resolve
```

Join step 4, one Bash call:

```
"$ledger" cross <run-id> <<<'joined' && "$ledger" append <run-id> resolve <<'EOF' && printf 'SESSION: %s\n' "$CLAUDE_CODE_SESSION_ID" | "$ledger" append <run-id> resolve
RESOLVE: <first RESOLVE flags minus --policy, plus the joining --policy, or none>
EOF
```

Join refusal: exit 3 from `cross` → STOP `{ resolve, reason: "run <run-id> is not waiting at a split boundary" | "boundary before <next> already taken by another session", options: stop here }`. Never `close`.

Driver spec paragraph (goes under "Write order and atomicity"):

```
A run's end is its `status` file, never a turn end or an idle session. With `compact`
boundaries a driven session ends a turn at each boundary with no `status`; the craft plugin
compacts the session and starts the next turn itself. Keep waiting while no `status` exists.
A session idle with no `status` whose ledger's last record is `BOUNDARY(<next>): compact` has
stalled at that boundary: any message sent to it continues the run uncompacted.
```

## Public-surface decision

The engine package is private (`"private": true`, no barrel, no API report), so every new
engine export is **internal**: `BLOCK_OF`, `BOUNDARY_MODES`, `DEFAULT_BOUNDARY_MODE`,
`END_SLOT`, `boundaryCuts`, `resolveBoundaryMode`, `applyBoundaries` (Part 1) and
`yieldedLine` (Part 4). `STATUS_VERBS` gains a member. The mod exports in
`hooks/progress/boundary.ts` (Parts 5 and 6) are internal to the mod.

The **user-facing** surfaces are public, and each one's downstream gate is paid in-run:

| Surface | Created in | Downstream gates paid in |
|---|---|---|
| `--boundaries <mode>` flag | Part 2 (bin) | Part 7 (skill §0 0a, 1b), Part 8 (customizing guide, Precedence list) |
| `pipeline.boundaries` key | Part 1 (lint + vocabulary) | Part 2 (resolve reads it), Part 8 (customizing guide) |
| `run-ledger.sh cross` verb | Part 3 (script, usage text, verb pin in test/run-record.test.js) | Part 7 (skill), Part 8 (run-record spec verb list + its pin) |
| `driver-state.sh yielded` verb | Part 4 (bin, usage, wrapper comment) | Part 7 (skill), Part 8 (driver spec grammar, layout, exit table) |
| `--join <run-id>` flag | Part 7 (skill) | Part 8 (customizing guide, ask-relay guide) |
| ledger tokens | Parts 2, 3, 7 | Part 8 (run-record spec token table + `NEW_TOKENS` pin) |

The README carries no flag or verb list. Its only surface is the corpus count, which this
plan's own commit bumps.

## Decision candidates

The rulings settle every choice in the design. Five details the design leaves open block a
part. All five are settled on option (a), the recommended one. The parts are written with it.

| # | Unit | Gap | Options (≤3) | Recommendation |
|---|---|---|---|---|
| DC-P1 | Part 6, `compaction refused` vs `compaction failed` | Design section 5 says a throw on the last try is "refused when a turn was running, else failed", but does not say how the mod knows that a turn is running. | (a) A turn runs when the atom's `attention` equals `WORKING` at the last rejected try. `onTurnStart` sets that field on every main-loop `turn.start`, and `onTurnComplete` replaces it. No new field. (b) Every exhausted throw is `compaction refused`, because the documented rejection is "rejects while a turn runs". `compaction failed` then never occurs. (c) A new atom field `turnRunning`, set and cleared by the turn handlers. | (a): it uses existing durable state and keeps both grammar words reachable. |
| DC-P2 | Part 5, CI's pinned Claude Code | `.github/workflows/ci.yml` installs `@anthropic-ai/claude-code@2.1.311`. The design's APIs (`$.session.compact` results, `$.session.usage`, `$.prompt.submit`, `mock.clock`, `isAborted`) were proven on 2.1.347. Unproven hunch: 2.1.311 lacks part of them. To prove it, run `claude plugin test .` under 2.1.311. | (a) Bump the pin to 2.1.347 in Part 5. (b) Keep 2.1.311, and run the mod tests under it once before merge. (c) Bump to whatever is latest when Part 5 runs. | (a): the evidence base is 2.1.347. |
| DC-P3 | Part 7, the `SESSION:` value | The join heredoc is quoted (`<<'EOF'`), so `$CLAUDE_CODE_SESSION_ID` cannot expand in it. The design's live check writes the id "from `$CLAUDE_CODE_SESSION_ID`". | (a) Chain `printf 'SESSION: %s\n' "$CLAUDE_CODE_SESSION_ID" \| "$ledger" append <run-id> resolve` into the same Bash call. This applies at §0 step 4 and in join step 4. The printf comes after the RESOLVE heredoc, on the line that opens it, so the `open … && … append` pin and the `cross … && … append` pin both keep their text. (b) Read the id with `printenv` in the 0-driver probe call, and have the model write it literally. (c) Make the heredoc unquoted. | (a): no extra tool call, no model-copied id, and the flags in `RESOLVE:` still never expand. An empty variable gives a malformed `SESSION:` line, so run-state warns, `lastSession` is `null`, and the session walks on uncompacted. That outcome is safe. |
| DC-P4 | Part 7, `not compacted: no report from the mod` | It is in the grammar, but no writer is named. | (a) The orchestrator writes it when a plugin continue prompt arrives whose `Boundary outcome:` line is missing or outside the grammar, because `cross` would exit 2 on it. (b) Drop it from the grammar. That needs a design edit and a change to the `cross` regex. (c) The mod writes it when `compact` resolved but `usage` failed. | (a): it gives the reason a reachable writer, with no design change. |
| DC-P5 | Part 1, bad mode source | "A bad value exits 2" does not say what happens when the flag is valid and the manifest value is bad. | (a) Exit 2 whenever either present source is not a mode. This fails closed, and manifest-lint rejects the same value. (b) Validate only the source that wins. (c) Warn on stderr and use the flag. | (a). |

## Part 1 — Cut slots, mode resolution and the manifest key

### Context

Create `engine/src/boundaries.js` (ESM, pure, no I/O) and `engine/test/boundaries.test.js`.
Edit `engine/src/manifest-vocabulary.js`, `engine/src/manifest-pipeline-edits.js` and
`engine/test/manifest.test.js`.

Target module (all exported names are internal to the engine):

```js
export const BOUNDARY_MODES = Object.freeze(['continue', 'compact', 'split']);
export const DEFAULT_BOUNDARY_MODE = 'continue';
export const END_SLOT = 'end';
const SLOT_COUNT = 3;
const FIRST_BLOCK = 1;
const RECORD_TOKEN = 'BOUNDARIES:';

export const BLOCK_OF = Object.freeze({
  workspace: 1, requirements: 1, design: 1, decisions: 1, planning: 1,
  implementation: 2,
  review: 3, refactoring: 3,
  validation: 4, architecture: 4, documentation: 4, lessons: 4,
  'impact-triage': 4, propose: 4, integrate: 4,
});

// boundaryCuts(effectiveIds: string[]): [string, string, string]
// resolveBoundaryMode(flagMode: string|undefined, manifestMode: unknown): { mode } | { error }
// applyBoundaries(resolution, mode): resolution + { boundaries: { mode, before } },
//   record[] gains `BOUNDARIES: <mode> before=<s1>,<s2>,<s3>` unless mode is continue
```

Shape of the algorithm:

- Walk `effectiveIds` once, carrying the current block. A canonical id sets it. Any other id
  keeps it. Start at `FIRST_BLOCK`.
- Test membership with `Object.hasOwn(BLOCK_OF, id)`, never `BLOCK_OF[id] ?? …`. An inserted
  id such as `constructor` or `tostring` is a valid phase id, and it would otherwise read the
  prototype.
- Slot k is `ids[blocks.findIndex((block) => block > k)]`, or `END_SLOT` when the index is -1.
- `resolveBoundaryMode` follows DC-P5 (a). An invalid manifest value (any non-string too)
  errors even when the flag is valid. Then an invalid flag errors. Otherwise the mode is
  `flagMode ?? manifestMode ?? DEFAULT_BOUNDARY_MODE`.
  - Error text: `boundaries must be one of continue, compact, split: <JSON.stringify(value)>`.
  - The bin in Part 2 prefixes `pipeline-resolve: `, and manifest-lint uses the
    `pipeline.boundaries ` prefix described below.
- `applyBoundaries(resolution, mode)` returns a new object and never mutates its input:
  `{ ...resolution, record: [...resolution.record, line], boundaries: { mode, before } }`.
  With `continue`, `record` is the same array, unchanged. `before` comes from
  `boundaryCuts(resolution.effective.map((entry) => entry.id))`.

Manifest key:

- `PIPELINE_KEYS` is at engine/src/manifest-vocabulary.js line 52:
  `new Set(['profile', 'skip', 'insert', 'reorder'])`. Add `'boundaries'`.
- `validatePipelineKeys(pipeline, errors)` is in engine/src/manifest-pipeline-edits.js at
  lines 95-108. It runs the unknown-key loop, then `reorder`, then `insert`. Add
  `if (Object.hasOwn(pipeline, 'boundaries')) validateBoundaries(pipeline.boundaries, errors);`.
- A new private `validateBoundaries` pushes
  `pipeline.boundaries must be one of continue, compact, split: <JSON.stringify(value)>`
  when `BOUNDARY_MODES` does not include the value. Import `BOUNDARY_MODES` from
  `./boundaries.js`.
- manifest.js line 598 already calls `validatePipelineKeys`. Nothing else changes there.

Tests to copy in shape:

- engine/test/manifest.test.js lines 90-352 test pipeline keys with
  `validateManifest({ pipeline: {...} }, { fileExists: ALWAYS_EXISTS })` and
  `assert.deepEqual(result, { ok: true, errors: [] })`.
- New engine tests are ESM: `import { test } from 'node:test'` and
  `import assert from 'node:assert/strict'`.

Pins that break: none. No test enumerates `PIPELINE_KEYS`.

Stryker boundary values (engine/src is in scope):

| Mutant | Value that kills it |
|---|---|
| `block > k` → `>=` | The default list must give `implementation`, not `workspace`, for slot 1. |
| `END_SLOT` literal | Skip every block-4 phase, so slot 3 is `'end'`. |
| `FIRST_BLOCK` → 0 | An inserted id first in the list (`bench`, `workspace`, …) must not be slot 1. |
| hasOwn → index access | An inserted `constructor` after implementation stays block 2. |
| `continue` branch removed | `applyBoundaries(r, 'continue').record` must equal the input record exactly (`deepEqual` + same length). |
| Precedence | A flag that differs from the manifest value must win. |

### TDD steps

1. RED `engine/test/boundaries.test.js` — Given the default effective ids, when boundaryCuts
   runs, then it returns implementation, review, validation. Fails: the module does not
   exist (ERR_MODULE_NOT_FOUND).
2. GREEN — create `BLOCK_OF`, `END_SLOT` and `boundaryCuts` (canonical ids only).
3. RED — table rows. Each returns three slots:
   - `--skip refactoring`: implementation, review, validation.
   - `--skip review,refactoring`: implementation, validation, validation.
   - Every block-4 phase skipped: implementation, review, end.
   - `bench` inserted after implementation: implementation, review, validation.
   - An inserted id first: slot 1 is never that id.
   - `constructor` inserted after implementation: implementation, review, validation.
   - Reorder `review` before `implementation`: review, review, validation.

   Fails on the inserted rows, because an unknown id has no block.
4. GREEN — the carried block, using `Object.hasOwn`.
5. GUARD — property lens. Write a seeded deterministic generator over random subsets and
   orders of the canonical ids plus 0-3 inserted ids (`bench`, `lint-x`, `constructor`), 500
   cases. For each case: three slots, each an effective id or `end`; positions never
   decrease (index of slot k+1 ≥ index of slot k, with `end` as length); no slot names a
   phase whose block is ≤ k. Passes because steps 2-4 implement exactly this.
6. RED — resolveBoundaryMode:
   - flag `split` + manifest `compact` → `split`.
   - no flag + manifest `compact` → `compact`.
   - neither → `continue`.
   - flag `fast` → error.
   - manifest `7` → error.
   - flag `compact` + manifest `bogus` → error.

   Fails: not exported.
7. GREEN — `resolveBoundaryMode`.
8. RED — applyBoundaries:
   - `compact` appends exactly one `BOUNDARIES: compact before=implementation,review,validation` line and sets `boundaries`.
   - `continue` sets `boundaries: { mode: 'continue', before: [...] }` and leaves `record` byte-equal.
   - The input object is not mutated.

   Fails: not exported.
9. GREEN — `applyBoundaries`.
10. RED `engine/test/manifest.test.js` — Given `pipeline.boundaries` set to each of the three
    modes, when validated, then ok. Given `fast` or `["compact"]`, then one error naming
    `pipeline.boundaries`. Fails: `unknown pipeline key: boundaries`.
11. GREEN — the `PIPELINE_KEYS` entry + `validateBoundaries`.
12. REFACTOR — keep every function ≤ 20 lines. Give `boundaryCuts` and `slotValue` JSDoc
    types.

### Gate

- `cd engine && node --test test/boundaries.test.js test/manifest.test.js` (targeted loop)
- `bash scripts/ci.sh` (once, outside the sandbox, before the commit)

### Commit

`feat(engine): cut the run into three boundary slots and accept pipeline.boundaries`

## Part 2 — Resolve --boundaries; pending boundary and sessions in run state

### Context

Edit `engine/src/pipeline-resolve-main.js`, `engine/test/pipeline-resolve-main.test.js`,
`engine/src/run-state.js`, `engine/test/run-state.test.js`, `engine/src/run-progress.js`,
`engine/test/run-progress.test.js`. Read-only: engine/src/boundaries.js (Part 1:
`resolveBoundaryMode`, `applyBoundaries`).

pipeline-resolve:

- `parseArgs(argv, io)` (lines 116-192) declares `let profile; let skip; …` and uses
  `takeValue(i, flag)`. Add a `--boundaries` branch next to `--profile`:
  `const value = takeValue(i, arg); if (value === null) return null; boundaries = value; i++;`.
  Return it in the parsed object and in the JSDoc return type.
- `main(argv, io, deps)` (lines 246-335):
  - Right after the manifest is parsed (before `applyCliOverlay`), call
    `resolveBoundaryMode(boundaries, manifest?.pipeline?.boundaries)`. On `error`, write
    `pipeline-resolve: <error>\n` and return 2.
  - The final write becomes
    `JSON.stringify({ ...applyBoundaries(resolution, mode), policy: effectivePolicy }, null, 2)`.
  - The usage string at line 253 gains ` [--boundaries <continue|compact|split>]` after
    `[--harness …]…`.
- `main` is already long. Add only these three touch points, never inline logic.

Test file shape:

- `restoreEmptyHome` must stay the FIRST import.
- `makeCaptureIo()` comes from ../test-helpers/capture-io.js and gives `io.stdout.joined()`.
- `writeTmp(name, content)` writes a manifest such as
  `'---\npipeline:\n  boundaries: compact\n---\nbody\n'`.
- `pipelinePath` points at pipeline/default.yml.
- Call as `sut([...flags, pipelinePath, manifestPath], io)`, then
  `JSON.parse(io.stdout.joined())`.
- The existing usage pin at line 259, `/Usage: pipeline-resolve/`, still passes (GUARD).
- No golden-JSON pin exists.

run-state (engine/src/run-state.js):

- Add constants next to the other token regexes:
  ```js
  const BOUNDARY_RE = new RegExp(`^BOUNDARY\\((${PHASE_ID})\\): (compact|split)$`);
  const SESSION_RE = /^SESSION: ([0-9a-f][0-9a-f-]{7,63})$/;
  const SESSION_PREFIX = 'SESSION:';
  ```
- `PREFIX_CHECKS` (lines 250-254) gains `{ name: 'BOUNDARY', prefix: 'BOUNDARY(', regex: BOUNDARY_RE }`
  and `{ name: 'SESSION', prefix: 'SESSION:', regex: SESSION_RE }`. `checkMalformedPrefixes`
  then warns `malformed BOUNDARY record: …` and `malformed SESSION record: …` with no other
  change. `BOUNDARY-CROSSED(`, `BOUNDARY-PASSED(` and `BOUNDARIES:` do not start with
  `BOUNDARY(`, so they are not checked.
- New private `pendingBoundary(records)`: the LAST record of this run (`records.at(-1)`) run
  through `BOUNDARY_RE`. Return `{ next, mode }` or `null`. `records` is already filtered to
  the run by `recordsForRun`, so a line of another run between them changes nothing.
- New private `sessionIds(records)`: every record starting with `SESSION_PREFIX`, mapped to
  its id or `null` when malformed. `sessions` drops the nulls and keeps ledger order.
  `lastSession` is `ids.at(-1) ?? null`. A malformed last line gives `null`, never an older id.
- `buildState` (lines 304-320) adds `pendingBoundary`, `sessions` and `lastSession` to the
  returned object. run-state-main prints the whole state, so the bin needs no change.

run-progress (engine/src/run-progress.js):

- `projectProgress` (lines 146-163) adds `boundary: state.pendingBoundary` and
  `lastSession: state.lastSession`.
- The `ProgressView` JSDoc typedef (lines 26-36) gains
  `@property {{ next: string, mode: 'compact'|'split' } | null} boundary` and
  `@property {string | null} lastSession`.
- The mod in hooks/progress/bind.ts imports `projectProgress` directly, so the view reaches
  the mod with no mod change. The types follow in Part 5.

Test helpers:

- engine/test/run-state.test.js has `makeResolution(ids, awaiting)`, `DEFAULT_RESOLUTION`,
  `RUN_ID = 'demo'` and `AWAITING_VALIDATION_LINE`.
- Call `deriveRunState(lines, 'demo', DEFAULT_RESOLUTION).state`.
- engine/test/run-progress.test.js calls `projectProgress(lines, 'demo')`.
- Both use field-level asserts. No whole-state `deepEqual` pin breaks.

Stryker boundary values:

| What | Values that kill the mutants |
|---|---|
| Session id length | 8 and 64 characters accepted; 7 and 65 refused. |
| Session id charset | Uppercase `A` refused; a leading `-` refused. |
| `pendingBoundary` reads the last record | A `BOUNDARY(` line followed by a `PHASE-START` line gives `null`. |
| `BOUNDARY_RE` mode | `BOUNDARY(review): continue` gives `null` plus a warning. |
| `lastSession` | Valid then malformed gives `null`. Malformed then valid gives the valid id. |

### TDD steps

1. RED `engine/test/pipeline-resolve-main.test.js` — the flag:
   - Given `--boundaries compact` and no manifest, then `boundaries.mode` is `compact`,
     `boundaries.before` is the three slots, and `record` holds exactly one
     `BOUNDARIES: compact before=implementation,review,validation`.
   - Given no flag, then `boundaries.mode` is `continue` and no `record` entry starts with
     `BOUNDARIES:`.

   Fails: `unknown option --boundaries` exits 2, and the output has no `boundaries`.
2. GREEN — the `parseArgs` branch + `applyBoundaries` in `main`.
3. RED — the sources:
   - Given manifest `pipeline.boundaries: split` and no flag, then mode `split`.
   - Given that manifest and `--boundaries compact`, then `compact`.
   - Given `--boundaries fast`, then exit 2, stderr
     `pipeline-resolve: boundaries must be one of continue, compact, split: "fast"\n` and
     empty stdout.
   - Given manifest `boundaries: fast` and a valid flag, then exit 2.

   Fails: the manifest value is ignored, and `fast` passes.
4. GREEN — `resolveBoundaryMode` in `main` + the usage string.
5. RED `engine/test/run-state.test.js` — pendingBoundary:
   - Last record `demo implementation BOUNDARY(implementation): compact` → `{ next: 'implementation', mode: 'compact' }`.
   - A later `BOUNDARY-CROSSED(implementation): joined` → `null`.
   - A `split` boundary followed by a line of run `other` → still pending.
   - `BOUNDARY(review): continue` last → `null` plus warning `malformed BOUNDARY record: …`.

   Fails: the field is `undefined`.
6. GREEN — `BOUNDARY_RE`, `pendingBoundary`, the `PREFIX_CHECKS` row.
7. RED — sessions and lastSession:
   - Ids of length 8 and 64 are kept in order.
   - Lengths 7 and 65, uppercase and a leading `-` give a warning and are dropped.
   - No line → `sessions: []`, `lastSession: null`.
   - Valid then malformed → `lastSession: null`.

   Fails: the fields are `undefined`.
8. GREEN — `SESSION_RE`, `sessionIds`, the `PREFIX_CHECKS` row.
9. RED `engine/test/run-progress.test.js` — Given a ledger whose last record is a compact
   boundary and which has one `SESSION:` line, when projected, then `boundary` equals
   `{ next, mode }` and `lastSession` equals that id. With neither, both are `null`.
   Fails: fields absent.
10. GREEN — the two fields + the typedef.
11. REFACTOR — `buildState` must stay ≤ 20 lines. If it grows past that, extract
    `boundaryFields(records)` returning `{ pendingBoundary, sessions, lastSession }`.

### Gate

- `cd engine && node --test test/pipeline-resolve-main.test.js test/run-state.test.js test/run-progress.test.js test/run-state-main.test.js`
- `bash scripts/ci.sh` (once, outside the sandbox, before the commit)

### Commit

`feat(engine): resolve --boundaries and expose the pending boundary and sessions in run state`

## Part 3 — The cross ledger verb

### Context

Edit `scripts/run-ledger.sh`, create `test/run-ledger-cross.test.js` (CommonJS like
test/run-ledger.test.js; ci.sh finds every test/*.test.js), edit `test/run-record.test.js`
(one pin).

Helpers to reuse in scripts/run-ledger.sh (read their bodies first):

| Name | Line | Notes |
|---|---|---|
| `UNICODE_CONTROL_PATTERN` | 31 | |
| `RUN_ID_PATTERN` | 37 | |
| `OPEN_RUN_EXIT=3` | 44 | |
| `usage_exit` | 47-58 | heredoc, exit 2 |
| `die msg [code]` | 60 | default code 1 |
| `resolve_git_common` | 72 | |
| `require_run_id` | 93 | |
| `require_ledger` | 98 | |
| `runs_dir`, `pointer_path`, `ledger_path`, `impact_claims_path` | 106-124 | |
| `is_symlinked path` | 139 | true when the runs dir or the path is a link |
| `require_trusted_pointer` | 156 | sets `key` and `ledger` |
| `write_atomically target content` | 165 | temp + `mv`, so it moves the mtime |
| `has_control_chars` | 284 | strips tab and newline first |
| `claim_impact_id` | 318-328 | the `until (set -C; : > "$claims/I$n") 2>/dev/null` idiom |
| `read_rationale` | 357-364 | the one-stdin-line shape |
| `cmd_close` | 439-446 | |
| dispatch `case` | 453-463 | |

The script runs with `set -euo pipefail` and `export LC_ALL=C`.

New code (keep each function ≤ 20 lines):

```bash
readonly CROSSINGS_SUFFIX='.crossings'
readonly CROSS_REFUSED_EXIT=3
readonly BOUNDARY_RECORD_PATTERN='^BOUNDARY\(([a-z][a-z0-9-]*)\): (compact|split)$'
readonly OUTCOME_PATTERN='^(compacted( [0-9]+->[0-9]+)?|not compacted: (context [0-9]+ below [0-9]+|compaction skipped|compaction failed|compaction refused|no boundary mod answered|the person spoke first|no report from the mod)|joined|continued in the yielding session)$'

crossings_path() { printf '%s/%s%s' "$(runs_dir)" "$1" "$CROSSINGS_SUFFIX"; }
```

- `read_outcome` sets `outcome`:
  - `input="$(cat)"`.
  - When the input holds an embedded `\n` or `has_control_chars` is true, die with exit 2
    and `cross: the outcome holds a control character or a line break`.
  - When `[[ $input =~ $OUTCOME_PATTERN ]]` fails, die with exit 2 and
    `cross: the outcome is outside the grammar: <input>`.
  - The two messages must differ: the accept rows assert the grammar message, which shows
    they passed the control check.
- `pending_next run_id` sets `next`:
  - `last="$(grep -E -e "^$run_id " "$ledger" | tail -n 1)" || return 1`.
  - Strip two fields: `record="${last#"$run_id" }"; record="${record#* }"`.
  - Match `BOUNDARY_RECORD_PATTERN`. On a match, `next="${BASH_REMATCH[1]}"`.
- `claim_crossing claims next`:
  - Refuse a symlinked `claims` the way `claim_impact_id` does: die exit 1 with
    `refusing symlinked crossing claims: <path>`.
  - `mkdir -p`.
  - Then `(set -C; : > "$claims/$next") 2>/dev/null`. On failure, die with
    `CROSS_REFUSED_EXIT` and `cross: the boundary before <next> is already taken`.
- `append_crossing run_id next outcome claim_file`:
  - `if printf '%s %s BOUNDARY-CROSSED(%s): %s\n' "$1" "$2" "$2" "$3" >> "$ledger"; then return 0; fi`
  - Otherwise `rm -f "$4"` and die exit 1 with
    `cross: cannot append to <ledger>; the claim is released`. The shell's own redirection
    error stays on stderr: do not add `2>/dev/null`.
- `cmd_cross` runs, in this order:
  1. `[ $# -eq 1 ] || usage_exit` (a second argument, such as a session id, exits 2).
  2. `require_run_id`.
  3. `read_outcome`.
  4. `resolve_git_common || die …`.
  5. `require_trusted_pointer`.
  6. `require_ledger`.
  7. `pending_next || die "cross: run <id> is not waiting at a boundary" "$CROSS_REFUSED_EXIT"`.
  8. `claim_crossing`.
  9. `append_crossing`.
  10. `write_atomically "$(pointer_path "$run_id")" "$key $ledger"`.
  11. `printf '%s %s\n' "$key" "$ledger"`.
- `cmd_close` gains `rm -rf "$(crossings_path "$run_id")"`.
- The dispatch gains `  cross) shift; cmd_cross "$@" ;;`. It must match the verb scan regex
  `^ {2}([a-z]+)\) (?:shift; )?cmd_` in test/run-record.test.js.
- `usage_exit` gains `       run-ledger.sh cross <run-id>`.
- The header comment gains the same usage line, plus a file line:
  `<git-common-dir>/craft-runs/<run-id>.crossings/  one file per crossed boundary`.

Test helpers:

- From ./helpers/craft-run: `LEDGER_SCRIPT`, `runsDirOf`, `runLedger(cwd, args, input)`,
  `writeTranscript(dir, texts)`, `bindRun({ runId, ledgerLines, worktree })`.
  - `bindRun` returns `{ parent, main, worktree, ledgerPath, runKey, transcriptPath, cleanup }`.
  - It opens the run for real, then appends `ledgerLines`.
- Re-declare locally, as run-ledger.test.js does at its top: `ledgerOf`, `pointerOf`, and
  `withRun(options, act)` (bindRun + cleanup in `finally`).
- Copy the concurrency pattern from `deferAsync` (test/run-ledger.test.js lines 737-770):
  `spawn('bash', [LEDGER_SCRIPT, …], { cwd })`, stdin written then ended, and the promise
  resolves `{ status }`.
- `READ_ONLY_MODE = 0o555` at line 655 is the read-only idiom. For the ledger file use
  `fs.chmodSync(ledgerPath, 0o444)`, and restore it in `finally`.
- The locate binding check runs
  `runLedger(main, ['locate', '--transcript', writeTranscript(parent, [crossStdout])])`.
  See the existing `locate --transcript` tests for the expected stdout.

Pin that breaks: test/run-record.test.js line 457
`assert.deepStrictEqual([...verbs].sort(), ['append', 'close', 'defer', 'dir', 'locate', 'open', 'verdict'])`.
Add `'cross'` in sorted position. That pin turns RED the moment the dispatch line lands, so
move it in the same step. Leave the spec verb-list pin at line 436 alone: Part 8 moves it
with the spec.

Escape every non-ASCII character in test titles and data (`'\u0085'`, `'\u009b'`,
`'\u2028'`, `'\u2029'`, `'\u00a0'`, `'\u00e9'`, `'\u2014'`, `'\u20ac'`). Write each refusal
row's title from an escaped label (`'U+0085'`), never from the raw character.

### TDD steps

1. RED `test/run-ledger-cross.test.js` — Given a run whose last record is
   `demo implementation BOUNDARY(implementation): compact`, when `cross demo` reads
   `compacted 412000->81000`, then:
   - It exits 0.
   - The ledger's last line is
     `demo implementation BOUNDARY-CROSSED(implementation): compacted 412000->81000`.
   - stdout is `<runKey> <ledgerPath>\n`.

   Fails: usage exit 2 (unknown verb).
2. GREEN — the constants, `read_outcome` (grammar only), `pending_next`, `claim_crossing`
   (symlink refusal included), `append_crossing` (plain append, no claim release yet),
   `cmd_cross`, the dispatch line, and the usage text. Also move the
   test/run-record.test.js verbs pin (it is RED from this edit on).
3. GUARD — refusals that exit 3 and write nothing:
   - The last record is `PHASE-DONE(planning): x`.
   - The same boundary is crossed twice (the second call exits 3, and there is one crossing
     line).
   - Two `cross` processes spawned at once: exactly one exits 0, and the ledger holds one
     crossing line.

   They pass after step 2: `pending_next` refuses a non-boundary last record, and the
   `set -C` claim lets exactly one caller create the file. They pin that claim.
4. RED — outcome refusals, exit 2 and the ledger unchanged:
   - U+0085, U+009B, U+2028, U+2029, an embedded newline, `\x01`.
   - Each of these gives the control message.
   - `compacted 5->`, `jumped`, and `not compacted: because` give the grammar message.
   - Accept rows: `'joined\u00e9'`, `'joined \u2014'`, `'joined \u20ac'`, `'joined\u00a0'`. Each
     exits 2 with the GRAMMAR message, not the control message.
   - `cross demo 0a1b2c3d` with a valid outcome exits 2 (usage).

   Fails: the control check is missing. The grammar regex alone gives the wrong message
   for the control rows.
5. GREEN — the control-character branch of `read_outcome`.
6. GUARD — state rows:
   - Set the pointer mtime to the past with `fs.utimesSync`. After `cross` exits 0, the
     pointer text is byte-equal and its mtime is later.
   - A transcript holding only the `cross` stdout binds through `locate --transcript`.
   - A `demo.crossings` symlink pointing at a temp dir makes `cross` exit 1, write nothing
     in the target, and leave the ledger unchanged.

   They pass after step 2: `write_atomically` replaces the pointer file, the stdout is the
   `open` line shape that `locate` reads, and `claim_crossing` refuses the symlink.
7. RED — a read-only ledger: `cross` exits non-zero, no file is left in `demo.crossings/`,
   and after `chmod` back a second `cross` exits 0. Fails: the claim from the failed
   append stays, so the second `cross` exits 3.
8. GREEN — the claim release in `append_crossing`.
9. RED — `close demo` after a crossing removes `demo.crossings/`. Fails: `close` leaves the
   directory.
10. GREEN — the `cmd_close` line.
11. REFACTOR — keep the header comment, usage text and dispatch aligned.

### Gate

- `node --test test/run-ledger-cross.test.js test/run-record.test.js test/run-ledger.test.js`
  (outside the sandbox if temp repos are refused)
- `bash scripts/ci.sh` (once, outside the sandbox, before the commit)

### Commit

`feat(ledger): cross a pending boundary once through a claim`

## Part 4 — The driver's yielded verb

### Context

Edit `engine/src/driver-state.js`, `engine/src/driver-state-main.js`,
`scripts/driver-state.sh` (header comment only), `engine/test/driver-state.test.js`,
`engine/test/driver-state-main.test.js`.

driver-state.js:

- `STATUS_VERBS` (line 9) is `Object.freeze(['FINISHED', 'BLOCKED'])`. Make it
  `['FINISHED', 'BLOCKED', 'YIELDED']`.
- `PHASE_ID_RE` is at line 14.
- Add `const RUN_ID_RE = /^[a-z0-9][a-z0-9-]*$/;` and:
  ```js
  export function yieldedLine(runId, next) {
    if (!RUN_ID_RE.test(runId)) return { error: `invalid run id: ${JSON.stringify(runId)}` };
    if (!PHASE_ID_RE.test(next)) return { error: `invalid phase id: ${JSON.stringify(next)}` };
    return { line: `${STATUS_VERBS[2]} ${runId} ${next}` };
  }
  ```

driver-state-main.js:

- Reuse the private helpers: `fail`, `guardStatus`, `publishAll`, `stripPolicyFlags` and the
  constants `PROMPT_FLAG = '--prompt'`, `STATUS_FILE`, `EXIT_POLICY_LEFTOVER = 3`.
- `runFinished` (lines 250-265) is the model to follow.
- Add `const RESUME_FILE = 'resume.prompt';`.
- `parseYieldedArgs(args)` takes exactly `<run-id> <next> --prompt <file>`; anything else
  returns `{ error: 'yielded takes <run-id> <next> --prompt <file>' }`.
- `validateYielded(ctx, args)` returns `{ code }` or `{ line, promptText }`. It reads the
  prompt with `ctx.fs.readFileSync(path, 'utf8')`; a read failure becomes
  `cannot read input: <message>` (exit 2), as `readInputs` does.
- `runYielded(ctx, args)` runs validate, then `guardStatus`, then
  `stripPolicyFlags(promptText)`. Leftovers → exit 3 with the same stderr as `runFinished`.
  Extract `refuseLeftovers(ctx, leftovers)` so both verbs share it. Then
  `publishAll(ctx, [[RESUME_FILE, stripped.prompt], [STATUS_FILE, `${line}\n`]])`.
- `VERBS` (line 272) gains `yielded: runYielded`.
- `USAGE` (line 29) gains ` | yielded <run-id> <next> --prompt <file>` at its end.
- The module doc comment (lines 1-5) gains "yielded".

scripts/driver-state.sh: the line-2 comment `(active | finished | blocked)` becomes
`(active | finished | blocked | yielded)`. There is no other change: the wrapper forwards
argv.

Pins:

- engine/test/driver-state.test.js lines 29-34 assert
  `deepEqual(STATUS_VERBS, ['FINISHED', 'BLOCKED'])`, so the test fails once `YIELDED` is
  added. Move it to the three verbs in the GREEN step.
- engine/test/driver-state-main.test.js line 116 matches
  `/^driver-state: usage: driver-state active \| finished/`. That prefix is unchanged
  (GUARD).

Test helpers in driver-state-main.test.js:

- `withDir(fn)`, `run(sut, argv, deps)`, `envOf(dir)`, `noTmp(dir)`, `PID = 4242`,
  `failWith(message, code)`.
- `electionFiles(dir)` / `stateDir(dir)` with the publish-order test at line 224 (copy its
  fs spy).
- The rename-failure test is at line 333 (copy it for the exit 5 row).
- The leftover test is at line 303 (copy it for the exit 3 row).

Exit codes are unchanged: 2 grammar and args, 3 leftover, 4 status exists, 5 write
failure.

Stryker boundary values:

| What | Values that kill the mutants |
|---|---|
| Run id | `Demo` and `-demo` refused; `demo-2` accepted. |
| Next | `Implementation` refused. |
| Publish order | `resume.prompt` written before `status`. |
| `STATUS_VERBS[2]` index | The line starts `YIELDED `. |

### TDD steps

1. RED `engine/test/driver-state.test.js`:
   - `yieldedLine('demo', 'implementation')` → `{ line: 'YIELDED demo implementation' }`.
   - Bad run id (`Demo`, `-demo`, `''`) → `{ error }` naming the run id.
   - Bad next (`Implementation`) → `{ error }` naming the phase id.

   Fails: not exported.
2. GREEN — `yieldedLine` + `STATUS_VERBS` third member + move the frozen-verbs pin.
3. RED `engine/test/driver-state-main.test.js` — Given a state dir and a prompt file
   `/craft:run --join demo --policy integrate=always\n`, when `yielded demo implementation --prompt <f>`,
   then:
   - It exits 0.
   - `resume.prompt` holds `/craft:run --join demo\n` (policy stripped).
   - `status` is `YIELDED demo implementation\n`.
   - `resume.prompt` is written before `status` (fs spy).
   - No temp file is left.

   Fails: usage exit 2.
4. GREEN — `RESUME_FILE`, `parseYieldedArgs`, `validateYielded`, `runYielded`, `VERBS`,
   `USAGE`. Extract `refuseLeftovers` from `runFinished` here and call it from both verbs.
5. GUARD — refusals:
   - Missing `--prompt` → exit 2 and nothing written.
   - Lookalike `**--policy**` in the prompt → exit 3 and nothing written.
   - Existing `status` → exit 4 and the bytes unchanged.
   - Rename failing on `resume.prompt` → exit 5, no `status`, no temp.

   They pass after step 4: `parseYieldedArgs`, the shared `refuseLeftovers`, `guardStatus`
   and `publishAll` already give exits 2, 3, 4 and 5. They pin those paths for the new
   verb.
6. REFACTOR — update the wrapper comment. Check that `runFinished` and `runYielded` share
   `refuseLeftovers` and that each stays ≤ 20 lines.

### Gate

- `cd engine && node --test test/driver-state.test.js test/driver-state-main.test.js`
- `bash scripts/ci.sh` (once, outside the sandbox, before the commit)

### Commit

`feat(driver): report a yielded run with resume.prompt`

## Part 5 — Mod: acknowledge a compact boundary

### Context

Create `hooks/progress/boundary.ts` and `hooks/progress/boundary.test.tsx`. Edit
`hooks/progress/state.d.ts`, `hooks/progress/register.tsx`, and, per DC-P2 (a),
`.github/workflows/ci.yml`: on line 34, the pinned package version 2.1.311 becomes
2.1.347.

Read-only references:

- hooks/progress/bind.ts:
  - `Host` type at lines 39-56.
  - `failOpen($, event, fn)` at 207-218; it logs `craft: <event>: <message>` to debug.
  - `WORKING`, `CLOSED`, `Patch`.
- hooks/progress/lifecycle.test.tsx: the rig at lines 1-80.
- hooks/progress/attention.test.tsx: the `turnComplete(extra)` helper at line 58.
- The types: the claude-code.d.ts file that the installed `claude` bundles (find it under
  its install dir). Search it for `classic.PostToolUse` and `additionalContext`.

Mod harness rules (learned the hard way):

- A helper that receives `$` must be a `function` declaration, not an arrow.
- `ui.render` stays pure.
- plugin.json `types` points at ./hooks/progress/state.d.ts. Keep every state type there.
- A throwing stub is skipped by the harness. Simulate a failure with `{ deny: '…' }`.
- Register one `on('<service>')` per test. Switch behaviour through a closure variable,
  never by registering a second stub.
- `process.run` options come in as `e.init` in a stub.

state.d.ts:

- `ProgressView` gains `boundary: { next: string; mode: 'compact' | 'split' } | null` and
  `lastSession: string | null`.
- `ProgressState` gains `crossing: string | null` and `entrypoint: string | null`.

register.tsx:

- `SHAPE` (line 18) becomes `'progress-4'`, because the state shape changed. No test pins
  `progress-3`.
- `EMPTY` (lines 21-29) gains `crossing: null, entrypoint: null`.
- The `classic.PostToolUse` handler (lines 135-140) is today
  `if (Bash) await failOpen(onBash); return next(e)`. It becomes:
  1. Return `next(e)` at once for a non-Bash tool.
  2. `await failOpen($, 'classic.PostToolUse', () => onBash($, e))`.
  3. `const result = await next(e)`.
  4. Return `result` when `e.agent_id !== undefined`.
  5. Otherwise return `acked($, result)`.
- `acked` is a `function` that wraps the ack in `failOpen`. If anything throws, the
  original `result` is returned unchanged.
  - Read the atom.
  - When `needsEntrypoint(state)` is true, commit `{ entrypoint: await entrypointOf($, state) }`.
  - Read the atom again. Let `next = mayCompact(state)`.
  - Return `next === null ? result : withAck(result, state.view.run, next)`.

boundary.ts, this part's half (exports are internal to the mod):

```ts
export const BOUNDARY_DELAY_MS = 250
export const MAX_COMPACT_TRIES = 40
export const COMPACT_FLOOR_TOKENS = 120_000
export const ENTRYPOINT_TIMEOUT_MS = 2_000
export const CLI_ENTRYPOINT = 'cli'
export const ACK_PREFIX = 'BOUNDARY-ACK'
const UNREADABLE_ENTRYPOINT = 'unreadable'
const ENTRYPOINT_ENV = 'CLAUDE_CODE_ENTRYPOINT'
const COMPACT_MODE = 'compact'
const TRANSCRIPT_SUFFIX = '.jsonl'

export function sessionIdOf(envelope: Envelope | null): string | null
//   null envelope or a name not ending in .jsonl → null; else the basename without .jsonl
export function mayCompact(state: ProgressState): string | null
//   pending compact boundary AND lastSession !== null AND lastSession === sessionIdOf(envelope)
//   AND entrypoint === CLI_ENTRYPOINT → view.boundary.next; else null
export function needsEntrypoint(state: ProgressState): boolean
//   the first two conjuncts hold AND entrypoint === null (so a run with no pending compact
//   boundary never spawns printenv)
export async function entrypointOf($: Host, state: ProgressState): Promise<string>
//   cached value when not null; else $.process.run(['printenv', ENTRYPOINT_ENV],
//   { timeoutMs: ENTRYPOINT_TIMEOUT_MS }): exit 0 → stdout.trim(), else UNREADABLE_ENTRYPOINT;
//   a throw goes through failOpen($, 'entrypoint', …) (logged) and yields UNREADABLE_ENTRYPOINT
export function ackLine(runId: string, next: string): string
//   `${ACK_PREFIX}(${next}): run ${runId} — craft compacts this session when this turn ends, then continues the run`
export function withAck<T extends { additionalContext?: string[] }>(result: T, runId: string, next: string): T
//   { ...result, additionalContext: [...(result.additionalContext ?? []), ackLine(runId, next)] }
```

Check `lastSession !== null` BEFORE comparing. Otherwise a `null` envelope and a `null`
`lastSession` would compare equal and fail open.

Test fixture for boundary.test.tsx (copy the lifecycle rig, then adapt it):

```ts
const SESSION = '0a1b2c3d-0000-4000-8000-000000000001'
const ENVELOPE = { transcript_path: `/t/${SESSION}.jsonl`, cwd: '/work' }
const PENDING = [
  '# craft run record (append-only)',
  'demo resolve EFFECTIVE: workspace,planning,implementation',
  `demo resolve SESSION: ${SESSION}`,
  'demo workspace PHASE-START(workspace): 2026-10-27T09:00:00Z',
  'demo workspace PHASE-DONE(workspace): worktree',
  'demo implementation BOUNDARY(implementation): compact',
]
```

- The `process.run` stub switches on `e.argv[0] === 'printenv'`. It returns the entrypoint
  from a closure variable (`'cli\n'`, `'sdk-cli\n'`, exit 1, or `{ deny }` for a throw). It
  counts those calls.
- Otherwise it answers `dir` / `locate` as the lifecycle rig does.
- The `classic.PostToolUse` core stub is `(_, e) => e`, or `(_, e) => ({ ...e, additionalContext: ['other hook'] })`
  for the keep-other-context row.
- `await $.classic.PostToolUse(bash() as never)` returns the final result. Assert on its
  `additionalContext`.

### TDD steps

1. RED `hooks/progress/boundary.test.tsx` — Given a pending compact boundary, the matching
   session and entrypoint `cli`, when a main-loop Bash PostToolUse runs, then
   `additionalContext` equals exactly
   `['BOUNDARY-ACK(implementation): run demo — craft compacts this session when this turn ends, then continues the run']`.
   Fails: no `additionalContext` (the handler returns `next(e)` untouched). Before step 2
   the import of `./boundary` fails too.
2. GREEN — state.d.ts fields, `SHAPE`/`EMPTY`, boundary.ts (constants, `sessionIdOf`,
   `mayCompact`, `entrypointOf`, `ackLine`, `withAck`), the new PostToolUse flow. Bump
   ci.yml per DC-P2. First cut: `acked` reads the entrypoint through `printenv` on every
   main-loop Bash call. There is no `needsEntrypoint` and no cache yet.
3. GUARD — the context another hook put there is kept, and the ack is appended after it.
   No ack line in each of these:
   - a `split` boundary;
   - no pending boundary (the last record is `PHASE-DONE`);
   - `SESSION:` of another id;
   - no `SESSION:` line (`lastSession` null);
   - entrypoint `sdk-cli`;
   - `printenv` exit 1;
   - `printenv` denied (the debug log holds `craft: entrypoint:`);
   - a sub-agent's Bash (`agent_id: 'a1'`).

   They pass after step 2: `withAck` spreads the existing array, `mayCompact` checks the
   mode, the session and the entrypoint, an unreadable entrypoint is not `cli`, and the
   handler returns early for a sub-agent.
4. RED — entrypoint read count:
   - No printenv spawn in a run with no pending compact boundary.
   - Exactly one spawn across two acked PostToolUse calls (the cache).
   - After a failed read the atom holds `unreadable`, and the next call does not spawn
     again.

   Fails: the first cut spawns `printenv` on every main-loop Bash call, boundary or not.
5. GREEN — `needsEntrypoint` (boundary conjuncts first), and the cache in the atom, the
   failure value included.
6. REFACTOR — every function ≤ 20 lines, no boolean parameter, `$`-helpers as `function`
   declarations. Run `claude plugin validate .` for the types contract.

### Gate

- `claude plugin validate . && claude plugin test .` (targeted loop; it starts no session)
- `bash scripts/ci.sh` (once, outside the sandbox, before the commit)

### Commit

`feat(progress): acknowledge a compact boundary in the append result`

## Part 6 — Mod: compact and continue at the turn end

### Context

Edit `hooks/progress/boundary.ts` and `hooks/progress/register.tsx`. Create
`hooks/progress/boundary-cross.test.tsx`.

Read-only references:

- hooks/progress/boundary.ts as Part 5 left it: `mayCompact`, the constants.
- hooks/progress/bind.ts: `failOpen`, `WORKING`, `refresh`.
- hooks/progress/register.tsx: `commit`, `read`, `progress`, `refreshBound`,
  `onSessionCompact` (lines 97-100), `onTurnComplete` (109-113), the turn.complete handler
  (149-154).
- Spike pattern, proven live on 2.1.347:
  ```ts
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined) $.clock.after(RETRY_MS, () => void crossBoundary($).catch(log))
    return result
  })
  // compact loop: try { await $.session.compact({ instructions }) } catch { await $.clock.sleep(RETRY_MS) }
  ```

Behaviour (design section 5):

- turn.complete, main loop (`e.agentId === undefined`):
  - Run the existing `onTurnComplete` as today.
  - When `e.isAborted` is true, call `stallIfPending($)` and stop. That sets attention to
    `boundary before <next> — type to continue` when `mayCompact` is not null.
  - Otherwise `$.clock.after(BOUNDARY_DELAY_MS, () => void failOpen($, 'boundary', () => crossBoundary($, store)))`.
  - Branch on the event in register.tsx. Never pass `isAborted` down as a boolean
    parameter.
- `store` is how boundary.ts reaches the atom without importing register.tsx. Build it in
  register.tsx from the existing helpers:
  ```ts
  export type ProgressStore = {
    refreshed: () => Promise<ProgressState>   // refreshBound($) then read($, progress)
    patch: (patch: Patch) => Promise<ProgressState>   // commit($, patch)
    afterCompact: () => Promise<void>   // onSessionCompact($)
  }
  ```
- `crossBoundary($, store)`:
  1. `state = await store.refreshed()`; `next = mayCompact(state)`.
  2. Return when `next === null` or `state.crossing === crossingKey(state.view.run, next)`.
     `crossingKey(run, next)` is `${run}:${next}`: without the run id, a second run in the same
     process would be acked at a boundary that the guard then refuses to compact.
  3. `await store.patch({ crossing: crossingKey(...) })`.
  4. `outcome = await compactOutcome($, store, next)`. It returns `null` when the boundary
     cleared mid-retry: stop, with no submit.
  5. `submitted = await retried($, store, next, () => $.prompt.submit({ text: continuePrompt(state.view.run, next, outcome) }))`.
  6. When the submit was exhausted, set the stall attention.
- `compactOutcome`:
  - `tokens = (await $.session.usage()).context.tokens`. When `tokens !== undefined && tokens < COMPACT_FLOOR_TOKENS`,
    return `not compacted: context ${tokens} below ${COMPACT_FLOOR_TOKENS}`.
  - Exactly 120000 compacts.
  - A `usage` rejection is logged through `failOpen` and treated as absent tokens, so the
    mod compacts.
  - Otherwise run `retried(() => $.session.compact({ instructions: COMPACT_INSTRUCTIONS(runId, next, ledger) }))`.
  - On success, call `store.afterCompact()` and return `outcomeOf(result)`.
  - On exhaustion, return `not compacted: compaction refused` when the atom's `attention`
    equals `WORKING` (DC-P1 (a)), else `not compacted: compaction failed`.
- `outcomeOf(result)`:
  - `result.skip !== undefined` → `not compacted: compaction skipped`.
  - Both `tokensBefore` and `tokensAfter` are numbers → `compacted ${before}->${after}`.
  - Otherwise → `compacted`.
  - Error text never reaches an outcome.
- `retried($, store, next, attempt)` returns a tagged union, never a boolean:
  `{ kind: 'done', value } | { kind: 'cleared' } | { kind: 'exhausted' }`.
  - Make up to `MAX_COMPACT_TRIES` attempts.
  - Before every attempt, the first included,
    `mayCompact(await store.refreshed()) !== next` → `cleared`. Before each retry,
    `await $.clock.sleep(BOUNDARY_DELAY_MS)` comes first.
  - A rejection goes to the next try. Log the first and the last rejection with
    `failOpen`-style debug text, so no error is swallowed silently.
- `continuePrompt(runId, next, outcome)` is the four pinned lines, `\n`-joined. It holds no
  `--policy`.
- `COMPACT_INSTRUCTIONS` keeps the run id, the ledger path and the next phase verbatim. The
  ledger path is `<runsDir>/<run-id>.md` from `state.runsDir.path`.
- `stallText(next)` = `boundary before ${next} — type to continue`. Name it `STALL_TEXT` as
  a function constant, or `stallText`.
- `BoundaryHost = Host & { session: { compact, usage }, prompt: { submit }, clock: { after, sleep } }`
  is declared in boundary.ts. Do not widen `Host` in bind.ts.

Test rig for boundary-cross.test.tsx: the Part 5 fixture, plus

```ts
import { expect, mock, test } from 'claude-code/testing'
const clock = mock.clock(on)          // { now, advance(ms), set, settle, sleep }
on('session.usage', () => ({ value: { context: { tokens: usageTokens, window: 1_000_000 } } }))
on('session.compact', (_, e) => compactAnswer(e))   // { messages: e.messages, tokensBefore, tokensAfter } | { skip } | { deny }
on('prompt.submit', (_, e) => { submitted.push(e.text); return e })
const turnComplete = (extra = {}) => ({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer', text: '', ...extra })
```

- Drive with `await $.classic.PostToolUse(bash() as never)` (acks and caches the entrypoint),
  then `await $.turn.complete(turnComplete() as never)`, then
  `await clock.advance(BOUNDARY_DELAY_MS)` / `clock.settle()`.
- **First, probe** with one throwaway test how a stubbed `session.compact` makes
  `$.session.compact` reject. Try `{ deny }` first, since a throwing stub is skipped.
  Keep the working form, and delete the probe.
- To simulate a crossing by the orchestrator mid-retry, swap the ledger lines and bump the
  listed entry's `mtimeMs`, so the refresh gate reads it again.

### TDD steps

1. RED `hooks/progress/boundary-cross.test.tsx` — Given an acked boundary and 412000
   tokens, when the turn completes and 250 ms pass, then `session.compact` ran once and one
   prompt was submitted. That prompt equals the four pinned lines, with run `demo`, next
   `implementation` and outcome `compacted 412000->81000`. Fails: nothing is scheduled.
2. GREEN — `ProgressStore`, `crossBoundary`, `compactOutcome` (no floor yet), `outcomeOf`,
   `retried`, `continuePrompt`, the turn.complete wiring. No `crossing` guard and no abort
   branch yet.
3. RED — outcomes:
   - 119999 tokens → no compaction, and the prompt says
     `not compacted: context 119999 below 120000`.
   - 120000 → it compacts.
   - Usage with no `tokens` → it compacts.
   - `{ skip }` → `not compacted: compaction skipped`.
   - Only `tokensBefore` → `compacted`.
   - The submitted text never contains `--policy`.

   Fails: there is no floor gate.
4. GREEN — the floor gate.
5. RED — retries:
   - `compact` rejecting 3 times then succeeding → one submit after 3 sleeps.
   - Rejecting 40 times with attention `working` → the prompt says
     `not compacted: compaction refused`. With attention `waiting on you` →
     `not compacted: compaction failed`.
   - The ledger crossed mid-retry → no submit.
   - Submit rejecting 40 times → the status line ends with
     `boundary before implementation — type to continue`.

   Fails: the exhausted and cleared paths are not distinguished.
6. GREEN — the `retried` union paths, the refused/failed rule (DC-P1), and the stall on an
   exhausted submit.
7. RED — `isAborted: true` → no compaction, and the status shows the stall text. A second
   `turn.complete` in the same process → `compact` ran once. Fails: with no abort branch
   and no `crossing` guard, both compact.
   Boundary cleared while the compaction ran (the ledger is crossed inside the stubbed
   `session.compact`) → no submit.
8. GREEN — `stallIfPending`, the `crossing` check, and the abort branch in register.tsx.
   Then GUARD: a second run `demo2`, same process, same `next`, after `demo` crossed →
   `compact` ran twice. It fails when the guard compares `next` alone: prove it on a temp copy.
9. GUARD — the null cases:
   - A turn end with no pending boundary does nothing. That includes an orchestrator
     crossing in the same turn: the ledger's last record is `BOUNDARY-CROSSED`.
   - Same-shape reload: ack first, then set a closure flag that makes every further
     `printenv` spawn fail, then the turn ends → it still compacts, from the cached
     `entrypoint`.
   - `envelope: null` (`$.session.end` after the ack) → no compaction.

   They pass after step 8: `mayCompact` is null with no boundary, with a null envelope,
   and reads the cached `entrypoint` without spawning.
10. REFACTOR — functions ≤ 20 lines, nesting ≤ 2, `$`-helpers as `function` declarations.

### Gate

- `claude plugin validate . && claude plugin test .`
- `bash scripts/ci.sh` (once, outside the sandbox, before the commit)

### Commit

`feat(progress): compact and continue the run at a boundary turn end`

## Part 7 — Run skill: stop, cross, join

### Context

Edit `skills/run/SKILL.md` and `hooks/reorient-after-compact.sh`. Create
`test/boundary-prose.test.js` (CommonJS; it uses `sliceProse` and `TO_END` from
./helpers/region-slice, as test/driver-contract.test.js does).

Every pinned text comes from "Common context" above. SKILL.md is 828 lines. Edit each spot
in place, and keep every existing heading and numbered-step opener byte-equal: other suites
slice on them. These are the openers to keep:

- `0-driver. `, `0a. `, `^1b. `.
- `### Run-record tokens`.
- `## Phase walk (driven by Resolution.effective[])`.
- `1. **Necessity probe (auto-skip).**`.
- `## Rebuild after compaction`, `1. **The ledger outranks the summary.**`,
  `2. **Re-derive the Resolution.**`.
- `## Done`, `**Driver hand-off.**`, `**Closed run.**`.
- `## Write cadence and the single-writer rule`.
- `## Review cadence — engine vs working-style`.

Edits, by location:

1. §0 0a (line 27):
   - Also strip `--boundaries <continue|compact|split>`, held for 1b.
   - Also strip `--join <run-id>`: it routes to the join path. Any other flag or brief text
     beside `--join` is dropped, with one line naming what was dropped. `--policy` is the
     exception: it is kept for the join.
2. 1b (line 63): add `[--boundaries <mode>]`, forwarded only when parsed. Name the new
   `Resolution.boundaries: { mode, before: [s1, s2, s3] }`.
3. A new **Join** block right after 0a. Design section 6 steps 1-6:
   1. `run-ledger.sh locate --run <run-id>`. Empty → STOP `no open run <run-id>`; driven,
      write `BLOCKED resolve`.
   2. Read the LAST `RESOLVE:` line. Re-run 0b, 1 and 1b with its flags minus `--policy`,
      plus the joining `--policy`. Load memory and intention as at 1c.
   3. Instead of `open`, the pinned join call. Fill `SESSION:` per DC-P3 (a).
   4. The pinned exit-3 STOP. Never `close`.
   5. Rebuild steps 3-6: run-state, then walk from `next`.
4. Step 4 (line 135): when `Resolution.boundaries.mode` is not `continue`, the same Bash call
   also appends the `SESSION:` line per DC-P3 (a). The `BOUNDARIES:` line already arrives
   through `<Resolution.record[] lines>`. In `continue` nothing changes: no extra line and
   no extra call (R1).
5. `### Run-record tokens` (line 197): add `BOUNDARIES:`, `BOUNDARY(<next>):`,
   `BOUNDARY-CROSSED(<next>):`, `BOUNDARY-PASSED(<next>):` and `SESSION:`. Say that
   `BOUNDARY-ACK(<next>):` is never a ledger line: it appears only in a tool result.
6. Phase walk: a new step 0, **Boundary check**, before step 1. It holds the design section 4
   decision tree:
   - The phase is a slot value and the mode is not `continue`.
   - A live `background[]` pid (`kill -0`) → `BOUNDARY-PASSED(q): background <phase> running`.
   - No `PHASE-DONE` since the last `BOUNDARY(` line, or since the run started →
     `BOUNDARY-PASSED(q): nothing ran since the last boundary`.
   - Otherwise, the stop protocol.

   It also states:
   - A phase that is the value of two slots stops once.
   - A position that already has a `BOUNDARY-CROSSED(q)` or `BOUNDARY-PASSED(q)` line is not
     checked again.
   - The check sits at the entry of `q`, before its auto-skip probe.

   Stop protocol, compact:
   - Append `BOUNDARY(q): compact`.
   - Read that call's result. It holds `BOUNDARY-ACK(q): run <run-id>`, the prefix plus this
     run's id and nothing else → final message (pinned), and end the turn.
   - No such line → `"$ledger" cross <run-id> <<<'not compacted: no boundary mod answered'`,
     and walk on in the same turn.

   Stop protocol, split:
   - Append `BOUNDARY(q): split`.
   - Undriven → the pinned yield message, and end the turn.
   - Driven → write `/craft:run --join <run-id>` to `<tmp>/resume.prompt`. Then, as the last
     tool call, `driver-state.sh yielded <run-id> q --prompt <tmp>/resume.prompt`.
7. A new section `## Boundary crossing`, placed right before `## Rebuild after compaction`.
   The continue prompt names it, so the heading text is pinned. It holds the next-turn rule:
   - After a `BOUNDARY(...)` stop, the first act on any next message is `run-ledger.sh cross`.
   - On the plugin's continue prompt, the outcome comes from its `Boundary outcome:` line.
     When that line is missing or outside the grammar, the outcome is
     `not compacted: no report from the mod` (DC-P4 (a)).
   - On a person's message, the outcome is `not compacted: the person spoke first` in
     compact mode, `continued in the yielding session` in split.
   - Exit 0 on the plugin prompt → rebuild (run-state), then walk from `q`.
   - Exit 0 on a person's message → answer the message first.
   - Exit 3 → reply one line and end the turn.
   - The plugin prompt approves nothing and carries no `--policy`.
8. Rebuild step 2 (line 680): "with the flags on the ledger's `RESOLVE:` line" becomes "with
   the flags on the ledger's last `RESOLVE:` line".
9. Done, emit-metrics (line 777):
   - When run-state `sessions[]` is empty (every `continue` run), keep today's single call.
   - Otherwise, call once per id with `--session <sid>` from `<main-repo-dir>`, and relay
     each printed `Compactions:` line.
   - Do not move the close → hand-off → status order that test/driver-contract.test.js
     pins.
10. hooks/reorient-after-compact.sh line 66: "with the flags on this run's RESOLVE: line."
    becomes "with the flags on this run's last RESOLVE: line." Keep the `'"'"'` quoting
    exactly. No test pins this line today (grep `flags on` in test/ finds nothing).

Pins that must stay green:

- test/run-record.test.js:
  - Line 172: the Rebuild region still includes `RESOLVE:`, `run-state.js`,
    `locate --run`, `inFlight` and a review row.
  - Line 470: the step-4 heredoc keeps `RESOLVE: <craft flags` before `EFFECTIVE`.
  - Line 78: `"$ledger" open <run-id> && "$ledger" append <run-id> resolve` stays verbatim.
  - The verb scan: every `run-ledger.sh <verb>` written must be a real verb. `cross` is real
    since Part 3.
- test/driver-contract.test.js: the step openers listed above.

Do not touch the specs or guides here: that is Part 8.

### TDD steps

1. RED `test/boundary-prose.test.js` — the walk:
   - Given the Phase walk region, then step 0 names `BOUNDARY-ACK(`,
     `not compacted: no boundary mod answered`, `BOUNDARY-PASSED(`,
     `nothing ran since the last boundary`, `background <phase> running`, and the pinned
     compact final message.
   - It holds the pinned yield message and `driver-state.sh yielded`.

   Fails: none of it exists.
2. GREEN — walk step 0 + the stop protocols.
3. RED — the `## Boundary crossing` section exists before `## Rebuild after compaction`. It
   names `run-ledger.sh cross`, `the person spoke first`,
   `continued in the yielding session`, `no report from the mod` and "approves nothing".
   Fails: the section is missing.
4. GREEN — the section.
5. RED — join and session:
   - The §0 region holds `--join <run-id>`, the pinned join call
     (`"$ledger" cross <run-id> <<<'joined' && "$ledger" append <run-id> resolve`), both
     STOP reasons and `SESSION:`.
   - Step 4 names `SESSION:` for a mode other than `continue`.
   - 0a names `--boundaries`.

   Fails: these are absent.
6. GREEN — 0a, the Join block, step 4, 1b, the tokens list.
7. RED — last RESOLVE and metrics:
   - The Rebuild step-2 region includes `last \`RESOLVE:\` line`.
   - hooks/reorient-after-compact.sh includes `last RESOLVE: line`.
   - The Done region names `sessions[]` and `--session <sid>`.

   Fails: the old wording.
8. GREEN — Rebuild step 2, the reorient line, Done metrics.
9. REFACTOR — re-read the touched regions for one idea per sentence. Run the prose lint on
   SKILL.md: `node engine/bin/prose-lint.js --gate advisory -- skills/run/SKILL.md`.

### Gate

- `node --test test/boundary-prose.test.js test/run-record.test.js test/driver-contract.test.js test/hooks.test.js`
- `bash scripts/ci.sh` (once, outside the sandbox, before the commit)

### Commit

`feat(run): stop, cross and join at phase boundaries`

## Part 8 — Specs and guides

### Context

Edit `docs/contributing/specs/run-record.md`, `docs/contributing/specs/driver.md`,
`docs/guides/customizing.md`, `docs/guides/ask-relay.md`, `test/run-record.test.js` and
`test/boundary-prose.test.js` (Part 7 created it).

run-record spec:

- "Run directory" block (lines 52-62): add the line
  `<run-id>.crossings/  one empty file per crossed boundary, claimed by cross with set -C; removed by close`.
- "Token vocabulary" (line 74):
  - "Eight more fixed, greppable tokens" becomes "Thirteen more …".
  - Add five table rows, each with its regex and its emitter:

    | Token | Regex | Emitter |
    |---|---|---|
    | `BOUNDARIES:` | `^BOUNDARIES: (compact\|split) before=…$` | `record[]`, §0 step 4 |
    | `BOUNDARY(<next>):` | `^BOUNDARY\(([a-z][a-z0-9-]*)\): (compact\|split)$` | walk step 0 |
    | `BOUNDARY-CROSSED(<next>):` | the outcome grammar | `run-ledger.sh cross` |
    | `BOUNDARY-PASSED(<next>):` | the two reasons | walk step 0 |
    | `SESSION:` | `^SESSION: ([0-9a-f][0-9a-f-]{7,63})$` | §0 step 4 and join |

  - Add one sentence: `BOUNDARY-ACK(<next>):` lives only in a tool result, never in the
    ledger.
- "Write cadence" (line 200): the verb list, five backticked verbs joined by slashes
  (open, append, defer, verdict, close), gains cross before close. Add a numbered item for
  `cross`: precondition, claim, line, pointer rewrite, exits 0/2/3, the claim released on a
  failed append.
- The `close` item says it also removes the crossing claims.
- **R4 — one writer** (line 224) stays byte-equal: the mod writes nothing.

driver spec:

- State dir layout table: add the row `resume.prompt | craft | the join prompt of a yielded run, every bare --policy token stripped`.
- Status grammar: add `yielded  = "YIELDED " run-id " " phase       run-id = ^[a-z0-9][a-z0-9-]*$`.
  Add a sentence: a reader treats an unknown verb as a stop of the entry.
- Exit codes:
  - The verb list gains `yielded <run-id> <next> --prompt <file>`.
  - Row 3 covers `finished`, `yielded`. Rows 4 and 5 cover `finished`, `blocked`, `yielded`.
- Write order: `resume.prompt`, then `status`.
- Write order and atomicity: append the pinned driver paragraph verbatim.
- Add a sentence: before it starts the next session of a yielded entry, the driver removes
  `status` and `resume.prompt` (one state dir per entry).

customizing guide:

- Precedence list (line 295): add `--boundaries`.
- After "Long sessions — auto-compaction" (line 433), add a `### Phase boundaries — --boundaries / pipeline.boundaries` subsection:
  - The three modes, the default `continue`, and where the three cuts sit.
  - `compact` compacts at a boundary only above 120000 context tokens.
  - A `claude -p` or SDK session walks on uncompacted.
  - `split` hands over to `/craft:run --join <run-id>` in a new session in the same
    directory. Approvals do not carry over.
  - A stalled boundary shows `boundary before <next> — type to continue`.

ask-relay guide: one sentence in "Run it" (line 105) or "Edge behaviour" (line 172). A
session joined with `/craft:run --join <run-id>` prints the run-key through
`run-ledger.sh cross` before it asks anything, so its first relayed question already names
the run.

Pins that move:

- test/run-record.test.js line 436 checks that the spec includes that verb list, written
  as five backticked verbs joined by slashes. The pinned string gains the backticked
  cross verb between verdict and close.
- `NEW_TOKENS` (lines 22-30) gains `'BOUNDARIES:'`, `'BOUNDARY('`, `'BOUNDARY-CROSSED('`,
  `'BOUNDARY-PASSED('` and `'SESSION:'` at the END. `RUN_SKILL_TOKENS = NEW_TOKENS.slice(0, 4)`
  stays as it is.

test/driver-contract.test.js line 104 checks the grammar phrases and exit rows `| 0 |` to
`| 5 |`. Both stay green (GUARD).

### TDD steps

1. RED `test/run-record.test.js` — move the line 436 pin and extend `NEW_TOKENS`. Fails: the
   spec has neither the new verb list nor the five tokens.
2. GREEN — run-record spec: the verb list, the `cross` item, the `close` sentence, the token
   rows and count, the `.crossings/` line.
3. RED `test/boundary-prose.test.js` — spec pins:
   - The run-record spec "R4 — one writer" region still says `The compaction hooks only read.`
     and holds `.crossings/`. (The R4 half is a GUARD: it passes as-is.)
   - The driver spec's "Write order and atomicity" region holds the pinned paragraph
     verbatim, and the `YIELDED ` grammar line, and `resume.prompt`.
   - Its exit table names `yielded`.

   Fails on the driver half.
4. GREEN — the driver spec edits.
5. RED — guide pins:
   - customizing.md names `--boundaries`, `pipeline.boundaries`, `120000`, `claude -p` and
     `/craft:run --join`.
   - ask-relay.md names `--join` and `run-ledger.sh cross`.

   Fails: absent.
6. GREEN — the guide edits.
7. REFACTOR — the prose lint on the two guides:
   `node engine/bin/prose-lint.js --gate advisory -- docs/guides/customizing.md docs/guides/ask-relay.md`.
   Check that the markdown tables still render: the cells use `\|`.

### Gate

- `node --test test/run-record.test.js test/boundary-prose.test.js test/driver-contract.test.js`
- `bash scripts/readme-drift.sh && bash scripts/design-lint.sh`
- `bash scripts/ci.sh` (once, outside the sandbox, before the commit)

### Commit

`docs(specs): describe phase boundaries in the run-record and driver specs and the guides`

## Coverage map

Requirements:

| Req | Part(s) | Proof |
|---|---|---|
| R1 `continue` unchanged | 1, 2, 7 | `applyBoundaries(…, 'continue')` leaves `record` byte-equal (1). pipeline-resolve adds no `BOUNDARIES:` line (2). The skill writes no `SESSION:` and no boundary line in `continue` (7). The mod's `mayCompact` is `null` with no boundary (5). |
| R2 explicit `BOUNDARY(<next>): <mode>` token | 2, 5, 7 | run-state `pendingBoundary` only on the last record (2). The ack predicate reads it (5). Walk step 0 writes it after a green phase (7). |
| R3 crossed once | 3, 6 | `set -C` claim, twice and concurrent rows (3). The `crossing` guard; a second turn end never compacts twice (6). |
| R4 never silent; refused, skipped or failed still continues | 5, 6, 7 | Entrypoint allow-list (5). Outcomes, stall text, abort branch (6). `no boundary mod answered` walk-on (7). |
| R5 the prompt approves nothing | 6, 7 | The submitted text holds no `--policy` (6). The crossing section says it approves nothing (7). |
| R6 join binds and races once | 3, 7 | `cross` prints the run-key and `locate --transcript` binds; one winner under concurrency (3). Join steps (7). |
| R7 driven split yields | 4, 7 | `YIELDED`, `resume.prompt` stripped, order, exits 3, 4, 5 (4). Walk step 0 calls it last (7). |
| R8 joined flags from `RESOLVE:` | 7 | The join reads the last `RESOLVE:` minus `--policy`. Rebuild and reorient read the last `RESOLVE:`. |
| R9 metrics per session | 2, 7 | `sessions[]` (2). Done per-session calls (7). |
| R10 never a lost or fourth boundary | 1, 7 | Cut table rows + property lens (1). Two-slot position stops once; checks at the entry of `q` (7). |
| R11 no crossing while `HARNESS-BG` lives | 7 | Walk step 0 `background <phase> running`. |
| R12 docs agree | 7, 8 | Skill pins (7). Spec and guide pins (8). |

Test-strategy items:

| Design test-strategy item | Part |
|---|---|
| boundaries.test.js: default, single skips, review+refactoring, all block 4, inserted per block, reorder, property lens | 1 |
| pipeline-resolve-main.test.js: precedence, bad value exit 2, `continue` adds no record, other modes exactly one | 2 (pure half in 1) |
| manifest.test.js: three values accepted, others refused | 1 |
| run-state.test.js: pendingBoundary last-record rule, cleared by a crossing, other run between, sessions order + warning, lastSession null rules | 2 |
| run-progress.test.js: `boundary`, `lastSession` mirror | 2 |
| driver-state(-main).test.js: grammar, order, exit 3, exit 4, exit 5 | 4 |
| Script rows 1-13 (`cross` happy, not waiting, twice, concurrent, control refusals, accept rows, outside grammar, locate binding, pointer mtime, session-id arg, read-only ledger releases the claim, `close` removes `.crossings/`, symlinked `.crossings`) | 3 (in test/run-ledger-cross.test.js) |
| Mod ack rows (all three conjuncts, other context kept, seven no-ack rows) | 5 |
| Mod entrypoint rows (once, none without a boundary, `unreadable` cached) | 5 |
| Mod cross rows (null predicate, aborted, same-shape reload, null envelope) | 6 |
| Mod compaction rows (floor below/at, counts, N rejections then success, give-up refused + stall, cleared mid-retry, second turn end, no `--policy`) | 6 |
| Docs pins: tokens, `BOUNDARY-ACK(` prefix, join step, next-turn rule, `yielded` row, driver turn-end paragraph, last `RESOLVE:`, R4 unchanged | 7 (skill), 8 (specs and guides) |
| readme-drift and design-lint stay green | 8 gate (and every part's ci.sh) |
| Live check + `claude -p` check; the live check records O1 | Before the merge, on the worktree plugin, by the orchestrator (design "Live check"). No part runs it. |
| O2 and O4 probes | Interactive probes, by the orchestrator. The design is safe under either answer, so no part waits for them. |
| One real run in `compact`, one in `split` | After the merge. Each needs a token estimate and the owner's OK. |

The design names `test/driver-contract.test.js` and `test/craft-run.test.js` as homes for the
docs pins. test/craft-run.test.js tests the run-repo helper, not prose. The new pins
therefore go in `test/boundary-prose.test.js`. `test/driver-contract.test.js` keeps its
existing pins as guards.
