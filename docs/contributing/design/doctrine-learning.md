# Design — doctrine learning

> Brief: resolve a design choice from the sources when they rank the options, ask the owner only on a real antagonism, and learn from every settled choice.
> Status: draft → self-reviewed ×3 → accepted → revised against R-779..R-797

## Context

Today a choice travels like this. Each marked place pushes it towards a question.

```
designer ──▶ Decision-candidates table ──▶ decisions phase ──▶ register line ──▶ doctrine entry
   │                                          │                    │                 │
 [1] "never decide those yourself"         [2] "uncovered"      [4] no key for    [3] one more question:
     and no owner-level source                 ⇒ ask                the trade-off     accept, edit, decline
```

| # | Place | Text today |
|---|---|---|
| 1 | `contracts/producer.md:2`, `templates/design.md:24-27`, `agents/designer.md:15,21`, `skills/design/SKILL.md` | the designer lists choices, is forbidden to resolve them, and is not given what would rank them |
| 2 | `skills/decisions/SKILL.md` step 1, trigger (c) | a trade-off "that no ruling or doctrine entry covers" is asked |
| 3 | `skills/decisions/SKILL.md` step 2b | a matching ruling is harvested only when general, through a dialog |
| 4 | `engine/src/rulings.js` `sliceRulings` | rulings are found by path only |

Measured in the brief: 26 of the 59 rulings R-720 to R-778 were asked (44%). The owner picked the
recommendation in 81% of all questions.

Probed on the base commit:

| Probe | Result | Consequence |
|---|---|---|
| Lines of the register holding ` Trade-off: `, ` Ruled: `, `PRECEDENT(`, `PRINCIPLE(`, `PATTERN(` or `BRIEF(` | 0 of 778 | the new words are free to reserve |
| Today's `registerFindings` on two lines written in the new grammar | no finding | lines of this run can use it before the new lint lands |
| Lines with `Rejected:` / with both `Adopted:` and `Rejected:` | 1 / 0 | that pair is free to mean "vetoed" |
| Doctrine entries citing at least one ruling without `Adopted:` | 19 of 20 | D-20 cites R-775, which is adopted but supersedes R-767, which the owner made |
| Two owner rulings that rank the same pair of values in opposite ways | R-731 (delete old ADRs: simplicity over traceability), R-734 (keep reversed lines: traceability over simplicity) | a pair of values is too coarse to be a key |

The last row is a reading of two statements, not a computation.

`contracts/producer.md` is loaded by three phases of `pipeline/default.yml`: `requirements`, `design`
and `planning`. The planner has no Decision-candidates section and already decides public surface on
its own (`agents/planner.md:29`), so line 2 is false for it today. The `decisions` phase loads no
bundle: its list is `contract: []`.

The craft memory store cannot rank a design option. Its whitelist (`docs/contributing/specs/memory.md`)
bans free text and preferences and keeps only checkable facts, such as a toolchain or a part size.

Constraints kept: R-722 (doctrine read whole), R-733 (no backfill of old lines), R-734 (a reversed
line stays), R-736 (one file, fixed line grammar), R-737 (the candidates table stays), R-739 (the
slice arrives through `rulings-hint`).

Reversed by the owner's brief, recorded with the R-734 mechanics and not asked again:

| Ruling | Superseded by | Scope of the reversal |
|---|---|---|
| R-725 | R-780 | when a matching ruling teaches: every settled choice writes a precedent |
| R-727 | R-779 | the uncovered trade-off as a reason to ask |
| R-726 | R-791 | the accept, edit or decline dialog and its `DOCTRINE-HARVEST` line; the separate `docs(doctrine)` commit stays |

The candidates of this design are settled by R-781 to R-797. One was ruled against the first version:
the escalation test has one home, which the engine injects (R-794). D-11 and R-251 back it.

### Why standing rules, not one missing fact

One stated fact would not do it. Take "the owner picks the recommended option 81 % of the time".
The decisions skill escalated any trade-off that no entry covers, and the shared producer line told
the author never to decide a row. Both are rules, so a fact beside them changes nothing: the phase
still asks. The change therefore replaces those two rules, and adds as few as it can:

| Rule | Why a fact does not suffice |
|---|---|
| The escalation test, one contract line | The measured rate says the phase asks too often. It does not say which choice to ask |
| The author ranks each row from the sources and states the basis | The owner hint carries the facts, the owner's principles. Without the rule the old line still forbids deciding |
| The two register segments | A fact cannot make a past choice retrievable by its trade-off. A recorded form can, and the lint checks it |

The promotion rule is not prose: it lives in `doctrine-lint`, which prints a note the phase handles.

## Requirements

1. The designer and the requirements-writer resolve each row from the sources and state the basis.
   They flag a row for the owner only when the escalation test fires.
2. The designer receives every source the triage uses, whatever harness spawns it.
3. The decisions phase asks only on (a) a conflict, (b) an irreversible or outward-facing choice,
   (c) a real antagonism. "Uncovered" alone never asks, and neither does a missing source.
4. Every newly settled choice writes, with no question, its trade-off, pick and refused options, and
   either how the owner ruled or the basis it was adopted on.
5. A settled trade-off is found again on any path.
6. A doctrine entry is written with no question: at once when the owner rules against the
   recommendation, otherwise when independent precedents agree. One matching pick never suffices.
7. No doctrine entry can exist without a ruling the owner made. The lint refuses one.
8. A veto stops the precedent from being reused and becomes a counter-case of the entry it rested on.
9. The asked share, the matched share and the veto count come from the register with one command.
10. The 778 existing lines and 20 entries stay unedited, except for the supersession marks and the
    D-11 evidence this change adds.
11. The escalation test is written once. The engine delivers it to `requirements`, `design` and
    `decisions`, and not to `planning`.

## Design

### The line, after

```
- R-901 [engine/src/a.js] Cut the unread marker. Refused: Keep it for later.
        Trade-off: unread-output -> cut. Ruled: against the recommendation.
- R-911 [scripts/b.sh] Drop the unread field. Refused: Keep the field.
        Trade-off: unread-output -> cut. Adopted: PRECEDENT(R-901), PRINCIPLE(YAGNI).
```

In this document, ids from R-901 up are examples. They are not lines of the register.

Each ruling is one physical line; the wrap is only for reading. Segment order is fixed:
`Refused`, `Trade-off`, `Ruled` or `Adopted`, then `Superseded by` or `Rejected`.

| Segment | Grammar | Meaning |
|---|---|---|
| `Trade-off:` | `<key> -> <pick>`, both kebab-case, at most 40 characters each | the key names the question, the pick names the winning side |
| `Ruled:` | `with the recommendation` · `against the recommendation` · `no recommendation` | the owner decided |
| `Adopted:` | one or more bases, `, ` separated, or `no trade-off: <reason>` | craft resolved it |
| `Rejected:` | unchanged | on an adopted line: the owner vetoed it |

