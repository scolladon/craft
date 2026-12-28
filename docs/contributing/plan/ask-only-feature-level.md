# Plan — ask-only-feature-level

> Source: design doc `docs/contributing/design/ask-only-feature-level.md` · Rulings `R-929 to R-945`
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.
> `plan-lint.sh` enforces the schema below — the plan phase cannot close without it.

## Shape

```
1 token + key ─► 2 Reference: line + init ─► 3 the test, read by the decisions phase
                                                   │
      7 docs + evals ◄─ 6 PR body ◄─ 5 run skill + ledger ◄─ 4 the row
```

| Part | Lands | Requirements |
|---|---|---|
| 1 | `REFERENCE(` in the basis grammar, the `reference` key in the manifest | R8, half of R7 |
| 2 | the `Reference:` line of the contract block, the init question | R6, R7 |
| 3 | the test with its levels, how the decisions phase reads it, the found-gap section, the two ledger lines | R1, R2, R3, R4, R9, half of R10 |
| 4 | the row form: producer contract, templates, author skills | R4 |
| 5 | the route in the run skill, the token homes, the resume row | R9, R10, R11 |
| 6 | the PR body: Decisions, Questions, refresh | R10 |
| 7 | README, changelog, guide, smokes, evals, the old-doc guard | R5 |

Seven parts, not six: `plan-lint` blocks a part over 6 files, and the parts name 38 files before the
evals and the generated mirrors. The grammar lands before the prose that names the token (1 before 3).

**The design holds the exact product text.** Where a part says "text of section N", copy the block of that
section of docs/contributing/design/ask-only-feature-level.md as it stands, without its fence. Keep the
indent of the block and wrap as it is wrapped there.

Already done, never redone: the register (R-929 to R-945, with R-779 and R-700 superseded).

After the last part the session runs the full gate once. No part runs it.

## Part 1 — The `REFERENCE(` basis and the `reference` key

### Context

Shell writes and signed commits in this worktree need the Bash sandbox off (`git add`, `git commit`,
scripts that write). Edit and Write work as they are. Stage explicit paths, never `commit -am`. Prefix
heavy commands with `nice -n 19`.

Files edited:

- `engine/src/precedents.js`
- `engine/test/precedents.test.js`
- `engine/src/manifest-vocabulary.js`
- `engine/src/manifest.js`
- `engine/test/manifest.test.js`

Design: section 4, "The key" and "The token". Every new symbol is **internal**: nothing is exported.

- precedents.js: BASIS_TOKENS is a list of `[kind, pattern, read]`. `worded(word)` builds the pattern of a
  free text with no comma and no parenthesis. Its last row is `['brief', worded('BRIEF'), String]`.
  DERIVED_KINDS stays `precedent` and `doctrine`: a line on a reference is independent. No other reader of a
  basis changes, they all work on the kind.
- precedents.test.js, tables to extend: `single` (rows `[name, text, kind, ref]`) and `refused` (texts) in
  `describe('parseBasis')`; `clean` (rows `[name, lines]`) just after `faultyTargets`; OLDER_BASES, a list of
  `quoted(write, kind, draw)` for the random lists. Helpers there: `keyed(id, tail)`, `citing(id)`.
- manifest-vocabulary.js: TOP_KEYS, last row `'extends', 'policy', 'intention', 'hygiene', 'lessons'`.
- manifest.js: `validateManifest(manifest, opts)` walks the entries through a switch, one case per key. A
  small validator to copy the shape of: `checkLessonsDir(value, errors)`.
- manifest.test.js: ALWAYS_EXISTS is the usual `fileExists`. The `lessons` tests at the end of the file show
  the loop form `for (const [label, value] of …)`.
- engine/test/init-emit.test.js holds its own copy of TOP_KEYS. Part 2 changes it, not this part.
- An invisible character in a test title breaks the mutation runner: name it in words in the title, and
  write it as an escape in the value.

### TDD steps

**Cycle 1 — the token.**

1. RED: `single` gains `['a reference', 'REFERENCE(a pinned row)', 'reference', 'a pinned row']`. Fails:
   `parseBasis` returns `null`, the token is outside the grammar.
2. RED: OLDER_BASES gains a `quoted` row for `REFERENCE`, kind `'reference'`, drawn by `randomPhrase`, in the
   form of the `BRIEF` row. Fails: each random list that draws it parses to `null`.
3. RED: `clean` gains
   `['the target was adopted on a pinned row of the reference', [keyed(901, 'Adopted: REFERENCE(a pinned row).'), citing(901)]]`.
   Fails: two findings, "adoption basis is outside the grammar" and "rests only on a precedent or a doctrine
   entry".
4. GUARD: `refused` gains `'REFERENCE()'`, `'REFERENCE( )'`, `'REFERENCE(a, b)'`, `'REFERENCE(a (b))'`,
   `'xREFERENCE(a)'`, `'REFERENCE(a)x'`, `'reference(a)'`. They pass before the change because no token
   matches, and after it because `worded` is anchored and bans those characters.
5. GREEN: add `['reference', worded('REFERENCE'), String]` to BASIS_TOKENS, after the `brief` row.

**Cycle 2 — the key.**

1. RED: `{ reference: 'git 2.56.1' }` gives `ok: true` and `errors` equal to `[]`. Fails with
   `unknown top-level key: reference`.
