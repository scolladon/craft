# Plan — boundaries-on-context-size

> Source: design doc `docs/contributing/design/boundaries-on-context-size.md` · Rulings
> `R-814 to R-823`
>
> The plan is the implementation script AND the knowledge handoff. Part agents start with zero
> context: whatever a part block omits is paid later as agent rediscovery. `plan-lint.sh` enforces
> the schema below — the plan phase cannot close without it.

## Sizing rules

- Every part costs a full agent lifecycle, so it must earn it. No standalone test-only part for
  feature code. Test-infra-only and docs-only parts are standalone.
- A part lands in ~100 tool calls: at most ~5 RED→GREEN cycles and 6 files in `### Context`. A
  backticked path there is a file the part creates or edits. Read-only paths are in plain text.

## Shape

```
 1 projection ──▶ 2 mod ──▶ 3 skills ──▶ 4 spec, guide, changelog
 (engine/src)     (hooks)   (prose + pins)  (prose + pins)

 ledger lines ─▶ cutCandidate ─▶ view.candidate ─▶ mod: size ≥ 250000 ─▶ BOUNDARY-DUE(review-c2): …
                                                                           │ walk: next call
                                                                           ▼
                                      CYCLE(review): c2 dims=… since=…  +  BOUNDARY(review-c2): compact
                                                                           │ from here, the existing protocol
                                                                           ▼
                                                              ack, compaction, cross, rebuild, cycle 2
```

| # | Part | Requirements | Needs |
|---|---|---|---|
| 1 | The candidate projection | R1 (place), R3, R4, R7 | — |
| 2 | The mod offers a size cut | R1 (size), R2, R7, R8, R9 | 1 |
| 3 | The run and review skills | R3, R5, R6 | 2 |
| 4 | The spec, the guide and the changelog | documents R1 to R9 | 3 |

Parts run one after the other, on one working tree. Parts 3 and 4 both add tests to
test/boundary-prose.test.js. Merging them makes 8 files, over the limit, and the spec describes what
the skill does. The overlap warning of plan-lint is expected.

The size cut is on in every `compact` run from the merge. No flag, no manifest key, no opt-in
(R-817, R-823). Do not add one. Do not bump a version: no release is cut before one real run has
passed on it.

## Rules for every part

- Work in the worktree only. Start each Bash command with `cd <worktree> &&`. Write files with the
  Edit and Write tools: the sandbox refuses a write to the worktree from Bash. The git index is
  outside the sandbox too, so `git add` and `git commit` need the sandbox bypass. Stage explicit
  paths only.
- `git diff` and `git show` always take `--no-ext-diff`, with paths written literally, no shell
  variable.
- **Full gate:** `nice -n 19 bash scripts/ci.sh`, outside the sandbox (its tests listen on sockets),
  once per part, just before the commit. Stage the new files first: some checks list files through
  git. Send the output to a file under `$TMPDIR` and read back the failing lines only.
- **One heavy command at a time.** Nothing else heavy runs beside the gate. A red
  engine/test/relay/relay-daemon.bin.test.js, or a red test that asserts elapsed time, is re-run
  alone two or three times before it is believed. If it passes alone, run the gate once more.
- **`scripts/ci.sh` does not run the mod tests.** The CI workflow runs them in a step of its own.
  The exact command, from the worktree root, is `claude plugin validate . && claude plugin test .`.
  It starts no session, needs no credential, and works inside the sandbox (the two
  "network-outbound" denials are harmless). CI pins claude 2.1.347; the local one may be newer.
  There is no `tsc` step in this repository: do not invent one. `validate` ends with "Validation
  passed with warnings"; those warnings are old. Baseline: 103 pass, 0 fail.
- No phase number, part number, ruling, doctrine, requirement or backlog id in source, tests, skills
  or the guide. test/source-hygiene.test.js greps for `R-814`-like ids, `Part <n>`, `P<n>`, `R<n>`,
  `T<n>`, `F<n>`. In `hooks/` and `engine/src/` the match on `p<n>` ignores case: no variable named
  `p1`. The words "mutation" and "mutant" are refused in skills, in the specs and in the customizing
  guide; in engine/src only the phrase "equivalent mutant" passes.
- No suppression directive. No swallowed error: in the mod use `failOpen`, which logs.
- Functions of 20 lines or less, nesting of 2 or less, named constants, no boolean parameter, no
  `any`.
- Test titles are `Given …, when …, then …`, the body is arrange, act, assert, the subject is `sut`.
- A `GUARD` test passes when it is written. Never break code to see it fail.
- Do not touch a relay or Slack file, `BACKLOG.md`, scripts/run-ledger.sh, engine/src/run-state.js
  or engine/src/boundaries.js. The design needs no change there.

## Contract, fixed for all parts

| What | Exact value |
|---|---|
| Key | a phase id of the run, or `review-c<N>` with N from 2 up |
| Offer | `BOUNDARY-DUE(<key>): run <run-id> — context <tokens>` (em dash, tokens with no separator) |
| Cycle line | `CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>` |
| Order in the cutting append | the `CYCLE(review):` line, then `BOUNDARY(review-c<N>): compact`, both with phase column `review-c<N>` |
| Threshold | `CUT_THRESHOLD_TOKENS = 250_000`: 249999 is silent, 250000 speaks |
| Floor of the three slots | `COMPACT_FLOOR_TOKENS = 120_000`, unchanged |
| `cross` of a crossed, late or misnamed key | exit 3, nothing written |

New engine and mod exports are **internal**: none joins the barrel engine/src/index.js. The
user-visible surfaces are the two tokens and the key. The run skill (part 3), the run-record spec
and the customizing guide (part 4) document them.