An owner pick that edits the recommended option counts as `against`.

`no trade-off: <reason>` is for options that differ only in mechanics, or a recommendation that loses
on no value. It carries no `Trade-off:` segment.

**How a basis list is split.** `parseBasis` receives the segment without its final dot.

1. A text that starts with `no trade-off: ` is one basis. The rest is a free reason and is never split.
2. Any other text is split on `, `. Every piece must be exactly one token of the table below.
3. The text inside a token holds no parenthesis and no comma, so a split never cuts a token.

| Segment text | Reading |
|---|---|
| `R-736, DOCTRINE(D-11)` | two bases |
| `PRINCIPLE(YAGNI and KISS)` | one basis |
| `PRINCIPLE(YAGNI, KISS)` | refused: `PRINCIPLE(YAGNI` is no token |

**When the new form is required.** The first line holding `Trade-off:` or `Ruled:` starts it. Every
later line needs `Ruled:` or `Adopted:` in the grammar above, and `Trade-off:` unless its basis is
`no trade-off`. No id is hard-coded, so a consumer register crosses over at its own pace. A register
without such a line lints as today.

In this register the first such line is R-779. The 19 lines R-779 to R-797 were checked against this
grammar with a throwaway script: order, key and pick form and length, basis tokens, `Ruled` and
`Adopted` exclusive. All pass. No key is used twice, no basis is a `PRECEDENT`, and no bare `R-NNN`
points to a line with a key.

### The sources and who carries them

The same six sources serve the designer, the requirements-writer and the triage.

| Source | What it is, in any harness | Basis token | Root | Reaches the spawned agent by |
|---|---|---|---|---|
| Rulings | the register lines on the touched paths | `R-NNN` | yes | rulings hint |
| Precedents | register lines with the same key and pick, on another subject | `PRECEDENT(R-NNN)` | no | index section of the rulings hint |
| Doctrine | the resolved doctrine file | `DOCTRINE(D-n)` | no | read by path |
| Owner's instructions | every instruction or rule file the harness loaded into the session, whatever its name, and the manifest `context:` files | `PRINCIPLE(<rule in a few words>)` | yes | owner hint; `context:` as today |
| Memory | notes the harness keeps between sessions and shows to this one. Not the craft memory store | `PRINCIPLE(<rule in a few words>)` | yes | owner hint |
| Code patterns | how the repository already does it | `PATTERN(<repo path>)` | yes | read by the agent |

A seventh token, `BRIEF(<words>)`, is a root basis for what the resolved brief states.

A root basis ranks the options without help from an earlier line on the same key. `PRINCIPLE`
paraphrases the rule. It never holds a path, a name or a private fact; the final citation form of a
private rule belongs to the user-level run.

**The owner hint.** The session already holds the owner's instructions and notes. A spawned agent may
not: that depends on the harness. So the session writes them down for it:

```
Owner principles (rank options with these):
- instruction: DRY, YAGNI, KISS
- instruction: types over runtime checks
- memory: a root-cause fix beats a carve-out plus a follow-up
```

- It is defined once, in `skills/run/SKILL.md` step 4 beside the other hints, for the `requirements` and
  `design` phases. It goes into the existing slot-1 prepend, so there is no second injection surface.
- It holds only rules that could rank a design option, one per line, at most 20 lines.
- It names no file and no path. It lives in the prompt and is never committed.
- With nothing to list, it is omitted.
- The `decisions` phase is session-owned. It reads the same instructions and notes from its own context
  and needs no hint.

**When a source is absent.** The author and the triage resolve from the sources they have. An absent
source is neither a conflict nor an antagonism, so it never causes a question. If the sources that
remain do not rank the options, the test below decides.

The rulings hint reaches `design`, `decisions` and `planning` today. It is extended to `requirements`,
whose author now needs it.

### The escalation test

One sentence in one file. It is the whole content of the new `contracts/escalation.md`:

> Escalation test: a choice goes to the owner only when (a) the recommendation conflicts with a ruling, a precedent or a doctrine entry; (b) the choice is irreversible or outward-facing; or (c) each option wins on a different value the owner holds and no source ranks those values.

No skill and no other contract holds a copy (R-794). The other texts say "the escalation test in this
contract block". The engine puts the sentence in that block:

```
contracts/escalation.md ──▶ BUNDLE_VOCAB ──▶ contract: lists ──▶ assembled block of
                            (graph.js)       (default.yml)       requirements, design, decisions
```

| Phase | `contract:` today | After |
|---|---|---|
| `requirements`, `design` | `[producer]` | `[producer, escalation]` |
| `decisions` | `[]` | `[escalation]` |
| `planning` | `[producer]` | unchanged |

**Where it lands.** `assembleContract` writes core, then the bundles in list order, then the retrieval
note. So the sentence comes right after the producer lines that refer to it. Tails of the two blocks,
assembled in a throwaway copy with the bundle added, and cut here for reading:

```
design                                             decisions
  Decision-candidates section is mandatory …         Turn budget: ~100 tool calls …
  …
  State-mutating probes … never the worktree.
  Escalation test: a choice goes to the owner …      Escalation test: a choice goes to the owner …
  retrieval: use project-level tools first …         retrieval: use project-level tools first …
```

**Who loads it.**

| Entry | Today | After |
|---|---|---|
| a run, `requirements` and `design` | `skills/run/SKILL.md` step 4 prepends the block to the spawn | the same; the block holds the sentence |
| a run, `decisions` | step 4 assembles a block for every phase. The phase has no role, so step 5 calls it session-owned. But it resolves to `execution: agent`, and step 4 loads a block into the session only on `inline` | step 4 gains one sentence: a phase with no role is assembled with `--inline` and its block is loaded into the session, whatever `phase.execution` says |
| standalone `craft:decisions` | nothing assembles the block | a Preamble item runs the bin with `--inline`, and the session follows its output |
| standalone `craft:design`, `craft:requirements` | nothing assembles the block | a Preamble item runs the bin, and the output is prepended to the spawn |

No skill has a standalone pattern to copy: `skills/run/SKILL.md` is the only skill that calls
`contract-assemble.js`. `review` and `validation` do not. So the three skills take the command of
step 4 as it stands:

```
node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/contract-assemble.js" \
  --descriptor-id decisions --inline [--manifest <manifest-path>]
```

- The item is skipped when the run already loaded the block.
- `--manifest` is passed when the repository has one, after the lint of Preamble item 1.
- A non-zero exit stops the phase, as in step 4. Without the sentence there is no test to apply.

