# Design — session holder

> Brief: quoted text can forge a `SESSION:` record, and the holder check then judges the wrong session. Take the holder only from the records the run skill writes.
> Status: draft → self-reviewed ×2

## Context

```
 one append under review, stdin of two lines     ledger
   note: a quoted title                            demo resolve SESSION: aaaaaaaa1111   <- real holder
   SESSION: bbbbbbbb2222                           demo review  note: a quoted title
                                                   demo review  SESSION: bbbbbbbb2222   <- forged

 holder, today:  last SESSION: of any phase        -> bbbbbbbb2222, the real holder is refused
 holder, after:  last SESSION: of phase resolve    -> aaaaaaaa1111
```

`run-ledger.sh append` writes each stdin line as its own record. It must: the resolve step sends
several records in one call. The phase field comes from the command argument, never from stdin, so
quoted text cannot change it. The run skill, the join call and `run-rebuild` all write `SESSION:`
under `resolve`.

The rulings on one `SESSION:` line per session (R-773) and on the empty id (R-777) stay as they are.
`flagsOf` in `engine/src/run-rebuild-main.js` already reads `RESOLVE:` from phase `resolve` only, for
the same reason. This design gives `SESSION:` the same rule.

### Who reads the holder

| Reader | Takes | Decides |
|---|---|---|
| `scripts/run-ledger.sh:490` `require_holding_session`, through `last_record` (`:473`) | raw ledger | `cross` with `continued in the yielding session` |
| `engine/src/run-rebuild-main.js:88` `holds` | raw records | rebuild refused, or a `SESSION:` line appended after a crossing |
| `engine/src/run-state.js:277` `sessionIds`, `:287` `boundaryFields` | raw records | source of `sessions` and `lastSession` below |
| `engine/src/run-progress.js:167` | `lastSession` | passes it to the two rows below |
| `engine/src/phase-entry.js:39` `judgeEntry` | `lastSession` | phase entry refused |
| `hooks/progress/boundary.ts:27` `heldView` | `lastSession` | whether the mod compacts or offers a size cut |
| `skills/run/rebuild.md:93`, `hooks/reorient-after-compact.sh:80` | `sessions`, `lastSession` | the session stops or walks on |
| `skills/run/done.md:38` | `sessions` | one metrics call per id |
| `skills/run/rebuild.md:45` | raw ledger, by eye | the session appends its own `SESSION:` line |

The mod imports `projectProgress` from the engine, so a fix in `run-state.js` reaches it.

### Measured

Throwaway copy, candidate rule applied to the three raw readers. The forged line sits in a `review` append.

| Ledger, and caller | Reader | Today | After |
|---|---|---|---|
| holder A, forged B; A calls | `cross` / rebuild / entry | 3 / 3 / refused | 0 / 0 / start |
| A then B joined, forged A; A calls | `cross` / rebuild / entry | **0 / 0 / start** | 3 / 3 / refused |
| holder A, forged `SESSION: the id`; B calls | `cross` / rebuild / entry | 3 / 3 / **start** | 3 / 3 / refused |

Rows 2 and 3 are worse than the backlog entry says: the check also fails open. A session that lost
the run gets it back, and a malformed forged line empties `lastSession`, which `judgeEntry` reads as
"no holder". Existing tests on the patched copy: `test/run-ledger*.test.js` 203 pass, 0 fail; the
engine, prose and hook tests that touch these readers 483 pass, 0 fail, 1 skipped.

## Requirements

1. A `SESSION:` record of a phase other than `resolve` never changes the holder, in any reader above.
2. It never enters `sessions`, so Done makes no metrics call for a forged id.
3. It is not dropped in silence: `run-state` gives one warning that names it.
4. The three rows under "Measured" give their "After" column.
5. The meaning of a `SESSION:` record of phase `resolve` does not change, empty and malformed ids included.
6. The run record spec and the rebuild text state the rule.

## Design

**Shell.** `last_record` takes the phase as a pattern: `last_record <run-id> <phase-pattern> [<token>]`.

```
last_record "$run_id" "$ANY_PHASE_PATTERN"              # require_pending_boundary, '[^ ]+'
last_record "$run_id" "$SESSION_PHASE" 'SESSION:'       # require_holding_session, 'resolve'
```

**Engine.** `run-state.js` exports one selector and the phase name. `run-rebuild-main.js` imports both
and drops its own `RESOLVE_PHASE`.

```js
export const RESOLVE_PHASE = 'resolve';
export const sessionRecords = (records) =>
  records.filter(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX));
```

- `sessionIds(records)` maps over `sessionRecords(records)`.
- `holds` calls `lastValueOf(sessionRecords(recordsOf(…)), SESSION_PREFIX)`. It keeps its own reading of
  the value, because it tells "no record" from "empty id" and `lastSession` does not.
- `sessionRecords` gets a one-line comment that says why the phase counts.

**Warnings.** One warning per record.

| `SESSION:` record | Phase | Warning | Counts for the holder and `sessions` |
|---|---|---|---|
| fits the regex | `resolve` | none | yes |
| malformed | `resolve` | `malformed SESSION record: …`, as today | holder null, as today |
| fits the regex | other | `ignored SESSION record of phase <phase>: <record>` | no |
| malformed | other | `malformed SESSION record: …`, as today | no |

The new warning is a small function called beside `checkMalformedPrefixes`, which does not change.

**Text.**

- `docs/contributing/specs/run-record.md`
  - "One record is one line": `append` does not enforce the fold. Each stdin line becomes a record under
    the phase of the call, so a line of quoted text can look like a token.
  - `SESSION` row: the token counts only under phase `resolve`; `run-state` warns about any other.
  - `cross` paragraph: "its last `resolve SESSION:` line".