## Readings of the design

The design fixes each name and string above. It leaves the points below open. Parts 1 to 4 were
tried in a throwaway copy of the tree with these choices, and the RED reasons below are the ones
seen there.

- Planner choice: `judged` is never reset by a ledger refresh, although `crossing` is. The design
  says "judged once". The field holds only the last key, so a later run that reuses the same id in
  the same process misses one offer at most.
- Planner choice: the run-state guard for `review-c2` lands in part 1, beside the function that
  builds the key, not with the skills.
- Planner choice: the `CYCLE(review):` entry of the token list in test/run-record.test.js lands in
  part 4, because that list is checked against the spec, not the skill.
- Planner choice: the `CYCLE(review):` line takes the phase column `review-c<N>`, because it goes in
  the same `append <run-id> <q>` call as its boundary line.
- Planner choice: section 11 gives exact text only for the size-cut paragraph and the resume row.
  The other sentences are composed here, and their exact text is in parts 3 and 4.
- Planner choice: the `autoCompactWindow` sentence is a bullet of the guide's "Phase boundaries"
  section. The "Long sessions" section and its recommendation stay as they are.

## Part 1 — The candidate projection

### Context

Create or edit:

- `engine/src/cut-candidate.js` (new)
- `engine/src/run-progress.js`
- `engine/test/cut-candidate.test.js` (new)
- `engine/test/run-progress.test.js`
- `engine/test/run-state.test.js`

**Signature.** ESM, pure, no I/O. Internal: imported by run-progress.js only.

```js
/**
 * @param {string[]} ids effective phase ids, in order
 * @param {{ record: string }[]} records the run's records, from recordsForRun
 * @param {{ inFlight: { phase: string }[], next: string|null, findings: { cycle: number }[] }} state
 *   the state of deriveRunState (inFlight holds objects there, not the strings of the view)
 * @returns {string | null} the position where the run could be cut now
 */
export function cutCandidate(ids, records, state)
```

It imports `PHASE_ID` (`'[a-z][a-z0-9-]*'`, a pattern string) and `PHASE_START_RE` (group 1 is the
phase) from engine/src/run-state.js, which already exports both.

**Rule 1, the position.** First match wins.

| # | Ledger state | Key |
|---|---|---|
| 1 | no record matches `^BOUNDARIES: compact before=<id>(,<id>)*$` | null |
| 2 | no phase in flight | `next` |
| 3 | one phase in flight, and the LAST record is its `PHASE-START` | that phase |
| 4 | only `review` in flight, with findings, and the last record that opens with `FINDINGS(` or `GATE(review):` is exactly `GATE(review): green` | `review-c<highest findings cycle + 1>` |
| 5 | anything else, two phases in flight included | null |

**Rule 2, the dropped keys.** The position becomes null when it is:

- an id up to the last of `workspace`, `requirements`, `design` present in `ids`, inserted phases
  included;
- one of the slots, read from the `BOUNDARIES:` record, not recomputed with boundaryCuts;
- the id just before a slot in `ids` (`planning`, `refactoring` in the default pipeline);
- a key with a `BOUNDARY-CROSSED(<key>):` or `BOUNDARY-PASSED(<key>):` record.

A slot value can be `end` (no phase left): it is no id, so nothing special is needed.

**Shape that kept every function short.** `captures(records, regex)` gives group 1 of each matching
record (it serves the slots and the settled keys). `isRoundClosed(records)`,
`nextCycleKey(records, findings)`, `positionKey(records, state)`, `briefPhases(ids)` and
`phasesBeforeSlots(ids, slots)` are the others. Two traps:

- Test `findings.length === 0` before `isRoundClosed`. `Math.max()` of nothing gives
  `review-c-Infinity`. And once a finding exists, a round record exists, so `findLast(…)` needs no
  optional chaining.
- End with `return closed.includes(key) ? null : key`. A null key falls through as null; an extra
  `key === null` test can never change the result.

**run-progress.js.** `projectProgress(lines, runId)` at line 148 already holds `records`, `ids` and
`state`. Add `candidate: cutCandidate(ids, records, state)` after `boundary` (line 163), and
`@property {string | null} candidate the position where the run could be cut now` in the
`ProgressView` typedef, before `lastSession` (line 36).

**The Stryker mutation run covers engine/src later.** Anchor both regexes and test each anchor, both
sides of each condition, and each literal. A mutant that no test can kill gets a comment on its line
or just above, only when proven:
`// equivalent mutant (<what changes>): <proof that no input shows it>`. None is expected here. Test
titles hold no raw control character.

**Test host facts.** `node --test`, `import assert from 'node:assert/strict'`. Seeded random numbers
are in engine/test-helpers/seeded-random.js: `seeded(seed)` returns a function,
`oneOf(items, random)` picks. Let the tests go through the real state, with this helper:

```js
function candidateOf(sut, records, ids = IDS) {
  const lines = records.map((record) => `${RUN_ID} x ${record}`);
  const { state } = deriveRunState(lines, RUN_ID, { effective: ids.map((id) => ({ id })) });
  return sut(ids, recordsForRun(lines, RUN_ID), state);
}
```

`IDS` = workspace, requirements, design, decisions, planning, implementation, review, refactoring,
validation, architecture, documentation, lessons, impact-triage, propose, integrate. `COMPACT` =
`BOUNDARIES: compact before=implementation,review,validation`. `between(q)` = `COMPACT` then a
`PHASE-DONE(<id>): ok` for each id before q. `inReview(...records)` = `between('review')`, a
`PHASE-START(review): <iso>`, then the records. A `FINDINGS` record needs its full form to count:
`FINDINGS(code): c1 /f/code.c1.json n=1`.