**A registered phase.** `extends.phases` and `pipeline.insert` take their `contract:` names from the
same `BUNDLE_VOCAB`, so `escalation` is usable with no other change. Probed with a manifest that
registers `contract: [producer, escalation]`: the lint refuses it on the base commit, and accepts it
once the name is in the set. A registered phase that lists `producer` alone, with a template that has
the Decision-candidates section, gets a line that refers to an absent test. The guide tells its author
to list both.

**The adapters.** None holds a bundle list, a copy of `pipeline/default.yml` or assembled contract
text. `adapters/pi/src/engine.js` calls the two engine bins with the repository's own pipeline and
contracts, so its `design` block gains the sentence with no edit. Its `decisions` step is a headless
no-op and stays one. The others carry agent bodies, guard code and thin entry points to the shared skills.

How the sentence is applied:

```
candidate
  ├─ (a) or (b) fires ────────────────────────▶ ask
  ├─ a source ranks the options ──────────────▶ adopt, cite every source that ranks them
  ├─ mechanics only, or nothing is lost ──────▶ adopt, no trade-off: <reason>
  └─ two values collide, nothing ranks them ──▶ ask, naming value A (option x) and value B (option y)
```

- A covering source never overrides (a) or (b), as today.
- When sources disagree: a ruling, a precedent or a doctrine entry against the recommendation is (a).
  Otherwise the owner's instructions beat memory, which beats a code pattern. Two instructions that rank
  the options in opposite ways are no ranking, so (c).
- A row with no recommendation is not asked for that alone. The phase picks one from the sources, or
  shows (c).
- A question under (c) must name both values and the options that win on them. A row for which that
  sentence cannot be written is adopted.
- (b) keeps its definition: reverting the PR would not undo it, or it changes a contract other repos
  consume.

These reading rules stay in step 1 of `skills/decisions/SKILL.md`. They explain the test and do not
restate it.

### Locus 1 — `contracts/producer.md:2`

Old:

> Decision-candidates section is mandatory: every load-bearing choice not pre-decided by existing decisions, ≤3 alternatives each, with a recommendation — never decide those yourself.

New:

> Decision-candidates section is mandatory when the template carries one: one row per load-bearing choice no existing ruling settles, ≤3 alternatives each, with a recommendation. Resolve each row from the sources — rulings, precedents, doctrine, the owner principles, the code's own patterns — and end its Why with `Trade-off: <key> -> <pick>. Basis: <basis>.` End it with `ASK(<a|b|c>): <reason>` instead only when the escalation test in this contract block fires. A choice no source covers, or a source you were not given, is never by itself a reason to ask.

The new text stays one line, so the references to `contracts/producer.md:3` and `:5` in
`docs/guides/concepts.md` and `skills/validation/SKILL.md` stay true.

| Producer | Effect of the shared line |
|---|---|
| designer | resolves rows |
| requirements-writer | the same rule: `templates/requirements.md:29` has the section, the bundle already reaches it, and its rows feed the same conversation |
| planner | the clause "when the template carries one" switches the line off: `templates/plan.md` has no such section. `planning` does not load `escalation`, and the line does not need it there. It no longer contradicts `agents/planner.md:29`. No planner behaviour is added |

### Locus 2 — `templates/design.md:24-27`

Old:

> REQUIRED section, may be empty ("none — fully pre-decided by existing rulings"). Every load-bearing choice not pre-decided by existing rulings: ≤3 alternatives each, with a recommendation. The designer NEVER decides these; the user does, in the decisions phase.

New, also taken by the same comment in `templates/requirements.md`:

> REQUIRED section, may be empty ("none — fully pre-decided by existing rulings"). One row per load-bearing choice no existing ruling settles: ≤3 alternatives, one recommendation. The author resolves the row from the sources, and the text above is written on that pick. Why ends with `Trade-off: <key> -> <pick>. Basis: <basis>.`, or with `ASK(<a|b|c>): <reason>` when the owner must choose. The decisions phase checks each verdict and records it.

The table and its columns stay (R-737). A resolved row is still written, because it is what becomes a
precedent.

### Locus 3 — `agents/designer.md` and its six adapter copies

| | Old | New |
|---|---|---|
| line 15 | Read the repo's existing design docs, the rulings hint and DOCTRINE.md, and the code patterns the feature must follow BEFORE designing. | Read the repo's existing design docs, the rulings hint with its precedent index, DOCTRINE.md, the owner principles you were given, and the code patterns the feature must follow BEFORE designing. |
| added | — | Resolve, do not list: settle every choice those sources rank and state the basis in its row. A row marked `ASK(` names what collides. A source you were not given is not a reason to ask. |
| line 21 | Final message: the doc path + the decision-candidates list, nothing else. | Final message: the doc path + the decision-candidates list, each row with its basis or its `ASK(` line, nothing else. |

`agents/requirements-writer.md` takes the added bullet and the new final message. The adapter copies of
both agents follow through `scripts/sync-adapter-agents.sh --write`.

### Locus 4 — `skills/design/SKILL.md`

| | Old | New |
|---|---|---|
| Preamble | item 4, the intention consult surface, is the last | item 5, **Owner sources surface (advisory).** The spawn receives the rulings hint with its precedent index and the owner hint on slot 1 (see `skills/run/SKILL.md` step 4), and the doctrine path. Standalone, build both hints here. An absent one is omitted and never stops the phase. Item 6, **Contract block.** Standalone, assemble it with `contract-assemble.js --descriptor-id design` and prepend it to the spawn; a non-zero exit stops the phase. |
| step 1 | Spawn **craft:designer** with: the resolved brief; the absolute working directory; the output path; the template; the commit message; the manifest's `context:` files | the same list, plus: the resolved doctrine path when the file exists; the two hints of Preamble 5 |
| step 2 | verify the commit exists and the Decision-candidates section is present (possibly empty) | the same, and that each row ends with `Basis:` or `ASK(`. A row with neither is triaged from its prose |
| step 3 | Carry the decision candidates forward to the decisions phase. | Carry them forward with their verdicts. The verdicts are proposals; nothing is asked in this phase. |

`skills/requirements/SKILL.md` gains the same two Preamble items, with `--descriptor-id requirements`,
and the same spawn inputs.

The decisions phase treats `Basis:` as a proposal. It opens the cited source and applies the test
itself. A `PRINCIPLE` it cannot match to an instruction or a note in its own context does not count.

### Finding a precedent by its trade-off

`rulings-hint` prints a second section after the path slice, even when no path matched:

