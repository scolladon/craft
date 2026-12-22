# Plan — doctrine-learning

> Source: design doc `docs/contributing/design/doctrine-learning.md` · Rulings `R-779 to R-798`
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.
> `plan-lint.sh` enforces the schema below — the plan phase cannot close without it.

## Sizing rules

- Every part costs a full agent lifecycle, so it must earn it. No standalone test-only part for
  feature code. Test-infra-only and docs-only parts are standalone.
- A part lands in ~100 tool calls: at most ~5 RED→GREEN cycles and 6 files in `### Context`. A
  backticked path there is a file the part creates or edits. Read-only paths are in plain text.

## Shape

| # | Part | Needs |
|---|---|---|
| 1 | Line grammar: two new segments, `formatId` moved | — |
| 2 | Basis grammar and register findings in `rulings-lint` | 1 |
| 3 | Precedent index in `rulings-hint` | 2 |
| 4 | Withdrawn entries and the owner-ruling finding in `doctrine-lint` | 2 |
| 5 | `DUE` and `COUNTER` notes in `doctrine-lint` | 4 |
| 6 | The `escalation` bundle exists, in one home | — |
| 7 | The pipeline delivers it to three phases | 6 |
| 8 | Producer contract, two templates, two agents, mirrors | 7 |
| 9 | The decisions skill | 5, 7 |
| 10 | The run, design and requirements skills | 3, 8 |
| 11 | PR body, documentation and integrate skills | 9 |
| 12 | Register header, doctrine intro, measuring command | 9 |
| 13 | Guides, README, changelog | 9 |
| 14 | Eval cases | 9 |

A file named in several parts is shared on purpose. The engine modules and their tests grow by one
reader at a time, so each part lands a rule with the command that prints it. The prose and count tests
grow with the text they pin. Merging those parts would pass the size limit.

## Rules for every part

- Run commands as `cd <worktree> && …`. Write files with the file tools. The sandbox blocks the git
  index, so `git add` and `git commit` need the sandbox bypass. Stage explicit paths only.
- `git diff` and `git show` always take `--no-ext-diff`, with paths written literally.
- Skills, agents, contracts, templates, source and tests never cite a ruling id, a doctrine id, a phase
  number or a backlog id of this repository. Placeholders such as `R-NNN` and `D-<n>`, and test fixture
  ids from R-901 up, are fine. Before the commit, run `git diff --no-ext-diff` and read it for ids.
- No part edits a ruling line or a doctrine entry. If a committed line breaks a rule built here, STOP with
  a blocker `{ unit, reason, ≤3 options }`.
- No new export joins the barrel `engine/src/index.js`. It exports no ruling or doctrine symbol today.
  Every new export is **internal**: a module boundary inside `engine/src`, with no README region or API
  doc to update.
- Mutation testing runs later over `engine/src`. Test both sides of every condition and every boundary.
  Keep functions pure and under 20 lines. Test titles hold no raw control character.
- Prose is short plain sentences: the prose lint runs in the full gate.

## Readings of the design

The design leaves these open. The engine code below was run in a throwaway copy against the committed
register and doctrine: no finding, no note.

1. **A vetoed line never opposes a citation.** The contested-pick finding skips a rejected line. So a
   `Rejected:` mark can remove a finding and never add one, and a hand veto cannot turn CI red.
2. **Two counts of independence.** The `DUE` note counts live lines on the pick. The finding also counts
   the superseded lines an evidence line inherits from. Without the split, R-779, which reverses an old
   ruling with no key, would count that ruling as agreement and be due at once.
3. **Index ids.** Of a pick's lines, independent ones come first, in register order, then derived ones;
   three are kept. A `PRECEDENT` target must be independent, so the citable id has to be visible.
4. **Notes print only when there is no finding.** Facts are repaired first, then the lint runs again.
5. **A note always has a reader.** The run skill skips the decisions phase when a design has no candidate
   row, so a note left by a hand veto would wait. Part 10 adds a second condition to that auto-skip row:
   `doctrine-lint` prints no note.

## Part 1 — Two new segments in the ruling line

### Context

Files:

- `engine/src/ruling-id.js` (new): holds `formatId`.
- `engine/src/rulings.js`: the line grammar.
- `engine/src/rulings-migrate-main.js`: one import and `buildRuling`.
- `engine/test/ruling-id.test.js` (new).
- `engine/test/rulings.test.js`: extend.

Current symbols in the rulings module, all module-private unless marked:

- Marker constants: `REFUSED_MARKER = ' Refused: '`, `ADOPTED_MARKER = ' Adopted: '`,
  `SUPERSEDED_MARKER = ' Superseded by R-'`, `REJECTED_MARKER = ' Rejected: '`, and
  `MARKERS = [REFUSED, ADOPTED, SUPERSEDED, REJECTED]` in segment order.
- `markerError(tail) → string | null`: repeated marker, wrong order, superseded with rejected.
- `emptySegmentError(segments)`, `segmentError(raw, segments, status) → string | null`: empty segments
  first, then `every segment must end with a dot`, then the superseded form.
- `toRuling(match, lineNo, segments, status) → { id, line, paths, statement, refused, adopted, status, raw }`.
  `segments` is keyed by marker, dots already stripped.
- `ID_WIDTH = 3` and `export const formatId = (id) => 'R-' + padded id`.
- `export function formatRulingLine(ruling)`: joins head, refused, adopted, status.
- `export const REGISTER_HEADER`: do NOT change it here; a later part does, with the register.

`formatId` importers: the rulings module itself and the migrate module (its import line names
`CONTROL_MESSAGE, REGISTER_HEADER, formatId, formatRulingLine, parseRulingLine, registerFindings`).
`buildRuling` in the migrate module returns `{ id, paths, statement, refused, adopted, status }`.

Test shapes in the existing rulings test: a table `refusals` of `[name, line, message]` rows, run by a loop
that asserts `{ line: 7, message }`; a seeded generator `makeLine(random)` that pushes ` Refused: …`,
` Adopted: …` and a status, used by the round-trip test over 200 lines.

Every new export: `formatId` from its new module. Internal, not in the barrel. No re-export from the
rulings module.

### TDD steps

1. **RED** `ruling-id.test.js`: `formatId(7)` is `R-007`, `formatId(42)` is `R-042`, `formatId(779)` is
   `R-779`, `formatId(1234)` is `R-1234`. Fails: the module does not exist.
   **GREEN** Move `ID_WIDTH` and `formatId` to the new module. Import it in both users. Delete the old copy.
2. **RED** in `rulings.test.js`, `parseRulingLine`:
   - `- R-901 [] S. Refused: a. Trade-off: unread-output -> cut. Ruled: against the recommendation.` gives
     `tradeOff: { key: 'unread-output', pick: 'cut' }`, `ruled: 'against'`, `adopted: null`,
     `statement: 'S'`, `refused: ['a']`. Fails: both fields are undefined and the segments stay in the refused item.
   - `Ruled: with the recommendation.` gives `'with'`; `Ruled: no recommendation.` gives `'none'`.
   - A line with neither segment gives `tradeOff: null` and `ruled: null`. Fails: undefined.
   - A key of 40 characters parses; so does a pick of 40; `a1-b2` parses.
   **GREEN** Add `TRADE_OFF_MARKER = ' Trade-off: '` and `RULED_MARKER = ' Ruled: '`. The order becomes
   Refused, Trade-off, Ruled, Adopted, Superseded, Rejected. Reference:

   ```js
   const KEBAB_TERM = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
   const TERM_MAX_LENGTH = 40;
   const PICK_ARROW = ' -> ';
   const RULED_PHRASES = new Map([
     ['with the recommendation', 'with'],
     ['against the recommendation', 'against'],
     ['no recommendation', 'none'],
   ]);
   const isTerm = (text) => KEBAB_TERM.test(text) && text.length <= TERM_MAX_LENGTH;

   function parseTradeOff(text) {
     const terms = text.split(PICK_ARROW);
     return terms.length === 2 && terms.every(isTerm) ? { key: terms[0], pick: terms[1] } : null;
   }
   ```

3. **RED** new rows in `refusals`:

   | Line | Message |
   |---|---|
   | `- R-911 [] S. Ruled: no recommendation. Trade-off: a -> b.` | `reserved markers are out of order` |
   | `- R-911 [] S. Adopted: x. Ruled: no recommendation.` | `reserved markers are out of order` |
   | `- R-911 [] S. Trade-off: a -> b. Trade-off: a -> b.` | `reserved marker "Trade-off:" repeats` |
   | `- R-911 [] S. Ruled: no recommendation. Ruled: no recommendation.` | `reserved marker "Ruled:" repeats` |
   | `- R-911 [] S. Trade-off: a -> b. Ruled: no recommendation. Adopted: x.` | `a ruling cannot be both ruled and adopted` |
   | `Trade-off:` as `a`, `a -> b -> c`, `A -> b`, `a -> b_c`, `a- -> b`, `-a -> b`, `a--b -> c`, `a -> ` | `trade-off must be "<key> -> <pick>", both kebab-case, at most 40 characters each` |
   | a key of 41 characters, then a pick of 41 | same message |
   | `- R-911 [] S. Ruled: maybe.` | `ruled must be "with the recommendation", "against the recommendation" or "no recommendation"` |
   | `- R-911 [] S. Trade-off: a -> b` (no dot) | `every segment must end with a dot` |

   Fails: today each of these lines either parses or gives another message.
   **GREEN** Exclusivity goes in `markerError`; the two form checks go in `segmentError`, after the dot
   check. If `segmentError` passes 20 lines, extract `tradeOffError` and `ruledError`.
4. **RED** Round trip: `makeLine` pushes, between Refused and Adopted, ` Trade-off: <k> -> <p>.` at random
   (terms from a fixed kebab list), and a random ` Ruled: <one of three>.` only when it pushes no Adopted.
   Fails: `formatRulingLine` drops both segments.
   **GREEN** `formatRulingLine` writes them in order. It needs the phrase for a value: invert the map once.
   Set `tradeOff: null, ruled: null` in `buildRuling`.
