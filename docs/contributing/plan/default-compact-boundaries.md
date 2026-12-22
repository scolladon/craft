# Plan — default-compact-boundaries

> Source: design doc `docs/contributing/design/default-compact-boundaries.md` · Rulings `R-775, R-776, R-777, R-778`
> Already landed, do not redo: the four rulings, the `Superseded by` mark on R-767, D-20's evidence.
> Three parts, in order, on one working tree. Backticked paths are the files a part edits; the
> read-only ones are in plain text.

R-776 (a driven run takes the same default) needs no code: nothing branches on `CRAFT_DRIVER_STATE`
in the mode resolution, and docs/contributing/specs/driver.md already describes the `compact` turn
end. Do not add a branch for it.

| Requirement | Part |
|---|---|
| R1, R2, R3 | 1 |
| R7 (no session id) | 2 |
| R4, R5, R6, R8 | 3 (the guide states them; the code and its tests exist) |

## Part 1 — compact is the default, continue stays silent

### Context

Edit:

- `engine/src/boundaries.js`
- `engine/test/boundaries.test.js`
- `engine/test/pipeline-resolve-main.test.js`

`DEFAULT_BOUNDARY_MODE` does two jobs in boundaries.js:

- line 74, `resolveBoundaryMode(flagMode, manifestMode)`: `return { mode: flagMode ?? manifestMode ?? DEFAULT_BOUNDARY_MODE };`
- line 85, `applyBoundaries(resolution, mode)`: `if (mode === DEFAULT_BOUNDARY_MODE) return { ...resolution, boundaries };`

No other file imports the constant. Signatures do not change.

Public surface: `SILENT_BOUNDARY_MODE` is **internal** (no `export`). `DEFAULT_BOUNDARY_MODE` stays
exported. No new exported symbol, so no surface gate applies.

Tests to extend:

- boundaries.test.js, section `resolveBoundaryMode`: the default pin is at line 132 (title ends
  "then it returns continue"). The two record-line pins at 171 (`compact`) and 183 (`continue`)
  stay unchanged.
- pipeline-resolve-main.test.js line 1318: the default pin. Helpers in that file:
  `makeCaptureIo()`, `writeTmp(name, text)`, `pipelinePath`. The manifest form to copy is in the
  next test: `writeTmp('split.md', '---\npipeline:\n  boundaries: split\n---\nbody\n')`.
- Expected record line: `BOUNDARIES: compact before=implementation,review,validation`.

test/hermetic-suite.test.js runs pipeline-resolve-main.test.js as a child: it is red while that file is.

### TDD steps

1. RED — `boundaries.test.js:132`, retitled "Given neither flag nor manifest, when
   resolveBoundaryMode runs, then it returns compact", expects `{ mode: 'compact' }`.
   Fails: the code returns `continue`.
2. RED — `pipeline-resolve-main.test.js:1318`, retitled "Given no --boundaries flag and no manifest
   value, when main runs, then the mode is compact and one BOUNDARIES record is output": mode
   `compact`, and the `BOUNDARIES:` lines of `record` deep-equal the one line above.
   Fails: mode is `continue`, with no such line.
3. GREEN — in `boundaries.js`, add `const SILENT_BOUNDARY_MODE = 'continue';`, set
   `DEFAULT_BOUNDARY_MODE = 'compact'`, and compare with `SILENT_BOUNDARY_MODE` at line 85. All
   three edits go together: the constant alone also turns the pins at 171 and 183 red.
4. GUARD — `boundaries.test.js`: "no flag and a manifest continue" gives `{ mode: 'continue' }`;
   "a flag continue and a manifest compact" gives `{ mode: 'continue' }`. They pass: the `??` chain
   already reads flag, then manifest.
5. GUARD — `pipeline-resolve-main.test.js`: `--boundaries continue` with no manifest, then the
   manifest `pipeline: { boundaries: continue }` (the exact one-line form the guide will show) with
   no flag. Each: exit 0, mode `continue`, no `BOUNDARIES:` line. They pass after step 3, through
   `SILENT_BOUNDARY_MODE`.
6. REFACTOR — none expected.

### Gate

```
node --test engine/test/boundaries.test.js engine/test/pipeline-resolve-main.test.js
```

### Commit

`feat(run): compact at phase boundaries by default`

## Part 2 — an empty SESSION line is a session with no id

### Context

Edit:

- `engine/src/run-state.js`
- `engine/test/run-state.test.js`
- `test/run-ledger-cross.test.js`
- `docs/contributing/specs/run-record.md`
- `skills/run/SKILL.md`
- `test/boundary-prose.test.js`