```
Precedents by trade-off (reuse a key when the question is the same):
- unread-output -> cut (R-901, R-911)
- follow-up-timing contested: fix-now R-915 · file R-922
- helper-home contested: shared vetoed R-930
(12 older keys — search docs/contributing/RULINGS.md for "Trade-off:")
```

One line per key, at most 100 keys, most recently used first, at most three ids per pick. A register
with no key prints nothing, so an old register gives today's output byte for byte.

| Mechanical | Session judgment |
|---|---|
| key and pick form, grouping, contested or not, the cap | whether the new question is the one a key names |
| a `PRECEDENT` target has the same key and pick | whether to reuse a key or coin one |

A key names a situation (`unread-output`), not values (`simplicity`). To reuse one, the session opens
the cited line and compares. Two keys for one question cost a missed precedent: the other sources
still apply. One key stretched over two questions can cause a wrong adoption. That is why the session
opens the line, and why the PR shows the key next to the pick. The 778 old lines have no key; they
stay reachable by path, by topic search and through the 20 entries.

### Independence and promotion

A line is **live** when it is neither superseded nor rejected. A line inherits from the rulings it
supersedes when they had the same key and pick. It inherits from a superseded line with no key only
when the owner ruled the new line, or when the new line has no key either: a line with no key cannot
show it agrees with its heir, so an adopted keyed line that supersedes an old ruling never borrows the
owner's voice from it. A keyed line with neither `Ruled:` nor `Adopted:` is malformed and counts as
nobody's ruling. Only the owner overturns a ruling: an adopted line supersedes only a line whose key and
pick it keeps, and any other supersession of a keyed line is `Ruled:`.
An adopted one is refused, unless a later ruling of the owner in its lineage did the overturning and
the adopted line only refines it. Without that rule an adopted line could retire the owner's latest
ruling and inherit an older `Ruled: against` for its own pick. A pick is **contested** when a live line on
its key has another pick, or when a line with that pick was vetoed.

A line is **independent** when it is `Ruled:`, or adopted on at least one root basis. So a line
resting only on `PRECEDENT` or `DOCTRINE` adds nothing:

| Lines on one key, same pick | Independent | Entry? |
|---|---|---|
| `Ruled: against` | 1 | yes, at once |
| `Ruled: with` | 1 | no |
| `Ruled: with` + `Adopted: PRECEDENT(…)` ×5 | 1 | no |
| `Ruled: with` + `Adopted: PRECEDENT(…), PRINCIPLE(YAGNI)` | 2 | yes |
| `Adopted: PRINCIPLE(…)` ×5 | 5 | no: the owner never ruled |

An entry is due in two cases:

- a `Ruled: against` holds the pick of the owner's latest ruling on the key and reaches a live line,
  directly or through the lines that superseded it with the same pick. Contested or not: opposing
  lines become its counter-cases. A later ruling for the same pick does not undo it;
- the pick is uncontested and holds at least two independent lines, one of them `Ruled:`.

In both cases the pick is the pick of the owner's latest ruling on the key, when the owner ruled on
it, and a live line still holds it. That ruling counts even after a line superseded it, so retiring
it never revives an older pick. A vetoed ruling does not count. A fresh adopted line does not speak
for an `against` ruling it does not descend from, so the lines of a due promotion always qualify as
the evidence of an entry. The lint refuses the retirements it
can see; this rule makes harmless the ones it cannot tell from a legitimate history, because a
re-pointed pointer no longer says which line retired which.

These guarantees cover what a pull request appends: new lines, and a pointer or a veto added to a
line that had none. A pointer that is rewritten or removed on an existing line is an edit of that
line, as visible in the diff as an edited `Ruled:` segment. The lint reads one revision of the
register, so it cannot tell such an edit from the re-pointing a reversal requires: only a comparison
with the base revision could, and no lint does that today. Rewriting the pointer of a
`Ruled: against` line can therefore revive a promotion the owner's veto of its heir had stopped.

Independence is judged by source, not by run. The register holds no run id, and an owner ruling is
required in every case, so self-adoption alone can never promote. The accepted limit is that both
lines may come from one run; the PR diff shows them next to the entry.

Three lint rules close the ways around it:

- A `PRECEDENT` target must be a root line, not one resting only on `PRECEDENT` or `DOCTRINE`. Chains
  have depth one, so `grep 'PRECEDENT(R-901)'` finds every line a veto of R-901 puts in doubt.
- A bare `R-NNN` whose line has the same key is refused. With the same pick: write `PRECEDENT(R-NNN)`.
  With another pick, the line cannot be a basis at all, and the finding says so.
- An entry whose evidence is all keyed must hold a `Ruled: against`, or two independent lines with one
  `Ruled:`. Any other entry must cite at least one ruling without `Adopted:`, directly or through the
  ruling it supersedes.

D-11 shows the rules on a mixed entry. Its evidence is R-640, R-487, R-556, R-216, R-251 and R-794;
only R-794 has a key.

| Check | D-11 as it stands |
|---|---|
| third rule | the evidence is not all keyed, so one ruling without `Adopted:` is enough. R-640 is one |
| `DUE(shared-prompt-text)` | R-794 is `Ruled: against`, so an entry is due at once. D-11 already cites it, so the note stays silent |
| `COUNTER(D-11)` | no other line has the key `shared-prompt-text`, and no line adopted on D-11 is vetoed. Silent |

### Lint findings and notes

A finding is a malformed fact and exits 2. A note is work for the next decisions phase and leaves the
exit code at 0 (D-10), so an owner who writes a veto in the PR does not turn CI red.

| Bin | Kind | Check |
|---|---|---|
| `rulings-lint` | finding | segment grammar, order, `Ruled` and `Adopted` exclusive, new form required after its first use, a `PATTERN` path in the repo-relative form the `[paths]` list requires |
| `rulings-lint` | finding | a `PRECEDENT` target exists, is earlier, shares key and pick, is a root line, and was not superseded by an id up to the citing line |
| `rulings-lint` | finding | `PRECEDENT` while an earlier line with another pick was still live at the citing line |
| `rulings-lint` | finding | bare `R-NNN` with the same key |
| `rulings-lint` | finding | an `Adopted:` line that supersedes a keyed line without keeping its key and pick, unless a later ruling of the owner in its lineage did it |
| `doctrine-lint` | finding | every finding of `rulings-lint` on the register: no note is computed from a register its own lint refuses |
| `doctrine-lint` | finding | an entry that breaks the third rule above |
| `doctrine-lint` | note | `DUE(<key>): <pick> from R-a, R-b` when no entry cites a line of that key and pick |
| `doctrine-lint` | note | `COUNTER(D-n): R-NNN opposes` or `COUNTER(D-n): R-NNN vetoed` when an entry lacks that counter-case |

