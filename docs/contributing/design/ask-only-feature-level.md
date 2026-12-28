# Design — ask-only-feature-level

> Brief: the owner answers a question only for a really ambiguous feature choice or an irreversible act; every other choice is settled from the sources and vetoed in the PR.
> Status: draft → self-reviewed ×3

## Context

```
 today                                    after
 outward-facing  ──► ask, always          irreversible            ──► ask, always      (b)
 (any public change in a library)         public, a source ranks  ──► adopt, marked in the PR
 no level on a row                        public, no source       ──► ask              (d)
 found gap needing a choice ──► ask       mechanics, values clash ──► adopt
 which test fired: not recorded           found gap needing a choice ──► the same test
                                          each question ──► one ESCALATED( line
```

Example. A library adds a result field: required or optional. Today the row asks, even when it cites the
precedent that picks "required", because (b) covers every outward-facing change and "a covering source
never overrides (a) or (b)". After, the precedent covers (d): the row is adopted, and the PR lists it first.

| Subsystem | Today | Where |
|---|---|---|
| The test | one sentence, injected into `requirements`, `design` and `decisions` | `contracts/escalation.md`, bundle `escalation` of `pipeline/default.yml` |
| How to read it | bullets and a token table | `skills/decisions/SKILL.md` step 1 |
| Row form | `Trade-off: … Basis: …` or `ASK(<a\|b\|c>): …` closes the Why | `contracts/producer.md`, both templates |
| Basis grammar | `BASIS_TOKENS`, the only parser of a basis | `engine/src/precedents.js` |
| Manifest keys | `TOP_KEYS`, one validator per key | `engine/src/manifest-vocabulary.js`, `engine/src/manifest.js` |
| Block rendering | a declared manifest fact becomes a line | `engine/src/contract.js`: `renderPhaseToolsLine` |
| Found gap | a new decision goes to the user | `skills/run/SKILL.md`, **Impacts: fold or defer at discovery** |

**Rulings that bind.** R-794: the test is one sentence in one fragment. R-737: the candidates table keeps
its columns. R-868: the core of the run skill holds at most 45,000 characters. R-807: a repository rule
beats a general one. R-728 and R-730: the PR body reads ratified and adopted from the register.
**Rulings this change replaces**, on the owner's decision in the brief: R-779 and R-700 (row 15).

### Pinned facts

Each comes from a throwaway copy of the tree with the text below applied.

| Fact | Result |
|---|---|
| characters of `skills/run/SKILL.md` | 44,995 before, 44,948 after the edits and cuts of section 6 |
| `scripts/design-lint.sh` | reads headings only; it never reads a row |
| `parseBasis('REFERENCE(a pinned row)')` today | `null`: `rulings-lint` refuses the token until it joins `BASIS_TOKENS` |
| prose tests that go red on the prose edits | ten, in the five files of "Pinned tests that change" |

## Requirements

- **R1.** A row that changes a public contract is adopted when a source ranks its options with the
  recommended pick, and asks under (d) when none does.
- **R2.** An irreversible row asks under (b), whatever covers it and whatever its level.
- **R3.** A `mechanics` row with two clashing values is adopted on its recommendation.
- **R4.** Each new row carries one level of a fixed vocabulary. A wrong or missing level never hides a
  question: the decisions phase judges the level again from the alternatives.
- **R5.** A design doc written before this change still passes `design-lint`, and its rows are triaged.
- **R6.** A manifest with no `reference` key gives the same contract block as today, but for the shared
  text of the two contract fragments.
- **R7.** A manifest `reference` reaches the author and the decisions phase with no step of the session.
- **R8.** `REFERENCE(<pin row>)` is a valid basis, for the register and for the precedent checks.
- **R9.** An in-scope finding whose fix needs a choice follows the same test, in any phase.
- **R10.** Each question of the test writes one `ESCALATED(` line before it is shown. The PR body gives
  the count per case and lists adopted contract changes first.
- **R11.** `skills/run/SKILL.md` stays at or under 45,000 characters.

