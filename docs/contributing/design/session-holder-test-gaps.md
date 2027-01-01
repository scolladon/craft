# Design — session holder test gaps

> Brief: the check on the session that holds a run can be broken on two lines while every test passes. Pin both, with tests only.
> Status: draft → self-reviewed ×2

## Context

```
 ledger                                    who holds the run      broken on purpose            a test fails today
   demo review SESSION: <caller>           nobody                 fallback to any phase        no, engine and shell
   demo resolve SESSION: <caller>          <caller>               last `resolve` record of     no, shell only
   demo resolve RESOLVE: none                                     any kind, token dropped
```

The holder is the last `SESSION:` record of phase `resolve`. Two readers apply the rule:

| Reader | Code |
|---|---|
| engine | `engine/src/run-state.js:278-279`, `sessionRecords`, behind `sessions` and `lastSession` |
| shell | `scripts/run-ledger.sh:497`, `require_holding_session`, through `last_record` (`:476`) |

The rule is settled and does not move: the phase decides (R-905), a parity test holds the shell in
step with the engine (R-907), a line of another phase gets a warning (R-908), `sessions` comes from the
same records (R-909). The design of the rule is `docs/contributing/design/session-holder.md`.

### The breaks, replayed

On a throwaway copy of `HEAD`. Set A is `run-state`, `run-rebuild-main`, `phase-entry` and
`run-ledger-cross`. Set B is `run-ledger-cross`, `run-ledger` and `run-state`.

| # | Line | Break | Set | Result with today's tests |
|---|---|---|---|---|
| 0 | both | none | A / B | 205 pass, 0 fail / 284 pass, 0 fail |
| 1 | `run-state.js:279` | plain drop of `phase === RESOLVE_PHASE` | A | 193 pass, **12 fail** |
| 2 | `run-state.js:279` | fallback: any phase, only when no `resolve` SESSION record exists | A | 205 pass, **0 fail** |
| 3 | `run-ledger.sh:497` | drop of the `'SESSION:'` token | B | 284 pass, **0 fail** |
| 4 | `run-ledger.sh:497` | fallback: any phase, only when no `resolve` SESSION record exists | B | 284 pass, **0 fail** |

The brief words the engine gap as row 1. That wording is inexact: the plain drop is already killed, by
3 tests in `run-state.test.js`, 2 in `phase-entry.test.js`, 3 in `run-rebuild-main.test.js` and 4 parity
rows. The break that survives is row 2, the form the evidence of the earlier review runs describes.

Row 4 is not in the brief. It is the engine gap in the second reader, on the line the brief names.