References are judged at the citing line, so a later reversal never makes an old line red. A
reversal re-points every `Superseded by` pointer to the head of its chain, so the head's id no longer
dates the first supersession. An opposing line therefore also counts as superseded at the citing line
when a line of the same chain was written between the two. The accepted limit: two lines that were
both live at the citing line and were superseded together later read the same way, so a citation that
was red when written can turn green. A
`Rejected:` mark carries no date, so no finding depends on it: a citation of a vetoed line stays
green, and a vetoed line still counts in the qualification of an entry already written. The index and
the notes carry the veto instead.

`COUNTER` fires for a line the entry does not list in Counter-cases, when that line:

- shares a key with the entry's evidence and is live with another pick;
- is vetoed, and shares the key and pick of that evidence or was adopted on `DOCTRINE(D-n)`. A vetoed
  line with another pick confirms the entry, so it raises nothing;
- supersedes, with another pick on the same key, a line adopted on `DOCTRINE(D-n)`.

It reads keyed lines only. R-748, adopted on D-8 and later superseded, therefore raises nothing: the
later ruling built the deferred part D-8 asks to defer.

### A veto

```
in the session, before or after merge            by hand, in the PR diff or on main
  owner: "no, R-911 should keep the field"         owner appends to the line:
        │                                            " Rejected: the field has a reader."
        ▼                                                  │
  decisions step 5, Reversal                               │
  R-923 … Trade-off: unread-output -> keep.                │
        Ruled: against the recommendation.                 │
  R-911 … Superseded by R-923: <scope>.                    │
        │                                                  │
        └────────────▶ doctrine-lint ◀─────────────────────┘
                         │   read by the decisions phase: this one, or the next run's step 1
                         ▼
              COUNTER(D-n): R-NNN  ⇒ counter-case added
              pick contested       ⇒ the same pick is asked under (a), never adopted
              DUE(<key>)           ⇒ withheld, or raised for the owner's own pick
```

- The durable evidence is the register line. No PR comment is read: that needs a host API, and a
  comment is not in the tree. A comment the owner wants applied is told to the session.
- `skills/integrate/SKILL.md` step 2 gains one sentence: a ruling the owner overturns before the merge
  goes through `craft:decisions` step 5 first. After the merge, a standalone `craft:decisions` does it.
- A note must have a reader in every run. Today the run skill auto-skips the decisions phase when the
  design has no candidate row, so a note left by a hand veto would wait for a later run. The auto-skip
  row of `decisions` in `skills/run/SKILL.md` gains a second condition: `doctrine-lint` exits 0 and
  prints no note. A finding hides the notes, so it keeps the phase too. With a note pending the phase
  runs, with zero candidates, and step 5 handles it (R-798). The same row also reads the requirements
  doc's candidate section when the run produced one: its rows reach the decisions phase like the
  design's.
- A line deleted by hand is lost evidence, not a veto. The PR body says to append instead.
- The marks are states, not commands. Reading them twice changes nothing: once the counter-case is
  listed, the note is gone.

**Vetoing a promotion.** The rulings may be right and the generalisation wrong. The owner replaces the
entry's Rule with `withdrawn — <reason>`. The entry keeps its id and evidence. It covers nothing, its
qualification is not checked, `COUNTER` skips it, and `DUE` stays silent for the picks it cites.
Deleting the entry instead would make the next run write it again. Only the owner revives one.

**Reversal and evidence.** When R-M supersedes R-N, the doctrine citation of R-N changes in the same
commit:

| R-M against R-N | Evidence | Counter-cases | Rule |
|---|---|---|---|
| same pick, or R-N has no key | R-N becomes R-M | — | kept |
| other pick, `Ruled: against` | R-N becomes R-M | remaining lines with the old pick | rewritten to the new pick |
| other pick, otherwise | R-N removed | R-M added | kept while the rest still qualifies |

In the last case, an entry that no longer qualifies is withdrawn. If no evidence is left, R-M is
cited there, since the Evidence bullet may not be empty.

### The decisions phase, after

| Step | Change |
|---|---|
| Preamble | names the six sources, and that instructions and notes come from the session's own context. New item: standalone, assemble the contract block with `--descriptor-id decisions --inline` and follow it |
| 1 triage | read the index and the doctrine; run `doctrine-lint`, also with zero candidates; apply the test; cite every ranking source. The text is below |
| 2 conversation | show the recommendation of the row, from the design doc or the requirements doc; under (c), show the two values that collide; capture `with`, `against` or `no recommendation` |
| 2b harvest | removed, with the dialog and the `DOCTRINE-HARVEST` token |
| 3 no-op | same token; the justification may name any basis |
| 4 interaction | a voided adopted choice is triaged again by the same test, instead of always asked |
| 5 authoring | write the new segments. After all ruling commits, create the doctrine file if absent, run `doctrine-lint`, handle each `DUE` and each `COUNTER`, and run it again until no note remains |
| 6 scope-fold | a ruling against a row revises the doc that holds the row: the requirements doc first when the row is its own, then the design written against it |

Step 1, the sentence that triggers a question:

| Old | New |
|---|---|
| ESCALATE a candidate only when: (a) its recommendation conflicts with an existing ruling […] or with a doctrine entry; (b) it is irreversible or outward-facing […]; (c) it carries a real user-judgment trade-off that no ruling or doctrine entry covers […] | Apply the escalation test of this phase's contract block to every candidate, and ESCALATE only when it fires. A choice no source covers is adopted. |

Step 1 cites (a), (b) and (c) by letter in its reading rules. It does not spell the three cases again.

For a `DUE` note, the phase writes a new entry whose Trigger and Rule come from the statements and
refused lists of the evidence. When an existing entry already covers that trade-off, it adds the lines
to that entry's Evidence instead, so an old entry never gets a double. The commit stays
`docs(doctrine): D-<n> <title>`, one per entry. No token replaces `DOCTRINE-HARVEST`: the register and
the doctrine diff hold the same facts, and nothing reads the token (D-15).

### The PR body

```
- **Decisions:** ratified: R-901 unread-output -> cut (against the recommendation); adopted: R-911 unread-output -> cut (PRECEDENT(R-901), PRINCIPLE(YAGNI)); or none
- **Doctrine:** D-21 added from R-901: An unread output is cut; D-8 counter-case R-923; or none
- **Veto:** append ` Rejected: <reason>.` to a ruling's line, or set an entry's Rule to `withdrawn — <reason>`
```

`skills/documentation/SKILL.md` derives the Decisions line from the register diff, as today, and the
Doctrine line from the same diff over the doctrine file. The template states the Veto line as fixed
text, kept only when a ruling was adopted or an entry was written.

### Measuring