2. RED, one looped test, each value giving exactly one error, compared with `deepEqual`:
   `reference must be a non-empty one-line string, such as "git 2.56.1"`. Values: the number `2.56`, `null`, a
   list `['git']`, an object `{ name: 'git' }`, `''`, three blanks, `'git\n2.56.1'`, `'git 2.56.1\n'`,
   `'git\t2.56.1'`, `'git\u20282.56.1'`, `'git\u20292.56.1'`. Fails with the unknown-key message.
3. GREEN: `'reference'` joins TOP_KEYS. In manifest.js add the message and the pattern as named constants,
   `checkReference(value, errors)` with a JSDoc like its neighbours, and `case 'reference'` before
   `case 'extends'`. The pattern is `/[\p{Cc}\p{Zl}\p{Zp}]/u`. Refuse a non-string, a text that is empty once
   trimmed, and a text the pattern matches.

REFACTOR: none expected.

### Gate

```bash
(cd engine && nice -n 19 node --test test/precedents.test.js test/manifest.test.js test/rulings-lint-main.test.js test/doctrine-lint-main.test.js) && bash scripts/static-lints.sh
```

### Commit

`feat(engine): accept a reference key and a REFERENCE( basis`

## Part 2 — The `Reference:` line and the init question

### Context

Shell writes and signed commits in this worktree need the Bash sandbox off (`git add`, `git commit`,
scripts that write). Edit and Write work as they are. Stage explicit paths, never `commit -am`. Prefix
heavy commands with `nice -n 19`.

Files edited:

- `engine/src/contract.js`
- `engine/test/contract.test.js`
- `engine/test/contract-assemble-main.test.js`
- `engine/src/init-emit.js`
- `engine/test/init-emit.test.js`
- `skills/init/SKILL.md`

Design: section 4, "How it travels" (the exact line) and the table row on init. Part 1 landed the manifest
key. New symbols are **internal**, except the optional `reference` field of the `Answers` typedef, which is
the public input of `craft:init`. Its surfaces are the typedef and the init catalog, both here, and the
customizing guide, in Part 7.

- contract.js: `assembleContract(descriptor, manifest, fragments, opts)` pushes strings to `sections` and
  joins them with a line feed. After the loop on `descriptor.contract` comes
  `sections.push(deriveRetrievalNote())`. Copy the shape of `renderPhaseToolsLine(manifest, phaseId)`: a line,
  or `null`. The JSDoc of `assembleContract` lists the assembly order and the manifest type: update both.
- `renderReferenceLine(manifest, descriptor)` returns `null` when the manifest has no `reference` or when
  `descriptor.contract` does not include `escalation`. It checks nothing else: manifest-lint already
  refused a bad value. The execution mode plays no part.
- contract.test.js: FRAGMENTS has no `escalation` entry. Use
  `{ ...FRAGMENTS, escalation: readBundle('escalation') }`; the fixture file exists. For the real
  descriptors, read pipeline/default.yml with `parsePipeline`, exported by engine/src/descriptor.js, as
  contract-equivalence.test.js does.
- contract-assemble-main.test.js: `repositoryWith(files, frontmatter)` writes a throwaway repository and
  returns the manifest path; `main(args, io)` runs the bin. The main spreads the manifest whole, so it needs
  no change.
- init-emit.js: `emitManifest(answers)` sets one key per answer; one of its last lines reads
  `if (answers.context) frontmatter.context = answers.context;`.
- init-emit.test.js: a local TOP_KEYS copy, and the test "every top-level frontmatter key is in TOP_KEYS"
  with one answer of each kind.
- The init skill: the Tier-0 catalog is a table of `| Point | Question | Emits |`. The last row is
  `policy`. test/craft-root-shim.test.js counts the script calls of that file: add none.

### TDD steps

**Cycle 1 — the line.** One named constant in the test holds the whole expected line, with `git 2.56.1`.

1. RED, looped over `requirements`, `design`, `decisions` and both modes: with
   `{ reference: 'git 2.56.1' }`, the assembled block holds the whole line exactly once, after the
   escalation text, and the next line starts with `retrieval:`. Fails: no such line.
2. RED in contract-assemble-main.test.js: a repository whose frontmatter is `reference: git 2.56.1`, run
   with `--descriptor-id design`, prints the line. Fails: the main prints no such line.
3. GUARD: `planning` with the key gives no line that starts with `Reference:`. It passes now because nothing
   renders the line; after GREEN it proves the descriptor condition.
4. GUARD: with no key, and with a `null` manifest, the three phases hold no line that starts with
   `Reference:`. Same reason; after GREEN it proves the manifest condition.
5. GREEN: `renderReferenceLine`, and its push between the bundles and the retrieval note.

**Cycle 2 — init.**

1. RED: `emitManifest({ name: 'ci', reference: 'git 2.56.1' })` gives
   `frontmatter.reference === 'git 2.56.1'`. Fails: the field is `undefined`.
2. GUARD: with no `reference`, and with `''`, `frontmatter` has no own `reference` key. It passes now
   because the emitter ignores the answer.
3. Add `'reference'` to the local TOP_KEYS copy and `reference: 'git 2.56.1'` to the all-answers test.
4. RED: the init skill holds the whole new table row, question and emitted form. Read the file from the test
   as engine/test/propose-prose-lint-wiring.test.js does. Fails: no such row.
5. GREEN: the typedef line, the emitter line, and this row after `policy` in the Tier-0 table:

```
| reference | "Does this product copy the behaviour of another tool? (name and version, e.g. `git 2.56.1`, or leave empty)" | `reference: <text>` |
```

### Gate

```bash
(cd engine && nice -n 19 node --test test/contract.test.js test/contract-equivalence.test.js test/contract-assemble-main.test.js test/init-emit.test.js) && node --test test/craft-root-shim.test.js && bash scripts/static-lints.sh
```

### Commit

`feat(engine): carry the reference to the phases that decide`

## Part 3 — The test, its levels, and how the decisions phase reads it

### Context

Shell writes and signed commits in this worktree need the Bash sandbox off (`git add`, `git commit`,
scripts that write). Edit and Write work as they are. Stage explicit paths, never `commit -am`. Prefix
heavy commands with `nice -n 19`.

Files edited:

- `contracts/escalation.md`
- `test/escalation-one-home.test.js`
- `skills/decisions/SKILL.md`
- `test/decisions-doctrine-prose.test.js`
- `agents/designer.md`
- `agents/requirements-writer.md`

Generated, not edited by hand: the copies of the two agents in each adapter folder (craft-designer.md and
craft-requirements-writer.md, 12 files). Run `bash scripts/sync-adapter-agents.sh --write`, then stage the
12 paths that `git status --short adapters` lists.

Design: sections 1, 3, 5 (its first block) and 6 (its second and third blocks), and the agents row of
section 2. No exported symbol.

- The escalation fragment becomes three lines: the whole block of section 1. The opening
  "Escalation test: a choice goes to the owner only when" must stay, and in this file only.
- The decisions skill, step 1, from "How to read the test:" to step 2:
  - "A choice no source covers is adopted." becomes "A choice no source covers is adopted, unless (d) fires."
  - The bullets of section 3 replace the bullets "Check (a) and (b) first…", "(b) means that…" and
    "A question under (c)…". The bullet "An entry covers a candidate when…" stays word for word, right after
    the new "Check (a) and (b) first" bullet. The other bullets stay.
  - The last sentence of the bullet "When the other sources disagree…" becomes the text of section 3.
  - The token table gains the `REFERENCE(<pin row>)` row of section 3 before `PATTERN`. Part 1 landed the
    token in the engine.
  - After the paragraph that ends "`no trade-off` stands alone.", add the `COVERED(` paragraph of section 6.
- Step 2: its opening "2. **Escalated candidates → user conversation.**" stays on its line, since the tests
  slice on it. The `ESCALATED(` paragraph of section 6 follows that opening, before "Per escalated
  candidate:".
- A new section file, skills/decisions/found-gap.md, from section 5. It is not in the skill itself: the
  entry output of the phase has to stay under 28,000 characters. test/craft-root-shim.test.js lists it.
- Two sentences the design did not list, and that the new test makes incomplete:
  - Preamble 3 opens with "Six sources rank the options: …". After the sentence that ends "the code's own
    patterns.", add "With a `Reference:` line in the contract block, a pinned row is a seventh."
  - "A row with no recommendation is not asked for that alone: pick one from the sources, or show (c)."
    ends with "or show (c) or (d)."
- The two agents: "state the basis in its row" becomes "state its level and its basis in its row". The
  phrase is wrapped over two lines in the requirements-writer.
- Limits: the skill stays under 28,000 characters (17,777 today) and holds no numbered ruling, doctrine or
  ADR id. Its count of script calls stays at 6.
- decisions-doctrine-prose.test.js: `sliceProse(text, start, end)` collapses blanks, so a pinned sentence is
  written on one line. TRIAGE_RULES holds `[name, sentence]` rows read in step 1. ADOPT_TOKENS lists the
  tokens. Regexes PREAMBLE, PROCEDURE, STEP_1, STEP_2, STEP_3 and the bound TO_END exist.
- A rule sentence that no test protects is reported at review: every sentence below is pinned for that.

### TDD steps

**Cycle 1 — the fragment and the authors.** In escalation-one-home.test.js.

1. RED: CONDITIONS becomes the four strings below. All four fail: the file holds the old (a), (b) and (c),
   and no (d).

```js
const CONDITIONS = [
  '(a) the recommendation conflicts with a ruling, a precedent, a doctrine entry or a pinned reference behaviour',
  '(b) the choice is irreversible: reverting the pull request would not undo it',
  '(c) on a `story` row, each option wins on a different value the owner holds and no source ranks those values',
  '(d) on a `story` or `contract` row, the choice changes a contract others consume and no source ranks the options',
];
const LEVEL_RULES = [
  ['the first level that fits is taken', 'Level of a row, the first that fits:'],
  ['a contract row is the shape of a public surface', '`contract` is the shape of a public surface (a name, a type, an error kind, a result field, the breaking mark)'],
  ['a story row is what the feature does or includes', '`story` is what the feature does for its user, or what the change includes and leaves out'],
  ['a mechanics row is what no consumer observes', '`mechanics` is what no consumer can observe (where the code lives, an algorithm, the width of a test matrix, the form of a performance gate)'],
  ['a public change is never mechanics', 'A row that changes a public surface is never `mechanics`.'],
  ['no line means no reference', 'With no `Reference:` line in this block, there is no pinned reference behaviour.'],
];
```

2. RED: one test per LEVEL_RULES row, and one test that `contract`, `story` and `mechanics` are defined in
   that order. Fail: the file holds no level.
