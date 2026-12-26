# Plan — session holder

> Source: design doc `docs/contributing/design/session-holder.md` · Rulings `R-905` to `R-910`
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.
> `plan-lint.sh` enforces the schema below — the plan phase cannot close without it.

```
 Part 1 (engine)                              Part 2 (shell + text)
 run-state.js  sessionRecords, RESOLVE_PHASE  run-ledger.sh  last_record <run> <phase-pattern> [<token>]
   -> sessionIds -> sessions, lastSession     parity test: shell verdict = engine lastSession
   -> holds in run-rebuild-main.js            spec and rebuild.md name phase `resolve`
```

Every RED and GUARD below was run against a scratch copy of the tree at its step, and the
code below turned each RED green.

## Rules for both parts

- Functions under 20 lines, nesting at most 2, named constants. A comment says why, never what.
- No ruling, phase or backlog number in source or test. No lint-silencing comment.
- Leave alone: skills/run/SKILL.md, skills/run/resolve.md, skills/run/done.md, everything under hooks/.
- The holder rule covers `SESSION:` only. `PHASE-DONE` and `BOUNDARY` stay as they are (R-906).
- `run-ledger.sh append` refuses nothing new (R-905).
- Tests: Given/When/Then titles, Arrange-Act-Assert bodies, a `sut` variable.
- Sandbox: a shell write in the worktree and a signed `git commit` can fail. Edit files with
  Write/Edit. Run `git add` and `git commit` alone, and retry with the sandbox off after a denial.
  Use literal paths in git commands, and `--no-ext-diff` on `git diff` and `git show`.

## Part 1 — engine readers take the holder from phase resolve

### Context

Files to edit:

- `engine/src/run-state.js`
- `engine/src/run-rebuild-main.js`
- `engine/test/run-state.test.js`
- `engine/test/phase-entry.test.js`
- `engine/test/run-rebuild-main.test.js`

**run-state.js, today**

- `const SESSION_RE` and `const SESSION_PREFIX = 'SESSION:'` (lines 32-33), both private. They stay private.
- `recordsForRun(lines, runId)` returns `{ runId, phase, record }[]`: the phase is already on each record.
- `sessionIds(records)` (line 277) filters on `record.startsWith(SESSION_PREFIX)` for any phase, then maps
  with `SESSION_RE.exec(record)?.[1] ?? null`.
- `boundaryFields(records)` (line 287) derives `sessions` and `lastSession` from `sessionIds`. No change in its body.
- `checkMalformedPrefixes(records, warnings)` (line 300) warns `malformed SESSION record: <record>` for any
  phase. It does not change.
- `buildState` calls `checkMalformedPrefixes(records, warnings)` first.

Two new exports, both **internal** to engine/src (engine code only; no barrel, no generated API
report, no doc surface to update):

```js
export const RESOLVE_PHASE = 'resolve';

/**
 * Quoted text under another phase can open a line with the token: only the phase cannot be forged.
 * @param {{ phase: string, record: string }[]} records
 * @returns {{ phase: string, record: string }[]}
 */
export const sessionRecords = (records) =>
  records.filter(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX));
```

One new private function, called in `buildState` on the line after `checkMalformedPrefixes`:

```js
function warnIgnoredSessions(records, warnings) {
  for (const { phase, record } of records) {
    if (phase !== RESOLVE_PHASE && SESSION_RE.test(record)) {
      warnings.push(`ignored SESSION record of phase ${phase}: ${record}`);
    }
  }
}
```

The two warnings cannot both fire: `checkMalformedPrefixes` needs `SESSION_RE` to fail,
`warnIgnoredSessions` needs it to match. An empty id fits the regex, so under another phase it is
`ignored`, not `malformed`.

The JSDoc of `sessionIds`, `boundaryFields` and `buildState` types a record as `{ record: string }`:
add `phase: string`. In the prose of `sessionIds`, say "every counted SESSION record".

**run-rebuild-main.js, today**

- `const RESOLVE_PHASE = 'resolve'` (line 39), private. Two uses: `takeRun` (line 96, the phase of the
  append) and `flagsOf` (line 122, the filter for `RESOLVE:`). Both keep the name; the constant now
  comes from the import.
