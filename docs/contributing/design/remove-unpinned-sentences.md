# Design — remove-unpinned-sentences

> Brief: the check that lists added rule sentences no test protects goes away, because it met the removal condition of R-928.
> Status: draft → self-reviewed ×2

## Context

The check runs in one place only: the `tests` reviewer of a craft run on this repository.

```
 .claude/workflow.md:14  phases.review.context
        |                                          test/unpinned-sentences-wiring.test.js
        v                                          pins these three links
 docs/contributing/review-tests-only.md
        |  "bash scripts/unpinned-sentences.sh <base>"
        v
 scripts/unpinned-sentences.sh -> engine/bin/unpinned-sentences.js
                                       -> engine/src/unpinned-sentences-main.js
                                              -> engine/src/unpinned-sentences.js
```

R-928 says that zero findings on the next two pull requests that touch skill text removes the script.

| PR | Touches skill text | Survivors turned into findings |
|---|---|---|
| #145 | yes | 0 |
| #147 | yes | 0 |
| #149 | yes | 0 |
| #150 | no | not counted |

Rulings and doctrine that bind this change:

- R-834: a removed feature goes whole, with its launcher and its manifest key.
- R-837: a removal supersedes the register lines whose statement about the tree becomes false, and
  leaves live the lines that stay true.
- R-839: a lesson whose every evidence path the change deletes is retired. A lesson that keeps a path is
  re-anchored on it. Other code that looks alike is not an anchor.

The facts below were measured on `809c2ac9`. Each "after" was measured in a throwaway clone with the
deletion applied.

## Requirements

1. The nine files of Design section 1 no longer exist.
2. This command prints nothing:
   `git grep -n 'unpinned-sentences' -- . ':!docs/contributing/design' ':!docs/contributing/plan' ':!docs/contributing/lessons' ':!docs/contributing/RULINGS.md' ':!.claude/craft-metrics.md'`
3. So does this one, which finds what the first cannot see, a file name and a page name:
   `git ls-files | grep -E 'unpinned-sentences|review-tests-only' | grep -vE '^docs/contributing/(design|plan)/'`,
   and `git grep -n 'review-tests-only'` with the same exclusions as requirement 2.
4. The contract block of the `review` phase holds no text about the check.
5. `.claude/workflow.md` passes `manifest-lint`.
6. One ruling records the removal and cites R-928.
7. `CHANGELOG.md` and `evals/` do not change.
8. `bash scripts/ci.sh` is green.

## Design

### 1. Files deleted

| File | Lines |
|---|---|
| `scripts/unpinned-sentences.sh` | 5 |
| `engine/bin/unpinned-sentences.js` | 7 |
| `engine/src/unpinned-sentences.js` | 261 |
| `engine/src/unpinned-sentences-main.js` | 291 |
| `engine/test/unpinned-sentences.test.js` | 441 |
| `engine/test/unpinned-sentences-main.test.js` | 840 |
| `engine/test/unpinned-sentences.bin.test.js` | 185 |
| `test/unpinned-sentences-wiring.test.js` | 43 |
| `docs/contributing/review-tests-only.md` | 22 |

The brief does not list the wiring test, and its grep cannot find it: only the file name holds the
string. The test reads the review context from the manifest, so with the page gone it fails (2 of 3 rows
red). All three rows test links that no longer exist, so the file goes.

The page goes too. Without the call and the rules that read its output, it holds only the two sentences
that tell the other dimensions what to skip. No rule remains.

### 2. Files edited

| File | Edit |
|---|---|
| `.claude/workflow.md` | remove the two lines `review:` and `context: docs/contributing/review-tests-only.md` under `phases:` (lines 13 and 14), and the body section `## Review context` |
| `docs/contributing/README.md` | remove the table row of `review-tests-only.md` (line 18) |
| `README.md` | the counts of lines 231 and 232, see section 3 |
| `docs/contributing/RULINGS.md` | the two rulings and the nine markers of section 5, written by the decisions phase |
| `docs/contributing/DOCTRINE.md` | the entry D-23, written by the decisions phase from the answer on row 2 |
| `docs/contributing/lessons/039-*`, `040-*` | see section 6, written by the lessons phase |

`phases:` keeps `validation` and `architecture`. The edited manifest passes `manifest-lint` with exit 0.

Sections 1 and 2 belong in one commit, except the register and the lessons. A smaller step is red when it
leaves a module without its test importer, or a page without its manifest key. One smaller step is green
on the part gate: the page, its manifest key, its index row and the wiring test go, and the script stays.
It leaves a script that nothing calls, so the deletion stays one commit.

### 3. Lists that count or enumerate files

