---
name: decisions
description: Craft phase 3 - resolve every load-bearing design choice from the sources and ask the user only when the escalation test fires; decisions are recorded as rulings; a rule drafted from an answer becomes doctrine only when one blind sub-agent fails to break it; deviations fold back into the design.
---

# craft:decisions

## Preamble (always runs — non-overridable)

1. Manifest read (lint if standalone). Probe: the rulings register (`paths.rulings`, else
   `docs/RULINGS.md`; when absent, create it with the `REGISTER_HEADER` text of
   `engine/src/rulings.js`); next ruling id = the last line's id + 1;
   doctrine file (`paths.doctrine`, else `docs/DOCTRINE.md`) — an absent file means no
   entries and is never an error (this phase does not create it here).
2. Register writes route through the intention port's `record` — for the `file` adapter this
   is an append to the register (see
   `docs/contributing/specs/intention.md`). The `decisions` phase is the **only** register
   writer: it may add paths to a path-less line a settled decision touches, never as a
   read-phase side effect.
3. **Sources.** Six sources rank the options: the rulings on the touched paths and the
   precedents by trade-off (both in the rulings hint), the doctrine file, the owner's
   instructions, the notes the harness keeps between sessions, and the code's own patterns. With a
   `Reference:` line in the contract block, a pinned row is a seventh. The instructions and the
   notes come from this session's own context. An absent source is never a reason to ask.
   Standalone, build the rulings hint with this call (`<rulings-file>` = `paths.rulings`, else
   `docs/RULINGS.md`; its stdin is the touched set, the design doc path last):
   ```
   (git diff --no-ext-diff --name-only <base>...HEAD; echo <design-doc-path>) |
     node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/rulings-hint.js" --register "<rulings-file>"
   ```
   The owner's public rules are instructions too. They are those of the user doctrine file that
   `CRAFT_USER_DOCTRINE` names. Print them with this call:
   ```
   node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/owner-hint.js"
   ```
   Empty stdout means there are none. A line that starts with `craft-owner-hint:` is a message on
   stderr for the owner, never a rule. Never print `CRAFT_USER_DOCTRINE` and never open the file
   it names: a shell that reads the file stores private text in the transcript.
4. **Contract block.** Skip this item when the run already loaded the block. Standalone, run
   ```
   node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/contract-assemble.js" \
     --descriptor-id decisions --inline [--manifest <manifest-path>]
   ```
   after the manifest lint, with `--manifest` when the repository has one, and follow its
   output for the whole phase. A non-zero exit stops the phase.

## Procedure (default body — a manifest `override:` replaces everything below)

Session-owned, never delegated, except the one spawn of step 4: the conversation, the register
and the doctrine writes live in the session.