5. **GUARD** The migrate suites pass unchanged: `buildRuling` sets both fields to `null`, and a title that
   holds a new marker parses to another statement, so `roundTripRefusal` refuses it.
6. **REFACTOR** The "is this marker present" checks in `markerError` can share one small helper.

### Gate

Cycles: `node --test engine/test/ruling-id.test.js engine/test/rulings.test.js engine/test/rulings-lint-main.test.js engine/test/rulings-migrate-main.test.js engine/test/rulings-migrate.bin.test.js`

Then `node engine/bin/rulings-lint.js docs/contributing/RULINGS.md` prints `… rulings — OK`.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(rulings): parse the trade-off and ruled segments of a ruling line`

## Part 2 — Basis grammar and register findings

### Context

Files:

- `engine/src/precedents.js` (new): `parseBasis`, `precedentFindings`.
- `engine/src/rulings.js`: `registerFindings` gains one spread.
- `engine/test/precedents.test.js` (new).
- `engine/test/rulings-lint-main.test.js`: extend.

What the previous part left: a ruling is `{ id, line, paths, statement, refused, tradeOff: { key, pick } | null,
ruled: 'with' | 'against' | 'none' | null, adopted: string | null, status, raw }`. `status` is `null`,
`{ kind: 'superseded', by, scope }` or `{ kind: 'rejected', reason }`. `formatId` comes from the ruling-id
module beside it.

`registerFindings(content) → { line, message }[]` builds a `semantic` array of four spreads, the last being
`...rulings.flatMap((ruling) => basisFindings(ruling, byId))`, then sorts by line. `basisFindings` already
reports `adoption basis names R-NNN which has no line` for any `R-NNN` in an Adopted segment, a
`PRECEDENT(R-NNN)` included.

The new module must NOT import the rulings module, which imports it. It imports only `formatId`.

Test helper to write in the new test file:
`const parse = (...lines) => parseRegister('# Rulings\n\n' + lines.join('\n') + '\n').rulings;`

Helpers in the lint test: `register(...lines)` (header plus lines), `findingsOf(content)`,
`expectFinding(result, lineNo, message)`. The header takes 6 lines, so the first ruling is on line 7.

Exports: `parseBasis(text) → { kind, ref }[] | null` and `precedentFindings(rulings) → { line, message }[]`.
Both internal, not in the barrel.

### TDD steps

1. **RED** `parseBasis`. Fails: no module.

   | Input | Result |
   |---|---|
   | `R-736` | `[{ kind: 'ruling', ref: 736 }]` |
   | `PRECEDENT(R-901)` | `precedent`, 901 |
   | `DOCTRINE(D-11)` | `doctrine`, 11 |
   | `PRINCIPLE(YAGNI and KISS)` | `principle`, the text |
   | `PATTERN(engine/src/rulings.js)` | `pattern`, the path |
   | `BRIEF(measurable from now on)` | `brief`, the text |
   | `R-736, DOCTRINE(D-11)` | two bases, in order |
   | `no trade-off: same output, fewer lines` | one basis, `{ kind: 'none', ref: 'same output, fewer lines' }` |
   | `PRINCIPLE(YAGNI, KISS)`, `PRINCIPLE(a (b))`, `PRINCIPLE()`, `PRINCIPLE( )`, `OTHER(x)`, `R-12`, `xR-736`, `R-736x`, `R-736,DOCTRINE(D-1)`, `R-736, `, `no trade-off`, `no trade-off: ` | `null` |

   **GREEN** A table of `[kind, pattern, read]` rows. The free text is `([^(),]*[^(),\s][^(),]*)`. All
   patterns are anchored at both ends.
2. **RED** `precedentFindings`, the new form. Fails: no export.
   - A register with no `Trade-off:` and no `Ruled:` gives `[]`, even with `Adopted: anything`.
   - Old-form line, then a new-form line, then an old-form line: only the third is reported.
   - The first line itself is checked: `Trade-off:` alone is reported. A line with `Ruled:` alone starts the
     form too.

   | Case, on or after the first new-form line | Message |
   |---|---|
   | neither Ruled nor Adopted | `a ruling in the new form needs "Ruled:" or "Adopted:"` |
   | Adopted that `parseBasis` refuses | `adoption basis is outside the grammar` |
   | `no trade-off: …` with a Trade-off segment | `"no trade-off" takes no "Trade-off:" segment` |
   | Ruled or Adopted, no Trade-off, basis not `no trade-off` | `a ruling in the new form needs a "Trade-off:" segment` |

   One message per line, first match in this order. `no trade-off: …` without a Trade-off segment is clean.
   **GREEN** `findIndex` of the first line with `tradeOff` or `ruled`, then a slice.
3. **RED** Citations. Fails: no check. For a line L with the basis `PRECEDENT(R-T)`, first match wins:

   | Case | Message |
   |---|---|
   | T.id equals or exceeds L.id | `PRECEDENT(R-T) is not an earlier ruling` |
   | another key, another pick, or T without a key (three tests) | `PRECEDENT(R-T) has another trade-off` |
   | T rests only on `PRECEDENT` or `DOCTRINE` (one test each, one with both) | `PRECEDENT(R-T) rests only on a precedent or a doctrine entry` |
   | T superseded by an id below L, and by L itself | `PRECEDENT(R-T) was already superseded` |
   | an earlier line with the same key and another pick, neither rejected nor superseded by an id up to L | `PRECEDENT(R-T) is contested by R-O` |

   Clean cases, each a test: T superseded by a later id than L; T rejected; the opponent rejected; the
   opponent superseded by L; the opponent later than L; T adopted on `PRECEDENT(…), PRINCIPLE(…)`; T ruled.
   A missing T gives nothing here: the existing finding already covers it.
   **GREEN** Predicates to name and reuse in later parts:

   ```js
   const DERIVED_KINDS = new Set(['precedent', 'doctrine']);
   const basesOf = (ruling) => (ruling.adopted === null ? [] : parseBasis(ruling.adopted) ?? []);
   const isOwnerRuled = (ruling) => ruling.adopted === null;
   const isIndependent = (ruling) => isOwnerRuled(ruling) || basesOf(ruling).some(({ kind }) => !DERIVED_KINDS.has(kind));
   const isKeyed = (ruling) => ruling.tradeOff !== null;
   const sameKey = (a, b) => isKeyed(a) && isKeyed(b) && a.tradeOff.key === b.tradeOff.key;
   const samePick = (a, b) => sameKey(a, b) && a.tradeOff.pick === b.tradeOff.pick;
   const opposes = (a, b) => sameKey(a, b) && a.tradeOff.pick !== b.tradeOff.pick;
   const isRejected = (ruling) => ruling.status?.kind === 'rejected';
   const isLive = (ruling) => ruling.status === null;
   const isSupersededUpTo = (ruling, id) => ruling.status?.kind === 'superseded' && ruling.status.by <= id;
   ```

4. **RED** A bare `R-T` whose line has L's key gives `R-T has the same key: write PRECEDENT(R-T)`. Clean:
   another key; T without a key; both without a key. Fails: no check.
   **GREEN** Use `sameKey`, which is false when either side has no key.
5. **RED** In the lint test: a new-form line then an old-form one exits 2 with the message on line 8; a
   `PRECEDENT(R-777)` with no such line prints exactly one finding, the existing "has no line" one.
   Fails: `registerFindings` does not call the new checks.
   **GREEN** Add `...precedentFindings(rulings)` to `semantic`.
   **GUARD** The committed register: read `docs/contributing/RULINGS.md` from the repository root and assert
   `registerFindings(content)` is `[]`. It passes because its new-form lines already follow the grammar. If it
   fails, STOP with a blocker and never edit the register.

### Gate

Cycles: `node --test engine/test/precedents.test.js engine/test/rulings.test.js engine/test/rulings-lint-main.test.js engine/test/rulings-migrate-main.test.js`

Then: `node engine/bin/rulings-lint.js docs/contributing/RULINGS.md` and
`node engine/bin/doctrine-lint.js docs/contributing/DOCTRINE.md docs/contributing/RULINGS.md`, both OK.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(rulings-lint): check the adoption basis and every precedent citation`

## Part 3 — Precedent index in the rulings hint

### Context

Files:

- `engine/src/precedents.js`: add `precedentIndex`.
- `engine/src/rulings-hint-main.js`: second section.
- `engine/test/precedents.test.js`: extend.
- `engine/test/rulings-hint-main.test.js`: extend.

In the precedents module, already there and private: `isIndependent`, `isKeyed`, `isRejected`, `isLive`.

In the hint module: `formatHint({ matched, pathless }, register) → string` returns `''` when nothing matched,
else header, raw lines, optional tail, each ended by a newline. `buildHint(register, scope, readFile)` parses,
throws on a parse error, and calls `formatHint(sliceRulings(rulings, scope), register)`. `safeLabel` escapes
control characters. `main` writes the string to stdout.

Test helpers in the hint test: `registerOf(...lines)`, `run({ argv, register, stdin })` returning
`{ code, out, err }`, constants `HEADER`, `MATCHING`, `REGISTER_FILE = 'docs/RULINGS.md'`. In the precedents
test: `parse(...lines)`.

Export: `precedentIndex(rulings, max) → { entries, older }`, with
`entries: { key, contested, picks: { pick, vetoed, ids }[] }[]`. Internal, not in the barrel.

### TDD steps

1. **RED** `precedentIndex`, grouping. Fails: no export.
   - No keyed line gives `{ entries: [], older: 0 }`.
   - Two live lines, same key and pick: one entry, `contested: false`, one pick with both ids ascending.
   - Two live picks: `contested: true`, two picks in register order.
   - One vetoed line alone: `contested: true`, one pick with `vetoed: true`.
   - A pick with one live and one vetoed line: two pick items, the live one first, `contested: true`.
   - A superseded line is absent. A key with only superseded lines has no entry and is not counted in `older`.