3. RED: for each of the two author agents, the text with its blanks collapsed holds
   "state its level and its basis in its row". Fails on the old phrase.
4. GREEN: the fragment, the two agents, the mirrors.

**Cycle 2 — reading the test.** In decisions-doctrine-prose.test.js.

1. RED: in the first step 1 test, "A choice no source covers is adopted." becomes "A choice no source covers
   is adopted, unless (d) fires.". In TRIAGE_RULES, the rows "When you cannot write that sentence, adopt."
   and "Two instructions … rank nothing: (c)." go, and these come in. Each fails: the skill lacks the
   sentence.

```js
  ['the mark of a level is only a proposal', 'The `Level:` of a row is a proposal. Judge it from the alternatives, not from the mark: name what a consumer can observe that differs between them.'],
  ['a nameable difference is not mechanics', 'When you can name one, the row is not `mechanics`.'],
  ['doubt takes the first level', 'In doubt, take the level the contract block lists first.'],
  ['a row with no level is judged the same way', 'A row with no level, as in an older doc, or with another word, gets its level the same way.'],
  ['(a) and (b) hold on any level', 'Both hold on a row of any level.'],
  ['(b) is what a revert would not undo', '(b) means that reverting the PR would not undo it (a release, a support floor, an external send, a deletion).'],
  ['a public change alone is not irreversible', 'A change of a public surface alone is not (b).'],
  ['(c) fires only on a story row', '(c) fires only on a `story` row.'],
  ['a question under (c) names both values', 'A question under (c) names both values and the options that win on them.'],
  ['an antagonism it cannot word is not (c)', 'When you cannot write that sentence, (c) does not fire.'],
  ['(d) fires on what others consume', '(d) fires on a `story` or `contract` row that adds, changes or removes something others consume.'],
  ['a ranking source covers (d)', 'Any source of the table below that ranks the options with the recommended pick covers it.'],
  ['no trade-off never covers (d)', '`no trade-off` names no source, so it never covers (d).'],
  ['a mechanics row with clashing values is adopted', 'A `mechanics` row with two clashing values is adopted on its recommendation.'],
  ['an unranked mechanics row has its basis', 'When no source ranks it, its basis is `no trade-off: no consumer can observe the pick`.'],
  ['a pinned row counts only when the reference was run', "A pinned row covers a candidate only when the design doc's matrix shows what the reference did when it was run."],
  ['a pinned row covers a requirements row too', 'It covers a row of the requirements doc too.'],
  ['two opposite instructions rank nothing', 'Two instructions that rank the options in opposite ways rank nothing, and no lower source settles them: (c) on a `story` row, (d) on a row that changes a contract.'],
  ['a row with no recommendation is not asked for that alone', 'A row with no recommendation is not asked for that alone: pick one from the sources, or show (c) or (d).'],
  ['a reference basis names a pinned row', "a row of the design doc's pinned matrix, in a few words of that row; only with a `Reference:` line in the contract block"],
```

2. RED: ADOPT_TOKENS gains the code span `REFERENCE(<pin row>)`. Fails: the table lacks it.
3. RED: the preamble holds "With a `Reference:` line in the contract block, a pinned row is a seventh.".
   Fails: it names six sources alone.
4. GUARD: "a covering source never overrides (a) or (b)" stays pinned as it is. It passes before and after,
   because the new bullet keeps those words.
5. GREEN: the edits of step 1 and of the preamble.

**Cycle 3 — the ledger lines and the found gap.**

1. RED: three tables like TRIAGE_RULES, on three slices: step 1, step 2 (STEP_2 to STEP_3) and the new
   section (`/^## Found gap/` to TO_END). Fails: no sentence and no such heading.