run-state.test.js has `DEFAULT_IDS` (line 18), `makeResolution` and `NO_AWAITING_RESOLUTION` (line
558). Put the new test after the `BOUNDARY(review): continue` one (line 593). A ledger with no
`AWAITING(propose):` line raises a warning, so start the lines with
`demo resolve AWAITING(propose): none`.

### TDD steps

1. RED — `cut-candidate.test.js`, "between phases" rows: `between('decisions')` → `decisions`; an
   `auto-skip: architecture — evaluated unnecessary (no edits)` last → `documentation`; every phase
   done → null; no `BOUNDARIES:` record (a `continue` run) → null; a `split` record → null; a note
   that quotes the compact record → null; the compact record with trailing text → null. Fails:
   `Cannot find module …/cut-candidate.js`.
   GREEN — the compact-record test, then `next` when nothing is in flight, else null.
2. RED — one phase started, last record its `PHASE-START(lessons)` right after a
   `PHASE-DONE(documentation)` → `lessons`. Fails: null, because a phase is in flight.
   GUARD, before the GREEN — a note after the `PHASE-START` → null; from `between('architecture')`,
   `documentation` started, then `architecture` started last → null (`architecture` is first in
   `ids`, so only the "one phase" test can stop it); the same two in the other order → null. They
   pass: any phase in flight gives null.
   GREEN — row 3 of rule 1.
3. RED — inside review: findings c1 then green → `review-c2`; a note after the green → `review-c2`;
   a note that quotes a `FINDINGS(code): c9 …` after the green → `review-c2`; `GATE(design): red`
   after the green → `review-c2`; nine cycles then green → `review-c10`; findings c2 then c1 then
   green → `review-c3`. Fails: null, because the last record starts no phase.
   GUARD, before the GREEN — red after a green; findings after the green; green with no findings;
   findings with no gate; `GATE(design): green` after the findings; a note that quotes the green
   gate; `refactoring` in flight after a closed round. Each → null. They pass: nothing but a
   `PHASE-START` gives a key yet.
   GREEN — row 4 of rule 1.
4. RED — dropped keys, each → null: `implementation`, `review`, `validation` (slots); `planning`,
   `refactoring`; `workspace`, `requirements`, `design`; an inserted `bench` between `requirements`
   and `design`; `requirements` with no `design` in the ids; `workspace` with neither; `lessons`
   with a crossed record; `lessons` with a passed record; `review-c2` with a crossed record. Fails:
   each returns its own key.
   GUARD, before the GREEN — `review-c2` crossed, then findings c2 and a green → `review-c3`; a note
   that quotes `BOUNDARY-CROSSED(lessons): …` → `lessons`; ids that start at `decisions`, just
   started → `decisions`. They pass: nothing is dropped yet.
   GREEN — rule 2.
5. RED — `run-progress.test.js`: `impacts-and-cycles.md` through `readFixture`, cut before its
   `PHASE-DONE(review)`, plus `demo review GATE(review): green` and
   `demo resolve BOUNDARIES: compact before=implementation,review,impact-triage` → `candidate` is
   `review-c3`; the same lines with no `BOUNDARIES:` line → `candidate` is null. Fails: `candidate`
   is undefined in both.
   GREEN — the view field, its import and its typedef line.
6. GUARD — property lens in `cut-candidate.test.js`: 3000 seeded ledgers (random skips, an inserted
   `bench`, `compact` or `split` with slots from `boundaryCuts(ids)`, a random walked prefix, then
   up to 5 random records). Each result is null, an id of the run that is no slot, or `review-c<N>`
   with N above every recorded cycle; it matches `^[a-z][a-z0-9-]*$`; a `split` ledger gives null.
   Also assert that the sample holds each of the three kinds, so the lens is not empty. It passes:
   rules 1 and 2 are complete.
7. GUARD — `run-state.test.js`: phases before `review` done, `review` started, findings c1, green,
   then `demo review-c2 CYCLE(review): c2 dims=code since=abc1234` and
   `demo review-c2 BOUNDARY(review-c2): compact` → `pendingBoundary` is
   `{ next: 'review-c2', mode: 'compact' }`, `inFlight` is `review`, `next` is `refactoring`,
   `warnings` is empty. It passes: the key is inside the phase grammar, and run-state ignores the
   cycle line.