## Design

### 1. The test: `contracts/escalation.md`, whole file

```
Escalation test: a choice goes to the owner only when (a) the recommendation conflicts with a ruling, a precedent, a doctrine entry or a pinned reference behaviour; (b) the choice is irreversible: reverting the pull request would not undo it; (c) on a `story` row, each option wins on a different value the owner holds and no source ranks those values; or (d) on a `story` or `contract` row, the choice changes a contract others consume and no source ranks the options.
Level of a row, the first that fits: `contract` is the shape of a public surface (a name, a type, an error kind, a result field, the breaking mark); `story` is what the feature does for its user, or what the change includes and leaves out; `mechanics` is what no consumer can observe (where the code lives, an algorithm, the width of a test matrix, the form of a performance gate). A row that changes a public surface is never `mechanics`.
With no `Reference:` line in this block, there is no pinned reference behaviour.
```

The fragment already reaches the authors and the decisions phase, so the levels need no other home. The
test itself stays one sentence.

| Level | (a) | (b) | (c) | (d) |
|---|---|---|---|---|
| `contract` | yes | yes | no | yes |
| `story` | yes | yes | yes | yes, when others rely on the behaviour |
| `mechanics` | yes | yes | no | no |

**No question falls between (c) and (d).** A `contract` row whose values clash with no ranking has no
source that ranks its options either, so (d) fires. Taking `contract` before `story` changes the letter
on the ledger line, never whether the row asks.

### 2. The row

The level opens the closing tokens of the Why. The columns do not change.

```
… Level: contract. Trade-off: result-member -> required. Basis: PRECEDENT(R-NNN).
… Level: story. ASK(a|b): case (c), predictable flags against unbroken callers.
… Level: mechanics. Basis: no trade-off: no consumer can observe the pick.
```

**Two sets of letters.** In `ASK(<a|b|c>)` the letters are options. The case is named in the reason, as
`case (d)`, and on the ledger line. `contracts/producer.md` and the decisions skill both say so.

`contracts/producer.md` line 2 keeps its opening and its place among five lines. From "Resolve each row" on:

```
Resolve each row from the sources — rulings, precedents, doctrine, a pinned reference behaviour, the owner principles, the code's own patterns — and end its Why with `Level: <story|contract|mechanics>. Trade-off: <key> -> <pick>. Basis: <basis>.` End it with `Level: <level>. ASK(<a|b|c>): <reason>` instead only when the escalation test in this contract block fires: the letters in `ASK(` are the options, and the reason opens with the case that fires, as in `case (d)`. A choice no source covers, or a source you were not given, is never by itself a reason to ask.
```

| File | Edit |
|---|---|
| `templates/design.md`, `templates/requirements.md` | the comment: "Why ends with `Level: <story\|contract\|mechanics>. Trade-off: <key> -> <pick>. Basis: <basis>.`, or with `Level: <level>. ASK(<a\|b\|c>): <reason>` when the owner must choose: the letters are the options. The decisions phase checks each level and verdict and records it." |
| `agents/designer.md`, `agents/requirements-writer.md` | "state the basis in its row" becomes "state its level and its basis in its row" |
| `skills/design/SKILL.md` step 2, `skills/requirements/SKILL.md` step 2 | "and that each row holds `Level:` and ends with `Basis:` or `ASK(`. A row that lacks one is triaged from its prose." |
| `adapters/*/agents/craft-designer.md`, `craft-requirements-writer.md` | `bash scripts/sync-adapter-agents.sh --write` |

`scripts/design-lint.sh` does not change: it cannot tell an old doc from a new one, and a level is a
judgment. That is what makes R5 hold.

### 3. How the decisions phase reads the test

`skills/decisions/SKILL.md` step 1. "A choice no source covers is adopted." becomes "A choice no source
covers is adopted, unless (d) fires." These bullets replace the first one and the ones on (b) and (c):

```
   - The `Level:` of a row is a proposal. Judge it from the alternatives, not from the mark: name
     what a consumer can observe that differs between them. When you can name one, the row is not
     `mechanics`. In doubt, take the level the contract block lists first. A row with no level, as
     in an older doc, or with another word, gets its level the same way.
   - Check (a) and (b) first: a covering source never overrides (a) or (b). Both hold on a row of
     any level. A departure from the reference that a ruling, a precedent or a doctrine entry already
     settles is not a conflict (a).
   - (b) means that reverting the PR would not undo it (a release, a support floor, an external
     send, a deletion). A change of a public surface alone is not (b).
   - A question under (c) names both values and the options that win on them. When you cannot write
     that sentence, (c) does not fire.
   - (d) fires on a `story` or `contract` row that adds, changes or removes something others consume.
     Any source of the table below that ranks the options with the recommended pick covers it.
     `no trade-off` names no source, so it never covers (d).
   - A `mechanics` row with two clashing values is adopted on its recommendation. When no source
     ranks it, its basis is `no trade-off: no consumer can observe the pick`.
   - A pinned row covers a candidate only when the design doc's matrix shows what the reference did
     when it was run. It covers a row of the requirements doc too.
```

The bullet on entries, vetoed and contested picks stays as it is, after the (a)/(b) one. The last sentence
of the ranking bullet becomes:

```
     Two instructions that rank the options in opposite ways rank nothing, and no lower source
     settles them: (c) on a `story` row, (d) on a row that changes a contract.
```

The token table gains one row, before `PATTERN`:

```
   | `REFERENCE(<pin row>)` | a row of the design doc's pinned matrix, in a few words of that row |
```

**What stops a wrong level.** An author who marks a public row `mechanics` is caught by the first bullet:
the phase reads the alternatives and has to name the observable difference. Doubt goes to `contract`, the
level that asks when nothing covers it. A `no trade-off` basis cannot carry a public row through either.

### 4. The reference

**The key.** Top level, one line of text. Absent means no reference.

```yaml
reference: git 2.56.1
```

| Place | Edit |
|---|---|
| `engine/src/manifest-vocabulary.js` | `'reference'` joins `TOP_KEYS` |
| `engine/src/manifest.js` | `checkReference(value, errors)`, called from a new `case 'reference'` of `validateManifest`; it pushes `reference must be a non-empty one-line string of visible characters and plain spaces, such as "git 2.56.1"` for a non-string, a blank text, or a text that holds a character a reader of the manifest cannot see: `\p{C}`, `\p{Z}` but the plain space, `\p{Default_Ignorable_Code_Point}`, and four characters with a blank glyph |
| manifest lint | nothing: `manifest-lint` runs `validateManifest` |
| `engine/src/contract.js` | `renderReferenceLine(manifest, descriptor)`, below |
| `engine/src/init-emit.js` | `Answers.reference` (string, optional); `if (answers.reference) frontmatter.reference = answers.reference;`; `joinManifest` never folds a long text, because a folded ` --- ` could read as the closing fence |
| `skills/init/SKILL.md` | Tier-0 catalog row `reference`: "Does this product copy the behaviour of another tool? (name and version, e.g. `git 2.56.1`, or leave empty)" emits `reference: <text>` |
| `docs/guides/customizing.md` | a row in the "Ports (cross-cutting)" table, after **user doctrine**: what it buys, the `REFERENCE(` basis, the cost "each cited behaviour is pinned by a run of the reference", sample `—` |

`reference: 2.56` is a YAML number and `reference:` alone is null. Both are refused, because each would
lose the tool's name without a word.

**How it travels.** `contractArgs` of `phase-enter-main.js` already passes `--manifest` to
`contract-assemble.js`, and the standalone calls do too. `assembleContract` renders one line, in both
execution modes, when the manifest holds the key and `descriptor.contract` includes `escalation`. It sits
after the bundles and before the retrieval note. No character of the run skill is spent.

```
Reference: the product must match <reference>. Run it to pin a behaviour, never quote it from memory. Its observed behaviour is the default answer. A pinned row is a source, cited as REFERENCE(<pin row>), and it ranks above the owner's instructions. A recommendation that departs from it is a conflict (a), unless a ruling, a precedent or a doctrine entry already settles that departure.
```

**Where it ranks.**

| Recommendation follows | Against | Verdict |
|---|---|---|
| the pinned row | an instruction, a note, a pattern | adopted, `REFERENCE(…)` |
| an instruction, a note, a pattern, nothing | the pinned row | asks under (a) |
| a ruling, a precedent, an entry that settles this departure | the pinned row | adopted, cites that ruling |
| the pinned row | a ruling, a precedent, an entry | asks under (a) |

**The token.** `BASIS_TOKENS` in `engine/src/precedents.js` gains
`['reference', worded('REFERENCE'), String]`. The text is free words with no comma and no parenthesis, as
for `BRIEF`. `reference` stays out of `DERIVED_KINDS`: the reference is an outside root, so a line that
rests on it is independent.

| Reader of a basis | Change |
|---|---|
| `parseBasis`, `formProblem`, `isIndependent`, `citationFindings` (`precedents.js`) | none beyond the row: they work on the kind |
| `BASIS_RULING_REF` (`rulings.js`) | none: it looks for `R-<digits>` |
| `doctrine-lint-main.js`, `rulings-lint-main.js`, `rulings-hint-main.js` | none: they call the functions above |
| `ADOPT_TOKENS` (`test/decisions-doctrine-prose.test.js`) | one entry |

An older craft refuses a register that holds the new token, as it did for `OWNER(`. `CHANGELOG.md` says so.

### 5. A found gap

The decisions skill gains a section file, `skills/decisions/found-gap.md`, so the run skill holds only the
route. It is a file of its own because the entry output of `decisions` has 28,000 characters for its
contract, its lessons and its skill, and this text is read at another moment:

````
## Found gap

The run and review skills send here, from any phase, an in-scope finding whose fix needs a choice.
The candidate is that choice, never whether to fold or to defer. State it as a row: the options, one
recommendation, a level and a basis. Triage it by step 1, with the contract block of this phase:
when the block is not in the context, make the call of Preamble 4.

The steps named here are those of the decisions skill. When it is not in the context, print it first:

```
"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" decisions
```

- Adopted: write its register line as step 5 says, then fold the finding.
- A case fires: ask as step 2 says. One of the options may be to defer the finding.
  - The answer picks an option: go through steps 4 and 5, then fold the finding. Step 4 may spawn
    `craft:rule-breaker` once for this gap, with its draft alone, even when the decisions phase already
    made its own spawn.
  - The answer defers: skip steps 4 and 5, so write no register line. Defer the finding through
    `run-ledger.sh defer` with reason needs its own decision: its `DEFERRED(` line answers the
    question.

The ledger lines carry the phase in flight. When the choice turns on the reference, run the reference
and add the pinned row to the design doc first. In `review`, to fold is to hand the pick to the next
fixer as its direction.
````

In the invariant of `skills/run/SKILL.md`, "It is never folded or deferred silently." is followed by "The
first rule that fits decides:", and the two bullets on a new decision and on a probe swap places:

```
  - An in-scope finding whose fix needs a paid or live probe, waits on an external
    trigger, or adds feature behaviour is deferred.
  - An in-scope finding whose fix needs a new decision is a candidate: triage it by **Found gap** of
    `craft:decisions`, printed with `skill-text.sh decisions found-gap`. Adopted: fold it with a
    ruling recorded through the decisions flow. A case fires: ask through the blocker protocol, then
    fold it the same way, or defer it with reason needs its own decision.
```

An answer goes through the same steps as in the decisions phase: the rule test and the register write.
A deferral settles no trade-off, so it writes neither.

The review fixer's `BLOCKED` answer takes the same route. `skills/review/SKILL.md` step 3:

```
     - `BLOCKED`: when the fix needs a choice, triage it by **Found gap** of `craft:decisions`, printed
       with `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" decisions found-gap`. For any
       other reason, decide or ask the user.
```

The order matters. A finding that adds feature behaviour and also needs a choice cannot be folded, so
asking or adopting first would settle a choice nobody applies. A local run of the reference is neither a
paid nor a live probe.

### 6. The ledger lines and what pays for them

| Token | Written | Reader |
|---|---|---|
| `ESCALATED(<key>): <a\|b\|c\|d> <level> — <what collides>` | before the question is shown, one line per question | the PR body's count; the resume rule |
| `COVERED(<key>): <level> — <what changes>` | after triage, one line per adopted candidate that changes a contract others consume | the PR body's mark |

`<key>` is the trade-off key of the register line. The phase column is the phase in flight, so a found gap
of `validation` reads `<run-id> validation ESCALATED(…)`. When several cases fire, the line names the first
in letter order. `COVERED(` exists because neither the row nor the register holds the fact: an old row has
no level, a level can be corrected, and a found gap has no row in a doc.

**Outside the test, no line.** A policy consult has `POLICY(…)`. A security fix shown before its commit, a
blocker, and a coverage gap keep their own routes: no case fired.

`skills/decisions/SKILL.md`, after the token table's rules in step 1:

```
   For each adopted candidate that changes a contract others consume, append
   `COVERED(<key>): <level> — <what changes>` to the ledger, all of them in one call. The PR body
   marks those picks. `<level>` is the one you judged, here and in step 2; the row stays as written.
```

At the head of step 2:

```
   Before a question is shown, append its line: `ESCALATED(<key>): <a|b|c|d> <level> — <what collides>`,
   one line per question. The key is the one the register line will hold. When several cases fire,
   name the first in letter order. In a row, the letters of `ASK(` are the options, never the case. A
   key that already has its line is not appended again. Both tokens follow the limit of step 4 on
   private facts and hold no secret. With no open run, list them in the final output.
```

`skills/run/rebuild.md`, under the resume table, because a gap is asked in any phase:

```
   In every phase, a key with an `ESCALATED(<key>):` line is settled by its register line, or by the
   `DEFERRED(` line of its finding. With neither, it is answered in a user message, or asked again with
   no new line.
```

`docs/contributing/specs/run-record.md`: both tokens join the greppable-only list after `RULE(`, with the
key, the phase column, the first-letter rule and the private-fact limit. No regex row: `run-state` reads
neither. `scripts/run-ledger.sh` does not change: `append` takes any one-line record.

**The payment in `skills/run/SKILL.md`**, from 44,995:

| Edit | Characters |
|---|---|
| the found-gap bullets of section 5 | +125 |
| "The first rule that fits decides:" and its indent | +36 |
| the token row below, before the `MEMORY-RETRACT(` row | +198 |
| cut the paragraph "`design` and `review` are already concern-named … dispatched verbatim (step 2)." before **Walk error paths**: walk step 2 already says each of its facts | −312 |
| cut "(This block is the Execution port's spawn verb — the Claude binding. See docs/contributing/specs/execution.md.)": it instructs nobody | −114 |
| **Total** | **44,928** |

```
| `ESCALATED(<key>): <a\|b\|c\|d> <level> — <what collides>`, `COVERED(<key>): <level> — <what changes>` | `craft:decisions` steps 1 and 2, in any phase; `ESCALATED(` before its question is shown |
```

Neither cut touches the harness release rule, whose wording R-871 keeps.

### 7. The PR body

`templates/pr-body.md`: the Decisions line changes and a Questions line follows it.

```
- **Decisions:** <ratified: R-NNN <key> -> <pick> (with the recommendation | against the recommendation | no recommendation) …; adopted, contract changes first: R-NNN <key> -> <pick> (<basis>) [contract: <what changes>] …, R-NNN <key> -> <pick> (<basis>) …; or none>
- **Questions:** <n asked: a <n>, b <n>, c <n>, d <n>; or none>
```

`skills/documentation/SKILL.md`, PR-body step. After "`R-NNN (<basis>)` when it has no `Trade-off:`
segment;" add: "an adopted line whose key has a `COVERED(<key>): <level> — <what changes>` line comes first
and ends with `[contract: <what changes>]`;". The last sentence on tokens becomes: "The Questions line
counts this run's `ESCALATED(<key>):` lines per case, or reads `none`. For these three lines,
`RULE(<key>):`, `COVERED(<key>):` and `ESCALATED(<key>):` are the only run-record tokens read."
Ratified against adopted still comes from the register alone.

`skills/propose/SKILL.md` step 3, before the prose lint: "Refresh the Decisions, Questions, Doctrine and Veto
lines first, as the documentation phase writes them: a gap found after the draft can add a ruling, a
question or a doctrine entry." The background harness, `lessons` and
`impact-triage` can all end after the draft.

### 8. Living docs, evals, register

| File | Edit |
|---|---|
| `README.md` (the "Decisions are yours" bullet) | "It asks you when its pick conflicts with a ruling, a doctrine entry or the reference your product copies, when the choice is irreversible, when two values you hold collide on what the feature does, or when it changes a contract others consume and no source ranks the options." |
| `README.md` ("What a run looks like") | "you rule on conflicts, irreversible choices, colliding feature values and public contracts no source settles; the rest are adopted with their basis and listed in the PR" |
| `CHANGELOG.md` Unreleased | Added: `reference`, `REFERENCE(`, the two ledger lines, the Questions line. Changed: the test, the levels, the found gap |
| `docs/contributing/maintainer-smokes.md` | the two new cases in the coverage table and the tier list, each marked not run |
| `docs/contributing/RULINGS.md`, by the decisions phase | one line that supersedes R-779, same key and pick, so `rulings-lint` takes it; `Superseded by R-779` of R-100, R-433 and R-727 re-pointed to it; one line that supersedes R-700, which has no key |

No other living doc restates the test: `docs/guides/concepts.md` names the sources, not the cases.

| Eval | Edit |
|---|---|
| `decisions-asks-real-antagonism`, `decisions-escalates-fork`, `decisions-adopts-ranked-uncovered`, `decisions-adopts-covered-tradeoff`, `decisions-tests-drafted-rule` | the fixture row ends with `Level: story.`; the `description` of the first two says "on what the feature does" |
| `decisions-noop-when-clear` | none: it stays the row of an older doc, with no level |
| `decisions-adopts-covered-contract` (new, not run) | a `contract` row, the name of a public flag, that a ruling of the fixture register ranks: adopted, no question |
| `decisions-asks-uncovered-contract` (new, not run) | the same row with nothing that ranks it: asked, nothing written to the register |

## Decision candidates

The rows use the form in force on the default branch, so they carry no level.

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Form of the level mark | (a) a fixed `Level: <word>.` in the Why; (b) a sixth column; (c) a word in the Choice cell | **(a)** | (b) breaks a repository that ships its own template. (c) does not grep. Trade-off: recorded-convention -> fixed-token. Basis: PRECEDENT(R-782), PRECEDENT(R-880), R-737. |
| 2 | A row with no level | (a) the phase judges it from the alternatives; (b) it counts as `contract`; (c) `design-lint` refuses it | **(a)** | (b) makes each old mechanics row ask. (c) refuses old docs. Trade-off: missing-mark -> judged-by-the-phase. Basis: PATTERN(skills/design/SKILL.md), BRIEF(a design doc written before this change still passes its lint). |
| 3 | A row that fits two levels | (a) `contract` first; (b) `story` first; (c) both words | **(a)** | The doubt rule needs one order. Basis: no trade-off: (d) fires on every contract row where (c) would have fired, so no question is lost. |
| 4 | Home of the level definitions | (a) `contracts/escalation.md`; (b) the decisions skill and each author; (c) the templates | **(a)** | It already reaches the three phases that need it. Trade-off: shared-prompt-text -> one-home-engine-injected. Basis: PRECEDENT(R-794). |
| 5 | Name and shape of the reference key | (a) top-level `reference: <text>`; (b) `paths.reference`; (c) `{ name, version }` | **(a)** | It is not a path, and nothing reads the version alone. The brief gives the name and the place to the design, the key is an addition, and a revert undoes it. Trade-off: consumer-setting-place -> manifest-key. Basis: DOCTRINE(D-17), BRIEF(key name and place: the designer's), PRINCIPLE(YAGNI and KISS). |
| 6 | How the reference reaches the phases | (a) a line the assembler renders; (b) the session copies it into the spawn; (c) a `context:` file | **(a)** | (b) spends characters of the run skill and can be forgotten. (c) has no fixed form. Trade-off: manifest-fact-carrier -> contract-line. Basis: PATTERN(engine/src/contract.js). |
| 7 | A ruling that already departs from the reference | (a) the ruling wins, no new question; (b) each departure asks again | **(a)** | The reference is the default, and a ruling is the answer already given. Trade-off: general-against-local-rule -> local-wins. Basis: PRECEDENT(R-807), BRIEF(the observed behaviour is the default answer). |
| 8 | Grammar of `REFERENCE(` | (a) free words, as `BRIEF`; (b) a numbered `P<n>` id | **(a)** | (b) forces a numbering on each matrix, and the id means nothing in the register later. Trade-off: reference-citation -> free-words. Basis: PATTERN(engine/src/precedents.js), PRINCIPLE(YAGNI and KISS). |
| 9 | Where the PR body learns which adopted picks change a contract | (a) a `COVERED(` ledger line; (b) a new register segment; (c) the level of the doc row | **(a)** | (b) changes a format every consumer register holds. (c) misses old rows, corrected levels and found gaps. R-728 refused a token for the split of ratified and adopted, which stays with the register. Trade-off: pr-mark-source -> ledger-line. Basis: R-856, DOCTRINE(D-15). |
| 10 | Home of the found-gap procedure | (a) a section of the decisions skill, a route in the run skill; (b) all in the run skill | **(a)** | It is read at one moment, and the core has no room. Trade-off: section-home -> moment-of-use. Basis: PRECEDENT(R-866), R-868. |
| 11 | A gap that adds feature behaviour and needs a choice | (a) deferred first; (b) triaged first | **(a)** | It cannot be folded, so its choice would be settled for nothing. Trade-off: unfoldable-gap -> defer-first. Basis: PATTERN(skills/run/SKILL.md), BRIEF(filing stays without dialog). |
| 12 | What pays for the added characters | (a) cut a paragraph that repeats walk step 2 and a note that instructs nobody; (b) raise the bound; (c) shorten the release rule | **(a)** | (b) reverses R-868. (c) reverses R-871. Trade-off: bound-payment -> cut-the-repeat. Basis: R-868, BRIEF(pay for every added character with a cut). |
| 13 | Whether `no trade-off` covers (d) | (a) never; (b) yes | **(a)** | It names no source, and (b) would be the way around the test. Trade-off: public-choice-coverage -> named-source. Basis: BRIEF(any source that ranks the options with the same pick covers it). |
| 14 | Proof of the new behaviour in a session | (a) text pins and two eval cases written and not run; (b) text pins alone | **(a)** | No free test shows that a session adopts or asks. Trade-off: prompt-behaviour-proof -> unrun-eval-case. Basis: PRECEDENT(R-832). |
| 15 | R-779 and R-700, which state the old rules | (a) supersede both; (b) leave them | **(a)** | The owner decided the change, so nothing is left to ask. Under (b) the hint would show the old test to each later run. Trade-off: replaced-ruling -> supersede. Basis: BRIEF(all five changes ship in this run), R-734. |
| 16 | `craft:init` and the key | (a) one question that may stay empty; (b) no question | **(a)** | The catalog is where a new user meets a key. Trade-off: optional-key-discovery -> init-question. Basis: PATTERN(skills/init/SKILL.md). |

No row carries `ASK(`. Rows 5 and 9 come closest to the old (b), since a consumer can see a key and a PR
line. Both are additions: old manifests and old registers read as before, and a revert undoes them.

## Test strategy

### New tests

| Requirement | Test |
|---|---|
| R1, R2, R3 | `test/decisions-doctrine-prose.test.js`, `TRIAGE_RULES`: a covering source covers (d); (b) holds on any level; a public change alone is not (b); a `mechanics` row with clashing values is adopted; `no trade-off` never covers (d); (c) fires only on `story` |
| R4 | same table: the level is judged from the alternatives; the doubt rule. `test/escalation-one-home.test.js`: the three definitions, their order, and the "never `mechanics`" sentence |
| R5 | `test/design-lint.test.js`: a doc whose rows hold no `Level:` exits 0, and so does one whose rows do |
| R6, R7 | `engine/test/contract.test.js`: no key gives no `Reference:` line; the key gives it for `requirements`, `design` and `decisions` in both modes, before the retrieval note; `planning` never gets it |
| R7 | `engine/test/manifest.test.js`: `git 2.56.1` passes; a number, null, a list, an object, `''`, blanks, a line feed, a tab and U+2028 each give the one message. Write U+2028 as an escape in titles |
| R8 | `engine/test/precedents.test.js`: a row in the accepted, refused (`REFERENCE()`, a comma, a parenthesis, `xREFERENCE(a)`, `REFERENCE(a)x`) and quoted-round-trip tables; a line on `REFERENCE(` is independent, so a `PRECEDENT(` may cite it |
| R9 | `test/decisions-doctrine-prose.test.js`: the "Found gap" section, "never whether to fold or to defer". `test/fold-followups.test.js`: the bullet order and "The first rule that fits decides" |
| R10 | `test/decision-tokens.test.js`: both token forms in the run skill table, the decisions skill and the spec; the line comes before the question; the resume phrase. `test/decisions-pr-body-prose.test.js`: the Questions line, the mark, the refresh in `propose` |
| R11 | `test/run-skill-split.test.js`, unchanged |
| init | `engine/test/init-emit.test.js`: `reference` emitted when given, absent otherwise; its local `TOP_KEYS` copy gains the key |

### Pinned tests that change

| File | Pin |
|---|---|
| `test/escalation-one-home.test.js` | the three `CONDITIONS`, which become four |
| `test/decisions-doctrine-prose.test.js` | "A choice no source covers is adopted."; "When you cannot write that sentence, adopt."; "Two instructions … rank nothing: (c)."; `ADOPT_TOKENS` gains a token |
| `test/decisions-pr-body-prose.test.js` | `DECISIONS_LINE`; `ONLY_TOKEN_READ` becomes "are the only run-record tokens read." |
| `test/fold-followups.test.js` | the third `VERDICT_PHRASES`: "fold it with a ruling recorded through the decisions flow" and "defer it with reason needs its own decision", as two phrases |
| `test/model-retry-token.test.js` | the end anchor of step 9 becomes `/^### Walk error paths/` |

These pins stay and still hold: "a covering source never overrides (a) or (b)", the five lines of the
producer contract, both `VERDICT_FORMS`, and `ESCALATION_MARKER` in `engine/test/contract-equivalence.test.js`.

**Mutation.** `checkReference`, `renderReferenceLine` and the `BASIS_TOKENS` row are mutable code: each
condition above has a case on both sides.

**Not proven here.** Whether a session judges a level well. The two eval cases and the `ESCALATED(` count of
the next run on a repository with a reference show it.

## Out of scope

- A lint on `Level:`: a word check would pass a wrong level and refuse old docs.
- A counter in the metrics bins: the token is greppable.
- A new filing rule or a new policy verdict: `backlog-write` stays as it is.
- Running the evals: they are paid and the owner launches them.
- The manifest of another repository, and the owner's own instruction files.
- Dated docs, past `CHANGELOG.md` entries and the statements of old rulings.