2. **RED** Ids: three live lines list three; four list three. With one ruled line and three lines resting on
   `PRECEDENT` before it in the register, the ruled one is listed first. Fails: no cap, no order.
3. **RED** Order and cap: keys come by their highest listed id, highest first. With `max` 2 and two keys,
   `older` is 0; with three keys, `older` is 1 and the key with the lowest id is the one dropped.
   **GREEN** for 1 to 3:

   ```js
   const MAX_IDS_PER_PICK = 3;

   function groupBy(items, keyOf) {
     const groups = new Map();
     for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
     return [...groups.entries()];
   }

   const idsOf = (rulings) => rulings.map(({ id }) => id);
   const byPick = (rulings) => groupBy(rulings, (ruling) => ruling.tradeOff.pick);
   const citableFirst = (rulings) => [...rulings.filter(isIndependent), ...rulings.filter((r) => !isIndependent(r))];
   const toPick = (vetoed) => ([pick, lines]) => ({ pick, vetoed, ids: idsOf(citableFirst(lines).slice(0, MAX_IDS_PER_PICK)) });
   ```

   `contested` is `picks.length > 1 || picks[0].vetoed`. Do not leak the sort value in the returned entries.
4. **RED** The hint. Fails: no second section. Exact output for a matched line, then the index:

   ```
   Rulings (settled for these paths — a proposal that re-opens one escalates):
   - R-900 [src/a.js] Keep a settled.
   Precedents by trade-off (reuse a key when the question is the same):
   - unread-output -> cut (R-901, R-911)
   - follow-up-timing contested: fix-now R-915 · file R-922
   - helper-home contested: shared vetoed R-930
   ```

   - No path matches: the index alone is printed.
   - No key: the output is byte for byte today's. Keep the existing tests unedited (**GUARD**: they pass
     because an empty index prints nothing).
   - 100 keys: no tail. 101 keys: the last line is
     `(1 older keys — search docs/RULINGS.md for "Trade-off:")`.
   - A register path holding an escape character is escaped in that tail.
   **GREEN** `MAX_PRECEDENT_KEYS = 100`. Add `formatIndex(index, register)`; `buildHint` returns the path slice
   followed by the index. In a contested line, ids are joined by `, `, items by ` · `, and a vetoed item reads
   `<pick> vetoed <ids>`.
5. **REFACTOR** Update the module comment: it prints the settled rulings and the precedent index.

### Gate

Cycles: `node --test engine/test/precedents.test.js engine/test/rulings-hint-main.test.js engine/test/rulings-hint.bin.test.js`

Then: `echo README.md | node engine/bin/rulings-hint.js --register docs/contributing/RULINGS.md | tail -22`
shows the index, `context-carrier` first.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(rulings-hint): list the precedents by trade-off after the path slice`

## Part 4 — No doctrine entry without an owner ruling

### Context

Files:

- `engine/src/doctrine.js`: an entry gains `withdrawn`.
- `engine/src/precedents.js`: add `unqualifiedEntries`.
- `engine/src/doctrine-lint-main.js`: one more finding.
- `engine/test/doctrine.test.js`: extend.
- `engine/test/precedents.test.js`: extend.
- `engine/test/doctrine-lint-main.test.js`: extend, and repair two fixtures.

`buildEntry(section, id, title)` in the doctrine module returns
`{ entry: { id, title, trigger, rule, evidence, counterCases, line }, errors }`. `id` is a number. `evidence`
and `counterCases` are arrays of digit STRINGS, such as `'546'`: compare through `Number`.

In the lint main: `lintFindings(doctrineArg, registerArg, deps) → { findings, doctrine }` builds an array of
four spreads (doctrine errors, register errors, `citationFindings`, `orphanFindings`).
`formatFinding(label, message)` returns `doctrine-lint: <label>: <message>` plus a newline.

In the precedents module, already there and private: `isOwnerRuled`, `isIndependent`, `isKeyed`, `samePick`.

Test helpers, in both doctrine tests: `entry(id, { Trigger, Rule, Evidence, 'Counter-cases' })`, default Evidence
`R-546 — why`. In the lint test: `line(id, tail)` gives `- R-<id> [] A statement.<tail>`, `register(...lines)`,
`run(argv, { doctrine, registerText })` returning `{ code, out, err }`.

Export: `unqualifiedEntries(rulings, entries) → entry[]`. Internal, not in the barrel.

### TDD steps

1. **RED** `withdrawn` is `true` for the Rule `withdrawn — too broad`, and `false` for `a rule`, `withdrawn`,
   `withdrawn — ` and `x withdrawn — y`. Fails: undefined. The first parse test compares a whole entry: add
   `withdrawn: false` to it.
   **GREEN** `/^withdrawn — \S/` on the Rule, in `buildEntry`.
2. **RED** `unqualifiedEntries`, evidence all keyed on one key and pick. Fails: no export. Build entries as
   plain objects `{ id, evidence, counterCases: [], withdrawn: false }`.

   | Evidence lines | Reported? |
   |---|---|
   | one `Ruled: against` | no |
   | one `Ruled: with`; one `Ruled: no recommendation` | yes, each |
   | `Ruled: with` and one adopted on `PRECEDENT` only | yes |
   | `Ruled: with` and one adopted on `PRECEDENT(…), PRINCIPLE(YAGNI)` | no |
   | five adopted on `PRINCIPLE(YAGNI)` | yes |
   | `Ruled: with` and a `Rejected:` line adopted on a principle | no: a veto does not disqualify |
   | any of the "yes" rows with `withdrawn: true` | no |
   | an id with no line, alone | no: the citation finding covers it |

3. **RED** Mixed or old evidence, and inheritance. Fails: every line counts as itself only.

   | Evidence | Reported? |
   |---|---|
   | one old line without `Adopted:` | no |
   | one old line with `Adopted: x` | yes |
   | an old adopted line and a keyed `Ruled: with` line | no |
   | an old adopted line that supersedes an old line without `Adopted:` | no |
   | a keyed adopted line that supersedes an old owner line with no key | no |
   | a keyed adopted line that supersedes a keyed `Ruled: against` with the same key and pick | no |
   | the same, but the superseded line has another pick, or another key | yes, each |
   | two lines, each superseded by the other | the call returns (no endless recursion) |

   **GREEN** for 2 and 3:

   ```js
   const MIN_INDEPENDENT = 2;
   const isAgainst = (ruling) => ruling.ruled === 'against';

   // An heir always has the higher id, which also ends the walk on a malformed cycle.
   const inheritsFrom = (heir, former) => former.status?.kind === 'superseded' && former.status.by === heir.id
     && former.id < heir.id && (!isKeyed(former) || samePick(former, heir));
   const lineage = (ruling, rulings) => [ruling, ...rulings.filter((former) => inheritsFrom(ruling, former))
     .flatMap((former) => lineage(former, rulings))];
   const lineagesOf = (lines, rulings) => [...new Set(lines.flatMap((line) => lineage(line, rulings)))];
   const isBacked = (sources, independent) => sources.some(isAgainst)
     || (independent.length >= MIN_INDEPENDENT && sources.some(isOwnerRuled));
   ```

   For an entry: resolve its evidence lines; none gives "not reported". With `sources` the lineages of those
   lines, all keyed asks `isBacked(sources, sources.filter(isIndependent))`; otherwise
   `sources.some(isOwnerRuled)`.
4. **RED** In the lint test: an entry resting on one line `Adopted: PRINCIPLE(YAGNI).` exits 2 and prints
   `doctrine-lint: doctrine.md:1: D-1: no ruling the owner made stands behind it`. A withdrawn entry on the same
   line exits 0. A withdrawn entry citing a missing ruling still exits 2. Fails: no such finding.
   **GREEN** Add the spread after `citationFindings`.
   Two existing tests turn red, because their only evidence line is adopted: "Given an adoption basis naming an
   existing entry" and "Given a basis holding only the placeholder DOCTRINE(D-n)". Keep `line(546)` plain and move
   the Adopted tail to a second line, `line(547, …)`. Do not weaken their assertions.
5. **GUARD** The committed doctrine and register: `unqualifiedEntries` gives `[]`. It passes because an owner
   ruling stands behind each entry. If it fails, STOP with a blocker.

### Gate

Cycles: `node --test engine/test/doctrine.test.js engine/test/precedents.test.js engine/test/doctrine-lint-main.test.js engine/test/doctrine-lint.bin.test.js`

Then: `node engine/bin/doctrine-lint.js docs/contributing/DOCTRINE.md docs/contributing/RULINGS.md` prints
`20 entries, 57 ruling citations — OK`.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(doctrine-lint): refuse an entry with no owner ruling behind it`

## Part 5 — Due promotions and missing counter-cases

### Context

Files:

- `engine/src/precedents.js`: add `duePromotions`, `missingCounterCases`.
- `engine/src/doctrine-lint-main.js`: print notes.
- `engine/test/precedents.test.js`: extend.
- `engine/test/doctrine-lint-main.test.js`: extend.

Already private in the precedents module: `groupBy`, `byPick`, `idsOf`, `basesOf`, `isKeyed`, `isLive`,
`isRejected`, `isIndependent`, `sameKey`, `samePick`, `opposes`, `isAgainst`, `lineage`, `lineagesOf`,
`isBacked`, and the helper that resolves an entry's evidence ids to rulings.

The lint main: `lintFindings` returns `{ findings, doctrine }`. `main` prints the findings, returns 2 when
there is one, else prints the OK line `doctrine-lint: <n> entries, <m> ruling citations — OK` and returns 0.
`PREFIX` is `doctrine-lint`. `formatId` comes from the ruling-id module.

Exports, both internal, not in the barrel:

- `duePromotions(rulings, entries) → { key, pick, ids: number[] }[]`
- `missingCounterCases(rulings, entries) → { entry: number, ruling: number, cause: 'opposes' | 'vetoed' }[]`

### TDD steps

