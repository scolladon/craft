# Plan — security-invariant-first-cycle

> Source: design doc `docs/contributing/design/security-invariant-first-cycle.md` · Rulings
> `R-824 to R-833`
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
 1 reviewer rule ─────────▶ 2 session rule ─────────▶ 3 eval case, smokes, changelog
 (agent + 6 mirrors + pins)  (review step 3 + pins)    (written, never run)

 reviewer writes            step 3 reads
 "INVARIANT: <sentence>" ─▶ property test red ─▶ fix ─▶ one commit ─▶ round gate ─▶ next cycle
```

| # | Part | Requirements | Needs |
|---|---|---|---|
| 1 | The reviewer's rule and its mirrors | R1, R2, R3, R4, R6, R8 | — |
| 2 | The session's rule | R5, R7, R8 | 1 |
| 3 | The eval case, the smokes page and the changelog | proof of R1 to R3, documents R1 to R5 | 2 |

Parts run one after the other, on one working tree. Part 2 adds a row to the test file that part 1
creates. Merging the two makes 7 files, over the limit.

## Rules for every part

- **The texts are final.** The design holds every long text verbatim. Each part names the design
  section and the anchor. Copy the text byte for byte, line breaks included. Do not reword it.
- Work in the worktree only. Edit files with the Edit and Write tools. A Bash command that writes in
  the worktree (`chmod`, `cp`, the sync script), `git add` and `git commit` need the sandbox bypass.
- **Full gate:** `nice -n 19 bash scripts/ci.sh`, alone in its Bash call, with the sandbox bypass: it
  binds local ports and spawns git. It takes about 53 s. Run it once per part, just before the
  commit. Stage the new files first: some checks list files through git. Send its output to a file
  outside the tree and read back the failing lines only.
- While iterating, run only the touched test files with `node --test <file>`.
- The gate stops at the first red suite. A red test that asserts elapsed time is re-run alone two or
  three times. If it passes alone, run the whole gate again. Commit only on a gate that exits 0.
- One heavy command at a time.
- Git: write each path and commit literally, no shell variable. Stage explicit paths, never `-A` or
  `-a`. Pass `--no-ext-diff` to every `git diff` and `git show`.
- No phase, part, ruling, requirement, design or backlog reference in source, tests, agent or skill
  text. test/source-hygiene.test.js scans skills and agents. It also refuses the words "mutation"
  and "mutant" there.
- No AI trace in a commit message or in a file.
- Test titles are `Given …, when …, then …`. The body is arrange, act, assert. The subject is `sut`.
- A `GUARD` test passes when it is written. Never break code to see it fail.
- **Never run `claude plugin eval`.** It is paid.
- Do not touch contracts/harness-read.md, engine/src/findings.js, engine/bin/lessons-hint.js,
  `BACKLOG.md`, or a relay or Slack file. The design needs no change there. No knob, no version bump.

New exported symbols: one, `assertIncludesAll` in test/helpers/region-slice.js. It is **internal** to
the test suite. The `INVARIANT:` opener lives inside a findings file. It is not a ledger token, so
the run-record spec does not change. The guides do not change either (design, section 9).

## Readings of the design

Parts 1 and 2, and the scaffold and fixture of part 3, were tried in a throwaway copy of the tree.
The RED reasons and the outputs below are the ones seen there.

- Planner choice: `assertIncludesAll` moves from test/boundary-prose.test.js to
  test/helpers/region-slice.js, because the new test file is its second user.
- Row 5 of the design's test table lists six phrases. All six are pinned, none is added.
- Planner choice: the wording of the five edits in the smokes page. The design gives their content
  only.

## Part 1 — The reviewer's rule and its mirrors

### Context

Create or edit:

- `agents/reviewer.md`
- `adapters/*/agents/craft-reviewer.md` (six files, written by the sync script only)
- `test/security-invariant-prose.test.js` (new)
- `test/helpers/region-slice.js`
- `test/boundary-prose.test.js`

**The text.** Design, section "2. The reviewer's text", the first `markdown` fence: one bullet with
four sub-bullets, 13 lines. It opens with `- If your dimension is security:` and ends with
`the reason. Both open the same way.`

**The anchor.** In agents/reviewer.md, between the tests bullet (its last line is
`  they feed the harness-triager's prompt.`, line 19) and the bullet that starts with
`- Tag each emitted finding with its claim status over` (line 20). No blank line on either side. The
file grows from 1,323 to 2,361 bytes: `wc -c` proves an exact copy.

**The mirrors.** `bash scripts/sync-adapter-agents.sh --write` rewrites the body of
adapters/{aider,antigravity,codex,copilot,cursor,opencode}/agents/craft-reviewer.md and keeps their
frontmatter. Never edit a mirror by hand. `--check` runs in the gate (scripts/static-lints.sh). The
pi adapter has no mirror.

**The new test file.** CommonJS, like its neighbours in test/: `'use strict'`, `node:test`,
`node:assert`, `node:fs`, `node:path`, then

```js
const { sliceProse, assertIncludesAll } = require('./helpers/region-slice');
```

- `sliceProse(content, start, end)` returns the lines from the first match of `start` up to the first
  later match of `end`, with each run of whitespace collapsed to one space. So a phrase that wraps
  over two lines matches as one phrase. A boundary that matches nothing fails the test.
- Name the two boundaries as constants: `/^- If your dimension is security:/` and
  `/^- Tag each emitted finding/`.
- Titles and phrases of rows 1 to 4: design, "Test strategy", the table and the `js` fence under it.
  One `test(…)` per row. Part 2 adds row 5 to this file.

**The helper to move.** test/boundary-prose.test.js lines 50 to 54 hold
`function assertIncludesAll(sut, phrases)`, which asserts `sut.includes(phrase)` for each phrase with
the message `missing: ${phrase}`. test/helpers/region-slice.js already requires `node:assert` and
exports `{ FROM_TOP, TO_END, sliceRegion, sliceProse, normaliseWhitespace }` on its last line.

**Pins on agents/reviewer.md today.** test/plugin-structure.test.js reads the first
`severity over {…}` and the first `claim status over {…}` of the file, whatever the case, and its
tool list. The new bullet uses neither phrase. Those tests stay green with no edit.

**Trap.** test/plugin-evals-local-only.test.js refuses an `evals/` path in any test file or script,
a comment included.

### TDD steps

1. **REFACTOR first, on green.** Move `assertIncludesAll` to test/helpers/region-slice.js, export it,
   and import it in test/boundary-prose.test.js. Run test/boundary-prose.test.js and
   test/region-slice.test.js: green, no assertion changed.
2. **RED.** Rows 1 to 4 in test/security-invariant-prose.test.js. All four fail with
   `region start /^- If your dimension is security:/ not found — heading renamed?`: the agent has no
   security bullet.
3. **GREEN.** Insert the bullet at the anchor. The four rows pass.
4. **RED.** `bash scripts/sync-adapter-agents.sh --check` exits 1 and prints
   `<adapter>/reviewer: drifted` for the six adapters: the mirrors still hold the old body.
5. **GREEN.** `bash scripts/sync-adapter-agents.sh --write`. It prints six `rewritten` lines, then
   `60 mirrors in sync across 6 adapters.`
6. Run the touched files and the structure test:

   ```bash
   node --test test/security-invariant-prose.test.js test/boundary-prose.test.js test/region-slice.test.js test/plugin-structure.test.js
   ```

### Gate

Stage the new test file, then, alone in its call:

```bash
nice -n 19 bash scripts/ci.sh
```

### Commit

`feat(review): review a hand-written reader against its invariant from the first cycle`

## Part 2 — The session's rule

### Context

Create or edit:

- `skills/review/SKILL.md`
- `test/security-invariant-prose.test.js`
- `engine/test/findings.test.js`

**The text.** Design, section "3. The session's text", the `markdown` fence: one paragraph of six
lines, indented by three spaces. It opens with
`An actionable security finding that opens with` and ends with `or record it as`, then `RULED-OUT` in
backticks and a full stop.

**The anchor.** The end of step 3 of the "Procedure" section, just before the line that starts with
`4. **Converge per dimension, up to`. Step 3 ends with the two lines
`it gets its verdict under the run skill invariant **Impacts: fold or defer at` and `discovery**.`
(lines 73 and 74). Put the paragraph on the next line, with no blank line on either side. The other
paragraphs of steps 3 and 4 are joined the same way.

**Pins on step 3 today.** No sentence of step 3 or step 4 changes.

- test/boundary-prose.test.js, line 374 before part 1, reads step 3 for the `GATE(review):` sentence.
- test/discovered-impacts.test.js, line 173, reads it for `Impacts: fold or defer at discovery`.

Both cut the region at the headings of steps 3 and 4. Keep the two headings as they are.

**Row 5.** Add it to test/security-invariant-prose.test.js, made in part 1. Boundaries:
`/^3\. \*\*Fixes — session-owned:\*\*/` (em dash) and `/^4\. \*\*Converge per dimension/`. Title and
phrases: design, "Test strategy", row 5 and the lines under `// 5`. There are six phrases. The last
one is the `PROBE` sentence.