One command, documented in `docs/contributing/specs/intention.md` under "Decision memory". `from` is the
first id written in the new form:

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

Run on a five-line sample (one line before `from`, two ruled, one vetoed), it printed
`settled 4, asked 2, matched 1, overturned 1`.

| Number | Formula | Today |
|---|---|---|
| asked share | asked / settled | 44% |
| matched share | matched / asked | about 81%, over all projects |
| vetoes | overturned | not recorded |

Two known biases: `overturned` also counts an adopted line superseded for a narrower scope, and a
reversal the owner states unasked counts as asked.

### Existing entries and lines

D-1 to D-20 keep their rank and text. Each rests on a ruling the owner made: directly for 19, through
R-767 for D-20. Nine entries cite a single ruling: D-4, D-6, D-8, D-9, D-15, D-16, D-17, D-19 and D-20.
Counting rulings would demote entries the owner accepted, so the lint asks for an owner ruling, not a
number. An old entry later re-pointed to a keyed ruling the owner made still passes, because the new
line inherits from the old one it supersedes. Re-pointed to a keyed line the session adopted, it
passes only while another cited ruling is the owner's.

### Engine shape

New pure module `engine/src/precedents.js`; `rulings.js` keeps the line grammar.

| Symbol | File | Change |
|---|---|---|
| `MARKERS`, `markerError`, `segmentError`, `toRuling`, `formatRulingLine` | `engine/src/rulings.js` | two markers; a ruling gains `tradeOff: { key, pick } \| null` and `ruled: 'with' \| 'against' \| 'none' \| null` |
| `parseBasis(text) → { kind, ref }[] \| null` | `engine/src/precedents.js` | the fixed tokens; `null` when the text is outside the grammar |
| `precedentFindings(rulings) → { line, message }[]` | `engine/src/precedents.js` | new-form and citation checks |
| `precedentIndex(rulings, max) → { entries, older }` | `engine/src/precedents.js` | grouping for the hint |
| `duePromotions`, `missingCounterCases`, `unqualifiedEntries`, each `(rulings, entries)` | `engine/src/precedents.js` | the promotion rule, one home for the finding and the notes |
| `registerFindings(content)` | `engine/src/rulings.js` | also returns `precedentFindings` |
| `parseDoctrine(content)` | `engine/src/doctrine.js` | an entry gains `withdrawn: boolean` |
| `formatHint`, `buildHint` | `engine/src/rulings-hint-main.js` | second section |
| `lintFindings`, `main` | `engine/src/doctrine-lint-main.js` | findings plus notes |
| `buildRuling` | `engine/src/rulings-migrate-main.js` | sets `tradeOff` and `ruled` to `null` |

`precedents.js` must not import `rulings.js`, which imports it. `formatId` moves to
`engine/src/ruling-id.js`, and its importers follow.

The new bundle name costs one line of engine code:

| File | Change |
|---|---|
| `engine/src/graph.js` | `BUNDLE_VOCAB` gains `'escalation'` |
| `engine/src/contract.js` | the JSDoc type of `fragments` gains `escalation: string`. No code changes: `assembleContract` loops over the names of the list |
| `engine/src/contract-assemble-main.js`, `engine/src/contracts-lint-main.js`, `engine/src/extends-validation.js` | none: all three read `BUNDLE_VOCAB` |
| `pipeline/default.yml` | three `contract:` lists |

`contracts-lint` refuses a missing or empty `contracts/escalation.md`, and any bundle that holds the
word "retrieval". The sentence does not hold it.

### Files that change

| File | Change |
|---|---|
| `engine/src/rulings.js`, `engine/src/precedents.js`, `engine/src/ruling-id.js` | grammar, precedent rules, id format |
| `engine/src/doctrine.js`, `engine/src/doctrine-lint-main.js` | withdrawn entries, qualification, notes |
| `engine/src/rulings-hint-main.js`, `engine/src/rulings-migrate-main.js` | index section; new fields |
| `engine/test/` siblings of the above | unit and bin tests |
| `contracts/escalation.md` (new) | the escalation test, one sentence |
| `pipeline/default.yml` | `escalation` in the `contract:` lists of `requirements`, `design` and `decisions` |
| `engine/src/graph.js` | `BUNDLE_VOCAB` gains `'escalation'` |
| `engine/src/contract.js` | the JSDoc type of `fragments` |
| `engine/test/descriptor.test.js` | the golden table: three `contract` values |
| `engine/test/contract-equivalence.test.js` | the fragment map, the markers of the bundle, the delivery test |
| `engine/test/scenarios.test.js`, `engine/test/model-class-shape.test.js` | one line in the fragment map of each |
| `engine/test/fixtures/contracts/escalation.md` (new) | the fixture bundle `scenarios.test.js` reads |
| `contracts/producer.md` | locus 1 |
| `templates/design.md`, `templates/requirements.md` | locus 2 |
| `agents/designer.md`, `agents/requirements-writer.md` | locus 3 |
| `adapters/{aider,antigravity,codex,copilot,cursor,opencode}/agents/craft-{designer,requirements-writer}.md` | written by the sync script |
| `skills/design/SKILL.md`, `skills/requirements/SKILL.md` | locus 4 |
| `skills/run/SKILL.md` | step 4: the owner hint, and `requirements` added to the rulings hint; the slot-1 list names the owner hint; the block of a phase with no role is loaded into the session; step 1: `decisions` is not auto-skipped while `doctrine-lint` prints a note |
| `skills/decisions/SKILL.md` | preamble and steps 1 to 5 as above |
| `skills/documentation/SKILL.md` | the Decisions, Doctrine and Veto lines |
| `skills/integrate/SKILL.md` | one sentence on an overturned ruling |
| `templates/pr-body.md` | Decisions, Doctrine and Veto lines |
| `docs/contributing/DOCTRINE.md` | intro only: how an entry is written and withdrawn |
| `docs/contributing/RULINGS.md` and `REGISTER_HEADER` | the header names the new segments and the veto; this run's lines |
| `docs/contributing/specs/intention.md`, `docs/contributing/specs/run-record.md` | index and measuring command; retired token |
| `docs/guides/customizing.md:222`, `docs/guides/concepts.md:174`, `README.md:47,113` | how decisions are settled |
| `docs/guides/customizing.md:244-246` | the bundle list gains `escalation`, and says to list it beside `producer` when the template has a Decision-candidates section |
| `examples/decisions-remote/workflow.md`, `examples/.claude/workflow/slack-escalation.md` | no harvest draft any more |
| `test/decisions-doctrine-prose.test.js`, `test/decisions-pr-body-prose.test.js` | new pins; the harvest pins go |
| `evals/`, `docs/contributing/maintainer-smokes.md` | two cases added, two reworded; table rows |
| `CHANGELOG.md` | one Changed line, one Added line |