| List | Changes | Why |
|---|---|---|
| `README.md:231`, design docs | 124 -> 125 | this document |
| `README.md:231`, plans | 122 -> 123 | the plan of this change |
| `README.md:232`, rulings | 956 -> 958 | two new lines, R-957 and R-958 |
| `README.md:232`, lessons | no, 41 | a retired lesson keeps its file |
| `engine/stryker.conf.json` | no | `engine/src/**/*.js` and `engine/test/**` are globs |
| `engine/test/mutation-config.test.js` | no | it compares the globs with the files on disk |
| `engine/test/bin-entry-symlink.bin.test.js` | no | it reads `engine/bin` from disk; the check has no entry in its overrides |
| `engine/test/source-hygiene.test.js`, `test/source-hygiene.test.js` | no | neither names a deleted file |
| `test/every-test-file-registers.test.js` | no | it reads the folders from disk |
| `scripts/ci.sh`, `scripts/static-lints.sh` | no | suites come from `find`, `shellcheck` from a glob |
| `.github/workflows/ci.yml`, `engine/package.json` | no | no deleted file is named |

Each count changes in the commit that adds the counted file or line. One exception: the commit of this
document holds the document alone, so `readme-drift` reports 124 against 125 until the next commit that
edits `README.md`. That commit sets 125. `node engine/bin/readme-drift.js` checks the four.

### 4. Code that stays

No helper becomes dead code.

| Symbol the deleted files import | Other users |
|---|---|
| `fenceRoles` (`engine/src/unfenced-lines.js`) | `engine/src/user-doctrine.js`, and the module itself |
| `safeLabel` (`engine/src/cli-io.js`) | `engine/src/contract-assemble-main.js`, `engine/src/rulings-lint-main.js` and others |
| `EXIT_OK`, `EXIT_ERR`, `isEntryPoint` (`engine/src/cli-io.js`) | other engine modules and bins |
| `seeded`, `oneOf` (`engine/test-helpers/seeded-random.js`) | 8 other test files |

`unfenced-lines` and `cli-io` have their own test files, so they do not lose their proof.

The pull request that added the check also made the text of a `context:` file reach the agents
(`engine/src/contract-assemble-main.js`, `engine/src/manifest-file-ref.js`, `adapters/pi/src/engine.js`).
That is a shipped feature with its own tests and its own changelog line. It stays. This repository just
stops using it for `review`.

### 5. Shipped surface, changelog and ruling

A search for `unpinned` and `review-tests-only` in `skills/`, `agents/`, `contracts/`, `hooks/`,
`pipeline/`, `templates/`, `docs/guides/`, `evals/`, `examples/` and `CHANGELOG.md` finds nothing. In
`adapters/` it finds the plain word "unpinned" about other things. The token `PROBE` in `agents/`,
`contracts/harness-read.md` and `skills/review/SKILL.md` is the general finding status. It stays.

So no consumer was ever told of the check, and no changelog line is owed.
`docs/contributing/releasing.md` keeps internal refactors out of the changelog, and a `Removed` group
would wrongly ask for a major version.

The register lines, as the decisions phase wrote them. Each row of the candidates table has its own
line. The owner answered row 2, so the line of row 2 is the `Ruled:` one, and the markers point to it:

```
- R-957 [scripts/unpinned-sentences.sh, engine/bin/unpinned-sentences.js, engine/src/unpinned-sentences.js, engine/src/unpinned-sentences-main.js, test/unpinned-sentences-wiring.test.js, docs/contributing/review-tests-only.md, .claude/workflow.md] The check for added rule sentences that no test protects is removed whole, with its wrapper, its bin, its two engine modules, its tests, its review context page and the manifest key of that page, because it gave no finding on the pull requests that R-928 counts. Refused: Keep an empty context page and its manifest key. Trade-off: removal-extent -> whole-feature. Adopted: R-928, PRECEDENT(R-834), BRIEF(if the page is then empty the page goes).
- R-958 [docs/contributing/RULINGS.md] The register lines that describe how the removed check was built and run are superseded and keep their text, and the lines that stay true without it stay live. Refused: Leave the nine lines as written. Trade-off: removed-subject-ruling -> supersede-when-false. Ruled: with the recommendation.
```

Each older line of the check, judged by R-837:

| Lines | Still true after the removal | Then |
|---|---|---|
| R-918 to R-924, R-926, R-927 | no: each describes a script or a reviewer step that is gone | append ` Superseded by R-958: the whole choice, as the check is removed.` |
| R-925 | yes: it says where a review rule for one dimension goes, for any rule | left as written |
| R-928 | yes: it is the condition, and this change carries it out | left as written |

A marker adds to the end of a line. The text of the line stays.

The line that the markers name must be a `Ruled:` one. Measured with `rulings-lint` and `doctrine-lint`
on a copy:

| Older lines | The line the markers name ends with | Both lints |
|---|---|---|
| nine marked | `Ruled: with the recommendation.` | green |
| nine marked | `Adopted: R-928, PRECEDENT(R-834).` | red, 9 findings: `an adopted line cannot overturn R-918 …` |
| none marked | no marker; the removal line is `Adopted:` | green, and the nine picks stay in the precedent index |

