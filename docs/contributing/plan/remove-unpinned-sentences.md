# Plan — remove-unpinned-sentences

> Source: design doc `docs/contributing/design/remove-unpinned-sentences.md` · Rulings `R-957, R-958`
> The plan is the implementation script AND the knowledge handoff.

## What this plan covers

| Design requirement | Where |
|---|---|
| 1 to 5 | Part 1 |
| 6, the ruling | already on the branch: `c9c61c5e` (R-957), `2eccf275` (R-958) |
| 7, `CHANGELOG.md` and `evals/` unchanged | Part 1, as a check before the commit |
| 8, the full gate | the session, after the last part |

Design section 6 (lessons 039 and 040) belongs to the lessons phase. It is not a part.

## Why one part

- R-957 removes the check whole, and the design puts its sections 1 and 2 in one commit.
- A smaller step is possible. In a throwaway clone, the deletion of the review page, its manifest key, its
  index row and the wiring test passed the targeted tests and the static lints with the script still
  there. That step would leave a script nothing calls, and a second agent would be paid to delete files.
  It is not worth a part.
- The part edits two files and deletes nine. The ceiling of six counts files an agent creates or edits.
  The nine deleted files are not opened, so they are written in plain text and `plan-lint` does not count
  them. Expected size: about 15 tool calls.

## Part 1 — remove the check, its review page and its manifest key

### Context

**What goes.** A maintainer tool listed the rule sentences a branch adds that no test protects. Only the
`tests` reviewer of a craft run on this repository ran it, through a review context file that the manifest
names. The whole tool goes. Nothing replaces it. Do not open the deleted files: nothing in them is reused.

**Files to edit**, two:

- `.claude/workflow.md`
- `docs/contributing/README.md`

**Files to delete**, nine, whole:

- scripts/unpinned-sentences.sh
- engine/bin/unpinned-sentences.js
- engine/src/unpinned-sentences.js
- engine/src/unpinned-sentences-main.js
- engine/test/unpinned-sentences.test.js
- engine/test/unpinned-sentences-main.test.js
- engine/test/unpinned-sentences.bin.test.js
- test/unpinned-sentences-wiring.test.js
- docs/contributing/review-tests-only.md

**Edit A, the manifest, lines 13 and 14.** Remove these two lines under the `phases:` key. The key keeps
its two other children, `validation:` and `architecture:`, so `validation:` follows `phases:` directly:

      review:
        context: docs/contributing/review-tests-only.md

(In the file, the first line has 2 leading spaces and the second has 4.)

**Edit B, the manifest, lines 53 to 57.** Remove this section and one of the two blank lines around it, so
that one blank line stays between the end of the Gates section and the heading "Per-hunk mutation scope":

    ## Review context

    The `review` context file is for the `tests` reviewer alone. The contract block carries its text to every
    reviewer: its first and last paragraphs tell the other dimensions what to skip.

**Edit C, the index of the contributing docs, line 18.** Remove this table row. The row of
maintainer-smokes.md is then followed by the row of releasing.md:

    | [`review-tests-only.md`](review-tests-only.md) | what the `tests` reviewer of a craft run on this repository reads: the check for added rule sentences that no test protects |

**What stays. Do not touch it.**

- The register, the doctrine, the lessons, the design docs, the plans and the metrics ledger still name the
  check. They are dated history, or another phase edits them.
- The root README counts. The docs commits already set them.
- The changelog, the evals and the plugin version.
- The support for context files in the engine, and its tests. It is a shipped feature. This repository just
  stops using it for the review phase.
- The modules the deleted code imported: engine/src/unfenced-lines.js, engine/src/cli-io.js and
  engine/test-helpers/seeded-random.js. Each has other users.

**No other list needs an edit.** The Stryker config, the CI script, the static lints and the tests that
enumerate files all read globs or the disk.

**Traps.**

- A shell redirection that writes inside the worktree fails in the Bash sandbox, and so does `sed -i`. Use
  the Edit tool for edits A, B and C.
- `git rm`, `git add` and the signed `git commit` fail inside the sandbox. Run those with the sandbox off.
  Never turn signing off. Stage explicit paths. Never use `git commit -am`.