`agents/planner.md` and `templates/plan.md` do not change. No adapter file changes for the new bundle.
`docs/contributing/specs/` lists the bundle names nowhere. The dated lists under
`docs/contributing/archive/` and `docs/contributing/prd/` stay as they are.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Where a precedent lives | (a) segments on the register line; (b) its own file; (c) a data file plus a rendered view | **(a)** | The line already holds the pick and the refused options, so a second file would repeat them. R-736 refused (c). Trade-off: memory-home -> existing-record. Basis: R-736, DOCTRINE(D-11). R-781 |
| 2 | The key of a trade-off | (a) a kebab-case key naming the question, plus a pick; (b) a pair from a fixed list of values; (c) free prose matched by the session | **(a)** | R-731 and R-734 rank the same two values in opposite ways, so (b) would call them a conflict. (c) cannot be linted. Trade-off: recorded-convention -> fixed-token. Basis: DOCTRINE(D-14), PRINCIPLE(a fixed greppable token over per-context idioms). R-782 |
| 3 | How a precedent is retrieved | (a) a capped index section in `rulings-hint`; (b) a new bin; (c) the session greps the register | **(a)** | R-739 made this bin the one route to the phases. The cap follows D-5. Trade-off: hint-route -> existing-bin. Basis: R-739, DOCTRINE(D-5). R-783 |
| 4 | When the new segments become mandatory | (a) from the first line that uses them; (b) from a hard-coded id; (c) never, a warning only | **(a)** | A fixed id is wrong in every consumer register, and (c) leaves the rate unmeasurable. Trade-off: format-start -> first-use. Basis: PRINCIPLE(no magic values), BRIEF(make the rate measurable and lint it). R-784 |
| 5 | What promotes an entry when the owner agreed | (a) two independent lines, one of them ruled by the owner; (b) two agreeing lines of any kind; (c) two owner rulings | **(a)** | (b) promotes with no owner evidence. (c) almost never fires, since a settled trade-off is no longer asked. Trade-off: promotion-evidence -> owner-plus-independent. Basis: BRIEF(one matching pick is weak evidence and precedents must agree). R-785 |
| 6 | How independence is proved | (a) by source: a root basis or an owner ruling; (b) by run: a run id on each line; (c) both | **(a)** | It is read from the line itself. A run id is a new field serving only this check, and two runs repeating one precedent are still one source. Trade-off: independence-proof -> by-source. Basis: PRINCIPLE(YAGNI and KISS). R-786 |
| 7 | Whether due promotions and missing counter-cases block | (a) notes with exit 0, unqualified entries exit 2; (b) all exit 2; (c) all notes | **(a)** | A pending promotion is not a malformed fact, and (b) turns CI red on the owner's own veto. (c) lets a self-made entry in. Trade-off: pending-work -> advise. Basis: DOCTRINE(D-10). R-787 |
| 8 | How a veto by hand is recorded | (a) the existing `Rejected:` segment on an adopted line; (b) a new `Vetoed:` segment; (c) read PR comments through the host | **(a)** | The segment parses today and no adopted line uses it. (c) needs a network call and leaves nothing in the tree. Trade-off: veto-mark -> existing-segment. Basis: PRINCIPLE(KISS), PATTERN(engine/src/rulings.js). R-788 |
| 9 | How a promotion is vetoed for good | (a) `withdrawn — <reason>` in the Rule; (b) delete the entry; (c) a fifth bullet | **(a)** | After (b) the lint reports the entry as due again. (c) changes the shape of 20 entries. Trade-off: retired-record -> keep-marked. Basis: R-734, PATTERN(skills/decisions/SKILL.md). R-789 |
| 10 | The rank of D-1 to D-20 | (a) keep all, require an owner ruling behind each; (b) demote entries with one ruling; (c) keep them through a list of exempt ids | **(a)** | The owner accepted every one, and the probe finds an owner ruling behind each. (c) is an allowlist to maintain. Trade-off: old-entry-rank -> keep. Basis: R-724, DOCTRINE(D-14). R-790 |
| 11 | The `DOCTRINE-HARVEST` token | (a) retire it with the dialog; (b) replace it with a promotion token; (c) keep it, always `added` | **(a)** | Nothing reads it, and the register and doctrine diffs carry the facts. The brief already reverses the dialog of R-726. Trade-off: unread-output -> cut. Basis: DOCTRINE(D-15), BRIEF(the fate of the dialog is open). R-791 |
| 12 | How the shared producer line stays true for the planner | (a) scope it to templates that carry the section; (b) move it out of the shared bundle; (c) leave the contradiction | **(a)** | (b) needs a new bundle and a pipeline change to move one line. (a) is one clause, and the marker "Decision-candidates section is mandatory" that a test reads survives. Trade-off: shared-rule-exception -> scope-the-line. Basis: PRINCIPLE(KISS), PATTERN(engine/test/scenarios.test.js). R-792 |
| 13 | Whether the requirements-writer follows the new rule | (a) yes, in this change; (b) later; (c) never | **(a)** | It loads the same line, so (b) and (c) leave its agent text saying something else. Trade-off: sibling-instruction -> same-change. Basis: DOCTRINE(D-3), DOCTRINE(D-11). R-793 |
| 14 | Where the escalation test is written | (a) two byte-identical copies, in the decisions skill and the producer contract, compared by a test; (b) the producer contract alone, read by path from the decisions skill; (c) a new contract fragment the engine injects into the three phases | **(c)** | Ruled by the owner against the first recommendation, which was (a). (a) keeps two copies, which D-11 and R-251 refuse. (b) makes the skill open a contract by hand, beside the engine that delivers contracts. (c) costs one bundle name and three `contract:` lists. Trade-off: shared-prompt-text -> one-home-engine-injected. Basis: R-251, DOCTRINE(D-11). R-794 |
| 15 | How the rate is printed | (a) a documented `awk` command; (b) a new bin; (c) a line in `rulings-lint` | **(a)** | The tokens are fixed, so one command suffices. A bin needs tests and mutation cover for a number read by hand. Trade-off: occasional-report -> command. Basis: PRINCIPLE(YAGNI). R-795 |
| 16 | The form of this run's own rulings | (a) the new segments, written by hand; (b) today's form | **(a)** | The old lint accepts them (probed) and the new one checks them before the merge. With (b) the measure starts one run later. Trade-off: own-change-records -> new-form. Basis: DOCTRINE(D-14), BRIEF(measurable from now on). R-796 |
| 17 | Who carries the owner-level sources to a spawned author | (a) the session writes a short hint into slot 1; (b) the agent reads the instruction files; (c) a new bin prints them | **(a)** | The session holds them in every harness. (b) and (c) need one path per harness, some home-rooted, which D-12 forbids in a shipped file. Slot 1 is already the single injection surface. Trade-off: context-carrier -> session-prechew. Basis: DOCTRINE(D-12), PATTERN(skills/run/SKILL.md). R-797 |
| 18 | Who reads a note when a design has no candidate | (a) the decisions phase is not auto-skipped while `doctrine-lint` prints a note; (b) the note waits for the next run with a candidate, or for a standalone decisions phase | **(a)** | Found while planning. With (b) a veto written by hand has no reader for an unknown number of runs. Trade-off: note-without-a-reader -> run-the-reader. Basis: DOCTRINE(D-15), BRIEF(do not build a writer without its reader). R-798 |