1. **Triage every candidate (session-owned).** The candidates are the rows of the design doc's
   Decision-candidates section and, when this run produced a requirements doc, of that doc's
   section. Read the doctrine file whole (`paths.doctrine`,
   else `docs/DOCTRINE.md`; absent = no entries) and the precedent index. When the file exists,
   run
   `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/doctrine-lint.js" <doctrine-file> <rulings-file>`
   first, also with zero candidates: an entry it flags covers nothing, and each `DUE(` or
   `COUNTER(` note is work for step 5.
   Apply the escalation test of this phase's contract block to every candidate, and ESCALATE
   only when it fires. A choice no source covers is adopted,
   unless (d) fires. How to read the test:
   - The `Level:` of a row is a proposal. Judge it from the alternatives, not from the mark: name
     what a consumer can observe that differs between them. When you can name one, the row is not
     `mechanics`. In doubt, take the level the contract block lists first. A row with no level, as
     in an older doc, or with another word, gets its level the same way.
   - Check (a) and (b) first: a covering source never overrides (a) or (b). Both hold on a row of
     any level. A departure from the reference that a ruling, a precedent or a doctrine entry already
     settles is not a conflict (a).
   - An entry covers a candidate when its Trigger describes the candidate's trade-off and its
     Rule picks the recommended option; a Rule that picks another option is a conflict (a). A
     withdrawn entry covers nothing. A recommended pick the index marks as vetoed, or as
     contested by a live line, is a conflict (a). Covering and aligning stay a session judgment.
   - (b) means that reverting the PR would not undo it (a release, a support floor, an external
     send, a deletion). A change of a public surface alone is not (b).
   - (c) fires only on a `story` row. A question under (c) names both values and the options that
     win on them. When you cannot write that sentence, (c) does not fire.
   - (d) fires on a `story` or `contract` row that adds, changes or removes something others consume.
     Any source of the table below that ranks the options with the recommended pick covers it.
     `no trade-off` names no source, so it never covers (d).
   - A `mechanics` row with two clashing values is adopted on its recommendation. When no source
     ranks it, its basis is `no trade-off: no consumer can observe the pick`.
   - A pinned row covers a candidate only when the design doc's matrix shows what the reference did
     when it was run. It covers a row of the requirements doc too.
   - When the other sources disagree, the owner's instructions beat the notes, which beat a code
     pattern.
     Two instructions that rank the options in opposite ways rank nothing, and no lower source
     settles them: (c) on a `story` row, (d) on a row that changes a contract.
   - An `OWNER` line ranks as an owner's instruction, below a ruling, a precedent or a doctrine
     entry of the repository. A recommendation that follows an `OWNER` line against one of them is
     a conflict (a). A recommendation that follows the repository is adopted, and cites the
     repository source.
   - A row with no recommendation is not asked for that alone: pick one from the sources, or
     show (c) or (d).
   - The `Basis:` of a row is a proposal. Open the source it cites. A `PRINCIPLE` that matches no
     instruction or note in this session does not count. An `OWNER` text the bin did not print in
     this session does not count.
   - Reuse a key only when the question is the same: open the cited line and compare. Else coin
     a new key that names the situation, not the values.
   ADOPT every other candidate and cite every source that ranks it, `, ` separated:

   | Token | Source |
   |---|---|
   | `R-NNN` | a ruling on the touched paths, with another key or none |
   | `PRECEDENT(R-NNN)` | an earlier line with the same key and pick |
   | `DOCTRINE(D-<n>)` | a doctrine entry |
   | `OWNER(<public line>)` | a line `owner-hint` printed, copied as it stands, never composed |
   | `PRINCIPLE(<rule in a few words>)` | an instruction or a note that no `OWNER` line states; never a path, a name or a private fact |
   | `REFERENCE(<pin row>)` | a row of the design doc's pinned matrix, in a few words of that row; only with a `Reference:` line in the contract block |
   | `PATTERN(<repo path>)` | how the code already does it |
   | `BRIEF(<words>)` | what the resolved brief states |
   | `no trade-off: <reason>` | the options differ only in mechanics, or the pick loses on no value |

   The text inside a token holds no comma and no parenthesis. A `PATTERN` path is repo-relative,
   with no trailing slash, blank or bracket. `no trade-off` stands alone.

   For each adopted candidate that changes a contract others consume, append
   `COVERED(<key>): <level> — <what changes>` to the ledger, all of them in one call. The PR body
   marks those picks. `<level>` is the one you judged, here and in step 2; the row stays as written.