- `skills/run/rebuild.md:45`: "When the ledger's last `resolve SESSION:` line names another session,
  append one with this session's id under `resolve`". Today the text names no phase. After this
  change, a line appended under the current phase would be ignored and the session refused.
  `test/boundary-prose.test.js:168` pins the sentence and moves with it.
- `skills/run/SKILL.md`, `skills/run/resolve.md`, `skills/run/done.md` and the reorient hook do not
  change: they show the `resolve` append, or read `sessions` and `lastSession`.

### Why a fact does not suffice

One standing rule changes, the line in `rebuild.md`. The fact considered: "`SESSION:` lines live under
`resolve`". Alone, it does not tell the session to append there. The rule and the fact take the same
sentence.

### Known limits

- **A forged line inside a `resolve` append.** Still counted (probed: the holder is refused). In
  `compact` and `split`, §0 and the join append the real `SESSION:` line last, in the same Bash call, so
  it wins over quoted text in the lines before it. In `continue` no real line follows, and a forged one
  would refuse the run's own phase entries. No append known today puts such text there.
- **The other reserved tokens.** A quoted `PHASE-DONE(review): x` closes `review` and a quoted last line
  `BOUNDARY(review): split` stops the run (both probed). A phase rule does not close them: the real
  records are written under the running phase, where the quoted text is too.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Where the fix sits | (a) the readers take the holder from phase `resolve`; (b) `append` refuses `SESSION:` under another phase; (c) both | (a) | The phase field is the one part stdin cannot forge. (b) turns a quoted line into a failed append, after earlier lines are written, and leaves ledgers already written unprotected. With (a), (b) adds nothing. Trade-off: forged-record -> trust-the-phase-field. Basis: PATTERN(engine/src/run-rebuild-main.js), PRINCIPLE(root cause first). |
| 2 | Scope of the residuals | (a) the holder only, the rest as known limits; (b) also a rule for the other tokens | (a) | The harm is proven for `PHASE-DONE` and `BOUNDARY`, but no cheap fix exists: they share their phase with the quoted text. (b) needs a new input format for `append`. Trade-off: residual-without-cheap-fix -> known-limit. Basis: BRIEF(in scope only with proof of harm and a cheap root-cause fix), PRINCIPLE(no scope inflation). |
| 3 | One rule or copies | (a) one JS selector, plus the shell copy held in step by a parity test; (b) three copies; (c) the shell calls node | (a) | The two JS readers can share. (c) makes the ledger script depend on node, which the ruling on its one surface refused. Trade-off: same-verdict-in-two-languages -> shared-plus-parity-test. Basis: R-380, PRINCIPLE(DRY). |
| 4 | A well-formed `SESSION:` line outside `resolve` | (a) ignored, with a warning; (b) ignored in silence; (c) reported as malformed | (a) | A session can append its line under the wrong phase by mistake, and then needs to see why it is refused. (c) states a false cause. Trade-off: discarded-record -> warn. Basis: DOCTRINE(D-16). |
| 5 | The metrics `sessions` list | (a) same selector as the holder; (b) every `SESSION:` line, as today | (a) | A forged id costs a metrics call for a session that never ran the walk. Trade-off: session-list-source -> same-as-holder. Basis: R-773, PRINCIPLE(DRY). |
| 6 | Text of `rebuild.md:45` | (a) name `resolve` for the read and the append; (b) leave it | (a) | A reader in prose follows the same rule as the code, and an append with no phase named would now be ignored. Trade-off: prose-reader -> same-rule. Basis: LESSON(023), PATTERN(skills/run/rebuild.md, "last `resolve RESOLVE:` line"). |

## Test strategy

Each row is red before its fix.

| File | Cases |
|---|---|
| `test/run-ledger-cross.test.js` | forged other id under `review`, the holder crosses: exit 0. A joined after by B, forged A, A crosses: exit 3, nothing taken (a row of `FOREIGN_HOLDERS`). |
| same file, parity | one table of ledgers (real holder, forged other id, forged old id, a real join). For each: the shell crosses exactly when `projectProgress(lines, run).lastSession` is the caller. Loads the ES module with `import()`. |
| `engine/test/run-state.test.js` | well-formed line outside `resolve`: not in `sessions`, `lastSession` unchanged, one `ignored` warning. Malformed one outside `resolve`: `lastSession` unchanged, one `malformed` warning and no `ignored` one. No `ignored` warning for a `resolve` line. |
| `engine/test/phase-entry.test.js` | forged other id: the holder starts. Forged malformed id: another session is refused. |
| `engine/test/run-rebuild-main.test.js` | forged other id: not refused, and no `SESSION:` line appended after a crossing. Forged caller id after a real other holder: exit 3. |
| `test/boundary-prose.test.js` | the `rebuild.md` sentence names `resolve` twice; the `SESSION` row of the spec names the phase. |

The first test of the shell drives the real script: `append` with two stdin lines, not a hand-written
ledger, so it also pins that stdin cannot set the phase. No test exists today with a `SESSION:` line
outside `resolve`, so no current expectation changes except the pinned sentence.

## Out of scope

- A record format or an `append` mode that marks continuation lines: it changes every writer in the
  walk, for tokens whose forgery nobody has met in a real run.
- `judgeEntry` reading a null holder as "anyone": its tests pin it for a run with no `SESSION:` line and
  for an empty id.
- `skills/run/SKILL.md`: its token table already says where `SESSION:` is written, and the file is near
  its size bound.