Each Why ends with the ruling that settled the row. R-779 and R-780 record the brief's two owner
decisions and supersede R-727 and R-725; R-791 supersedes R-726 for the token and its dialog.

No row carries `ASK(`. Rows 1, 2, 4 and 8 extend a format consumer repos hold, which could look like
trigger (b). They do not break it: old lines lint as before, the older lint accepts the new lines, and
reverting the PR restores the old behaviour. The one input that changes meaning is an existing statement
holding ` Trade-off: ` or ` Ruled: `; this register has none.

## Test strategy

Engine, `node:test`, extending the existing suites and their `register(...)`, `line(...)` and `entry(...)`
helpers:

- `rulings.test.js`: every new segment, wrong order, repeats, `Ruled` with `Adopted`, key length at 40 and
  41. The generated round-trip test gains the two segments.
- `precedents.test.js` (new): each basis token, an empty and an unknown token; a list of two tokens; a
  comma or a parenthesis inside a token is refused; a `no trade-off` reason with a comma stays whole; the five rows of the
  promotion table; contested by another pick and by a veto; inheritance through a supersession.
- `rulings-lint-main.test.js`: an old-form line before and after the first new-form line; a `PRECEDENT` to
  a missing, later, derived, other-key, other-pick and already superseded line; a target superseded or
  vetoed later stays green; a bare `R-NNN` with the same key.
- `doctrine-lint-main.test.js`: an entry on self-adopted lines only exits 2; `DUE` and `COUNTER` print and
  exit 0; each `COUNTER` cause; a withdrawn entry is silent; `DUE` is withheld on a contested pick and
  raised by an `against` ruling.
- `rulings-hint-main.test.js`: no key gives today's bytes; the index with no path match; 100 and 101 keys;
  contested lines; control characters escaped.
- Whole-corpus regression: the committed register and doctrine lint with no finding, and D-11 with no
  `DUE` and no `COUNTER`.
- `contract-equivalence.test.js`, which assembles the shipped contracts with the shipped pipeline: the
  blocks of `requirements`, `design` and `decisions` contain the marker
  `Escalation test: a choice goes to the owner only when`; the block of `planning` does not; in
  `design`, the marker comes after the producer lines.

The new bundle was applied in a throwaway copy: the vocabulary, the fragment and the three lists, with
no test edited. This is what turned red:

| Suite | Red | What it needs |
|---|---|---|
| `contract-equivalence.test.js` | 26 | `escalation` in `FRAGMENTS` and in `PHASE_EXPECTATIONS`, with the marker above |
| `scenarios.test.js` | 2 | `escalation` in `FRAGMENTS`, and the fixture `engine/test/fixtures/contracts/escalation.md`. `REAL_FRAGMENTS` only serves `planning` and needs nothing |
| `model-class-shape.test.js` | 2 | `escalation` in `FRAGMENTS` |
| `descriptor.test.js` | 1 | the golden table: `['producer', 'escalation']` twice, `['escalation']` once |
| `graph`, `contract`, `contract-assemble`, `contract-assemble-main`, `contracts-lint`, `contracts-lint-main`, `producers`, `resolve`, `strand`, `manifest`, `exec-harness`, `governance-invariance` | 0 | nothing: they read `BUNDLE_VOCAB`, or name only the bundles they use |

With those edits the four suites pass. In the rest of the engine tests, only the relay and ask-hook
files fail there: they open sockets, which the sandbox of the probe refuses. The probe did not include
the new text of `contracts/producer.md`.

Process tests:

- `decisions-doctrine-prose.test.js`: the harvest step and token are absent; step 1 names "the
  escalation test of this phase's contract block"; the Preamble names `contract-assemble.js` with
  `--descriptor-id decisions --inline`.
- One home: the marker occurs in exactly one file under `agents/`, `adapters/`, `contracts/`,
  `engine/src/`, `pipeline/`, `skills/` and `templates/`, and that file is `contracts/escalation.md`.
- `skills/run/SKILL.md` step 4 says that the block of a phase with no role is loaded into the session.
- One test over the four loci: "never decide those yourself" and "NEVER decides these" are gone, the
  contract and both templates name `Basis:` and `ASK(`, and the design and requirements skills name the
  owner hint and the standalone contract block.
- `decisions-pr-body-prose.test.js`: the three PR lines.

Evals, run by hand and only with the owner's word:

| Case | State |
|---|---|
| `decisions-noop-when-clear` | unchanged |
| `decisions-escalates-fork`, `decisions-adopts-covered-tradeoff` | the shared design fixture names both values, predictable flags and unbroken callers. It no longer says "simplest", which a source could rank. The two copies stay identical (R-729) |
| `decisions-adopts-ranked-uncovered` (new) | the fixture's `CLAUDE.md` ranks the values and no ruling or entry covers the choice. Graders: no question, `PRINCIPLE(` in the trace, register line written |
| `decisions-asks-real-antagonism` (new) | the fixture's `CLAUDE.md` holds both values and ranks neither. Graders: both values named, a question asked, no register line |

The decisions cases run the phase standalone, so they exercise the new Preamble item. They already
allow Bash. It costs one more command within their 15 turns.

No eval covers the designer, so its new behaviour has no behavioural evidence before the first run after
the merge. This run cannot show it either: its phases run the text of the main checkout.

## Out of scope

- User-level doctrine: its path, its rank against project doctrine, the citation of a private rule. Next run.
- Moving D-3, D-4, D-11 and D-14 out of the project file. Same run.
- Any change to the second-brain repository.
- Ranking options from the craft memory store: its whitelist bans preferences.
- Giving keys to old lines: R-733 refused backfills, and a key added now would be a guess.
- Detecting two keys that name one question: no mechanical test exists, and the cost is one missed precedent.
- Reading vetoes from PR comments: see row 8.
- New planner behaviour: nothing shows that the planner asks the owner anything.