No doctrine entry cites R-918 to R-928, so the markers need no edit of `docs/contributing/DOCTRINE.md`.
R-958 has the key and the pick of R-837. The rule drawn from the owner's answer passed its blind test,
so the decisions phase wrote it as the entry D-23, with both lines as evidence.

### 6. Lessons

`lesson-lint` prints evidence that points at a missing path as `stale-evidence` and exits 0, so the gate
stays green between the deletion and the lessons phase. After the deletion it prints three lines, all for
039 and 040.

| Lesson | Evidence | Lessons phase |
|---|---|---|
| 039 | `engine/src/unpinned-sentences-main.js:33-50` deleted; `engine/test/unpinned-sentences-main.test.js:375-396` deleted | `status: retired` (R-839: every path is deleted). The shorter variable list in `test/helpers/craft-run.js` is code that looks alike, so it is not an anchor |
| 040 | `engine/src/unpinned-sentences.js:134-140` deleted; `docs/contributing/design/unpinned-sentences.md:60-63` stays and records the refused commits | re-anchor on the design doc: drop the deleted path, and reword the Evidence section, because the script it tells the reader to run exists only up to `809c2ac9` |
| 001 | `.claude/workflow.md`, no line number | none: the section on the combined `--mutate` flag stays |
| 018 | `README.md:232` | none: the count changes in place, the line does not move |
| 036 | `docs/contributing/RULINGS.md:879` | none: new text comes after that line |

No other lesson cites a file this change deletes or edits.

### 7. Edge behaviour

- **The review of this very run.** The `review` contract block must be built from the manifest of this
  branch. Built from the default branch, it would still tell the `tests` reviewer to run a script that
  the branch has deleted.
- **A branch cut before the merge.** It keeps its own manifest, page and script, which still agree with
  each other. After a rebase all of them go together.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | What goes with the script on the reviewer's side | (a) the page, the `phases.review` key, the manifest section, the index row and the wiring test; (b) keep an empty page and its key for a later rule | **(a)** | The page holds no rule once the call goes, and an empty context file costs every reviewer text to read. Level: story. Trade-off: removal-extent -> whole-feature. Basis: R-928, PRECEDENT(R-834), BRIEF(if the page is then empty the page goes). |
| 2 | What happens to the nine register lines that describe the deleted check (R-918 to R-924, R-926, R-927) | (a) mark them superseded by the removal's line, which is then `Ruled:`; (b) leave them as written, and the removal's line is `Adopted:` | **(a)** | R-837 asks for (a). It keeps the register true, and the nine picks leave the precedent index. The brief says the rulings of the check stay as history: (a) keeps their text and only appends a marker, (b) is the strict reading. Level: mechanics. ASK(a\|b): case (a), the recommended pick overturns nine keyed rulings, which the register's lint accepts only on the owner's word, and the other pick goes against R-837. |

Not rows, because a source already settles them: the removal itself (R-928), no replacement and no
deprecation step (the brief), no changelog line (section 5), the two lessons (R-839).

## Test strategy

No new test is owed. The change adds no behaviour, and no list or count needs a new pin.

| Proof | Expected |
|---|---|
| `bash scripts/ci.sh`, run by the session | green: no importer, list or lint still needs a deleted file |
| the commands of requirements 2 and 3 | no output |
| `node engine/bin/manifest-lint.js .claude/workflow.md` | `valid`, exit 0 |
| `node engine/bin/contract-assemble.js --descriptor-id review --manifest .claude/workflow.md` piped to `grep -cE 'UNPINNED\|unpinned-sentences\|tests dimension'` | 0 after, 4 before |
| `node engine/bin/readme-drift.js` | exit 0 |
| `node engine/bin/rulings-lint.js docs/contributing/RULINGS.md` | OK |
| `node engine/bin/lesson-lint.js docs/contributing/lessons`, after the lessons phase | OK, no `stale-evidence` line |

Targeted tests for the deletion part: `engine/test/mutation-config.test.js`,
`engine/test/bin-entry-symlink.bin.test.js`, `engine/test/source-hygiene.test.js`,
`test/every-test-file-registers.test.js`, `test/skill-text.test.js`, `test/mutation-scope.test.js`,
`test/readme-drift.test.js`. They pass on the throwaway clone.

Mutation: the diff only removes mutable source, so an auto-skip is the expected outcome. Do not force a
run.

## Out of scope

- The design doc, the plan, the metrics rows and the text of the rulings of the check: dated history.
- The support for `context:` files: a shipped feature, used by other repositories.
- A replacement check: the brief refuses it.
- Any eval change: evals are paid and run by hand.
- The version bump: asked at the end of the run, as its own decision.