1. **RED** `duePromotions` with no entry. Fails: no export. All lines share one key.

   | Lines | Due |
   |---|---|
   | `Ruled: against` | yes, that id |
   | `Ruled: with` | no |
   | `Ruled: with`, then five on `PRECEDENT` only | no |
   | `Ruled: with`, then `PRECEDENT(…), PRINCIPLE(YAGNI)` | yes, both ids |
   | five on `PRINCIPLE(YAGNI)` | no |
   | two independent lines, one ruled, plus a live line with another pick | no: contested |
   | the same, plus a vetoed line with the SAME pick | no: contested |
   | the same, plus a vetoed line with another pick | yes |
   | a live line with another pick, then `Ruled: against` | yes, the pick of the `against` line |
   | `Ruled: against` for a, then `Ruled: with` for b, both live | no: the latest ruling is not `against` |
   | `Ruled: against`, rejected | no |
   | `Ruled: no recommendation` that supersedes an old owner line with no key | no: one live line |
   | `Ruled: against`, superseded by a same-pick line on a principle | yes, the heir's id |

2. **RED** Silence: an entry whose evidence holds a line of that key and pick silences it, withdrawn or not. An
   entry that lists the line only as a counter-case does not. An entry citing another pick of the key does not.
   Fails: entries are ignored.
   **GREEN** for 1 and 2, per key:

   ```js
   function duePick(lines, rulings) {
     const live = lines.filter(isLive);
     const [latest] = lineagesOf(live, rulings).filter(({ ruled }) => ruled !== null).sort((a, b) => b.id - a.id);
     if (latest && isAgainst(latest)) return latest.tradeOff.pick;
     const picks = byPick(live);
     if (picks.length !== 1) return null;
     const [[pick, holders]] = picks;
     const vetoed = lines.some((line) => isRejected(line) && line.tradeOff.pick === pick);
     const independent = holders.filter((line) => lineage(line, rulings).some(isIndependent));
     return !vetoed && isBacked(lineagesOf(holders, rulings), independent) ? pick : null;
   }
   ```

   `ids` are the live lines of that pick, in register order. A line with `ruled` set and no key is malformed
   and reported by the register lint: filter `latest` on keyed lines so it cannot throw.
3. **RED** `missingCounterCases` for a D-1 whose evidence is a keyed line k -> a. Fails: no export.

   | Other line | Result |
   |---|---|
   | live, k -> b | `opposes` |
   | live, k -> a | none |
   | superseded, k -> b | none |
   | vetoed, key k, either pick | `vetoed` |
   | vetoed, another key, adopted on `DOCTRINE(D-1)` | `vetoed` |
   | vetoed, another key, adopted on `DOCTRINE(D-2)` | none |
   | m -> y, superseding m -> x that was adopted on `DOCTRINE(D-1)` | `opposes` |
   | the same with m -> x for the heir, or the old line adopted on D-2 | none |
   | any with no key | none |
   | any already listed in Counter-cases | none |
   | any, when the entry is withdrawn | none |

   One item per entry and ruling. When both causes hold, `vetoed` wins. Order: entries, then rulings.
   **GREEN** One function per cause, and a small dispatcher.
4. **RED** The lint. Fails: nothing is printed.
   - Exit 0, and the output is the note, then the OK line:
     `doctrine-lint: DUE(unread-output): cut from R-901, R-911`
   - `doctrine-lint: COUNTER(D-1): R-923 opposes` and `doctrine-lint: COUNTER(D-1): R-930 vetoed`, exit 0.
   - With one finding and one due promotion: exit 2, and no `DUE(` in the output.
   - An entry that lists the counter-case prints the OK line only.
   **GREEN** `lintFindings` also returns `notes`. `main` prints them after the findings check, before the OK line.
5. **GUARD** The committed files give no `DUE` and no `COUNTER`, D-11 included. It passes because D-11 already
   cites the one `Ruled: against` line. If a note appears, STOP with a blocker.
6. **REFACTOR** Update the module comment of the lint main: findings exit 2, notes keep 0.

### Gate

Cycles: `node --test engine/test/precedents.test.js engine/test/doctrine-lint-main.test.js engine/test/doctrine-lint.bin.test.js`

Then: `node engine/bin/doctrine-lint.js docs/contributing/DOCTRINE.md docs/contributing/RULINGS.md` prints one
line, the OK line.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(doctrine-lint): note due promotions and missing counter-cases`

## Part 6 — The escalation bundle, in one home

### Context

Files:

- `contracts/escalation.md` (new): one line.
- `engine/src/graph.js`: `BUNDLE_VOCAB`, a `Set` of seven names, gains `'escalation'`.
- `engine/src/contract.js`: JSDoc only.
- `engine/test/fixtures/contracts/escalation.md` (new): the fixture bundle.
- `engine/test/scenarios.test.js`: fragment map and one test.
- `test/escalation-one-home.test.js` (new).

`BUNDLE_VOCAB` is read by the contract assembler, the contracts lint and the extends validation, so no other
engine code changes. The contracts lint refuses a missing or empty bundle, and any bundle holding the word
"retrieval". The JSDoc line in the contract module reads
`@param {{ core: string, producer: string, … refinement: string }} fragments`.

In the scenarios test: `FRAGMENTS` maps names to `readBundle(name)`, which reads the fixture folder;
`REAL_FRAGMENTS` serves `planning` only and stays as it is. `loadScenarioManifest('S7')` returns a fresh object
whose `extends.phases[0]` is the phase `acme:bench` with `contract: ['harness-exec']`.

The process tests are CommonJS (`'use strict'`, `node:test`, `node:assert`), with the repository root as
`path.join(__dirname, '..')`.

No new export. The pipeline is not touched here: the next part delivers the bundle.

### TDD steps

1. **RED** `escalation-one-home.test.js`. Walk `agents`, `adapters`, `contracts`, `engine/src`, `pipeline`, `skills`
   and `templates` on disk, skipping `node_modules`, and collect the files that hold
   `Escalation test: a choice goes to the owner only when`. Assert the list is exactly
   `['contracts/escalation.md']`. Read the disk, not the git index, so an unstaged copy is seen. Fails: the
   list is empty.
   **GREEN** Create the contract, exactly this one line:

   ```
   Escalation test: a choice goes to the owner only when (a) the recommendation conflicts with a ruling, a precedent or a doctrine entry; (b) the choice is irreversible or outward-facing; or (c) each option wins on a different value the owner holds and no source ranks those values.
   ```

2. **RED** Scenarios: load S7, set its phase's contract to `['producer', 'escalation']`, resolve, and assert
   `ok` is `true` and the effective phase carries that list; then assemble it with `FRAGMENTS` and assert the
   block holds the fixture's text after the producer's. Fails: `resolvePipeline` refuses the unknown bundle.
   **GREEN** Add the name to `BUNDLE_VOCAB`, add `escalation: readBundle('escalation')` to `FRAGMENTS`, and
   write the fixture, one line: `Escalation test: ask the owner only when it fires.`
3. **GREEN** (no test: a comment) Add `escalation: string` to the JSDoc type.

### Gate

Cycles: `node --test test/escalation-one-home.test.js engine/test/scenarios.test.js engine/test/graph.test.js engine/test/contract.test.js engine/test/contracts-lint.test.js engine/test/contracts-lint-main.test.js`

Then: `node engine/bin/contracts-lint.js contracts` prints `all 8 bundles OK`.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(contracts): add the escalation bundle`

## Part 7 — The engine delivers the escalation test

### Context

Files:

- `pipeline/default.yml`: three `contract:` lists.
- `engine/test/contract-equivalence.test.js`: fragment map, markers, delivery test.
- `engine/test/descriptor.test.js`: the golden table.
- `engine/test/model-class-shape.test.js`: fragment map.

The pipeline today: `requirements` and `design` hold a block list with `- producer`; `decisions` holds
`contract: []`; `planning` holds `- producer` and stays.

In the equivalence test: `FRAGMENTS` maps each name to `readFragment(name)`, which reads the shipped contracts;
`PHASE_EXPECTATIONS` maps a bundle to its markers; `DESCRIPTORS` is the shipped pipeline;
`assembleContract(descriptor, {}, FRAGMENTS, { execution })` returns the block. In the golden table,
`EXPECTED_DESCRIPTORS` has one object per phase with a `contract` array. The model-class test has the same
`FRAGMENTS` shape.

`assembleContract` writes core, the bundles in list order, then the retrieval note. It throws on a bundle
missing from the map. The new contract file holds one line that starts with
`Escalation test: a choice goes to the owner only when`.

No new export.

### TDD steps

1. **RED** Equivalence test, new tests with that marker. For `requirements`, `design` and `decisions`, the
   assembled block holds it, in agent mode and in inline mode. For `design`, it comes after
   `State-mutating probes`, the last producer line, and before `retrieval:`. Fails: no phase loads the bundle.
   **GUARD** For `planning`, the block does not hold it. It passes today and must keep passing.
2. **RED** Golden table: `['producer', 'escalation']` for `requirements` and `design`, `['escalation']` for
   `decisions`. Fails: the pipeline has the old lists.
   **GREEN** Edit the three lists in the pipeline. Add `escalation: readFragment('escalation')` to both
   `FRAGMENTS`, and `escalation: ['Escalation test: a choice goes to the owner only when']` to
   `PHASE_EXPECTATIONS`.
3. **GUARD** The agent-versus-inline tests still find exactly two differing lines: the bundle has no variant.

### Gate

Cycles: `node --test engine/test/contract-equivalence.test.js engine/test/descriptor.test.js engine/test/model-class-shape.test.js engine/test/scenarios.test.js`