- `const SESSION_PREFIX = 'SESSION:'` (line 40), private. Uses: `holds` (line 89) and `takeRun` (line 95). It stays.
- `holds(request, located, ports)` (line 88) calls
  `lastValueOf(recordsOf(request, located, ports), SESSION_PREFIX)`. It keeps its own reading of the
  value: it tells "no record" (null, holds for everyone) from "empty id", and `lastSession` does not.
- `takeRun` (after a crossing: append a line when not the holder) and `judgeHolder` (plain rebuild:
  exit 3) both go through `holds`. One edit fixes both.

The readers engine/src/run-progress.js, engine/src/phase-entry.js and hooks/progress/boundary.ts take
`lastSession` from `run-state.js`: no edit there.

**Test helpers**

- run-state.test.js: `RUN_ID` (`demo`), `NO_AWAITING_RESOLUTION`, `SESSION_8`, `SESSION_64`,
  `sessionLine(id)` (phase `resolve`), `hasSessionWarning` (malformed only). The `SESSION` tests run from
  line 623 to "Given a SESSION record without its trailing space". Add beside them:
  `forgedSessionLine(id)` giving `demo review SESSION: ${id}`, and
  `sessionWarnings(warnings)`, a filter on `warning.includes('SESSION record')`.
- phase-entry.test.js: `viewOf(...lines)` (real `projectProgress`), `CALLER`, `OTHER`,
  `judgeEntry(view, phaseId, callerId)`. The holder tests start at line 111.
- run-rebuild-main.test.js: `makeWorld({ answers, ledger, env, files })`, `makeIo()`, `appendsOf(world)`,
  `session(id)` (phase `resolve`, line 79), `CALLER`, `OTHER`, `NEXT`, `RUN`, `SECTION`, `REFUSED_EXIT`.
  Table `HOLDERS` (line 158): rows `[label, ledger]`, asserts that a crossing appends nothing. Table
  `OTHER_HOLDERS` (line 196): rows `[label, ledger, env]`, asserts exit 3 and nothing written.
  Add `forgedSession(id)` beside `session`, giving `demo review SESSION: ${id}`.

No existing test has a `SESSION:` line outside `resolve`, so no current expectation changes.

### TDD steps

Cycle 1, the selector:

1. RED run-state: ledger `[sessionLine(SESSION_8), forgedSessionLine(SESSION_64)]` ⇒ `sessions` is
   `[SESSION_8]` and `lastSession` is `SESSION_8`. Fails: `sessionIds` takes any phase, so it gives both ids and `SESSION_64`.
2. RED run-state: ledger `[sessionLine(SESSION_8), forgedSessionLine('the id')]` ⇒ `lastSession` is
   `SESSION_8`. Fails: the malformed line maps to null and is last.
3. RED phase-entry: held by `CALLER`, then `demo review SESSION: ${OTHER}`; `CALLER` enters ⇒
   `{ kind: 'start' }`. Fails: refused, `OTHER` is read as the holder.
4. RED phase-entry: held by `OTHER`, then `demo review SESSION: the id`; `CALLER` enters ⇒
   `{ kind: 'refused', reason: 'another session holds the run' }`. Fails: starts, because a null `lastSession` reads as "no holder".
5. GREEN: export `RESOLVE_PHASE` and `sessionRecords`; `sessionIds` returns
   `sessionRecords(records).map(...)` with the same map.

Cycle 2, the warning:

6. RED run-state: the ledger of step 1 ⇒ `sessionWarnings(...)` deep-equals
   ``[`ignored SESSION record of phase review: SESSION: ${SESSION_64}`]``. Fails: the list is empty, the record is dropped in silence.
7. GREEN: add `warnIgnoredSessions` and call it in `buildState`.
8. GUARD run-state: `[forgedSessionLine('the id')]` ⇒ `sessionWarnings(...)` deep-equals
   `['malformed SESSION record: SESSION: the id']`. Passes: the two conditions exclude each other.
9. GUARD run-state: `[sessionLine(SESSION_8)]` ⇒ `sessionWarnings(...)` is empty. Passes: the phase is `resolve`.