- Pass `--no-ext-diff` to every `git diff`. An external diff tool is configured.
- The tests and the lints print over 500 lines. Pipe them to `tail`, and keep the exit code:
  `(set -o pipefail; { <gate command>; } 2>&1 | tail -20); echo "exit $?"`.
- The static lints print three `stale-evidence` lines, for lessons 039 and 040. They are expected, they do
  not fail the lint, and the lessons phase handles them. Do not edit the lessons.

### TDD steps

The change adds no behaviour, so no new test is owed. Each RED entry is a command from the design.

**RED.** Run these four before any edit, and check that each gives its "now" result.

1. The check is still named in the tree (design requirement 2).

   ```bash
   git grep -n 'unpinned-sentences' -- . ':!docs/contributing/design' ':!docs/contributing/plan' ':!docs/contributing/lessons' ':!docs/contributing/RULINGS.md' ':!.claude/craft-metrics.md' | cut -c1-160
   ```

   Now: it prints lines from the review page, the wrapper, the bin, the two modules and their three tests.
   Wanted: no output.

2. The files are still tracked (design requirements 1 and 3).

   ```bash
   git ls-files | grep -E 'unpinned-sentences|review-tests-only' | grep -vE '^docs/contributing/(design|plan)/'
   ```

   Now: it prints the nine paths of the Context block. Wanted: no output.

3. The review page is still linked (design requirement 3).

   ```bash
   git grep -n 'review-tests-only' -- . ':!docs/contributing/design' ':!docs/contributing/plan' ':!docs/contributing/lessons' ':!docs/contributing/RULINGS.md' ':!.claude/craft-metrics.md' | cut -c1-160
   ```

   Now: it prints 2 lines, the manifest key and the index row. Wanted: no output.

4. The review contract block still carries the text of the check (design requirement 4).

   ```bash
   node engine/bin/contract-assemble.js --descriptor-id review --manifest .claude/workflow.md | grep -cE 'UNPINNED|unpinned-sentences|tests dimension'
   ```

   Now: it prints 4. Wanted: 0. `grep -c` exits 1 when it prints 0. That exit code is the wanted one.

**GUARD.** These pass before the change and must pass after it.

- `node engine/bin/manifest-lint.js .claude/workflow.md` prints `valid` and exits 0 (design requirement 5).
  It passes now because the key `phases.review.context` is a legal one that names an existing file.
- The seven test files of the Gate section pass now: none of them names a deleted file, and those that
  enumerate files read the disk. The three engine suites report 51 passes before and 50 after, because one
  of them has one row per bin and one bin is gone.

**GREEN.** One step, one commit:

1. With the Edit tool, do edits A, B and C.
2. With the sandbox off, delete the nine files:

   ```bash
   git rm -q scripts/unpinned-sentences.sh engine/bin/unpinned-sentences.js engine/src/unpinned-sentences.js engine/src/unpinned-sentences-main.js engine/test/unpinned-sentences.test.js engine/test/unpinned-sentences-main.test.js engine/test/unpinned-sentences.bin.test.js test/unpinned-sentences-wiring.test.js docs/contributing/review-tests-only.md
   ```

3. Run the four RED commands again. Each gives its "wanted" result.
4. Run the manifest-lint guard, then the Gate.

**REFACTOR.** None. Check the perimeter only:

- `git --no-pager diff --no-ext-diff -- .claude/workflow.md docs/contributing/README.md` shows 8 removed
  lines and no added line.
- `git status --short` shows nine deletions, those two edits, and nothing else. `CHANGELOG.md` and `evals/`
  are not listed (design requirement 7).

### Gate

```bash
node --test test/every-test-file-registers.test.js test/skill-text.test.js test/mutation-scope.test.js test/readme-drift.test.js && (cd engine && node --test test/mutation-config.test.js test/bin-entry-symlink.bin.test.js test/source-hygiene.test.js) && bash scripts/static-lints.sh
```

### Commit

With the sandbox off. `git rm` has already staged the nine deletions.

```bash
git add .claude/workflow.md docs/contributing/README.md
git commit -m "chore(review): remove the check for added rule sentences that no test protects"
```

One line, no body, no trailer. Then `git show --no-ext-diff --stat HEAD` lists eleven files.