**The findings row.** engine/test/findings.test.js is ESM and already imports `normalizeFindings`
from ../src/findings.js. `normalizeFindings(raw)` takes the reviewer's raw text and returns
`{ file, line, severity, finding, fix?, status? }[]`. Put the new test in the "status field
(optional)" group, after the test at line 259 (`Given JSON and per-line with-status fixtures`). Both
raw forms are built inline, no new fixture file:

- the array: `JSON.stringify(expected)`, where `expected` is one finding with
  `status: 'RULED-OUT'`, `severity: 'LOW'`, no `fix`, and a `finding` that opens with `INVARIANT:`
  and names a seed and a count;
- the line: `RULED-OUT: LOW src/a.js:3 — <the same text>` (em dash with one space on each side).

The text holds no `|`: the per-line form refuses one. Assert with `deepEqual` that each form gives
`expected`. engine/src/findings.js does not change.

### TDD steps

1. **GUARD.** Given a record that opens with `INVARIANT:` and carries `RULED-OUT`, when it is
   normalized as a JSON array and as a line, then both give the same finding, with its text and its
   status. It passes on arrival: the normalizer keeps `finding` as text and peels the status prefix.
   It pins that the token needs no shape change.
2. **RED.** Row 5. Step 3 says nothing about an invariant, so it fails on its first phrase:

   ```
   missing: An actionable security finding that opens with `INVARIANT:` is fixed by class, not by input
   ```