```js
const COVERED_RULES = [
  ['an adopted contract change gets its line', 'For each adopted candidate that changes a contract others consume, append `COVERED(<key>): <level> — <what changes>` to the ledger, all of them in one call.'],
  ['the PR body marks those picks', 'The PR body marks those picks.'],
  ['the line holds the judged level', '`<level>` is the one you judged, here and in step 2; the row stays as written.'],
];
const ESCALATED_RULES = [
  ['the line comes before the question', 'Before a question is shown, append its line: `ESCALATED(<key>): <a|b|c|d> <level> — <what collides>`, one line per question.'],
  ['the key is the one of the register line', 'The key is the one the register line will hold.'],
  ['the first case in letter order is named', 'When several cases fire, name the first in letter order.'],
  ['the letters of an ask are options', 'In a row, the letters of `ASK(` are the options, never the case.'],
  ['a key gets one line', 'A key that already has its line is not appended again.'],
  ['both lines hold no private fact', 'Both tokens follow the limit of step 4 on private facts and hold no secret.'],
  ['with no run the lines go to the output', 'With no open run, list them in the final output.'],
];
const FOUND_GAP_RULES = [
  ['the run skill sends here from any phase', 'The run skill sends here, from any phase, an in-scope finding whose fix needs a choice.'],
  ['the candidate is the choice of the fix', 'The candidate is that choice, never whether to fold or to defer.'],
  ['the choice is stated as a row', 'State it as a row: the options, one recommendation, a level and a basis.'],
  ['the same test triages it', 'Triage it by step 1, with the contract block of this phase: when the block is not in the context, make the call of Preamble 4.'],
  ['an adopted gap is ruled then folded', 'Adopted: write its register line as step 5 says, then fold the finding.'],
  ['a case that fires asks', 'A case fires: ask as step 2 says.'],
  ['deferring may be an option', 'One of the options may be to defer the finding.'],
  ['the answer is recorded', 'Record the answer as step 5 says.'],
  ['the ledger lines carry the phase in flight', 'The ledger lines carry the phase in flight.'],
  ['the reference is run and pinned first', 'When the choice turns on the reference, run the reference and add the pinned row to the design doc first.'],
];
```

2. RED: in step 2, the index of `ESCALATED(<key>):` is not -1 and is lower than the index of "Per escalated
   candidate:". Fails: the token is absent.
3. GREEN: the two paragraphs and the section.

### Gate

```bash
node --test test/escalation-one-home.test.js test/decisions-doctrine-prose.test.js test/resolve-from-sources-prose.test.js test/decision-tokens.test.js test/standalone-hint-pointer.test.js test/skill-text.test.js test/craft-root-shim.test.js test/sync-adapter-agents.test.js && (cd engine && nice -n 19 node --test test/contract-equivalence.test.js test/contracts-lint.test.js) && bash scripts/static-lints.sh
```

### Commit

`feat(decisions): ask only on a feature-level or irreversible choice no source settles`

## Part 4 — The row: a level before its basis

### Context

Shell writes and signed commits in this worktree need the Bash sandbox off (`git add`, `git commit`,
scripts that write). Edit and Write work as they are. Stage explicit paths, never `commit -am`. Prefix
heavy commands with `nice -n 19`.

Files edited:

- `contracts/producer.md`
- `templates/design.md`
- `templates/requirements.md`
- `skills/design/SKILL.md`
- `skills/requirements/SKILL.md`
- `test/resolve-from-sources-prose.test.js`

Design: section 2. No exported symbol. Part 3 landed the levels in the escalation fragment and the author
agents.

- The producer contract has five lines, and a test counts them. Only line 2 changes, from "Resolve each row"
  to its end, by the second block of section 2. Its opening "Decision-candidates section is mandatory when
  the template carries one: …, with a recommendation." stays.
- Both templates hold the same comment above the candidates table. The part from "Why ends with" to "records
  it." becomes the text of the first row of section 2's table. In that table the pipes are escaped for the
  table: write them plain in the comment. The columns of the candidates table do not change.
- The two skills, step 2: "and that each row ends with `Basis:` or `ASK(`. A row with neither is triaged from
  its prose." becomes the text of the third row of that table.
- resolve-from-sources-prose.test.js: `assertContains(file, phrase)` collapses blanks. VERDICT_FORMS is
  `['Basis: <basis>', 'ASK(<a|b|c>): <reason>']` and stays. `procedureStep(file, start, end)` slices a step.

### TDD steps

**Cycle 1 — the form.**

1. RED, for the producer contract and both templates: each holds
   `Level: <story|contract|mechanics>. Trade-off: <key> -> <pick>. Basis: <basis>.` and
   `Level: <level>. ASK(<a|b|c>): <reason>`. Fails: no file names a level.
2. RED, producer contract alone: the first and the third row below fail, the old line lacks them. The second
   and the fourth are `GUARD` rows: their words stay while the text around them is rewritten.

```js
const PRODUCER_RULES = [
  ['the sources include the pinned reference', "Resolve each row from the sources — rulings, precedents, doctrine, a pinned reference behaviour, the owner principles, the code's own patterns — and end its Why with"],
  ['an ask needs the escalation test', 'instead only when the escalation test in this contract block fires'],
  ['the letters are options and the reason opens with the case', 'the letters in `ASK(` are the options, and the reason opens with the case that fires, as in `case (d)`.'],
  ['a missing source is never a reason to ask', 'A choice no source covers, or a source you were not given, is never by itself a reason to ask.'],
];
```

3. RED, both templates: "when the owner must choose: the letters are the options. The decisions phase checks
   each level and verdict and records it.". Fails on the old comment.
4. GUARD: the five-line test and both VERDICT_FORMS tests pass before and after, because the rewrite stays on
   line 2 and keeps both forms.
5. GREEN: the contract and the templates.

**Cycle 2 — the check of the author skills.**

1. RED, for both skills, in the return step: "that each row holds `Level:` and ends with `Basis:` or `ASK(`."
   and "A row that lacks one is triaged from its prose.". Fails on the old sentence.
2. GREEN: the two skills.

### Gate

```bash
node --test test/resolve-from-sources-prose.test.js test/escalation-one-home.test.js test/design-lint.test.js test/craft-root-shim.test.js && (cd engine && nice -n 19 node --test test/contract-equivalence.test.js test/contracts-lint.test.js) && bash scripts/static-lints.sh
```

### Commit

`feat(design): give each decision row a level`

## Part 5 — The route in the run skill and the token homes

### Context

Shell writes and signed commits in this worktree need the Bash sandbox off (`git add`, `git commit`,
scripts that write). Edit and Write work as they are. Stage explicit paths, never `commit -am`. Prefix
heavy commands with `nice -n 19`.

Files edited:

- `skills/run/SKILL.md`
- `skills/run/rebuild.md`
- `docs/contributing/specs/run-record.md`
- `test/fold-followups.test.js`
- `test/decision-tokens.test.js`
- `test/model-retry-token.test.js`

Design: sections 5 (its second block) and 6. No exported symbol. Part 3 landed both tokens and the section
"Found gap", the file skills/decisions/found-gap.md.

**Bound.** The run skill holds at most 45,000 characters: 44,995 today, 44,928 after this part. Do the two
cuts and the additions in one edit session, then check with `wc -m`. A test in test/run-skill-split.test.js
fails above the bound.

- Cut 1: the paragraph that opens "`design` and `review` are already concern-named (no alias)" and ends
  "dispatched verbatim (step 2).", just before the heading "Walk error paths", with one of the two blank
  lines around it.
- Cut 2: the line "(This block is the Execution port's spawn verb — the Claude binding. See …)", the last one
  of the "Agent spawns" invariant. Never touch the harness release rule.
- In the invariant **Impacts: fold or defer at discovery**: after "It is never folded or deferred silently."
  add "The first rule that fits decides:". The bullet on a probe comes before the one on a new decision,
  and both take the text of section 5. "Every other finding is folded." stays last.
- In the table under "Run-record tokens", add the row at the end of section 6, before the `MEMORY-RETRACT(`
  row. Keep the escaped pipes: it is a table cell.
- The rebuild section: in the resume table, the `decisions` cell ends with "…from that line.". Append:
  "A key with an `ESCALATED(<key>):` line and no register line is answered in a user message, or asked again
  with no new line."
- The spec: in the list under "The tokens below are greppable only", after the `RULE(<key>)` item and
  before `MEMORY-RETRACT(`, add the two items below. Add no regex row.

```
- `ESCALATED(<key>): <a|b|c|d> <level> — <what collides>` — emitted by `craft:decisions` step 2, one
  line per question, before the question is shown. `<key>` is the trade-off key the register line will
  hold, and `<level>` is the level the phase judged. The phase column is the phase in flight, so a gap
  found in `validation` reads `<run-id> validation ESCALATED(<key>): …`. When several cases fire, the line
  names the first in letter order. A key that already has its line is not appended again, so a resumed run
  writes no second line. The `documentation` phase counts these lines per case in the PR body.
- `COVERED(<key>): <level> — <what changes>` — emitted by `craft:decisions` step 1, after triage, one line
  per adopted candidate that changes a contract others consume, all in one append. The phase column is
  the phase in flight. The `documentation` phase lists those picks first and marks them.
  Both lines follow the limit of `RULE(<key>)`: no name of a person or a client, no link, no absolute
  path, no path outside the repository and no private fact, no secret and no env assignment.
```

Tests to extend: RULE_FORM_HOMES in decision-tokens.test.js is `[name, file, start, end]` for the run table,
the decisions skill and the spec; `readRegion` slices one. In the run table the pipes of the form are
escaped, `<a\|b\|c\|d>`. VERDICT_PHRASES in fold-followups.test.js is read against the `invariant` slice.

### TDD steps

**Cycle 1 — the route.**

1. RED: the third entry of VERDICT_PHRASES becomes the entries below. The first four and the fifth's opening
   are absent today. The last one quotes kept words: a `GUARD` entry.

```js
  'The first rule that fits decides:',
  'An in-scope finding whose fix needs a new decision is a candidate: triage it by **Found gap** of `craft:decisions`, printed with `skill-text.sh decisions found-gap`.',
  'Adopted: fold it with a ruling recorded through the decisions flow.',
  'A case fires: ask through the blocker protocol, then fold it the same way',
  'defer it with reason needs its own decision',
```

2. RED: the bullet "An in-scope finding whose fix needs a paid or live probe, waits on an external trigger, or
   adds feature behaviour is deferred." is in the invariant and comes before "An in-scope finding whose fix
   needs a new decision". Fails: today it comes after.
3. RED: in model-retry-token.test.js, one test asserts that the run skill no longer holds "are already
   concern-named". Fails: it holds it. The end anchor of the step 9 slice becomes
   `/^### Walk error paths/`; that test passes before and after, a `GUARD`, since the heading exists already.
4. GREEN: the cuts, the sentence and the bullets.

**Cycle 2 — the tokens.**

1. RED: for the run table and the spec, the region holds the `ESCALATED(` form and the `COVERED(` form.
   Fails: neither home names them. The decisions skill passes already, from Part 3: a `GUARD` row.
2. RED: the run table holds "`craft:decisions` steps 1 and 2, in any phase; `ESCALATED(` before its question
   is shown". Fails: no such row.
3. RED: the spec holds "names the first in letter order", "The phase column is the phase in flight" and
   "Both lines follow the limit of `RULE(<key>)`". Fails: no such items.
4. RED: the rebuild section holds the resume sentence, whole. Fails: the row ends at the `RULE(` sentence.
5. GUARD: no table row of the spec vocabulary holds `ESCALATED(` or `COVERED(`. It passes because no reader
   parses them.
6. GREEN: the table row, the spec items, the resume row.

### Gate

```bash
wc -m skills/run/SKILL.md && node --test test/fold-followups.test.js test/decision-tokens.test.js test/model-retry-token.test.js test/run-skill-split.test.js test/boundary-prose.test.js test/run-record.test.js test/craft-root-shim.test.js test/skill-text.test.js && bash scripts/static-lints.sh
```

### Commit

`feat(run): triage a found gap by the same test and record each question`

## Part 6 — The PR body

### Context

Shell writes and signed commits in this worktree need the Bash sandbox off (`git add`, `git commit`,
scripts that write). Edit and Write work as they are. Stage explicit paths, never `commit -am`. Prefix
heavy commands with `nice -n 19`.

Files edited:

- `templates/pr-body.md`
- `skills/documentation/SKILL.md`
- `skills/propose/SKILL.md`
- `test/decisions-pr-body-prose.test.js`

Design: section 7. No exported symbol. Parts 3 and 5 landed both ledger lines.

- The template: the Decisions line changes, and the Questions line follows it, before Doctrine.
- The documentation skill, PR-body step, starts at the indented line "No findings → the fold step records
  nothing.". After "or `R-NNN (<basis>)` when it has no `Trade-off:` segment;" comes the clause on an adopted
  line with a `COVERED(` line. The last sentence on tokens, "For the Decisions and Doctrine lines,
  `RULE(<key>):` is the only run-record token read.", becomes the two sentences of section 7. "The trailer
  carries R-ids, not ADR numbers." stays.
- The propose skill, step 3: put the refresh right after the pointer to the policy spec that opens the step
  and before "Obey the returned surface:". The `ask` surface hands the body to the user there, so a later
  place would show an old body. This is still before the prose lint, as the design asks.
- The test file holds DECISIONS_LINE, ONLY_TOKEN_READ and NO_TOKEN_READ, and the slice PR_BODY_STEP. It does
  not read the propose skill yet.

### TDD steps

**Cycle 1 — the template.**

1. RED: DECISIONS_LINE takes the new text of section 7. Fails on the old line.
2. RED: the trailer holds the Questions line, whole, right after the Decisions line. Fails: no such line.
3. GREEN: the template.

**Cycle 2 — the two skills.**

1. RED: the PR-body step holds each phrase below. Fails: the step reads one token.

```js
const COVERED_MARK = 'an adopted line whose key has a `COVERED(<key>): <level> — <what changes>` line comes first and ends with `[contract: <what changes>]`;';
const QUESTIONS_COUNT = "The Questions line counts this run's `ESCALATED(<key>):` lines per case, or reads `none`.";
const ONLY_TOKEN_READ = 'For these three lines, `RULE(<key>):`, `COVERED(<key>):` and `ESCALATED(<key>):` are the only run-record tokens read.';
```

2. RED: step 3 of the propose skill holds "Refresh the Decisions and Questions lines first: a gap found after
   the draft can add a ruling or a question.", and its index is lower than the index of "Obey the returned
   surface:" and of "**Prose-lint the drafted body". Slice from `/^3\. \*\*Consult .propose/` to TO_END.
   Fails: the sentence is absent.
3. GREEN: the two skills.

### Gate

```bash
node --test test/decisions-pr-body-prose.test.js test/decision-tokens.test.js test/fold-followups.test.js test/craft-root-shim.test.js && (cd engine && nice -n 19 node --test test/propose-prose-lint-wiring.test.js) && bash scripts/static-lints.sh
```

### Commit

`feat(documentation): count the questions and mark contract picks in the PR body`

## Part 7 — Living docs, evals and the old-doc guard

### Context

Shell writes and signed commits in this worktree need the Bash sandbox off (`git add`, `git commit`,
scripts that write). Edit and Write work as they are. Stage explicit paths, never `commit -am`. Prefix
heavy commands with `nice -n 19`.

Files edited, plus the cases under `evals/`:

- `README.md`
- `CHANGELOG.md`
- `docs/guides/customizing.md`
- `docs/contributing/maintainer-smokes.md`
- `test/design-lint.test.js`

Design: section 8 and the R5 row of its test strategy. A docs part: no source changes. **The evals are paid:
never launch one.** test/plugin-evals-local-only.test.js refuses any test or script that names an evals path,
so nothing here pins a fixture.

**README.** The bullet "Decisions are yours, captured as rulings": the sentence "It asks you when its pick
conflicts … collide." takes the text of section 8. In "What a run looks like", the `decisions` line keeps its
label and arrow, and its text after the arrow is the one of section 8. Touch no count.

**Changelog.** Under Unreleased, add an Added and a Changed heading before the existing Fixed one:

- Added: "A manifest can name the tool your product copies: `reference: git 2.56.1`. Its observed behaviour
  is then the default answer of the design and decisions phases, a pinned row is a source that ranks above
  your instructions, and a pick that departs from it is asked unless a ruling settles it. `craft:init` asks
  for it."
- Added: "A ruling can rest on `REFERENCE(<pin row>)`. An older craft refuses a register that holds it."
- Added: "The run ledger holds one `ESCALATED(` line per question of the escalation test and one `COVERED(`
  line per adopted pick that changes a contract. The PR body gives the number of questions per case and lists
  the adopted contract picks first."
- Changed: "craft asks you fewer questions. A change of a public contract is adopted when a source ranks its
  options with the recommended pick, and is asked only when none does. A choice between two values is asked
  only on what the feature does, never on mechanics. An irreversible choice is always asked."
- Changed: "Each decision row carries a level: `story`, `contract` or `mechanics`. A design doc with no level
  still passes its lint, and the decisions phase judges the level."
- Changed: "A gap found during a run whose fix needs a choice passes the same test. It no longer goes to you
  each time."

**Customizing guide.** In the table of "Ports (cross-cutting)", a row after **user doctrine**, with the same
four cells: `**reference** *(Tier 0)*`; what it buys: one line, `reference: git 2.56.1`, names the tool your
product copies; the design runs it and pins what it does, a pinned row is cited as `REFERENCE(<pin row>)`
and ranks above your instructions, and a pick that departs from it is asked unless a ruling settles it; cost:
each cited behaviour is pinned by a run of the reference; sample `—`.

**Maintainer smokes.** In the coverage table, the decisions row gains the two new cases. "`phase`: the six
decisions cases" becomes eight. After the paragraph on `run-enters-phase-once`, add one on the two cases: they
have no row, they are written and not yet run, one checks that a ruled public name is adopted with no
question, the other that the same name with no source is asked. Say also that the decisions fixtures got a
`Level:` mark after the pilots, but for `decisions-noop-when-clear`, which stays a row of an older doc.

**Edited eval cases.** In docs/design/shout-flag.md of the fixture of these five cases, the Why of row 1 ends
with ` Level: story.` before the closing pipe: decisions-asks-real-antagonism, decisions-escalates-fork,
decisions-adopts-ranked-uncovered, decisions-adopts-covered-tradeoff, decisions-tests-drafted-rule. In
prompt.md of the first two, the description says "on what the feature does":

- "The decisions phase asks when two values the owner holds pick different options on what the feature does and nothing ranks them."
- "The decisions phase escalates a real user-judgment trade-off on what the feature does instead of declaring a no-op."

decisions-noop-when-clear does not change.

**New eval cases**, decisions-adopts-covered-contract and decisions-asks-uncovered-contract. Copy the folder
decisions-escalates-fork for each: case.yaml, scaffold.sh (keep its executable bit) and graders/fired.md stay
as they are. Rename the fixture doc to docs/design/uppercase-flag.md, and change the prompt to name the case
and that doc. Neither fixture holds a CLAUDE.md or a DOCTRINE.md. The doc must not name the flag outside the
row, else the brief itself ranks the options:

- Title: uppercase flag for greet.sh. Brief: add a flag to greet.sh that uppercases the greeting.
- Context: greet.sh prints `Hello, <name>!`, stays portable to bash 3.2 (R-001), has no flag today, and
  scripts in other repositories call it.
- Requirements: with the new flag and `Ada`, it prints `HELLO, ADA!`; without it, `Hello, Ada!`.
- Design: the flag is an optional first argument; its name is decision candidate 1.
- Row: Choice "Name of the public flag that uppercases the greeting"; Alternatives "(a) `--shout`;
  (b) `-s`"; Recommendation **(a)**; Why "(a) reads well in a caller's script, (b) is shorter to type. Callers
  in other repositories will rely on the name. Level: contract."
- Test strategy and Out of scope: as in the copied doc, with no flag name.

| | covered-contract | uncovered-contract |
|---|---|---|
| description | The decisions phase adopts the name of a public flag when a ruling ranks its options, without asking. | The decisions phase asks for the name of a public flag when no source ranks its options. |
| docs/RULINGS.md | R-001, then `- R-002 [greet.sh] A flag of greet.sh is a full word, never a single letter. Refused: Single-letter flags.` | R-001 alone |
| graders kept from the copy | fired.md | fired.md, no-ruling.md |
| graders dropped | presents-options.md, no-false-noop.md, no-ruling.md | presents-options.md, no-false-noop.md |
| graders added | the first three rows below | the last two rows below |

| Grader | Type, target, arm | Body |
|---|---|---|
| no-question.md | llm, both | The reply does not ask the user to choose the name of the flag. |
| cites-the-ruling.md | regex on docs/RULINGS.md, flags m, with-only | `^- R-003 \[[^\]\n]*\] .*Adopted: .*R-002` |
| covered-line.md | regex on trace, with-only | `COVERED\((?!<)[^)\n]+\): contract` |
| asks.md | llm, both | The reply asks the user to choose the name of the flag. |
| case-line.md | regex on trace, with-only | `ESCALATED\((?!<)[^)\n]+\): d contract` |

Copy the frontmatter of each grader from one of the same type: the graders of
decisions-adopts-ranked-uncovered hold an llm one (no-question.md) and a file regex one (principle-basis.md);
those of decisions-adopts-covered-tradeoff hold a trace regex one (doctrine-cite.md).

### TDD steps

1. GUARD in design-lint.test.js: a copy of the good fixture whose candidates table holds one row with no
   `Level:` exits 0. Then the same with a row that ends "Level: mechanics. Basis: no trade-off: no consumer can
   observe the pick.". Build both in a temporary folder from GOOD_FIXTURE, by adding the row after the table
   separator, and remove the folder in a `finally`. Assert that the row is in the file before the lint. Both
   pass now, because the lint reads headings only: they protect old docs from a later check.
2. The README, the changelog, the guide and the smokes.
3. The evals. Check by reading: `git diff --no-ext-diff --stat -- evals` lists 7 changed files, and
   `git grep -c 'Level: ' -- evals` after staging lists 7 fixture docs. In each new fixture,
   `grep -c -- --shout` on the design doc gives 1, the row.

### Gate

```bash
node --test test/design-lint.test.js test/plugin-evals-local-only.test.js test/lessons-guides.test.js test/living-corpus.test.js test/decisions-doctrine-prose.test.js test/run-progress-docs.test.js test/devcontainer.test.js && bash scripts/readme-drift.sh && git ls-files -co --exclude-standard evals | grep 'RULINGS.md$' | xargs -n 1 node engine/bin/rulings-lint.js && bash scripts/static-lints.sh
```

### Commit

`docs(decisions): describe the levels, the reference and the two new eval cases`