Why rows 2 and 4 survive: no test feeds a well-formed `SESSION:` line of another phase with no
`resolve` one. The tests next to it put a `resolve` holder in front, or use a malformed id.
Why row 3 survives: every cross test ends its `resolve` records on a `SESSION:` line. The engine side of
that case is already pinned (`engine/test/run-state.test.js`, "a resolve record that is no SESSION line
after the holder").

What each break does:

| # | Effect |
|---|---|
| 2 | A forged or misplaced id becomes `lastSession` and enters `sessions`. |
| 3 | The real holder is refused with exit 3 as soon as `resolve` writes any later record. |
| 4 | A caller named only under another phase crosses with exit 0. The check fails open. |

## Requirements

1. Break 2 fails at least one test of `engine/test/run-state.test.js`.
2. Breaks 3 and 4 each fail at least one test of `test/run-ledger-cross.test.js`.
3. Every new test passes on the unchanged source.
4. Each break fails exactly one new test: no two new tests pin the same break.
5. No line of `engine/src/**` or `scripts/**` changes. No eval and no backlog entry changes.

## Design

One test in the engine suite, one row in each of two existing tables of the shell suite. No new helper,
fixture or table. Existing tests do not change.

```
 break 2  engine fallback ──> unit test         run-state.test.js           [] and null
 break 3  token dropped   ──> HOLDER_PARITY     run-ledger-cross.test.js    shell verdict = engine holder
 break 4  shell fallback  ──> FOREIGN_HOLDERS   run-ledger-cross.test.js    exit 3, nothing taken
```

### Engine: nobody holds the run

`engine/test/run-state.test.js`, right after "Given a SESSION line of another phase after the holder".

```js
test('Given a SESSION line of another phase and none of phase resolve, when deriveRunState runs, then sessions is empty and lastSession is null', () => {
  const sut = deriveRunState;

  const result = sut([forgedSessionLine(SESSION_64)], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.sessions, []);
  assert.equal(result.state.lastSession, null);
});
```

The id must be well formed. A malformed one gives `null` on the broken code too.

### Shell: a later `resolve` record of another kind

`HOLDER_PARITY`, last row.

```js
{ title: 'holds a later resolve record that is no SESSION line', lines: [sessionLine(YIELDER_ID), 'demo resolve RESOLVE: none'] },
```

The loop compares `status === 0` with `lastSession === YIELDER_ID`. The engine unit test named above
fixes `lastSession` to the holder on the same input shape, so the row means exit 0.

### Shell: only another phase names the caller

`FOREIGN_HOLDERS`, last row.

```js
{ title: 'only another phase names the caller', lines: [forgedSessionLine(YIELDER_ID)], id: YIELDER_ID },
```

The loop asserts exit 3, the refusal text, no crossing line and no claim.

### Context for the one part

| Need | Where |
|---|---|
| `SESSION_64`, `NO_AWAITING_RESOLUTION` | `engine/test/run-state.test.js:624`, `:558` |
| `forgedSessionLine(id)`, under `review` | `engine/test/run-state.test.js:713`; `test/run-ledger-cross.test.js`, above the tables |
| `sessionLine(id)`, `YIELDER_ID`, `SPLIT_LINE` | `test/run-ledger-cross.test.js`, above the tables |
| signature | `deriveRunState(lines, runId, resolution)` returns `{ state: { sessions, lastSession, warnings } }` |

The three additions make one part and one commit: `test(run): pin the holder check on both readers`.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Engine break to pin | (a) the fallback form, and report the plain drop as already killed; (b) drop the gap, its literal wording no longer replays | (a) | The fallback form is proved to survive (205 pass, 0 fail). The brief drops a gap that no longer replays; this one does, under a more exact wording. Level: mechanics. Trade-off: inexact-gap-wording -> pin-the-proven-break. Basis: PRINCIPLE(every claim carries a proof produced in the run), PRINCIPLE(no surviving mutant). |
| 2 | Shape of the dropped-token test | (a) one `HOLDER_PARITY` row; (b) one direct test on exit 0; (c) both | (a) | The row is red on the break. The engine side of the same case is already pinned, so parity implies exit 0, and (b) adds only setup. (c) pins one break twice. Level: mechanics. Trade-off: two-reader-case -> parity-row. Basis: R-907, PRINCIPLE(smallest unit test base). |
| 3 | "Only another phase names the caller", in the shell | (a) one `FOREIGN_HOLDERS` row beside the engine unit test; (b) the engine unit test alone; (c) one parity row in place of both | (a) | Break 4 survives today (284 pass, 0 fail), on the line the brief names, and it fails open. (b) leaves it alive. (c) kills both breaks but moves the engine proof above the lowest level. The default of one test per gap holds: this is a third proven gap. Level: mechanics. Trade-off: adjacent-defect -> fix-in-change. Basis: PRECEDENT(R-843), PRINCIPLE(a proven finding the change touches is fixed in the change), PRINCIPLE(test pyramid). |
| 4 | Mutation proof | (a) a Stryker run on `run-state.js:278-279`, plus a hand replay of breaks 2, 3 and 4; (b) the hand replay alone; (c) the Stryker run alone | (a) | No standard mutator writes a fallback, so (c) cannot show break 2. (b) leaves the standard mutants of the line unchecked, and the brief asks for the run. Level: mechanics. Trade-off: break-no-mutator-writes -> hand-replay. Basis: BRIEF(the engine gap is also proved by a per-hunk mutation run), LESSON(025). |

## Test strategy

Each row was probed on a throwaway copy with all three additions in place.

| File | Test title | Ledger lines | Asserts | Red on | On the break | On `HEAD` source |
|---|---|---|---|---|---|---|
| `engine/test/run-state.test.js` | Given a SESSION line of another phase and none of phase resolve, when deriveRunState runs, then sessions is empty and lastSession is null | `demo review SESSION: <64 f>` | `sessions` is `[]`, `lastSession` is `null` | 2 | 72 pass, 1 fail | 73 pass |
| `test/run-ledger-cross.test.js` | Given a ledger that holds a later resolve record that is no SESSION line, when the yielding session crosses, then the shell verdict matches the engine holder | `demo resolve SESSION: <yielder>`, `demo resolve RESOLVE: none`, `SPLIT_LINE` | exit 0 exactly when the engine names the caller | 3 | 59 pass, 1 fail | 60 pass |
| `test/run-ledger-cross.test.js` | Given a split boundary where only another phase names the caller, when the yielding session crosses, then it exits 3 and takes nothing | `demo review SESSION: <yielder>`, `SPLIT_LINE` | exit 3, `not held by this session`, no crossing line, no claim | 4 | 59 pass, 1 fail | 60 pass |

In each case the one failure is the test of that row.

### Replay

The new tests are green on arrival, so the break is the red step. Copy the tree with the new tests to a
throwaway folder, apply one break, run the command, restore the file.

```js
// break 2, engine/src/run-state.js:279
records.some(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX))
  ? records.filter(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX))
  : records.filter(({ record }) => record.startsWith(SESSION_PREFIX));
```

```bash
# break 3, scripts/run-ledger.sh:497
record="$(last_record "$run_id" "$SESSION_PHASE")"

# break 4, scripts/run-ledger.sh:497, one line added after it
[ -n "$record" ] || record="$(last_record "$run_id" "$ANY_PHASE_PATTERN" 'SESSION:')"
```

| Break | Command, red on the break and green without it |
|---|---|
| 2 | `(cd engine && node --test test/run-state.test.js)` |
| 3, 4 | `node --test test/run-ledger-cross.test.js` |

Gate of the part: the two commands above, then `bash scripts/static-lints.sh`.

### Mutation run

`(cd engine && npm run mutation -- --mutate "engine/src/run-state.js:278-279" --concurrency 1)`

- The change holds no source hunk, so the range is set by hand. It covers both lines of the function: a
  mutant counts only when all of it lies inside the range.
- It proves that no standard mutant survives on the selector. Check that the instrumented count is above zero.
- It does not prove break 2: no standard mutator writes a fallback. The replay does.
- It says nothing about the shell. The replay of breaks 3 and 4 is the proof there.

## Out of scope

- Any change to `engine/src/**` or `scripts/**`: the code is right today, only its tests are short.
- The other cases of the earlier review runs (a phase that ends with `resolve`, a NUL byte, ledgers of
  random noise, several warnings in order): no surviving break was proved for them in this run.
- A rewrite of `HOLDER_PARITY` with an expected status per row: the current loop kills the break.
- Evals, the backlog, and any file of the spike branch.