8. REFACTOR — names, JSDoc header ("where a compact run could be cut now, besides its three slots.
   Pure: no I/O."), functions under 20 lines.

### Gate

```
node --test engine/test/cut-candidate.test.js engine/test/run-progress.test.js engine/test/run-state.test.js
claude plugin validate . && claude plugin test .
nice -n 19 bash scripts/ci.sh
```

The mod imports run-progress.js, so its 103 tests must stay green. Nothing else heavy runs beside
the gate. A red engine/test/relay/relay-daemon.bin.test.js or a red elapsed-time test is re-run
alone before it is believed.

### Commit

`feat(engine): project where a compact run could be cut between its slots`

## Part 2 — The mod offers a size cut

### Context

Create or edit:

- `hooks/progress/boundary.ts`
- `hooks/progress/register.tsx`
- `hooks/progress/state.d.ts`
- `hooks/progress/due.test.tsx` (new)
- `hooks/progress/boundary-cross.test.tsx`

**Goal.** In the main-loop Bash path of `classic.PostToolUse`, after the ledger refresh, the mod
adds one line to that call's result: the ack when a `compact` boundary waits, as today, or else the
offer when the run stands at a candidate and its context is large. Below the threshold, nothing at
all.

**What exists.** `register.tsx`: the hook runs `onBash($, e)`, then `next(e)`, returns early for a
sub-agent (`e.agent_id !== undefined`), and ends with `return acked($, result)` (lines 141 to 157
and 189). `boundary.ts`: `pendingCompactNext` (23), `mayCompact` (32), `needsEntrypoint` (37),
`entrypointOf` (41, spawns `printenv`, 2 s limit), `ackLine` (53), `withAck(result, runId, next)`
(57), `BoundaryHost` (71), `crossingKey(run, next)` = `<run>:<next>` (125), `contextTokens($)` (163,
not exported, logs a failure as `craft: usage: …`), `belowFloor` (171). `Host`, `Patch`, `CLOSED`
and `failOpen($, event, fn)` come from hooks/progress/bind.ts. bind.ts does not change: it casts the
engine's view to `ProgressView`, so `candidate` reaches the mod as soon as the type names it.

**Changes in `state.d.ts`.** `ProgressView` gains `candidate: string | null`, before `lastSession`.
`ProgressState` gains `judged: string | null`, after `crossing`.

**Changes in `boundary.ts`.**

| Symbol | Shape |
|---|---|
| `CUT_THRESHOLD_TOKENS` | `250_000`, exported |
| `DUE_PREFIX` | `'BOUNDARY-DUE'`, exported |
| `heldView(state)` | internal: `state.view`, or null when the run is `CLOSED` or the last `SESSION:` id is not this session's. The two tests come from `pendingCompactNext`, which becomes `heldView` plus its boundary test |
| `unjudgedCandidate(state): string \| null` | exported: `candidate` of `heldView(state)`, or null when `state.judged` equals its `crossingKey` |
| `isCutWorthy(tokens: number \| undefined): tokens is number` | exported: defined, and at or above the threshold |
| `dueLine(runId, key, tokens): string` | exported: the offer of the contract table |
| `withLine(result, line)` | replaces `withAck`: same body, but it takes the finished line |
| `UsageHost` | exported type: `Host` plus `session.usage()`; `BoundaryHost` builds on it |
| `contextTokens($: UsageHost)` | now exported |

`mayCompact`, `needsEntrypoint`, `belowFloor`, `COMPACT_FLOOR_TOKENS` and the whole turn-end path
keep their behaviour.

**Changes in `register.tsx`.** `EMPTY` gains `judged: null`. `SHAPE` becomes `'progress-5'`: the
shape of the atom changed. `acked` becomes `answered` = `(await ackFor($)) ?? (await dueFor($))`,
inside the same `failOpen($, 'boundary', …)`, then `withLine` when there is a line.
`outlivesTurn($)` fills `entrypoint` once and tells whether it is `CLI_ENTRYPOINT`; the ack path
uses it too, still only when `needsEntrypoint` says so. The end state of the offer:

```ts
async function dueFor($: Ctx & UsageHost): Promise<string | null> {
  const state = await read($, progress)
  const key = unjudgedCandidate(state)
  if (key === null || state.view === null) return null
  await commit($, { judged: crossingKey(state.view.run, key) })
  const tokens = await contextTokens($)
  if (!isCutWorthy(tokens) || !(await outlivesTurn($))) return null
  return dueLine(state.view.run, key, tokens)
}
```

The order matters: ledger facts, then the size, then the entrypoint, so a run that never gets large
never spawns `printenv`. `judged` is written before the size is read, whatever the answer, and holds
the last key only. Nothing resets it. It is no file and no ledger line: the mod never writes the
ledger.

**Test host facts.** The kit is imported from claude-code/testing: `test('…', async ($, on) => …)`,
`expect`. A stub is `on('<service>', (_, e) => ({ value }))`; `{ deny: '<text>' }` makes the call
throw. Each test file carries its own `rig`; copy the one of boundary.test.tsx (stubs for
`process.run`, `fs.exists`, `fs.list`, `fs.read`, `ui.status`, `ui.log`, `classic.SessionStart`,
`classic.PostToolUse`) and add `on('session.usage', …)` that returns
`{ value: { context: { tokens, window: 1_000_000 } } }`, or a `context` with no `tokens`, or a
denial. Count its calls and the `printenv` spawns, and keep the logs. More facts:

- The mod re-reads the ledger only when the `size` or the `mtimeMs` of its `fs.list` entry changes.
  Bump one when a test changes the lines. An empty listing means the run is closed.
- A sub-agent call never binds the session. Call
  `$.classic.SessionStart({ ...ENVELOPE, source: 'startup' })` first.
- The added text is `(result as { additionalContext?: string[] }).additionalContext`, undefined when
  there is none.
- Two hooks run with `Promise.all` interleave, and both can add the same line. That is accepted; two
  keys are not.
- Ledger of most tests: an `EFFECTIVE:` line with workspace, design, decisions, planning,
  implementation, review, refactoring, validation, lessons, propose;
  `BOUNDARIES: compact before=implementation,review,validation`; `SESSION: <id>` with the id of the
  transcript path; a `PHASE-DONE` for each phase before `review`; `PHASE-START(review)`;
  `FINDINGS(code): c1 /f/code.c1.json n=2`; `GATE(review): green`. Its key is `review-c2`.

boundary-cross.test.tsx: `pendingState()` (line 190) is a full `ProgressState` literal, so add
`judged: null` to it. `crossAt(on, $, behaviour, lines)` (133) runs a whole crossing,
`prompt(run, next, outcome)` (105) builds the expected message. Its rig already stubs
`session.usage` at 412000.

### TDD steps

1. RED — `due.test.tsx`: a closed round and 300000 tokens → the context is exactly
   `['BOUNDARY-DUE(review-c2): run demo — context 300000']`; with text from another hook, that text
   stays first; a sub-agent call at the candidate gets nothing and the main-loop call after it gets
   the offer. Fails: the context is undefined, or holds only the other hook's text.
   GUARD, before the GREEN — a waiting `BOUNDARY(review-c2): compact` (with its `CYCLE(review):`
   line) → exactly the ack line for `review-c2`. It passes: the ack already takes any phase-shaped
   key.
   GREEN — `candidate` in the type, `DUE_PREFIX`, `dueLine`, `withLine`, `UsageHost`, exported
   `contextTokens`, and `answered` with a `dueFor` that reads `view.candidate` and the size, and
   returns null for an undefined size.
2. RED — 249999 tokens → no context, and `printenv` not spawned. Fails: the offer is there with
   `context 249999`.
   GUARD, before the GREEN — 250000 → the offer; no token count → nothing; `session.usage` denied →
   nothing, and a log line that starts with `debug|craft: usage:`; a `continue` ledger (no
   `BOUNDARIES:` line) and a `split` one → nothing, and `session.usage` not called. They pass: any
   known size makes an offer, and those ledgers have no candidate.
   GREEN — `CUT_THRESHOLD_TOKENS` and `isCutWorthy`.
3. RED — a second Bash call after an offer → nothing, and `session.usage` called once in all; a key
   judged at 249999, then the context grows to 300000 → still nothing, and one call in all. Fails:
   the second call gets the offer.
   GUARD, before the GREEN — after an offer, findings c2 and a green → `BOUNDARY-DUE(review-c3)`;
   two calls in one `Promise.all` → the set of added lines is the one `review-c2` offer. They pass:
   nothing is remembered yet.
   GREEN — `judged` in the type and in `EMPTY`, `SHAPE` `'progress-5'`, `unjudgedCandidate`, and the
   `commit` before the size read.
4. RED — entrypoint `sdk-cli` → nothing; `printenv` exits 1 → nothing; a last `SESSION:` line of
   another session → nothing, and `session.usage` not called; the run closed after `SessionStart`
   read its candidate (empty listing) → nothing. Fails: each gets the offer.
   GREEN — `heldView`, shared with `pendingCompactNext`, and `outlivesTurn`, shared with the ack
   path.
5. GUARD — `boundary-cross.test.tsx`: a ledger that waits at `BOUNDARY(review-c2): compact` → one
   compaction, and the submitted prompt is `prompt('demo', 'review-c2', 'compacted 412000->81000')`.
   It passes: the turn end takes the key as it is.
6. REFACTOR — `withAck` and `acked` are gone from both files (grep), imports are sorted as the file
   does, no cast on `tokens`.

### Gate

```
claude plugin validate . && claude plugin test .
nice -n 19 bash scripts/ci.sh
```

Expected: 0 fail, and more than 103 pass. Nothing else heavy runs beside the gate. A red
engine/test/relay/relay-daemon.bin.test.js or a red elapsed-time test is re-run alone before it is
believed.

### Commit

`feat(progress): offer a size cut from 250000 context tokens`

## Part 3 — The run and review skills

### Context

Edit:

- `skills/run/SKILL.md`
- `skills/review/SKILL.md`
- `test/boundary-prose.test.js`
- `test/run-ledger-cross.test.js`

The mod now adds `BOUNDARY-DUE(<key>): run <run-id> — context <n>` to a tool result. This part tells
the walk what to do with it, and what a run cut inside review writes and reads back. Prose only: no
script and no engine change. The review commands of the opencode and pi adapters point at the skill
and restate nothing, so they do not change.

**Text, exact.** Find each anchor by its words; the line numbers are those before this part. Wrap at
about 100 columns.

*Run skill, walk step 0.* After the fenced block that ends with
`"$driver" yielded <run-id> <q> --prompt <tmp>/resume.prompt` (line 326), before step 1, with the
3-space indent of the step:

> **Size cut, `compact` only.** Between the slots you check nothing and you write nothing. When the
> context is large, the mod adds one line to the result of a ledger append:
> `BOUNDARY-DUE(<key>): run <run-id> — context <n>`. `<key>` is a phase id of this run, also when
> its `PHASE-START` line is already written, or `review-c<N>`, the start of review cycle N. Take the
> offer when the line names this run, `<key>` is the work you start next, and no agent you spawned
> is still out: in the very next call, run the stop protocol of `compact` with `<key>` as `<q>`.
> Otherwise ignore the line. For `review-c<N>`, the same append first writes
> `CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>`: the dimensions cycle N relaunches, and the
> `HEAD` the reviewers of the previous cycle read.

*Run skill, "Run-record tokens".* One row after the `BOUNDARY-CROSSED(<next>)` row (line 269), and
one sentence after the `BOUNDARY-ACK(<next>):` sentence (line 271):

> | `CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>` | walk step 0, first line of the append that cuts the run inside `review` |

> `BOUNDARY-DUE(<key>):` is never one either: it appears only in the tool result of another ledger
> append.

*Run skill, "Boundary crossing".* A paragraph after the one that ends "because a late message would
then take a later stop." (line 826):

> After a size cut inside `review`, `<next>` is `review-c<N>`, not a phase id. To walk on from it is
> to re-enter the in-flight `review` phase at the fan-out of cycle N.

*Run skill, the `review` row of the resume table* (line 909). The second cell becomes:

> The current cycle is the highest `c<N>` on a `CYCLE(review):` or `FINDINGS` line. Its dimensions
> are the `dims` of its `CYCLE` line, or all of them when it has none. A dimension of that cycle
> with no `FINDINGS` line for it is re-spawned: the run was cut before the fan-out, or a compaction
> right after the fan-out returned dropped the reviewer output before it was persisted. With a
> `since`, it reads `<since>..HEAD`, its last findings file and the `RULED-OUT` lines. For the
> others, reload `findings[]`, the fix commits of `git log` and the `RULED-OUT` lines.

*Review skill, step 2.* The bullet that opens "After a compaction, a dimension with no `FINDINGS`
line" (line 58) becomes:

> After a compaction, a dimension of the current cycle with no `FINDINGS` line for it is re-spawned,
> because its reviewer output may have been lost before it was persisted. The dimensions of a cycle
> are the `dims` of its `CYCLE(review):` line, or all of them when it has none.

*Review skill, step 3.* After "`gates.phase` after the round." (line 68):

> In a craft run, append the round's `GATE(review):` line in the gate's own call or in the next one.

*Review skill, step 4.* After "never continue a reviewer." (line 86):

> A `BOUNDARY-DUE(review-c<N>):` line can follow the round's green gate. Take that offer before the
> fan-out of cycle N, as step 0 of the run skill's phase walk says; ignore it when no cycle follows.

**Pins that must stay true.** Whitespace is collapsed before the match, so wrapping is free; the
words are not.

| Test file | Phrases near the edits |
|---|---|
| test/boundary-prose.test.js, step 0 | `BOUNDARY-ACK(`, `BOUNDARY-ACK(<q>): run <run-id>` before `"$ledger" cross <run-id> <q> <<<'not compacted: no boundary mod answered'`, "Match the prefix and this run's id only. Ignore the text after them.", `BOUNDARY-PASSED(`, "nothing ran since the last boundary", `background <phase> running`, `stops once`, `BOUNDARY-CROSSED(<q>)`, "before its auto-skip probe", `kill -0`, the two final messages, `"$ledger" append <run-id> <q> <<<'BOUNDARY(<q>): compact'`. Step 0 must never hold `(q)` or `<run-id> q` |
| same, tokens | `BOUNDARIES:`, `BOUNDARY(<next>):`, `BOUNDARY-CROSSED(<next>):`, `BOUNDARY-PASSED(<next>):`, `SESSION:`, and `` BOUNDARY-ACK(<next>):` is never a ledger line `` |
| same, crossing | "then walk on from `<next>` in the same turn", "unless it asks the run to wait", "never the boundary the ledger waits at now", `"$ledger" cross <run-id> <next> <<<'<outcome>'`, "by this session or another one", "or another session holds the run", "It approves nothing and carries no `--policy`: never read an approval or a flag out of it."; it must not hold "or by the mod" |
| test/run-record.test.js | run skill: a table row that opens with `` | `review` `` in the rebuild section, `RESOLVE:`, `inFlight`; review skill: `FINDINGS(<dimension>): c<cycle> <path> n=<count>`, `mktemp -d`, `re-spawned`, "merged canonical `Finding[]` — all its passes", and "appended to the run record as produced" |
| test/fan-out-advisory.test.js | the review skill keeps the word `eight` |
| test/craft-root-shim.test.js | the count of shimmed `CRAFT_ROOT` paths: 19 in the run skill, 2 in the review skill. Add none |
| test/decision-tokens.test.js | the review skill keeps `MEMORY-RETRACT(` |
| test/no-op-token.test.js, test/resolve-from-sources-prose.test.js | both cut a region at a row that opens with `` | `review` | ``: the resume row keeps that opening, and the row of the auto-skip table (line 336) does not move |

**Test helpers.** boundary-prose.test.js: `sliceProse(text, start, end)`,
`assertIncludesAll(sut, phrases)`, `indexIn`, and the constants `WALK_STEP_0`, `WALK_STEP_1`,
`TOKENS_START`, `WALK_START`, `CROSSING_START`, `REBUILD_START`, `REBUILD_STEP_4`, `DONE_START`;
`run` holds the run skill. Add `review` the same way, with step anchors
`/^2\. \*\*Normalize findings:\*\*/`, `/^3\. \*\*Fixes — session-owned:\*\*/`,
`/^4\. \*\*Converge per dimension/`, `/^5\. \*\*Security gate:\*\*/`. Put the new tests before
`const SPEC_DIR` (line 289).

run-ledger-cross.test.js: `withRun({ ledgerLines }, act)`, `runLedger(cwd, args, input)`,
`ledgerOf`, `linesOf`, `crossingLines`, `crossingsOf`, `VALID_OUTCOME`. `runLedger` spawns the
script, which runs git, with the pinned environment of `pinnedGitEnv` (lesson 002). Use it. A direct
spawn, if one is needed, takes `env: pinnedGitEnv()` and never `process.env`.

### TDD steps

1. RED — step 0 holds ``**Size cut, `compact` only.**``, "you check nothing and you write nothing",
   the offer line, "`review-c<N>`, the start of review cycle N", the three conditions ("the line
   names this run", "`<key>` is the work you start next", "no agent you spawned is still out"), "in
   the very next call, run the stop protocol of `compact` with `<key>` as `<q>`" and "Otherwise
   ignore the line". A second test: "For `review-c<N>`, the same append first writes
   `CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>`" and "the `HEAD` the reviewers of the previous
   cycle read". The token list names the `CYCLE(review):` row and "`BOUNDARY-DUE(<key>):` is never
   one either". Fails: `missing: …`, no text names an offer or a cycle line.
   GREEN — the paragraph of step 0, the row and the sentence of the token section.
2. RED — the crossing section holds "After a size cut inside `review`, `<next>` is `review-c<N>`"
   and "re-enter the in-flight `review` phase at the fan-out of cycle N". The `review` resume row
   (slice from `` | `review` | The current cycle `` to `` | `validation` / `architecture` | ``)
   holds "the highest `c<N>` on a `CYCLE(review):` or `FINDINGS` line", "the `dims` of its `CYCLE`
   line, or all of them when it has none", "A dimension of that cycle with no `FINDINGS` line for it
   is re-spawned", "With a `since`, it reads `<since>..HEAD`" and "`RULED-OUT` lines". Fails: the
   section names phases only, and the row re-spawns every dimension with no line.
   GREEN — the crossing paragraph and the row.
3. RED — review skill: step 2 holds "`CYCLE(review):` line" and "re-spawned"; step 3 holds
   "`GATE(review):` line in the gate's own call or in the next one"; step 4 holds
   "`BOUNDARY-DUE(review-c<N>):`", "before the fan-out of cycle N" and "ignore it when no cycle
   follows". Fails: `missing: …` for each, the skill names neither token.
   GREEN — the three review edits.
4. GUARD — `run-ledger-cross.test.js`, with `demo review-c2 BOUNDARY(review-c2): compact` last:
   `cross demo review` → exit 3, ledger unchanged, no crossings directory; `cross demo review-c2`
   twice → 0 then 3, one crossing line, one claim file `review-c2`; `review-c2` crossed, then
   `BOUNDARY(review-c3): compact` appended through the script, and a late `cross demo review-c2` →
   exit 3, with the `review-c3` line still last. They pass: `cross` compares the name it gets with
   the last record, and the key is inside its grammar.
5. REFACTOR — read the two skills once as a cold reader: the stop protocol is stated once, the offer
   points at it.

### Gate

```
node --test test/boundary-prose.test.js test/run-record.test.js test/run-ledger-cross.test.js test/fan-out-advisory.test.js test/craft-root-shim.test.js test/no-op-token.test.js test/source-hygiene.test.js
node engine/bin/prose-lint.js --gate blocking -- skills/run/SKILL.md skills/review/SKILL.md
nice -n 19 bash scripts/ci.sh
```

Nothing else heavy runs beside the gate. A red engine/test/relay/relay-daemon.bin.test.js or a red
elapsed-time test is re-run alone before it is believed.

### Commit

`feat(run): take a size cut between the slots and resume a review at its cycle`

## Part 4 — The spec, the guide and the changelog

### Context

Edit:

- `docs/contributing/specs/run-record.md`
- `docs/guides/customizing.md`
- `CHANGELOG.md`
- `test/boundary-prose.test.js`
- `test/run-record.test.js`

The code and the skills are done. This part describes them. Each "nothing" and "no" below was
checked against the code: the mod adds no line under 250000, and `continue` and `split` runs have no
candidate.

**run-record.md, exact text.** Three edits.

*After the token table*, the line "`BOUNDARY-ACK(<next>):` lives only in a tool result, never in the
ledger." (line 99) becomes:

> In the three `BOUNDARY` rows, `<next>` is a phase id of the run, or `review-c<N>` for the start of
> review cycle N. `BOUNDARY-ACK(<next>):` and `BOUNDARY-DUE(<key>):` live only in a tool result,
> never in the ledger.

*Last bullet of the "greppable only" list*, before `## Compaction survival` (line 173):

> - `CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>` — emitted by the run skill's walk step 0, only
>   when a size cut stops the run inside `review`. It is the line just before that append's
>   `BOUNDARY(review-c<N>): compact`, which stays the last record. `dims` are the dimensions that
>   cycle N relaunches. `<sha>` is the `HEAD` that the reviewers of cycle N−1 read, so the delta of
>   cycle N is `<sha>..HEAD`. The review row of the skill's resume table reads the line.

*Write cadence, item 5* (line 225). Its opening becomes:

> **`cross <run-id> <next>`, at a boundary.** A boundary is one of the three slots or a size cut.
> Reads one outcome line on stdin, …

The count "Thirteen more fixed, greppable tokens" (line 77) counts the regex table. `CYCLE(review):`
gets no row there, so the count stays.

**customizing.md, exact text.** In "Phase boundaries" (line 528):

- "A run has three boundaries, where it can stop" (530) → "A run has three fixed boundaries, where
  it can stop".
- After "phase left after it does nothing." (534), same paragraph: "A `compact` run can also be cut
  between them, where its context is large."
- The 120000 bullet (560) becomes the three bullets below.

> - At the three fixed boundaries, `compact` compacts from 120000 context tokens up. Below that the
>   session still ends its turn, then goes on uncompacted and the ledger records why.
> - Between them, `compact` also cuts the run where it holds 250000 context tokens or more: at the
>   entry of a phase after `design`, or at the start of a review cycle after the first. The entry of
>   the phase just before a fixed boundary is left out, because that boundary compacts right after
>   the phase. Below that nothing shows: no pause and no line in the ledger. The size has no
>   setting. `continue` and `split` runs get no size cut.
> - With `autoCompactWindow: 233000`, Claude Code compacts the session at 200000 tokens, before a
>   size cut can be offered.

In "Run progress" (605), "The mod reads the run ledger and never writes it. It acts on the session
only at …" becomes:

> The mod reads the run ledger and never writes it. In a `compact` run it adds one line to a tool
> result, to acknowledge a boundary or to offer a size cut. It acts on the session only at a
> `compact` boundary, where it compacts and submits the message that continues the run.

**CHANGELOG.md**, last bullet of `### Changed` under `## [Unreleased]` (after line 20). No new
version heading, no version bump:

> - In Claude Code with mods on, a `compact` run also compacts between its three fixed boundaries,
>   where its context holds 250000 tokens or more: at the entry of a phase after `design`, or at the
>   start of a review cycle after the first. Below that size nothing changes.
>   `--boundaries continue` turns it off; see `docs/guides/customizing.md`.

One line in the file, as its neighbours.

**Left as they are:** docs/contributing/specs/driver.md, the released sections of the changelog, the
older design docs, the adapters.

**Pins that must stay true.**

| Test file | Phrases near the edits |
|---|---|
| test/boundary-prose.test.js, guide | in "Phase boundaries": `--boundaries`, `pipeline.boundaries`, `120000`, `claude -p`, `/craft:run --join`, `continued in the yielding session`, "Once another session has joined, the old one can no longer take the run back", "boundary before <next> — type to continue", `pipeline: { boundaries: continue }`, `/craft:run --boundaries continue`, "continues by itself after the compaction", "While it compacts, the status line reads `waiting on you — <phase>`"; the `compact` row says "This is the default." and the `continue` row does not |
| same, spec | R4 paragraph: "The compaction hooks only read."; `<run-id>.crossings/`; the `SESSION:` row: `{7,63})?$` and "empty for a session with no id" |
| test/run-record.test.js, spec | "appended in the tool call that produces it or in the orchestrator's very next tool call"; `` `open`/`append`/`defer`/`verdict`/`cross`/`close` ``; "exit 3, nothing written" in the cadence section; the words `snapshot`, "buffered in-session" and "once per phase boundary" stay out |
| test/no-op-token.test.js, test/fold-followups.test.js, test/lessons-prose.test.js, test/discovered-impacts.test.js | find the greppable list by the line "The tokens below are greppable only", and check that no regex row names a token of that list. Keep that line, add no row |
| test/auto-compaction-docs.test.js | in "Long sessions": `autoCompactWindow`, `233000`, `--settings`, both hook names, "never writes" |
| test/run-progress-docs.test.js | in "Run progress": `■`, `` `next` ``, "waiting on you", "waiting on background", "mods", `craft <run-id>`; the word "pane" stays out |

**Test helpers.** `NEW_TOKENS` in run-record.test.js (line 22): add `'CYCLE(review):'` at the END,
because `RUN_SKILL_TOKENS` is its first four. In boundary-prose.test.js, `runRecordSpec`,
`customizingGuide`, `BOUNDARIES_GUIDE_START`, `PROGRESS_GUIDE_START` and `SPEC_NEXT_H2` exist. Add
anchors for `/^---$/` (end of "Run progress"), `/^## Token vocabulary/`,
`/^The tokens below are greppable only/` and `/^## Write cadence/`. Put the new tests before
`const boundaryModeRow`.

No new doc file, so the counts in the README do not move.

### TDD steps

1. RED — `NEW_TOKENS` gains `CYCLE(review):`; a new spec test wants the "live only in a tool result"
   sentence with both tokens and "`<next>` is a phase id of the run, or `review-c<N>`" in the
   vocabulary, and the full `CYCLE(review):` shape with `<sha>..HEAD` after the "greppable only"
   line. Fails: `expected CYCLE(review): in the Token vocabulary region`, and `missing: …`.
   GREEN — the first two spec edits.
2. RED — the cadence section holds "**`cross <run-id> <next>`, at a boundary.**" and "one of the
   three slots or a size cut". Fails: it says "at a phase boundary".
   GREEN — item 5.
3. RED — the "Phase boundaries" section holds "A run has three fixed boundaries", "At the three
   fixed boundaries, `compact` compacts from 120000 context tokens up", "250000 context tokens or
   more", "at the entry of a phase after `design`", "at the start of a review cycle after the
   first", "Below that nothing shows", "`continue` and `split` runs get no size cut" and
   "`autoCompactWindow: 233000`". Fails: `missing: A run has three fixed boundaries`.
   GREEN — the three edits of that section.
4. RED — the "Run progress" section holds "adds one line to a tool result" and "It acts on the
   session only at a `compact` boundary". Fails: the first phrase is missing.
   GREEN — the mod paragraph.
5. GUARD — `CHANGELOG.md` gets its bullet; test/release-discipline.test.js passes before and after,
   because no heading moves.
6. REFACTOR — read each new sentence against the code of parts 1 and 2, the "no" and "nothing" ones
   first.

### Gate

```
node --test test/boundary-prose.test.js test/run-record.test.js test/auto-compaction-docs.test.js test/run-progress-docs.test.js test/no-op-token.test.js test/fold-followups.test.js test/lessons-prose.test.js test/discovered-impacts.test.js test/release-discipline.test.js test/source-hygiene.test.js
node engine/bin/prose-lint.js --gate blocking -- CHANGELOG.md docs/guides/customizing.md
node engine/bin/intention-lint.js $(bash scripts/living-corpus.sh)
node engine/bin/readme-drift.js
nice -n 19 bash scripts/ci.sh
```

`readme-drift.js` prints nothing when it is clean. Nothing else heavy runs beside the gate. A red
engine/test/relay/relay-daemon.bin.test.js or a red elapsed-time test is re-run alone before it is
believed.

### Commit

`docs(guides): describe the size cuts in the guide, the run-record spec and the changelog`