2. **Escalated candidates → user conversation.**
   Before a question is shown, append its line: `ESCALATED(<key>): <a|b|c|d> <level> — <what collides>`,
   one line per question. The key is the one the register line will hold. When several cases fire,
   name the first in letter order. In a row, the letters of `ASK(` are the options, never the case. A
   key that already has its line is not appended again. Both tokens follow the limit of step 4 on
   private facts and hold no secret. With no open run, list them in the final output.
   Per escalated candidate: present ≤3 options with the row's recommendation; under (c), the
   question names both values that collide.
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

   **Rule test.** Then learn from each answer of step 2. Until every outcome is recorded, write
   nothing in the tree.

   1. **Judge.** An answer is general when you can name another choice in this repository that the
      rule would decide. Otherwise it is a one-off: draft nothing. Draft nothing either when a
      live doctrine entry or an `OWNER` line already states the rule; in the first case the ruling
      joins that entry's Evidence in step 5. How the answer stands to the recommendation plays no
      part.
   2. **Draft** a Trigger and a Rule, as a doctrine entry holds them. The Rule gives the reason,
      not the name of an option. When the user gave a reason, quote it:
      `<rule>. The owner: "<words>".` Cut the words that name an option, or the replay proves
      nothing. The title, the Trigger, the Rule and the reason of each counter-case hold no name
      of a person or a client, no link, no absolute path, no path outside the repository and no
      private fact, quoted or not. When the user's words hold one, state the reason without it and without quote marks.
   3. **Spawn `craft:rule-breaker` once**, with every draft of the run. No draft means no spawn.
      Chain the `contract-assemble.js` call to an append or a read that the step needs.
      The prompt holds these fields and nothing else:

      ```
      <contract block: contract-assemble.js --descriptor-id decisions, without --inline, no hint>
      Register: <rulings file, or none>
      Doctrine: <doctrine file, or none>

      CASE <key>
      Question: <the question, neutral>
      Options:
      A. <option>
      B. <option>
      Trigger: <trigger>
      Rule: <rule>
      ```

      The key is the trade-off key, without its pick. Answers that share a key and a pick make one
      case and one ledger line. When their picks differ, spawn no case for that key: its outcome is
      `rejected counter-case`. The options are in alphabetical order, in
      one style, with no "recommended" mark; an answer typed in the user's own words is one of
      them. The question does not say which test fired or what was proposed. Never put the answer,
      the recommendation, the brief path, the design path, the run id or a ledger path in the
      prompt.
   4. **Compare.** You know the answer, the breaker does not. A rule survives when the replay
      letter is the letter of the user's answer, no counter-case stands, and the scope is
      `repository`. A counter-case does not stand only when the question put to the user named that
      ruling as the conflict and the answer reverses it. A ruling that only the breaker found
      stands. A ruling under `near` settles another question and rejects nothing. Reject also a
      rule that another settled decision of this run contradicts: that is a `counter-case` the
      breaker cannot see. A dead spawn, a missing case or an unreadable line is `no-verdict`, which
      is a rejection; so is each draft on a runner that cannot spawn. A model-availability error
      follows the retry rule of the run skill: the retry is the same spawn. A rejected rule is not
      drafted again in the run.
   5. **Record** one ledger line per key, in one append, before any register write:

      ```
      RULE(<key>): none — <why>
      RULE(<key>): survived — Trigger: <trigger> Rule: <rule>
      RULE(<key>): rejected <replay|counter-case|scope|no-verdict> — <why>
      ```

      When several checks fail, name the first in that order. The PR body shows a rejection, so
      the line follows the limit of the draft and holds no secret. For a failed replay, `<why>`
      names the pick, never the words of the user. With no open run, list the outcomes in the
      final output.
