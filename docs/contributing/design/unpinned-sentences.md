# Design — unpinned-sentences

> Brief: a script lists the rule sentences a branch adds that no test protects, and the tests reviewer runs it on cycle 1.
> Status: draft → self-reviewed ×2

## Context

A sentence of a skill, an agent, a contract or a hook message steers an agent. Some are pinned by a
prose test, some are not, and nothing tells the reviewer which.

```
 branch adds            each one deleted in a clone         reviewer reads
 "Run no wider gate."   -> a test goes red      -> pinned   nothing
 "So does a HIGH ..."   -> every test stays green           agents/fixer.md:33 | So does a HIGH ...
```

A measurement on the first review heads of #134, #135 and #136 decided to build it: 193 added
sentences, 84 survive. It is settled and not repeated here.

| Surface | Today | Where |
|---|---|---|
| Repo-only checks | shell wrapper, thin bin, logic in the engine under test and mutation | `scripts/readme-drift.sh`, `engine/bin/readme-drift.js`, `engine/src/readme-drift-main.js` |
| Fence reading | one reader, line numbers kept | `engine/src/unfenced-lines.js`: `fenceRoles(content)` |
| Printed text made safe | control characters escaped | `engine/src/cli-io.js`: `safeLabel(value)`, `isEntryPoint(meta)` |
| Phase context | `phases.review.context` is a file path; `manifest-lint` checks that the file exists | `engine/src/manifest.js`, `engine/src/manifest-file-ref.js` |
| Tests reviewer | "do NOT run the executing-harness techniques"; read-only | `agents/reviewer.md`, `contracts/harness-read.md` |

**Rulings kept.** R-824 homes a one-dimension rule of the plugin in the reviewer agent; this rule is
local to this repository and the brief allows no agent text change (row 8). R-560 spawns every bin
through a symlink on bad input: the new bin must exit non-zero there. D-10 keeps survivors at exit 0.

### Pinned facts

Each was run on this host in a throwaway clone.

| Fact | Result |
|---|---|
| `git clone` of the worktree | 0.4 s |
| quick test files, 4 processes, clean copy | 58 files, 1.3 s |
| the 8 slow files, 4 processes, clean copy | 9.4 s, set by `test/hooks.test.js` alone |
| clean copy with `engine/node_modules` linked from the source tree | green |
| `node --test x.test.js` started from inside a `node --test` run | exit 0, nothing runs |
| `node x.test.js` with a failing test, a syntax error, a missing file | exit 1 each, with or without `NODE_TEST_CONTEXT` |
| a rule deleted from `agents/fixer.md` | six `adapters/*/test` files go red: they compare the mirrors, whatever the sentence |
| `nice -n 19 <command>` in the Bash sandbox | prints `setpriority: Operation not permitted`, runs the command, passes its exit code |
| `fs.rmSync` on a folder holding a link | removes the link, keeps its target |
| SIGTERM, SIGINT, SIGHUP sent to `exec nice node`, with a child running | the `finally` block runs, the folder is gone |

**The rules below, replayed on the three heads** (a throwaway prototype, four processes):