**The bytes.** With no `$CLAUDE_CODE_SESSION_ID`, the run skill pipes `SESSION: ` into
scripts/run-ledger.sh `append`. It reads with `IFS= read -r` and trims nothing. Checked with `od -c`:
the line is `demo resolve SESSION: \n`, the trailing space kept. So the empty form is `SESSION: `
with the space. `SESSION:` without it is not written by craft and stays malformed.

**The code.** run-state.js:32 is `const SESSION_RE = /^SESSION: ([0-9a-f][0-9a-f-]{7,63})$/;`.
It feeds two places: `PREFIX_CHECKS` (line 258, the `malformed SESSION record` warning) and
`sessionIds` (line 277, `SESSION_RE.exec(record)?.[1] ?? null`). Making the group optional
(`…{7,63})?$`) removes the warning, and `?.[1]` is then `undefined`, so `sessionIds` still gives
`null`. No other code change. Checked on a throwaway copy: the existing `run-state` tests stay green.

**Every reader of a null last session.** After `[valid id, empty]`, `sessions` is `[valid id]` and
`lastSession` is `null`. It already is today; only the warning goes.

| Reader | Null last session after a valid id | Change |
|---|---|---|
| engine/src/run-state.js `boundaryFields` | held by a session with no id | warning gone |
| engine/src/run-progress.js line 164 | passes `state.lastSession` and `state.warnings` through | none |
| hooks/progress/boundary.ts line 28 `mayCompact` | `null`: no ack, the run walks on | none |
| `skills/run/SKILL.md` rebuild step 3 (line 854) and hooks/reorient-after-compact.sh line 69 | matches only a session with no id | none |
| `skills/run/SKILL.md` Boundary crossing (line 816) | "names another session": a caller with an id appends its own line | none |
| scripts/run-ledger.sh `require_holding_session` (lines 51, 493) | refuses `continued in the yielding session`, exit 3 | none |
| `skills/run/SKILL.md` Done (line 950) | one metrics call per id in `sessions[]`; a single call when it is empty | wording |
| engine/src/observability/metrics-emit-main.js | does not read the ledger's `SESSION:` lines | none |

All agree: the old holder no longer holds the run.

**Do not change** `SESSION_RECORD_PATTERN` in scripts/run-ledger.sh. With an optional group, an
empty record would equal a caller with no id and let it through. That outcome is for `split` only,
and run-ledger-cross.test.js pins the refusal for both cases (`FOREIGN_HOLDERS`, lines 163-169).

Helpers:

- run-state.test.js, lines 605-660: `sessionLine(id)`, `SESSION_8`, `RUN_ID`,
  `NO_AWAITING_RESOLUTION`. Assert on warnings that start with `malformed SESSION`, never on an
  empty list: a ledger with no AWAITING line adds its own warning.
- run-ledger-cross.test.js: `withRun({ ledgerLines }, (run) => …)`, `linesOf(file)`,
  `run.ledgerPath`, `runLedger(run.main, args, stdin, env)`.
- boundary-prose.test.js: `sliceProse`, `sliceRegion` (add it to the import from
  test/helpers/region-slice.js), `run`, `runRecordSpec`, `DONE_START`, `TO_END`.

Public surface: no new exported symbol. The surface that moves is the token row in
`docs/contributing/specs/run-record.md` line 97.

### TDD steps

1. RED — `run-state.test.js`: "Given one SESSION line with an empty id, when deriveRunState runs,
   then sessions is empty, lastSession is null and no SESSION warning is given". Fails: warnings
   hold `malformed SESSION record: SESSION: `.
2. RED — same file: "Given a valid SESSION line then one with an empty id, when deriveRunState runs,
   then lastSession is null, the valid id is kept and no SESSION warning is given". Fails on the
   same warning; the other two assertions already hold.
3. GREEN — make the group of `SESSION_RE` optional. Reword the `sessionIds` doc comment: null for an
   empty id or a malformed record.
4. GUARD — `run-state.test.js`: the record `SESSION:` with no trailing space
   (`'demo resolve SESSION:'`) still warns `malformed SESSION record: SESSION:`. Passes: the regex
   needs the space.
5. GUARD — `run-ledger-cross.test.js`: piping `'SESSION: \n'` to `['append', 'demo', 'resolve']`
   leaves `'demo resolve SESSION: '` as the last ledger line. Passes: `append` trims nothing. It
   protects the byte step 3 relies on. Also retitle the `FOREIGN_HOLDERS` case "the last session
   record is malformed" to "the last session record has an empty id"; its data stays.
6. RED — `boundary-prose.test.js`, two pins. The `SESSION:` row of the run-record token table
   (find the line that starts with a pipe, a space, a backtick and `SESSION:`) includes
   `{7,63})?$` and `empty for a session with no id`. The Done section includes
   `a run whose sessions have no id`.
   Fails: the row has the old regex, and Done says "every `continue` run".