5. Author each settled decision — ratified (escalated-and-decided) *and* adopted
   (taken-as-recommended) — as ONE register line, segments in this order:

   ```
   - R-NNN [<paths>] <statement>. Refused: <a> · <b>. Trade-off: <key> -> <pick>. Ruled: <how>.
   - R-NNN [<paths>] <statement>. Refused: <a> · <b>. Trade-off: <key> -> <pick>. Adopted: <basis>.
   - R-NNN [<paths>] <statement>. Refused: <a>. Adopted: no trade-off: <reason>.
   ```

   The statement is a rule in the phase's own words; the refused list holds the options not
   chosen; the paths are the governed ones. The line may be public, so the limit of step 4 on
   private facts holds for every segment of it. `<key>` and `<pick>` are kebab-case, at most 40
   characters each. `<how>` is the phrase captured in step 2. `Ruled:` records the user's
   judgment; `Adopted: <basis>.` marks what the phase resolved. Run
   `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/rulings-lint.js" <rulings-file>`
   on the register; commit each line as `docs(rulings): R-NNN <statement>`, one commit per
   line.

   **Doctrine write.** No dialog: the user vetoes in the PR. After all ruling commits, create
   the doctrine file at the resolved path when absent, with the H1 `# Doctrine` and an intro line
   (delete it again if no entry is written).

   First write one entry per rule that survived step 4 (`<n>` = highest id + 1): the Trigger and the
   Rule as tested, and as Evidence the new ruling marked tested, `R-NNN (tested)`, plus the live
   lines with the same key and pick. Two survivors that state one rule share one entry. Never put
   the mark on a ruling whose rule was not tested, except on the heir that takes over a marked
   ruling with the same pick. When step 4 found a live entry that already
   states the rule, add the ruling to that entry's Evidence, without the mark.

   Then run
   `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/doctrine-lint.js" <doctrine-file> <rulings-file>`
   and handle each note, again until no note remains:
   - `DUE(<key>)` — write an entry whose Evidence is the named lines (`<n>` = highest id + 1),
     its Trigger and Rule drawn from their statements and refused lists. When an existing entry
     already covers that trade-off, add the lines to its Evidence instead. When this run rejected a
     rule for that key, never reuse its text: the Rule stays inside what the lines agree on. When an
     `OWNER` line already states the rule, add the lines to the Evidence of the withdrawn entry
     that states the same rule, or write the entry with the Rule
     `withdrawn — an owner rule; its home is the owner's user doctrine`. The note then stops,
     because the evidence of a withdrawn entry counts. Never write the user doctrine file: the
     owner adds a line there by hand.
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
   `Superseded by R-N` pointer to R-M. A reversal is a conflict (a), so the owner rules it:
   a line that supersedes a keyed line without keeping its key and pick is `Ruled:`, and
   `rulings-lint` refuses an adopted one. When R-N is cited as doctrine evidence or
   counter-case, change the entry in the same commit; a counter-case R-N becomes R-M, or goes when
   R-M agrees with the Rule:

   | R-M against R-N, cited as evidence | Evidence | Counter-cases | Rule |
   |---|---|---|---|
   | same pick, or R-N has no key | R-N becomes R-M, with its mark | — | kept |
   | other pick, its rule survived step 4, and the rest no longer qualifies | R-N alone | kept | `withdrawn — replaced by D-<n>` |
   | other pick, otherwise | R-N removed | R-M added | kept while the rest still qualifies |

   A rule that survived is always a new entry, D-<n>, written as above. Never put its mark on the
   old entry: the unmarked entries below it would then fail the lint. When the old entry stays,
   narrow its Rule to what its remaining lines settle. An entry that no longer
   qualifies is withdrawn, and keeps R-N alone as its Evidence: a withdrawn entry may cite a
   superseded line, and any other line there would silence its own pick. An entry that was already
   withdrawn changes on the first row only.
   Then emit one `DECISION-REVERSAL(R-N): <scope> -> R-M` line per reversal this run, `<scope>`
   the same string verbatim as the one on the register line so the token and the register
   cannot disagree.
6. **Scope-fold rule:** if any decision deviates from a candidate row's recommendation,
   the doc that holds the row is revised BEFORE the planning phase, by a FRESH author fed
   the R-ids + the doc PATH (the committed artifacts, read in-place; never your
   conversation). A design row: spawn a FRESH **craft:designer** to revise, committing
   `docs(design): revise <slug> against rulings <range>`. A requirements row: first spawn a
   FRESH **craft:requirements-writer**, committing
   `docs(requirements): revise <slug> against rulings <range>`, then the designer as for a
   design row, because the design was written against the requirements.