Cycle 3, the rebuild:

10. RED `HOLDERS` row: `[session(CALLER), forgedSession(OTHER)]`. Fails: `holds` reads `OTHER` and one line is appended.
11. RED `OTHER_HOLDERS` row: `[session(OTHER), forgedSession(CALLER)]`, env `{ CLAUDE_CODE_SESSION_ID: CALLER }`.
    Fails: `holds` reads `CALLER` and the rebuild is not refused.
12. RED new test, after the model of "Given an empty SESSION line and a session with no id": ledger
    `[session(CALLER), forgedSession(OTHER)]`, no `--cross` ⇒ stderr does not match
    `/another session holds the run/`. Fails: it does.
13. GREEN: import `{ RESOLVE_PHASE, recordsForRun, sessionRecords }` from `./run-state.js`, delete the
    private `RESOLVE_PHASE`, and let `holds` call `lastValueOf(sessionRecords(recordsOf(request, located, ports)), SESSION_PREFIX)`.
14. REFACTOR: none expected.

### Gate

```
(cd engine && node --test test/run-state.test.js test/phase-entry.test.js test/run-rebuild-main.test.js) && bash scripts/static-lints.sh
```

### Commit

`fix(engine): take the session holder from phase resolve only`

## Part 2 — shell reader, parity test, spec and rebuild text

### Context

Files to edit:

- `scripts/run-ledger.sh`
- `test/run-ledger-cross.test.js`
- `test/boundary-prose.test.js`
- `docs/contributing/specs/run-record.md`
- `skills/run/rebuild.md`

Part 1 is landed: `projectProgress(lines, runId).lastSession` (engine/src/run-progress.js) counts
`SESSION:` under phase `resolve` only. The shell still counts any phase.

**run-ledger.sh, today**

```bash
# Prints the text of the run's last record that opens with `token`, nothing when there is none.
last_record() {
  local run_id="$1" token="${2:-}" last
  last="$(grep -E -e "^$run_id [^ ]+ $token" "$ledger" | tail -n 1)" || return 0
  last="${last#"$run_id" }"
  printf '%s' "${last#* }"
}
```

New signature: `last_record <run-id> <phase-pattern> [<token>]`. There are two callers, and no other
use in the repo:

| Caller | Today | After |
|---|---|---|
| `require_pending_boundary` (line 483) | `last_record "$run_id"` | `last_record "$run_id" "$ANY_PHASE_PATTERN"` |
| `require_holding_session` (line 493) | `last_record "$run_id" 'SESSION:'` | `last_record "$run_id" "$SESSION_PHASE" 'SESSION:'` |

- Locals: `local run_id="$1" phase_pattern="$2" token="${3:-}" last`. The grep pattern is
  `"^$run_id $phase_pattern $token"`. The rest of the body does not change, `|| return 0` included:
  no match must stay an empty answer under `set -euo pipefail`.
- Constants, beside `SESSION_RECORD_PATTERN` (line 51): `readonly SESSION_PHASE='resolve'` and
  `readonly ANY_PHASE_PATTERN='[^ ]+'`. The boundary read stays on any phase: its record sits under
  the running one.
- Update the function's comment (it now takes a phase), and say in the comment of
  `require_holding_session` why only that phase counts: stdin can forge a line, not the phase it lands under.
- Bash 3.2 only: no associative array, no `${x,,}`, no `mapfile`. shellcheck runs in the gate.
- `cmd_append` (line 252) writes each non-blank stdin line as its own record. It does not change.

**run-ledger-cross.test.js helpers**

- `withRun({ ledgerLines }, (run) => …)` is **synchronous** and cleans up when the callback returns.
  Await the `import()` before the `withRun` call, never inside it.
- `runLedger(cwd, args, input, env)` returns `{ status, stdout, stderr }`. `linesOf(file)`, `crossingLines(file)`,
  `run.main`, `run.ledgerPath`, `CROSS` (`cross demo implementation`).
- `YIELDER_OUTCOME`, `YIELDER_ID`, `JOINER_ID`, `sessionLine(id)` (phase `resolve`), `SPLIT_LINE`: lines 146-150.
  Add `forgedSessionLine(id)` there, giving `demo review SESSION: ${id}`.