7. GREEN —
   - `run-record.md:97`: the token cell becomes `SESSION: <session-id, empty for a session with no id>`,
     the regex cell `^SESSION: ([0-9a-f][0-9a-f-]{7,63})?$`.
   - `SKILL.md:950`: "When run-state `sessions[]` is empty (a `continue` run, or a run whose
     sessions have no id), that single call is all there is."
8. REFACTOR — none expected.

### Gate

```
node --test engine/test/run-state.test.js engine/test/run-progress.test.js test/run-ledger-cross.test.js test/boundary-prose.test.js test/run-record.test.js test/hooks.test.js
```

### Commit

`fix(run-state): read an empty SESSION line as a session with no id`

## Part 3 — the guide, the changelog and the phase-boundary design

### Context

Edit:

- `docs/guides/customizing.md`
- `test/boundary-prose.test.js`
- `CHANGELOG.md`
- `docs/contributing/design/phase-boundary.md`

Separate from part 2 although both touch the prose test: part 2 pins a ledger token with its
parser, this part pins the default in user docs, and each lands as its own commit type.

Docs only, no `src/` delta. No new corpus file, so no README count moves.

Guide section "### Phase boundaries", lines 455-496. Today the `continue` row ends with "This is
the default.", and both examples pin `compact`, which is now redundant.

The new pins go next to the guide test at boundary-prose.test.js:362. Constants there:
`customizingGuide`, `BOUNDARIES_GUIDE_START`, `PROGRESS_GUIDE_START`. Read table rows line by line
through `sliceRegion` (imported in part 2) and find a row by its first cell.
The existing pin's phrases must all survive the edit: `--boundaries`, `pipeline.boundaries`,
`120000`, `claude -p`, `/craft:run --join`, `continued in the yielding session`,
`Once another session has joined, the old one can no longer take the run back`,
`boundary before <next> — type to continue`. The phrase `pipeline.boundaries` is in the section
heading, so keep the heading.

The changelog gets no pin: its Unreleased section is rewritten at each release.

### TDD steps

1. RED — `boundary-prose.test.js`: "Given the customizing guide, when the boundary modes table is
   read, then compact is the default and continue is not": the `compact` row includes
   `This is the default.`, the `continue` row does not. Fails: the sentence is on the `continue` row.
2. RED — same file: "Given the customizing guide, when the boundaries section is read, then it gives
   the line that keeps a run in the same uncompacted session": the section includes
   `pipeline: { boundaries: continue }`, `/craft:run --boundaries continue` and
   `continues by itself`. Fails: none of the three is there.
3. GREEN — `customizing.md`:
   - Move "This is the default." to the end of the `compact` row.
   - One-run example: `/craft:run --boundaries continue add a CSV format to the export command`.
   - Replace the manifest example with the copyable line, for the frontmatter of
     `.claude/workflow.md`, introduced as the way to keep the 2.1.0 behaviour:

     ```yaml
     pipeline: { boundaries: continue }
     ```

     Then: "When the manifest already has a `pipeline:` key, add `boundaries: continue` under it."
     Keep "The flag wins over the manifest."
   - First bullet: an interactive or background session, driven or not, continues by itself after
     the compaction. Nobody has to type.
   - Extend the `claude -p` bullet: a tool with no craft mod also walks on uncompacted.
4. GREEN — `CHANGELOG.md`, `[Unreleased]`:
   - Added, line 18: replace "`continue` is the default and changes nothing" with "`compact` is the
     default; `continue` keeps the 2.1.0 behaviour".
   - Changed, new line: "- A run now compacts the session at each phase boundary by default, from
     120000 context tokens up. `--boundaries continue`, or `pipeline: { boundaries: continue }` in
     `.claude/workflow.md`, keeps the old behaviour."
5. GREEN — `phase-boundary.md`, three places:
   - R1, lines 76-77: the second sentence becomes "A binding without the craft mod resolves to
     `compact` like any other, and walks on at each boundary: no mod answers."
   - Line 141: `| default: compact (R-775; DC-1 records the first choice) | lowest |`.
   - Line 651: "They get `continue` and `split`" becomes "Under `compact` they walk on uncompacted".
   - Leave DC-1 (line 532), line 51 and line 499: they record that run's reasoning.
6. REFACTOR — reread the guide section once for a sentence that still assumes `continue`.

### Gate

```
node --test test/boundary-prose.test.js test/release-discipline.test.js
```

Phase gate, after this last part: `bash scripts/ci.sh`.

### Commit

`docs(guide): state the compact boundary default`