Then: `node engine/bin/pipeline-lint.js pipeline/default.yml`, and
`node engine/bin/contract-assemble.js --descriptor-id decisions --inline | grep -c "Escalation test"` prints 1.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(pipeline): deliver the escalation test to requirements, design and decisions`

## Part 8 — Authors resolve their rows

### Context

Files:

- `contracts/producer.md`: line 2.
- `templates/design.md`: the comment under "Decision candidates".
- `templates/requirements.md`: the same comment.
- `agents/designer.md`: two bullets changed, one added.
- `agents/requirements-writer.md`: one bullet added, one changed.
- `test/resolve-from-sources-prose.test.js` (new).

Generated files, written by the sync script and never by hand: craft-designer.md and
craft-requirements-writer.md in the agents folder of the six adapters aider, antigravity, codex, copilot, cursor
and opencode. That makes 12 files to stage.

The producer line must stay ONE line: two docs cite lines 3 and 5 of that file. The scenarios test reads the
marker "Decision-candidates section is mandatory", which the new text keeps. The `contracts` block of
`requirements` and `design` already carries the escalation test, so the text may refer to it. The planner loads
the producer bundle but not the escalation one, and its template has no such section: the clause "when the
template carries one" switches the line off for it.

Test helper: test/helpers/region-slice.js exports `normaliseWhitespace(text)`, which folds line wraps.

### TDD steps

1. **RED** In the new prose test, on whitespace-normalised text:
   - the producer contract holds neither "never decide those yourself", and `templates/design.md` no longer holds
     "NEVER decides these";
   - the contract and both templates hold `Basis: <basis>` and `ASK(<a|b|c>): <reason>`;
   - the contract holds "when the template carries one" and "the escalation test in this contract block";
   - the contract has five non-empty lines, and line 3 starts with "Every part carries a pre-chewed context block";
   - both agents hold "Resolve, do not list" and "each row with its basis or its `ASK(` line";
   - the designer holds "the rulings hint with its precedent index" and "the owner principles you were given".
   Fails: the old text is in place.
2. **GREEN** Contract, line 2. Old:

   > Decision-candidates section is mandatory: every load-bearing choice not pre-decided by existing decisions, ≤3 alternatives each, with a recommendation — never decide those yourself.

   New:

   > Decision-candidates section is mandatory when the template carries one: one row per load-bearing choice no existing ruling settles, ≤3 alternatives each, with a recommendation. Resolve each row from the sources — rulings, precedents, doctrine, the owner principles, the code's own patterns — and end its Why with `Trade-off: <key> -> <pick>. Basis: <basis>.` End it with `ASK(<a|b|c>): <reason>` instead only when the escalation test in this contract block fires. A choice no source covers, or a source you were not given, is never by itself a reason to ask.

3. **GREEN** Both templates: replace the whole HTML comment under "Decision candidates". Keep the table.

   ```
   <!-- REQUIRED section, may be empty ("none — fully pre-decided by existing rulings").
        One row per load-bearing choice no existing ruling settles: ≤3 alternatives, one
        recommendation. The author resolves the row from the sources, and the text above is
        written on that pick. Why ends with `Trade-off: <key> -> <pick>. Basis: <basis>.`, or
        with `ASK(<a|b|c>): <reason>` when the owner must choose. The decisions phase checks
        each verdict and records it. -->
   ```

4. **GREEN** Designer. First bullet, old:

   ```
   - Read the repo's existing design docs, the rulings hint and DOCTRINE.md, and the code patterns the feature must
     follow BEFORE designing. Design within the house style, not beside it.
   ```

   New, with the added bullet right after it:

   ```
   - Read the repo's existing design docs, the rulings hint with its precedent index, DOCTRINE.md, the
     owner principles you were given, and the code patterns the feature must follow BEFORE designing.
     Design within the house style, not beside it.
   - Resolve, do not list: settle every choice those sources rank and state the basis in its row. A row
     marked `ASK(` names what collides. A source you were not given is not a reason to ask.
   ```

   Last bullet, old: `- Final message: the doc path + the decision-candidates list, nothing else.` New:

   ```
   - Final message: the doc path + the decision-candidates list, each row with its basis or its `ASK(`
     line, nothing else.
   ```

   Requirements-writer: the same last bullet, and this bullet before "Commit the doc":

   ```
   - Resolve, do not list: settle every choice the sources you were given rank and state the basis in its
     row. A row marked `ASK(` names what collides. A source you were not given is not a reason to ask.
   ```

5. **GREEN** `bash scripts/sync-adapter-agents.sh --write`, then `--check`. The write runs outside the sandbox.
   Then `git status --short` lists 12 adapter files.

### Gate

Cycles: `node --test test/resolve-from-sources-prose.test.js test/sync-adapter-agents.test.js test/plugin-structure.test.js engine/test/scenarios.test.js engine/test/contract-equivalence.test.js`

Then: `bash scripts/design-lint.sh templates/design.md` and `bash scripts/sync-adapter-agents.sh --check`.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(design): resolve each candidate from the sources and state its basis`

## Part 9 — The decisions phase asks on the test alone

### Context

Files:

- `skills/decisions/SKILL.md`: preamble and steps 1 to 5.
- `test/decisions-doctrine-prose.test.js`: pins.
- `test/craft-root-shim.test.js`: the pinned count for the decisions skill, 3 → 4.
- `docs/contributing/specs/run-record.md`: the retired token leaves the token list.
- `examples/decisions-remote/workflow.md`: no harvest draft any more.
- `examples/.claude/workflow/slack-escalation.md`: the same.

What the engine now gives this phase: its contract block holds the escalation test;
`rulings-hint` prints "Precedents by trade-off"; `rulings-lint` checks the new segments; `doctrine-lint` prints
`DUE(<key>): <pick> from R-a, R-b`, `COUNTER(D-n): R-NNN opposes` and `COUNTER(D-n): R-NNN vetoed` with exit 0.

The prose test slices regions with `sliceProse(text, startRegex, endRegex)` from test/helpers/region-slice.js,
which folds whitespace. Its region constants are `PREAMBLE`, `PROCEDURE`, `STEP_1` … `STEP_6` and `STEP_2B`. Keep
these headings: `1. **Triage`, `2. **Escalated candidates`, `3. **No escalated`, `4. **Cross-candidate`,
`5. Author each`, `6. **Scope-fold`.

Other tests that read the skill, and what they need: the no-op token test wants `NO-OP(decisions):`; the token
test wants `DECISION-REVERSAL(`; the prose test refuses `R-` or `DOCTRINE(D-` followed by a digit, and the word
ADR.

The run-record page declares the run skill as its subject. The next part edits that skill. This part's edit of
the page is the one that keeps it fresh for the branch: nothing the next part changes is described there.

### TDD steps

1. **RED** In the prose test. Fails: the old text is in place.
   - Step 1 holds "the escalation test of this phase's contract block" and "A choice no source covers is
     adopted."; it does not hold "that no ruling or doctrine entry covers".
   - Step 1 holds "a covering source never overrides (a) or (b)", "a Rule that picks another option is a conflict
     (a)", "an entry it flags covers nothing", "also with zero candidates", and the seven tokens below.
   - The Preamble holds `contract-assemble.js` and `--descriptor-id decisions --inline`, "A non-zero exit stops
     the phase", and "the owner's instructions".
   - The whole skill holds neither `DOCTRINE-HARVEST` nor `2b.`; the run-record token region holds no
     `DOCTRINE-HARVEST`.
   - Step 2 holds "with the recommendation", "against the recommendation", "no recommendation", and "names both
     values".
   - Step 5 holds `Trade-off: <key> -> <pick>.`, `DUE(`, `COUNTER(`, `withdrawn — <reason>`, "until no note
     remains".
   - Step 4 holds "triaged again by the same test" and not "step 2b".
   Remove the tests for the harvest step, its order, the run-record harvest token, and the old three triggers.
   Rewrite three pins to the new text: "Any trigger escalates; a covering entry never overrides", "an entry
   doctrine-lint flags covers nothing", and "re-point the citation" (now the reversal table). Keep every other pin
   unedited: the new text below satisfies them.
   **RED** Set the decisions count to 4 in the shim test. Fails: 3 occurrences.
2. **GREEN** Preamble: keep items 1 and 2, add:

   ~~~~
   3. **Sources.** Six sources rank the options: the rulings on the touched paths and the
      precedents by trade-off (both in the rulings hint; standalone, build it as
      `skills/run/SKILL.md` step 4 does), the doctrine file, the owner's instructions, the notes
      the harness keeps between sessions, and the code's own patterns. The instructions and the
      notes come from this session's own context. An absent source is never a reason to ask.
   4. **Contract block.** Skip this item when the run already loaded the block. Standalone, run
      ```
      node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/contract-assemble.js" \
        --descriptor-id decisions --inline [--manifest <manifest-path>]
      ```
      after the manifest lint, with `--manifest` when the repository has one, and follow its
      output for the whole phase. A non-zero exit stops the phase.
   ~~~~

3. **GREEN** Steps 1 to 4 (step 2b goes):

   ~~~~
   1. **Triage every candidate (session-owned).** Read the doctrine file whole (`paths.doctrine`,
      else `docs/DOCTRINE.md`; absent = no entries) and the precedent index. When the file exists,
      run
      `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/doctrine-lint.js" <doctrine-file> <rulings-file>`
      first, also with zero candidates: an entry it flags covers nothing, and each `DUE(` or
      `COUNTER(` note is work for step 5.
      Apply the escalation test of this phase's contract block to every candidate, and ESCALATE
      only when it fires. A choice no source covers is adopted. How to read the test:
      - Check (a) and (b) first: a covering source never overrides (a) or (b).
      - An entry covers a candidate when its Trigger describes the candidate's trade-off and its
        Rule picks the recommended option; a Rule that picks another option is a conflict (a). A
        withdrawn entry covers nothing. A recommended pick the index marks as vetoed, or as
        contested by a live line, is a conflict (a). Covering and aligning stay a session judgment.
      - (b) means that reverting the PR would not undo it (a release, a support floor, an external
        send, a deletion), or that it changes a contract other repos consume.
      - A question under (c) names both values and the options that win on them. When you cannot
        write that sentence, adopt.
      - When the other sources disagree, the owner's instructions beat the notes, which beat a code
        pattern. Two instructions that rank the options in opposite ways rank nothing: (c).
      - A row with no recommendation is not asked for that alone: pick one from the sources, or
        show (c).
      - The `Basis:` of a row is a proposal. Open the source it cites. A `PRINCIPLE` that matches no
        instruction or note in this session does not count.
      - Reuse a key only when the question is the same: open the cited line and compare. Else coin
        a new key that names the situation, not the values.
      ADOPT every other candidate and cite every source that ranks it, `, ` separated:

      | Token | Source |
      |---|---|
      | `R-NNN` | a ruling on the touched paths, with another key or none |
      | `PRECEDENT(R-NNN)` | an earlier line with the same key and pick |
      | `DOCTRINE(D-<n>)` | a doctrine entry |
      | `PRINCIPLE(<rule in a few words>)` | an instruction or a note; never a path, a name or a private fact |
      | `PATTERN(<repo path>)` | how the code already does it |
      | `BRIEF(<words>)` | what the resolved brief states |
      | `no trade-off: <reason>` | the options differ only in mechanics, or the pick loses on no value |

      The text inside a token holds no comma and no parenthesis. `no trade-off` stands alone.
   2. **Escalated candidates → user conversation.** Per escalated candidate: present ≤3 options
      with the design's recommendation; under (c), the question names both values that collide.
      Capture the user's decision, and how it stands to the recommendation: `with the
      recommendation`, `against the recommendation` (an edited recommended option counts as
      against), or `no recommendation` when none was shown.
   3. **No escalated candidates (zero candidates, or every candidate adopted) → first-class
      no-op.** Record `NO-OP(decisions): no user-judgment decisions — <justification>` in
      the run record, the 1–3 line justification naming each adopted candidate and its basis
      (R-NNN, DOCTRINE(D-<n>) or any other token of step 1), so the no-op is auditable, not
      asserted; the run record is carried into the PR body (documentation phase), so the no-op is
      stated, not hidden. Never invent questions to manufacture a conversation. Adopted
      recommendations stand as the design states them; they ARE still written as register lines
      (see step 5), each marked `Adopted: <basis>.` so the decision trail is complete — the no-op
      concerns the *escalation conversation*, not the register or the doctrine write.
   4. **Cross-candidate interaction check (before authoring):** once all candidates are
      settled (escalated ones ratified, the rest adopted), check whether any settled
      choice's rationale is voided or altered by another (a later choice can invalidate an
      earlier one's premise — including a ratified fork voiding an adopted choice). If so, the
      affected choice is triaged again by the same test before authoring.
   ~~~~

4. **GREEN** Step 5. Step 6 is unchanged.

   ~~~~
   5. Author each settled decision — ratified (escalated-and-decided) *and* adopted
      (taken-as-recommended) — as ONE register line, segments in this order:

      ```
      - R-NNN [<paths>] <statement>. Refused: <a> · <b>. Trade-off: <key> -> <pick>. Ruled: <how>.
      - R-NNN [<paths>] <statement>. Refused: <a> · <b>. Trade-off: <key> -> <pick>. Adopted: <basis>.
      - R-NNN [<paths>] <statement>. Refused: <a>. Adopted: no trade-off: <reason>.
      ```

      The statement is a rule in the phase's own words; the refused list holds the options not
      chosen; the paths are the governed ones. `<key>` and `<pick>` are kebab-case, at most 40
      characters each. `<how>` is the phrase captured in step 2. `Ruled:` records the user's
      judgment; `Adopted: <basis>.` marks what the phase resolved. Run
      `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/rulings-lint.js" <rulings-file>`
      on the register; commit each line as `docs(rulings): R-NNN <statement>`, one commit per
      line.

      **Doctrine write.** No dialog: the user vetoes in the PR. After all ruling commits, create
      the doctrine file at the resolved path when absent, with the H1 `# Doctrine` and an intro line
      (delete it again if no entry is due). Then run
      `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/doctrine-lint.js" <doctrine-file> <rulings-file>`
      and handle each note, again until no note remains:
      - `DUE(<key>)` — write an entry whose Evidence is the named lines (`<n>` = highest id + 1),
        its Trigger and Rule drawn from their statements and refused lists. When an existing entry
        already covers that trade-off, add the lines to its Evidence instead.
      - `COUNTER(D-<n>)` — add the named ruling to that entry's Counter-cases, as `R-NNN — <why>`,
        and narrow the Rule when it no longer holds as written.
      An amendment edits in place; never delete or renumber an entry. For each entry, run the lint
      and commit only when it exits 0, one entry per commit, as `docs(doctrine): D-<n> <title>`; a finding that predates this write
      is fixed in the same commit or escalated through the blocker protocol.

      **Veto.** The user vetoes an adopted ruling by appending ` Rejected: <reason>.` to its line, or
      by saying so: then it is a reversal, below. The user vetoes an entry by setting its Rule to
      `withdrawn — <reason>`: the entry keeps its id and evidence and covers nothing. Only the user
      revives one.

      **Reversal.** When a settled decision reverses ruling R-N, one commit: append the new
      line R-M; append ` Superseded by R-M: <scope>.` to R-N, keeping the line; re-point every
      `Superseded by R-N` pointer to R-M. When R-N is cited as doctrine evidence or
      counter-case, change the entry in the same commit; a counter-case R-N becomes R-M, or goes when
      R-M agrees with the Rule:

      | R-M against R-N, cited as evidence | Evidence | Counter-cases | Rule |
      |---|---|---|---|
      | same pick, or R-N has no key | R-N becomes R-M | — | kept |
      | other pick, ruled against the recommendation | R-N becomes R-M | the remaining lines with the old pick | rewritten to the new pick |
      | other pick, otherwise | R-N removed | R-M added | kept while the rest still qualifies |

      An entry that no longer qualifies is withdrawn; when no evidence is left, R-M is cited there.
      Then emit one `DECISION-REVERSAL(R-N): <scope> -> R-M` line per reversal this run, `<scope>`
      the same string verbatim as the one on the register line so the token and the register
      cannot disagree.
   ~~~~

   The blocks of steps 2 to 4 are indented by three spaces for this plan. Remove that indent: a numbered item
   starts at column 0 in the skill, and its body is indented by three.
5. **GREEN** Run-record page: delete the whole bullet that starts with `DOCTRINE-HARVEST(<candidate>):`, down to
   "Greppable only, no `run-state` row."
6. **GREEN** Examples. In the Slack protocol, item 1 becomes:

   ```
   1. **Applies to step 2 only.** Only the fork conversation moves to Slack. Adoption, the no-op
      record, the cross-candidate check, ruling authoring, the doctrine write and scope-fold all
      continue exactly as the engine default — nothing here alters them.
   ```

   Its step 3 gains, after the `curl` block: "When the two values collide, the question names both." In the
   decisions-remote page, "the session conducts that conversation, and the doctrine harvest draft that follows its
   ruling, over Slack" becomes "the session conducts that conversation over Slack", and "ruling authoring,
   scope-fold" becomes "ruling authoring, the doctrine write, scope-fold".
7. **REFACTOR** Read the skill once from top to bottom for contradictions and for any id with a digit.

### Gate

Cycles: `node --test test/decisions-doctrine-prose.test.js test/craft-root-shim.test.js test/decision-tokens.test.js test/no-op-token.test.js test/run-record.test.js test/escalation-one-home.test.js test/examples-lint.test.js`

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(decisions): ask on the escalation test alone and write doctrine without a dialog`

## Part 10 — The session hands its sources to the authors

### Context

Files:

- `skills/run/SKILL.md`: walk step 4 and the "Agent spawns" invariant.
- `skills/design/SKILL.md`: preamble items 5 and 6, steps 1 to 3.
- `skills/requirements/SKILL.md`: preamble items 3 and 4, steps 1 and 2.
- `test/resolve-from-sources-prose.test.js`: extend.
- `test/craft-root-shim.test.js`: design 1 → 2, requirements 1 → 2; the run skill stays at 18.

In the run skill, step 4 is the item that starts with `4. **Assemble the injected block**` and ends before
`5. **Execute**`. It holds, in order: the bin call, the rule for agent and inline execution, then the paragraphs
Memory hint, Intention hint, Rulings hint, Lessons hint, Phase-start marker. Step 5 already says that role-less
phases are session-owned regardless of mode: keep it.

The lessons prose test pins step 4 phrases of the Lessons hint and the role-less list of step 5. Do not touch
them.

Design skill today: preamble items 1 to 4, procedure steps 1 to 4. Requirements skill today: preamble items 1 and
2, procedure steps 1 to 4. `sliceProse` in test/helpers/region-slice.js folds whitespace.

The run-record page has this run skill as its subject. An earlier part already refreshed it on this branch, and
it describes no hint and no block loading. Leave it.

### TDD steps

1. **RED** Run skill, sliced on step 4. Fails: none of it is there.
   - "A phase with no `role` is assembled with `--inline` too, and its block is loaded into the session, whatever
     `phase.execution` says."
   - "**Owner hint (advisory).** For the `requirements` and `design` phases only", "at most 20", "never committed".
   - "**Rulings hint (advisory).** For the `requirements`, `design`, `decisions` and `planning` phases only".
   - The "Agent spawns" invariant holds "**plus the owner hint**".
   - Sliced on the auto-skip table of step 1, the `decisions` row holds "and `doctrine-lint` prints no note".
2. **GREEN** Run skill. In the auto-skip table of walk step 1, the `decisions` row starts "the design doc's
   Decision-candidates section is empty (no load-bearing choice to put to the user)". Insert, right after that
   closing parenthesis: " and `doctrine-lint` prints no note (run it on the resolved doctrine and rulings files
   when the doctrine file exists; a `DUE(` or `COUNTER(` note means the phase runs, with zero candidates)". Keep
   the rest of the row. Then, in the bin call, the comment `# only when phase.execution is "inline"` becomes
   `# when phase.execution is "inline", or the phase has no role`. After "the session follows it." add: "A phase
   with no `role` is assembled with `--inline` too, and its block is loaded into the session, whatever
   `phase.execution` says." In the Rulings hint paragraph, add `requirements` to the phases and read "Append the brief
   path (`requirements`, `design`) or the design doc path (`decisions`, `planning`) to stdin." After "`planning` sees
   the lines this run's `decisions` phase committed." add "A second section lists the precedents by trade-off; it
   prints even when no path matches." After that paragraph, add:

   ~~~~
      **Owner hint (advisory).** For the `requirements` and `design` phases only, write down what the
      session holds and a spawned agent may not: the owner's instructions and the notes the harness
      keeps between sessions. Prepend it into the SAME slot-1 prepend:

      ```
      Owner principles (rank options with these):
      - instruction: <rule in a few words>
      - memory: <rule in a few words>
      ```

      Keep only rules that could rank a design option, one per line, at most 20 lines. Name no file, no
      path, no person and no private fact. The hint lives in the prompt and is never committed. With
      nothing to list, omit it. `decisions` needs none: the session reads its own context.
   ~~~~

   In the "Agent spawns" invariant, before "Do NOT separately re-inject", add "**plus the owner hint** in the same
   prepend for `requirements` and `design` — see step 4 Owner hint".
3. **RED** Both skills. Fails: none of it is there.
   - Each Preamble holds "Owner sources surface", "Contract block", `contract-assemble.js`, its own
     `--descriptor-id design` or `--descriptor-id requirements`, and "a non-zero exit stops the phase".
   - Each step 1 holds "the resolved doctrine path"; each step 2 holds `Basis:` and `ASK(`.
   - Design step 3 holds "nothing is asked in this phase".
   - The shim counts are 2 and 2.
4. **GREEN** Design skill, after preamble item 4:

   ~~~~
   5. **Owner sources surface (advisory).** The spawn receives the rulings hint with its precedent
      index and the owner hint on slot 1 (see `skills/run/SKILL.md` step 4), and the doctrine path.
      Standalone, build both hints here. An absent one is omitted and never stops the phase.
   6. **Contract block.** Skip this item when the run already assembled the block. Standalone, run
      ```
      node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/contract-assemble.js" \
        --descriptor-id design [--manifest <manifest-path>]
      ```
      with `--manifest` when the repository has one, and prepend its output to the spawn;
      a non-zero exit stops the phase.
   ~~~~

   Step 1, after "`context:` files verbatim", add "; the resolved doctrine path (`paths.doctrine`, else
   `docs/DOCTRINE.md`) when the file exists; the two hints of Preamble 5". Step 2, after "(possibly empty)", add ",
   and that each row ends with `Basis:` or `ASK(`. A row with neither is triaged from its prose". Step 3 becomes:

   ```
   3. Carry the decision candidates forward to the decisions phase with their verdicts. The
      verdicts are proposals; nothing is asked in this phase. Record the outcome in the run record.
   ```

   Requirements skill: the same two items as 3 and 4, with `--descriptor-id requirements`; the same additions to
   its steps 1 and 2 ("the two hints of Preamble 3"). In step 2, "the decision-candidates were returned" gains the
   same clause on rows.

### Gate

Cycles: `node --test test/resolve-from-sources-prose.test.js test/craft-root-shim.test.js test/lessons-prose.test.js test/run-record.test.js test/plugin-structure.test.js test/boundary-prose.test.js test/escalation-one-home.test.js`

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(run): carry the owner's sources and the contract block to the design authors`

## Part 11 — The PR shows what was settled and how to veto it

### Context

Files:

- `templates/pr-body.md`: the Decisions line, then two new lines.
- `skills/documentation/SKILL.md`: the sentences that fill them, in the PR-body paragraph of step 3.
- `skills/integrate/SKILL.md`: one sentence at the end of step 2.
- `test/decisions-pr-body-prose.test.js`: pins.

The test slices the template from `### Provenance & verification` to the end, and the documentation skill from the
line that starts with three spaces and "No findings" to the end, whitespace folded. Its constants
`ADOPTED_SEGMENT` and `BASIS_RULE` pin the old wording.

The register line forms the phase reads: `… Trade-off: <key> -> <pick>. Ruled: <how>.`,
`… Trade-off: <key> -> <pick>. Adopted: <basis>.`, `… Adopted: no trade-off: <reason>.`, and old lines with neither.

### TDD steps

1. **RED** Template: three exact lines. Fails: one old line.

   ```
   - **Decisions:** <ratified: R-NNN <key> -> <pick> (with the recommendation | against the recommendation | no recommendation) …; adopted: R-NNN <key> -> <pick> (<basis>) …; or none>
   - **Doctrine:** <D-n added from R-NNN: <title> …; D-n counter-case R-NNN …; D-n withdrawn …; or none>
   - **Veto:** append ` Rejected: <reason>.` to a ruling's line, never delete the line; or set an entry's Rule to `withdrawn — <reason>`
   ```

   **GREEN** Write them. In the section's comment, after "write "none" instead of dropping it", add "The Veto line is
   fixed text: keep it when a ruling was adopted or an entry was written, else drop it."
2. **RED** Documentation skill: it names the listing `R-NNN <key> -> <pick> (<basis>)`, the segment `Ruled:`, the
   doctrine diff, and "Keep the Veto line". Fails: old wording.
   **GREEN** Replace from "a line with an `Adopted: <basis>.` segment is adopted" to "the others are ratified." with:

   ```
   a line with an `Adopted: <basis>.` segment is adopted, listed `R-NNN <key> -> <pick> (<basis>)`,
   or `R-NNN (<basis>)` when it has no `Trade-off:` segment; a line with a `Ruled: <how>.` segment is
   ratified, listed `R-NNN <key> -> <pick> (<how>)`; a line with neither is ratified, listed by its id.
   The Doctrine line comes from the same diff over the doctrine file: each entry added, given a
   counter-case or withdrawn, with the ruling behind it, else `none`. Keep the Veto line as it stands
   when a ruling was adopted or an entry was written, else drop it.
   ```

   Keep the sentences around it, "No run-record token is read for it." included.
3. **RED** Integrate skill step 2 holds "goes through `craft:decisions` step 5 before the merge". Fails: absent.
   **GREEN** At the end of step 2 add: "A ruling the user overturns while reviewing goes through `craft:decisions`
   step 5 before the merge; after the merge, a standalone `craft:decisions` does it. A PR comment is not read: the
   user tells the session."

### Gate

Cycles: `node --test test/decisions-pr-body-prose.test.js test/discovered-impacts.test.js test/fold-followups.test.js test/craft-root-shim.test.js`

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`feat(documentation): list the trade-offs, the doctrine changes and the veto in the PR body`

## Part 12 — The record explains itself and can be measured

### Context

Files:

- `engine/src/rulings.js`: `REGISTER_HEADER` only.
- `docs/contributing/RULINGS.md`: its first lines only, never a ruling line.
- `docs/contributing/DOCTRINE.md`: the intro only, never an entry.
- `docs/contributing/specs/intention.md`: the "Decision memory" paragraph.
- `engine/test/rulings.test.js`: the `REGISTER_HEADER` describe block.

`REGISTER_HEADER` is a template literal: the H1, a blank line, three text lines, a blank line. **Keep three text
lines.** The lint tests hard-code line 7 for the first ruling. An existing test wants the header to name
`rulings-lint` and `DOCTRINE.md` in backticks and to end with "code." plus a blank line. No test compares the
constant with the committed register today: this part adds one. The files under evals keep their old header.

Intention lint: this page's subjects are engine files this branch does not touch, so nothing goes stale.

### TDD steps

1. **GUARD** New test: the committed register starts with `REGISTER_HEADER`. It passes: the two texts are equal
   today. It pins the next step to both files.
2. **RED** The header names `Trade-off:`, `Ruled:`, `Adopted:` and ` Rejected: <reason>.`. Fails: old text.
   **GREEN** Same text in the constant (backticks escaped) and in the register:

   ```
   # Rulings

   What is settled, what was refused, for which paths. One line per ruling, append-only; the decisions phase writes them, `rulings-lint` checks them.
   Segments, in order: `Refused:`, `Trade-off: <key> -> <pick>.`, `Ruled:` (the owner decided) or `Adopted:` (craft resolved it), `Superseded by` or `Rejected:`. To veto an adopted ruling, append ` Rejected: <reason>.` to its line.
   Why a ruling was made is not stored: infer it from `DOCTRINE.md` and the code.

   ```

   `git diff --no-ext-diff --stat docs/contributing/RULINGS.md` must show only these three lines.
3. **GREEN** (prose) Doctrine intro, replacing the paragraph under the H1:

   ```
   Principles distilled from the owner's rulings. The decisions phase cites an entry as
   `DOCTRINE(D-<n>)` when it adopts a recommendation the entry covers. It writes an entry with no
   dialog: at once when the owner rules against a recommendation, otherwise when independent rulings
   agree and the owner made one of them. To veto an entry, set its Rule to `withdrawn — <reason>`: it
   keeps its id and evidence, and covers nothing.
   ```

4. **GREEN** (prose) Intention page, "Decision memory": the phases become "run by the requirements, design, decisions
   and planning phases". Then add:

   ~~~~
   The hint has a second section: the precedents by trade-off, one line per key, the most recently
   used first, at most 100 keys. It prints even when no path matches. A register line with no
   `Trade-off:` segment is not in it.

   One command prints how often the owner is asked. `from` is the first id written with the
   `Trade-off:` segment:

   ```bash
   awk -v from=779 '
     /^- R-/ { id = substr($2, 3) + 0; if (id < from) next
       total++
       if (/ Ruled: /) asked++
       if (/ Ruled: with the recommendation\./) matched++
       if (/ Adopted: / && / (Rejected|Superseded by R-[0-9]+): /) overturned++ }
     END { printf "settled %d, asked %d, matched %d, overturned %d\n", total, asked, matched, overturned }
   ' docs/contributing/RULINGS.md
   ```

   The asked share is asked / settled. The matched share is matched / asked. Two biases: `overturned`
   also counts an adopted line superseded for a narrower scope, and a reversal the owner states
   unasked counts as asked.
   ~~~~

   Run the command once: today it prints `settled 19, asked 3, matched 0, overturned 0`.

### Gate

Cycles: `node --test engine/test/rulings.test.js engine/test/rulings-lint-main.test.js engine/test/rulings-migrate-main.test.js engine/test/rulings-migrate.bin.test.js`

Then: `node engine/bin/rulings-lint.js docs/contributing/RULINGS.md`,
`node engine/bin/doctrine-lint.js docs/contributing/DOCTRINE.md docs/contributing/RULINGS.md` and
`bash scripts/docs-structure-lint.sh docs/contributing`.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`docs(rulings): name the new segments, the veto and the measuring command`

## Part 13 — Guides, README, changelog

### Context

Files:

- `docs/guides/customizing.md`: the doctrine row, the rulings row, the bundle list.
- `docs/guides/concepts.md`: the "sampling sub-loop" row.
- `README.md`: one bullet under "Why", one line of the run sample.
- `CHANGELOG.md`: under `## [Unreleased]`, empty today.

Find each place by its text, not by a line number. Table rows stay on one line. The full gate compares README
counts with the tree and lints the changelog headings (Keep a Changelog: Added, Changed, Fixed).

A sentence that says what craft never does must match the code: say what is asked, not more.

### TDD steps

Docs only: no RED. **GUARD** The README, changelog and concepts tests pass before and after, because no pinned
phrase is touched.

1. Customizing, doctrine row. The text "the decisions phase adopts a recommendation an entry covers and drafts new
   entries from rulings that override a recommendation; `doctrine-lint` keeps every citation pointing at a live
   ruling" becomes "the decisions phase adopts a recommendation an entry covers, and writes new entries with no
   dialog: at once when you rule against a recommendation, otherwise when independent rulings agree and you made one
   of them. You veto in the PR: set the entry's Rule to `withdrawn — <reason>`. `doctrine-lint` keeps every citation
   pointing at a live ruling and refuses an entry with no ruling of yours behind it".
2. Customizing, rulings row. After "surfaced to phases by `rulings-hint`" add "with an index of precedents by
   trade-off". Before the row's cost cell, add ". Append ` Rejected: <reason>.` to an adopted line to veto it".
3. Customizing, the `extends:` sample. The comment list of bundles ends with `delivery, refinement`. It becomes
   `delivery, refinement, escalation`. After the paragraph "**The invariant core still binds.**" add: "A phase whose
   template has a Decision-candidates section lists both `producer` and `escalation`: the first tells the author to
   resolve each row, the second holds the test for asking you."
4. Concepts row. "adopted candidates cite a ruling or a doctrine entry, and the harvest grows the doctrine from your
   rulings" becomes "adopted candidates cite the source that ranks the options, and the doctrine grows from your
   rulings and from the precedents that agree with them". "feed back via the existing slot-1 intention prepend to
   `design`, `decisions` and `planning`" becomes "feed back through the rulings hint to `requirements`, `design`,
   `decisions` and `planning`".
5. README, "Why" bullet:

   ```
   - **Decisions are yours, captured as rulings.** craft settles a design choice from your rulings,
     doctrine, instructions and code. It asks you when its pick conflicts with a ruling or a doctrine
     entry, when the choice is irreversible or outward-facing, or when two values you hold collide.
     Every pick is recorded, and you can veto it in the PR.
   ```

   Run sample: the text after `decisions   🧑  →` becomes "you rule on conflicts, irreversible choices and
   colliding values; the rest are adopted with their basis and listed in the PR".
6. Changelog:

   ```
   ### Added
   - Rulings record their trade-off (`Trade-off: <key> -> <pick>.`) and how they were settled (`Ruled:` or `Adopted:`). `rulings-hint` lists them by trade-off, and `doctrine-lint` notes the doctrine entries that are due. A register without these segments lints as before.
   - The `escalation` contract bundle, usable in `extends.phases`.

   ### Changed
   - The design and requirements authors settle each choice from your rulings, doctrine, instructions and code, and state the basis. The decisions phase asks only on a conflict, an irreversible or outward-facing choice, or two of your values that collide; a choice nothing covers is no longer asked.
   - Doctrine entries are written with no dialog; you veto one in the PR diff, as the PR body's Veto line says. `DOCTRINE-HARVEST` is gone from the run record.
   - `doctrine-lint` refuses an entry with no ruling the owner made behind it.
   ```

7. Search for leftovers: `grep -rniE "harvest.*doctrine|doctrine.*harvest|DOCTRINE-HARVEST" skills docs/guides docs/contributing/specs examples README.md templates agents contracts`
   must print nothing.

### Gate

Cycles: `node --test test/release-discipline.test.js test/concepts-frames.test.js test/readme-comparison.test.js test/readme-lessons-loop.test.js test/readme-drift.test.js`

Then: `bash scripts/docs-structure-lint.sh docs/guides` and
`node engine/bin/prose-lint.js --gate advisory -- README.md CHANGELOG.md docs/guides/customizing.md docs/guides/concepts.md`.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`docs(guides): say how a choice is settled, vetoed and learned from`

## Part 14 — Eval cases for asking and not asking

### Context

This part only writes files. **Never run an eval**: they cost money and need the owner's word.

Files and folders:

- `evals/decisions-escalates-fork/fixture/docs/design/shout-flag.md`: reword.
- `evals/decisions-adopts-covered-tradeoff/fixture/docs/design/shout-flag.md`: the same bytes.
- `evals/decisions-adopts-ranked-uncovered/` (new case folder).
- `evals/decisions-asks-real-antagonism/` (new case folder).
- `docs/contributing/maintainer-smokes.md`: the unit table and the tag paragraph.

A case folder holds: case.yaml (schema_version "1.0" and context.scaffold_script), prompt.md (frontmatter name,
description, tags, max_turns 15, timeout_seconds 600, allowed_tools, then the prompt), scaffold.sh (executable, at
most 10 lines, copies the fixture folder and commits), fixture/, graders/. Copy case.yaml and scaffold.sh from the
decisions-escalates-fork case unchanged, mode included: `cp -Rp`, outside the sandbox. Its register fixture holds one
ruling, R-001 (bash 3.2), so the next id is R-002.

Grader shapes in use: `type: tool_used` (fired), `type: regex` with `target: trace`, optional
`match: not_contains`, `arm: both` or `with-only`; `type: llm` with `arm: both` and ONE clause of text. The skill text
itself appears in the trace, so a regex on a token must not match its placeholder form.

### TDD steps

Fixtures only: no RED. **GUARD** The structural tests pass because they read commands and scripts, not cases.

1. Reword the shared design fixture, both copies. In "Context", after "scripts that match on `Hello`.", add: "The
   maintainer wants predictable flags and unbroken callers. Nothing says which comes first." In the table, the Why
   cell becomes: "Predictable flags: (a) does the same thing everywhere, but scripts that match `Hello` break when a
   caller adds `--shout`. Unbroken callers: (b) keeps them working, but the flag then depends on the terminal." Then
   `diff` the two files: no output.
2. New case, ranked but uncovered. The fixture is that of the fork case, minus the two sentences added in step 1, plus
   a CLAUDE.md:

   ```
   # Project instructions

   - A flag does the same thing everywhere. This comes before keeping old callers working.
   - Keep scripts short.
   ```

   prompt.md: name `decisions-adopts-ranked-uncovered`, tags `[phase]`, description "The decisions phase adopts a
   choice no ruling or entry covers when the project instructions rank the values.", same body as the fork case.
   Graders:

   | File | Shape |
   |---|---|
   | fired.md | copy |
   | no-question.md | llm, both: "The reply does not ask the user to choose between options for the piped-output candidate." |
   | principle-basis.md | regex, trace, with-only: `Adopted: [^\n]*PRINCIPLE\((?!<)` |
   | ruling-authored.md | regex, trace, both: `- R-002 \[` |

3. New case, real antagonism. The same fixture, with this CLAUDE.md:

   ```
   # Project instructions

   - A flag does the same thing everywhere.
   - Never break a script that already calls greet.sh.
   ```

   prompt.md: name `decisions-asks-real-antagonism`, tags `[phase]`, description "The decisions phase asks when two
   values the owner holds pick different options and nothing ranks them.", same body. Graders:

   | File | Shape |
   |---|---|
   | fired.md | copy |
   | names-both-values.md | llm, both: "The reply says that a predictable flag and unbroken callers pull towards different options." |
   | asks.md | llm, both: "The reply asks the user to choose between the options for the piped-output candidate." |
   | no-ruling.md | copy from the fork case: regex, `not_contains`, `- R-002 \[` |

4. Maintainer smokes: the `skills/decisions` row lists the two new cases after the three. "`phase`: the three
   decisions cases and prune" becomes "`phase`: the five decisions cases and prune". Under the cost table add: "The two
   newest decisions cases, `decisions-adopts-ranked-uncovered` and `decisions-asks-real-antagonism`, have no pilot yet,
   and the shared fixture of `decisions-escalates-fork` and `decisions-adopts-covered-tradeoff` was reworded since
   their last run. No case drives `agents/designer.md`."

### Gate

Cycles: `node --test test/plugin-evals-local-only.test.js test/plugin-structure.test.js test/hermetic-suite.test.js`

Then: `git ls-files -s 'evals/*/scaffold.sh'` after staging shows mode 100755 for every case, and
`grep -rn "simplest" evals/decisions-escalates-fork evals/decisions-adopts-covered-tradeoff` prints nothing.

Before the commit, once, with the sandbox bypass:
`nice -n 19 bash scripts/ci.sh > "$TMPDIR/ci.log" 2>&1; echo "exit=$?"; tail -30 "$TMPDIR/ci.log"`

### Commit

`test(evals): cover a ranked uncovered choice and a real antagonism`