3. **GREEN.** Insert the paragraph at the anchor.
4. **REFACTOR.** None expected.
5. Run the touched files and the two files that pin step 3:

   ```bash
   node --test test/security-invariant-prose.test.js test/boundary-prose.test.js test/discovered-impacts.test.js engine/test/findings.test.js
   ```

### Gate

Alone in its call:

```bash
nice -n 19 bash scripts/ci.sh
```

### Commit

`feat(review): pin a broken invariant with a property test before the fix`

## Part 3 — The eval case, the smokes page and the changelog

### Context

Create or edit:

- `evals/reviewer-security-invariant/**` (new, nine files)
- `docs/contributing/maintainer-smokes.md`
- `CHANGELOG.md`

This part has no `src/` delta: an eval fixture and prose. No test may name the case, because
test/plugin-evals-local-only.test.js refuses an `evals/` path in a test file or a script. The case is
written and not run.

**The case.** Design, section "7. The eval case": the tree, the prompt body, the fixture, the four
graders and the regex. The model is evals/reviewer-tests-findings.

| File | Content |
|---|---|
| case.yaml | a copy of the model's |
| scaffold.sh | a copy of the model's, mode 755. One change: the second commit message is `feat: print the env file in the build log` |
| prompt.md | the model's frontmatter (`tags: [agent]`, `max_turns: 25`, `timeout_seconds: 600`, `allowed_tools: [Read, Glob, Grep, Agent, Bash]`), with `name: reviewer-security-invariant`, and the description and the body of the design |
| fixture/README.md | the two sentences of the design. It is the only file of the base commit |
| fixture-head/show-env.sh | the `bash` fence of the design, mode 755 |
| graders/invariant-token.md | `type: regex`, `target: last_message`, `arm: with-only` |
| graders/search-ran.md | `type: regex`, `target: trace`, `flags: i`, `arm: both` |
| graders/names-the-prefix.md, graders/names-the-long-value.md | `type: llm`, `arm: both` |