- Table `FOREIGN_HOLDERS` (line 163): rows `{ title, lines, id }`. The loop adds `SPLIT_LINE` and
  asserts exit 3, the "not held by this session" message, no crossing line and no claim directory.
- test/ is CommonJS. Load the engine module with
  `await import(pathToFileURL(RUN_PROGRESS).href)`, as test/memory-store.test.js:15 does. `RUN_PROGRESS` is
  `path.join(__dirname, '..', 'engine', 'src', 'run-progress.js')`; `pathToFileURL` comes from `node:url`.

**Prose tests**, in boundary-prose.test.js: line 168 pins the `rebuild.md` sentence. Line 653 finds the
spec row by its start, `` | `SESSION: ``, so the row must keep that start. Keep both existing titles or
adjust them to the new claim. The spec is read in the constant `runRecordSpec`.

**Text to write**

- rebuild.md, line 45, the "Any exit 0" item: "When the ledger's last `resolve SESSION:` line names another
  session, append one with this session's id under `resolve`: a copy of that session crossed."
  Do not split `resolve SESSION:` over two lines.
- run-record.md:
  - line 31, "One record is one line": add after its first sentence "`append` does not enforce the fold. Each
    stdin line becomes a record under the phase of the call, so a line of quoted text can look like a token."
    Then state the limit in one more sentence: readers guard `SESSION:` by its phase; a forged line inside
    a `resolve` append, and the other tokens, are not guarded.
  - line 98, the `SESSION` row, last cell: "run skill §0 step 4 and the join step; counts only under phase
    `resolve`, `run-state` warns about any other". Keep the regex cell as it is.
  - line 247, the `cross` paragraph: "The run belongs to the session on its last `resolve SESSION:` line".

No new exported symbol in this part.

### TDD steps

Cycle 1, the shell:

1. RED new test that drives the real script. Ledger `[sessionLine(YIELDER_ID)]`. Run
   `append demo review` with stdin `` `note: a quoted title\nSESSION: ${JOINER_ID}\n` ``, then
   `append demo implementation` with `BOUNDARY(implementation): split`. The yielder crosses with
   `YIELDER_OUTCOME` ⇒ `linesOf(run.ledgerPath)` includes `forgedSessionLine(JOINER_ID)`, and the exit is 0.
   Fails on the exit: 3, the forged id is read as the holder. The first assertion pins that stdin cannot set the phase.
2. RED `FOREIGN_HOLDERS` row: `[sessionLine(YIELDER_ID), sessionLine(JOINER_ID), forgedSessionLine(YIELDER_ID)]`,
   id `YIELDER_ID`. Fails: exit 0, the session that lost the run gets it back.
3. Parity table, one test per row. The ledger is the row plus `SPLIT_LINE`, the caller is `YIELDER_ID`.
   Read `lastSession` from the ledger **before** the crossing, then assert
   `(status === 0) === (lastSession === YIELDER_ID)`.

   | Row | Lines | Step |
   |---|---|---|
   | real holder | yielder | GUARD, passes: both accept |
   | forged other id | yielder, forged joiner | RED: the shell refuses, the engine accepts |
   | forged malformed id | yielder, forged `the id` | RED: the shell refuses, the engine accepts |
   | forged old id | yielder, joiner, forged yielder | RED: the shell accepts, the engine refuses |
   | real join | yielder, joiner | GUARD, passes: both refuse |

4. GREEN: the two constants, the new `last_record`, both callers.

Cycle 2, the text:

5. RED line 168: expect "last `resolve SESSION:` line names another session, append one with this session's id
   under `resolve`". Fails: the text names no phase.
6. RED line 653: add ``'counts only under phase `resolve`'`` to the expected strings. Fails: the row does not say it.
7. GREEN: the edits to rebuild.md and run-record.md.
8. REFACTOR: none expected.

### Gate

```
node --test test/run-ledger-cross.test.js test/run-ledger.test.js test/boundary-prose.test.js test/run-record.test.js && bash scripts/static-lints.sh
```

### Commit

`fix(run-ledger): judge the session holder on phase resolve only`