| Head | Added | Survive | Wall time after the clean copy | Reds that a second run turned green |
|---|---|---|---|---|
| `2ddcf5a` (#134) | 31, 3 of them hook text; the rules as written give 32, with one command line of a hook | 18 | 91 s | 0 |
| `bbe87e9e` (#135) | 91 | 30 | 110 s | 0 |
| `ba61267` (#136) | 71, 5 of them hook text | 36 | 177 s | 0 |

The 84 survivors are the ones of the measurement, one for one. A quick sentence takes 2.4 s at most.
A hook sentence that reaches the slow files takes 11 to 36 s.

The shipped script refuses `2ddcf5a` and `bbe87e9e` as they stand: a printed format of
`hooks/reorient-after-compact.sh` there closes and reopens its quotes around an apostrophe, a form that
section 3 no longer reads. No hook holds that form since `ba61267`. With that one apostrophe replaced,
the shipped script gives the same 30 of 91 on `bbe87e9e`.

## Requirements

- **R1.** `scripts/unpinned-sentences.sh <base>` prints one `file:line | sentence` line per added
  sentence whose deletion leaves the selected tests green, and exits 0.
- **R2.** With no added sentence it says so, runs no test, and exits 0.
- **R3.** A run that judged nothing, or not everything, exits non-zero, names the cause on stderr, and
  prints no `UNPINNED:` line.
- **R4.** The user's tree, index, refs and stash are never written.
- **R5.** At most four test processes run at once, under `nice -n 19` where the host allows it.
- **R6.** No clone is left behind after a normal end, a failure, a closed output, SIGINT, SIGTERM or
  SIGHUP.
- **R7.** Only the `tests` reviewer runs it, on cycle 1. No skill, agent or contract text changes.
- **R8.** A fixture with the two known sentences gives the known answers: `Run no wider gate.` is red,
  `So does a HIGH or CRITICAL security class you found.` survives.

## Design

### 1. The flow

```
 clone HEAD into a temp folder -> merge-base of <base> and HEAD -> added sentences
      none added      -> "UNPINNED: no added sentence", exit 0
 select the tests     -> none -> exit 1
 run them unchanged   -> red  -> exit 1
 for each sentence: write the file without it -> run the tests
      first confirmed red -> pinned, next sentence
      all green           -> print it
      restore the file
 "UNPINNED: 30 of 91 ...", exit 0
 the clone is removed on every path
```

### 2. Files

| File | Holds |
|---|---|
| `scripts/unpinned-sentences.sh` | `exec nice -n 19 node "$ROOT/engine/bin/unpinned-sentences.js" "$@"` |
| `engine/bin/unpinned-sentences.js` | the usual thin bin; it awaits `main` |
| `engine/src/unpinned-sentences.js` | pure: extraction, base filter, deletion, test selection |
| `engine/src/unpinned-sentences-main.js` | clone, test processes, output, clean-up |
| `docs/contributing/review-tests-only.md` | the text the reviewer reads |

The pure module:

```js
ruleSentences(file, text)            // -> [{ file, line, start, end, text }], offsets in the raw text
addedSentences(baseFiles, headFiles) // files: [{ file, text }] -> sentences the base does not hold
withoutSentence(source, sentence)    // -> the source with that sentence deleted
selectTests(testFiles, sentences)    // testFiles: [{ file, text }] -> paths, quick ones first
```

`text` of a sentence has every run of whitespace collapsed to one space. Offsets point into the raw file.

### 3. What a sentence is

**Files.** `skills/**/*.md`, `agents/*.md`, `contracts/*.md`, `hooks/*.sh`.

**Blocks of a markdown file.** One pass over the lines:

| Line | Effect |
|---|---|
| in the frontmatter, in a fence (`fenceRoles`), blank, heading, table row with no text (the separator is one) | ends the block, gives nothing |
| table row followed by a separator, a row whose every cell holds dashes (the header) | ends the block, gives nothing |
| any other table row | ends the block, gives one sentence: the whole row |
| starts with `- `, `* `, `1. ` or `7a. ` | opens a block after the marker |
| anything else | continues the open block, or opens one |

**Blocks of a hook.** The format string of a `printf '…'` or `printf "…"` that starts at column 0, one
block per line, without its list marker. The indented ones are failure messages for a person.

A deletion must leave a script that still parses. If not, the tests go red for the wrong reason and the
sentence reads as pinned. So the format is read only when it is one quoted string, whole, that holds no
unescaped `$` or backtick between double quotes. Any other quoted format at column 0 stops the run:

```
printf 'One rule here.\n' "$1"             -> read
printf 'Read this run'"'"'s line.\n'       -> exit 1, names the file and the line
printf "Read $(date) now.\n"               -> exit 1, same line
```

**Cuts inside a block**, on a copy where each code span becomes one word starting with `X`:

| Cut | Pattern | Applies |
|---|---|---|
| after a sentence | `[.!?][*_)"']*(?=\s\|$)(?!\s+[a-z])` | always |
| after `;` or `:` | `(?<![A-Z]{3})[;:][*]*(?=\s)`, outside parentheses | to a sentence over 100 characters |

- A part under 3 words joins its neighbour. A sentence under 3 words is dropped.
- The capital `X` lets a sentence open with a code span. With a small `x`, 14 of the 193 merge into the
  sentence before them.
- `(?<![A-Z]{3})` keeps `RESOLVE:` whole.

**Known limits.** Frontmatter `description:` text and indented `printf` text are not read. A clause cut by
a comma or a dash is not tested alone. An abbreviation before a code span (`e.g.` then code) cuts early:
both pieces are still tested. A command line inside hook text counts as a sentence.
A line of a heredoc or of a multi-line quoted string that opens with a quoted `printf` is read as a
`printf`.

### 4. Already in the base

The base is the merge-base of `<base>` and HEAD. `<base>` is resolved to a commit in the user's repository
(`git rev-parse --verify --end-of-options`), because a clone names its branches differently. A sentence is
added when its text does not appear in the rule text of the base: the same four file sets, list markers
stripped, whitespace collapsed, joined. So a sentence moved from one skill to another is not added.

No diff is read. A sentence whose text is not in the base was added or changed by definition, and the
replay gives the measured counts. Reading the 45 rule files of both commits takes 0.6 s with one
`git show` per file, so no archive is needed either.

### 5. Deletion

- The span goes, and the spaces after it on its line.
- In a hook, each conversion of the span (`%` then a letter, not `%%`) leaves a `%.0s`: it prints
  nothing and takes the same argument.
- When only an indent or a list marker is left before the line break, the line goes too.

```
"- Held findings come last. Fix them."      delete the 2nd ->  "- Held findings come last. "
"When the message opens with %scraft: ..."  delete it      ->  "%.0s"
```

One file is written before the tests and restored from memory after them, in a `finally`.

### 6. Tests

**Selection.** Every `*.test.js` under `test/` and `engine/test/` whose text matches
`skills|agents|contracts|hooks`, minus the tool's own tests (`unpinned-sentences*`): they read fixtures,
and running them here would start the tool inside itself. The eight slow files are a named list: `hooks`,
`reorient-print-call`, `skill-text`, `git-no-ext-diff.differential`, `static-lints-ci`, `worktree`,
`sync-adapter-agents`, `source-hygiene`, all in `test/`. They run only for a hook sentence, after the
quick ones. A new slow test that is not in the list costs time, never a wrong answer.

`adapters/*/test` stays out on purpose: six of its files go red on any change of an agent body, so every
agent sentence would read as pinned.

**Process.** One `node <file>` per test file, four at once, in the clone's root. Its exit code is the
verdict, so no test output is parsed, and the first confirmed red ends the sentence. `node --test` is not
used: under another `node --test` it exits 0 without running anything. A file that runs for 120 s is
killed and counts as red. Every child, git included, starts without `NODE_TEST_CONTEXT` and
without the variables that aim git at another repository, object store or index: `GIT_DIR`,
`GIT_COMMON_DIR`, `GIT_INDEX_FILE` and the others of one named list. With an ambient `GIT_COMMON_DIR`, the
clone would write into the user's repository. `GIT_CONFIG_GLOBAL` and the other configuration variables stay.

**Red or flake.** A red file runs a second time. Red twice is red. Red then green counts as green, with
one stderr line: `unpinned-sentences: <test file> went red, then green on a second run`.

**Clean copy.** The selected files run once before any deletion, under the same rule. The copy is red when
a file is red twice. A missing `engine/node_modules` shows up here.

**Dependencies.** The clone gets a link to the source tree's `engine/node_modules` when that folder
exists. `scripts/worktree-setup.sh` refuses such a link because it ties a branch to another checkout.
Here both sides are the same branch, and the clone lives for minutes.

### 7. Clone and clean-up

`mkdtemp` under `os.tmpdir()`, then `git clone --quiet <root> <temp>`. The base text, the head text
and the tests are all read from that clone, so a commit that lands meanwhile changes nothing. Uncommitted
work is not judged: the last line names the head commit.

`main` runs in `try`/`finally`, and the `finally` removes the temp folder. SIGINT, SIGTERM and SIGHUP
abort one `AbortController`, and so does a write that fails on stdout or stderr, `| head -1` for
example, or a test file that the host refuses to start. Every wait ends on the abort, a write that nobody
reads included. Each test file and each git command leads its own process group. The abort kills the
group, and so does the end of its leader: what a test or a git hook leaves behind dies with it. Then the
pool rejects and the `finally` runs. The bin exits without waiting for an unread write. SIGKILL leaves one
folder in the temp directory and nothing in the repository.

### 8. Output and exit codes

| Outcome | stdout | stderr | Exit |
|---|---|---|---|
| survivors | one `agents/fixer.md:33 \| So does a HIGH …` per survivor, as found, then `UNPINNED: 30 of 91 added sentences survive (base 8d053a0, head bbe87e9)` | — | 0 |
| none survive | `UNPINNED: 0 of 12 added sentences survive (base …, head …)` | — | 0 |
| nothing added | `UNPINNED: no added sentence (base …, head …)` | — | 0 |
| clean copy red | — | `unpinned-sentences: the clean copy is red, nothing judged: <files>` | 1 |
| a sentence that no test file could judge | — | `unpinned-sentences: no test file reads skills, agents, contracts or hooks` | 1 |
| unknown base, no common commit, not a repository | — | `unpinned-sentences: <git's message>`, or `git merge-base failed: 1` where git prints none | 1 |
| a hook format that is not one plain quoted string | — | `unpinned-sentences: hooks/h.sh:2 holds a printf format that is not one plain quoted string` | 1 |
| signal | the survivors found so far | `unpinned-sentences: stopped by SIGTERM`, unless stderr is full | 1 |
| closed stdout or stderr | the survivors read before that | `unpinned-sentences: stopped by write EPIPE`, unless stderr is the closed one | 1 |
| the host refuses to start a git command or a test file | the survivors found so far | `unpinned-sentences: spawn git EMFILE` | 1 |
| no argument, or more than one | — | `usage: unpinned-sentences.sh <base-ref>` | 2 |

`UNPINNED:` is the last line of every complete run and of no other. Survivor text goes through
`safeLabel`. In a sandbox, `nice` adds its own stderr line; it changes nothing else.

### 9. Wall time

Two to three minutes on a branch the size of #134 to #136, 10 s of it for the clean copy when hook text
changed. That fits one foreground Bash call with its timeout set to 600000 ms. The limit is reached near
250 surviving quick sentences or 20 surviving hook sentences. The call then ends with no `UNPINNED:`
line, and the reviewer reports an incomplete run.

### 10. Wiring

`.claude/workflow.md` gains one key and one short body section:

```yaml
phases:
  review:
    context: docs/contributing/review-tests-only.md
```

`docs/contributing/` reaches a clone; `.claude/*` does not, outside three files.

**How the other dimensions stay out.** Every reviewer receives the same contract block, so the file limits
itself: its name says "tests only", its first paragraph sends the others to its last line, and that line
says that the rest of the prompt is for everyone. The block holds the text of the file, so "stop reading"
would hide the task that follows. The body section of the manifest says the same:

> **Review context.** The `review` context file is for the `tests` reviewer alone. The contract block
> carries its text to every reviewer: its first and last paragraphs tell the other dimensions what to skip.

### 11. The text of a context file

Found by this change and fixed in it, on the owner's decision. The assembler put the path of a `context:`
file in the block, while the run skill and the phase skills promise its text and forbid the session to
add it. `engine/src/contract-assemble-main.js` now reads the global file and the file of the phase at hand,
from the root that `manifest-lint` checks them against and under the same containment. `assembleContract`
stays pure. A file that cannot be read gives exit 2 and no block. This part ships to plugin users.

Text of `docs/contributing/review-tests-only.md`:

```markdown
# Review context for the tests dimension only

If your dimension is not `tests`, skip to the line that says where this context ends: nothing before it
is for you.

On cycle 1, run this once from the working directory, with the Bash timeout at 600000 ms.
`<base>` is the left side of your diff range.

    bash scripts/unpinned-sentences.sh <base>

It prints the sentences this branch adds to skills, agents, contracts and hook text that no test
protects, as `file:line | sentence`. It writes only in a throwaway clone, so your read-only rule
holds, and it is not one of the validation techniques you must leave alone.

- A printed sentence is a lead, not a finding. Report it only when losing it changes what an agent
  does, and name that change. An explanation, or the opening of a list, is not a finding.
- Sentences that one test can pin make one finding.
- `UNPINNED:` opens the last line of a complete run. Without it, report one `PROBE` finding with the
  stderr text: the run judged nothing, or not everything.
- On a later cycle, do not run it.

The context for the tests dimension ends here. What follows is for every dimension.
```

`docs/contributing/README.md` gets a row for the new file. No contract or skill line is added, so the
rule-against-fact criterion of the Definition of Done does not apply.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Language and home of the logic | A. shell wrapper, thin bin, two engine modules · B. one `scripts/*.mjs` · C. shell | A | The house shape of a repo-only check, and the only one the mutation run covers. Trade-off: repo-tool-home -> engine-module. Basis: PATTERN(scripts/readme-drift.sh), BRIEF(rewrite it test-first). |
| 2 | Unit of deletion | A. the measured one: a sentence, cut at `;` and `:` over 100 characters · B. the whole sentence | A | B is simpler and loses survivors: a pinned part hides the unpinned part beside it, 3 of them labelled as rules. The bar was passed with A. Trade-off: sentence-unit -> as-measured. Basis: BRIEF(the same 84 survivors). |
| 3 | What counts as already in the base | A. its text appears in the base's rule text · B. added diff lines, then the whole base tree · C. equal to a sentence of the base | A | A and B give the same counts, and A reads no diff. C reports 5 unchanged sentences of #136 as added. Trade-off: added-text-test -> text-search. Basis: PRINCIPLE(YAGNI and KISS), PRINCIPLE(cost claims come from measurement). |
| 4 | How tests run | A. one `node <file>` process each, four at once · B. `node --test --test-concurrency=4` | A | A needs no output parser and stops at the first red. B exits 0 without running when nested. Trade-off: test-verdict -> exit-code-per-file. Basis: PRINCIPLE(structure over runtime checks), BRIEF(at most 4 test processes). |
| 5 | Which files are slow | A. the named list of eight · B. a time threshold on the clean copy | A | B changes the selection with the machine load. Trade-off: slow-test-set -> named-list. Basis: BRIEF(the slow ones), DOCTRINE(D-9). |
| 6 | Red or flake | A. run the red file once more · B. trust the first red | A | A false red hides a survivor, and the second run costs one file. Trade-off: flaky-red -> one-rerun. Basis: PRINCIPLE(no claim without proof), DOCTRINE(D-5). |
| 7 | Dependencies of the clone | A. link to the source tree's `engine/node_modules` · B. `npm ci` in the clone · C. copy 66 MB | A | B needs the network. The reason against a link in `scripts/worktree-setup.sh` is another branch's dependencies, absent here. Trade-off: throwaway-clone-deps -> link. Basis: PRINCIPLE(YAGNI and KISS), PRINCIPLE(throttle machine load). |
| 8 | Keeping the other dimensions out | A. the file's name and first line · B. a bullet of the reviewer agent | A | B is R-824, for a rule of the plugin. This one is local, and the brief allows no agent text. Trade-off: local-one-dimension-rule -> self-limiting-context-file. Basis: BRIEF(no skill or agent text change), DOCTRINE(D-17). |
| 9 | A run over the 10-minute limit | A. foreground call, the last line proves completeness · B. a deadline in the script · C. a background call | A | The largest measured run took 3 minutes. The missing last line already reads as incomplete. Trade-off: long-tool-run -> completion-line. Basis: PRINCIPLE(YAGNI and KISS), PRECEDENT(R-880). |
| 10 | `nice` refused by the sandbox | A. go on · B. stop | A | B makes the tool useless for a sandboxed reviewer. The cap of four still holds. Trade-off: refused-priority -> go-on. Basis: BRIEF(warn, never block). |
| 11 | Proof that the reviewer follows the file | A. the brief's check on the next two PRs · B. an eval case, written and not run | A | B is the precedent for shipped prompts (R-832). The brief names the proof of this local one, and the removal that follows a miss. Trade-off: local-prompt-proof -> next-two-prs. Basis: BRIEF(zero on both: remove the script). |

## Test strategy

Tests first, in three files under `engine/test/`. The names start with `unpinned-sentences`, which keeps
them out of the tool's own selection.

**`unpinned-sentences.test.js`, the pure module.**

| Case | Expected |
|---|---|
| sentence that opens with a code span, or a bold word | cut before it |
| full stop inside a code span; `e.g. a` | no cut |
| table header, separator, row | nothing, nothing, one sentence |
| fence inside a list item; `~~~`; frontmatter; heading | nothing |
| `RESOLVE:` in a long sentence; `;` inside parentheses | no cut |
| 100 characters against 101, with a `;` | one sentence, then two |
| list item over two lines | one sentence, line number of its first word |
| CRLF file; empty file; file with no last line break | right spans, no throw |
| `printf '…'`, `printf "…"` with `\"`, indented `printf` | lines, lines, nothing |
| sentence moved to another file, re-wrapped, or given another marker | not added |
| the same new sentence in two files | two entries |
| delete a whole item, a middle sentence, a sentence over two lines, a table row | the text of section 5 |
| delete hook text with `%s`, `%d` and `%%` | two `%.0s`, and the other arguments of `printf` keep their place |
| selection for a skill sentence and for a hook sentence | without and with the slow files, quick first, own tests never |

**Seeded property test**, a fixed count of inputs that mix every construct of section 3. For each
sentence: its span, whitespace collapsed, is its text; spans are in order and never overlap; the deletion
removes nothing but the span, whitespace and one list marker. As a control, the same search over a copy of
the extractor that shifts one offset must find a counter-example. A second search mixes the quotings of a
printed word: each deletion stays inside the word, and `bash -n` accepts the script after it.

**`unpinned-sentences-main.test.js`, a small fixture repository** built in a temp folder with its own git
identity and no signing: `agents/fixer.md`, a prose test, two commits.

| Case | Expected |
|---|---|
| the two known sentences; the prose test pins the first | R8, and the exact `UNPINNED: 1 of 2` line |
| nothing added, with a test that leaves a marker file when it runs | the "no added sentence" line, no marker |
| red clean copy; no matching test file; unknown base; no argument | the row of section 8, and no `UNPINNED:` |
| a test red on its first run only | counted green, one stderr line |
| ambient `NODE_TEST_CONTEXT`, and each variable that redirects git, alone and in seeded mixes, naming the judged repository or another one | same result, both repositories unchanged and `git fsck` clean |
| any run | the fixture's status, refs and files unchanged; no temp folder left |

**`unpinned-sentences.bin.test.js`**: SIGTERM during a slow test, or a reader that closes stdout after the
first survivor, gives exit 1, the stderr line and no temp folder. R-560's sweep covers the bin through a symlink. `shellcheck` covers the wrapper.

**Wiring**, one small file under `test/`: the review context path in `.claude/workflow.md` is a tracked
file, its first paragraph names the `tests` dimension, and the script it calls exists.

**Once, by hand, before the PR:** run the tool on a clone at `bbe87e9e` with base `8d053a0a`. Expected:
`30 of 91`, with the second known sentence in the list and not the first.

**Traps for the implementer.** `engine/src` may not hold the words of the technique ban list in
`test/source-hygiene.test.js`, nor a ruling or design number. The stub lint reports `placeholder`.

## Out of scope

- Deletion of a clause inside a sentence: two known misses, accepted by the brief.
- CI, a manifest key, plugin users: the brief keeps the tool local and advisory.
- `adapters/*/test`: its mirror tests would mark every agent sentence as pinned.
- Frontmatter descriptions: no measurement covers them.
- Removing the script if two PRs give no finding: the brief's follow-up check decides it.