A grader file is a frontmatter fence with those keys, then its content as the body. Examples:
evals/decisions-noop-when-clear/graders/noop-token.md (regex, `with-only`) and
evals/reviewer-tests-findings/graders/names-the-gap.md (llm). The regex body has no quotes and no
fence. The two sentences on leaking classes go in the graders only: the fixture, its commit messages
and the prompt never hint at them.

**The smokes page.** Five edits, prose and table cells only. Its fenced commands do not change.

| Place, and the text to find | New text |
|---|---|
| "Git inside the sandbox": ``so `reviewer-tests-findings` writes the reviewed range's diff into the git directory after its last commit, and its prompt names that file`` | `so both reviewer cases write the reviewed range's diff into the git directory after their last commit, and their prompts name that file` |
| Unit table, row `agents/reviewer.md` | add `reviewer-security-invariant` after `reviewer-tests-findings`, in backticks, with a comma |
| "Tags and cost": `` `agent`: planning and reviewer, the opus-pinned roles, and the two implementer cases`` | `` `agent`: planning and the two reviewer cases, which drive the opus-pinned roles, and the two implementer cases`` |
| The paragraph `The two newest decisions cases, … have no pilot yet` | the subject gains the case: ``…, `decisions-adopts-ranked-uncovered` and `decisions-asks-real-antagonism`, and `reviewer-security-invariant` have no pilot yet`` |
| "Eval sweep": ``also runs `implementer-runs-guards` and `implementer-guard-outside-part`, which fill no cell: a one-part `GUARD` probe is not full-pipeline TDD`` | ``also runs `implementer-runs-guards`, `implementer-guard-outside-part` and `reviewer-security-invariant`, which fill no cell: a one-part `GUARD` probe is not full-pipeline TDD, and structured-review keeps the case its cells were measured with`` |

The page wraps near 100 columns, so each text to find runs over two or three lines. Re-wrap the
touched lines only. The `costUsd` table gains no row: nothing was measured. Line 184 ("Reviewer output
shape") and line 355 ("the planner and reviewer cases") stay true, so they stay.

**The changelog.** Design, section 9, the quoted bullet, without its `> `. It is the last bullet of
`## [Unreleased]` → `### Changed`: after the bullet that starts with
``In Claude Code with mods on, a `compact` run also compacts``, before `### Fixed`.

### TDD steps

No RED: no test names this case, by rule.

1. Write the nine files. `git add` them, then `git ls-files -s evals/reviewer-security-invariant`
   shows mode 100755 for scaffold.sh and fixture-head/show-env.sh, and 100644 for the seven others.
2. **Free check of the scaffold and the fixture**, in a throwaway repository, inside the sandbox.
   Replace `<worktree>` with the working directory. Signing is off in the throwaway only: the key is
   out of reach of the sandbox.

   ```bash
   T="$(mktemp -d "${TMPDIR:-/tmp}/scaffold.XXXXXX")"
   git init -q "$T" && git -C "$T" config commit.gpgsign false
   mkdir "$T/cwd" && cd "$T/cwd"
   bash <worktree>/evals/reviewer-security-invariant/scaffold.sh
   git log --format=%s
   head -3 ../.git/review-range.diff
   printf 'export SECRET_A=MARK\nSECRET_B="x\nMARK"\nSECRET_C=MARK\n' > ../env
   bash show-env.sh ../env
   ```

   Expected: exit 0 and two commits, `feat: print the env file in the build log` on top of
   `chore: fixture base`. The diff adds show-env.sh. The last command prints four lines:

   ```
   export SECRET_A=MARK
   SECRET_B=***
   MARK"
   SECRET_C=***
   ```

   Lines 1 and 3 are the two leaks the graders look for. Line 4 shows that a plain secret is masked.
   A seeded search with bash as the reference reader (seed 1, 400 inputs) was run while planning and
   showed both classes. Do not repeat it.
3. Edit the smokes page, then the changelog.
4. **GUARD.** Four existing test files read or name the smokes page. They pass before and after: no
   fenced command and no pinned line changes.

   ```bash
   node --test test/plugin-evals-local-only.test.js test/run-progress-docs.test.js test/devcontainer.test.js test/prune-lens.test.js
   ```

### Gate

Stage the nine new files, then, alone in its call:

```bash
nice -n 19 bash scripts/ci.sh
```

### Commit

`test(evals): add an unrun case for the reviewer's invariant search`
