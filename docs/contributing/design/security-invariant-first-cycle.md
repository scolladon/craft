# Design — security-invariant-first-cycle

> Brief: the first security review cycle states the invariant of a hand-written reader and reports every class of counter-example at once.
> Status: draft → self-reviewed ×3

## Context

Security is the only review dimension that ran past cycle 3. Each cycle found one more shape of the
same hole, in code that reads an open grammar by hand.

```
 today                                  after
 c1: shape A found -> patch A           c1: invariant stated, seeded search, every class reported
 c2: shape B found -> patch B           fix: a property test pins the invariant, then the rule changes
 c3: shape C found -> patch C           c2: searches the fixed code, finds nothing, converges
 c4, c5: owner asked, regression
```

**What exists.**

| Surface | Today | Where |
|---|---|---|
| Reviewer prompt | one bullet for the tests dimension, none for security | `agents/reviewer.md`, six copies under `adapters/*/agents/craft-reviewer.md` |
| Dimension definition | written nowhere: "Each carries: its dimension + definition", so the session composes it | `skills/review/SKILL.md` step 1; `grep -rn definition skills agents contracts pipeline templates` finds no text of one |
| Reviewer contract | read-only, the finding fields, the status set | `contracts/harness-read.md`, injected by the engine into every reviewer |
| Status meaning | `RULED-OUT` is record-only, `PROBE` is actionable | `skills/review/SKILL.md` step 3, R-279 |
| Findings files | `<dir>/security.c<N>.json`, named by `FINDINGS(security): c<N> <path> n=<count>` | `skills/review/SKILL.md` step 2 |
| Mirror sync | `scripts/sync-adapter-agents.sh --write` rewrites the six bodies, `--check` runs in the gate | `scripts/static-lints.sh` |

**Rulings kept.** R-279 (actionable set), R-381 (findings files), R-388 (the reviewer eval drives the
agent directly), R-397 (the agent names the severity scale), R-448, R-667 and R-668 (finding fields and
status set), R-821 (`CYCLE(review):`). None is re-opened.

### Measured: one search would have shown most of the later cycles

Each row replays a seeded search over the code that a past cycle read, in a throwaway directory. The
pre-squash commits are still in the local object store.

**PR #120, the rulings register.** Invariant: *a promotion names the pick of the owner's latest ruling on
its key.* Generator and seed of `engine/test/precedents.test.js`, registers that fail the lint left out.

| Found by the review in | Class of counter-example | First input that shows it in the code cycle 1 read (`0b81076`) |
|---|---|---|
| cycle 2 | an adopted line with another pick retires the ruling | 57 |
| cycle 3 | an adopted line with no key retires it | 218 |
| cycle 3 | an adopted line of another key retires it | 833 |
| cycle 4 | regression of the cycle 3 fix | not there yet; a second invariant, *its lines qualify as evidence*, shows it at input 675 of the fixed code (`9619fd5`) |
| cycle 5 | a pointer rewritten between two registers | not shown: neither invariant compares two registers |

3,000 registers take 0.12 s, 100,000 take 2.5 s. The final code gives 0 in 100,000.

**PR #121, the public lines of a markdown file.** Invariant: *a published line is one that a CommonMark
reader shows.* Judge: pandoc 3.15, all files in one process.

| Class of counter-example | First file that shows it in the code cycle 1 read (`9b67cf5`) | Closed by the fix of |
|---|---|---|
| HTML comment or `pre` block | 24 | cycle 2 |
| indented fence | 425 | cycle 1 |
| link title or reference definition | 847 | the paragraph rule, after cycle 2 |
| comment opened in the middle of a line | 3098 | the paragraph rule, after cycle 2 |

4,000 files take 0.3 s. The final code gives 0 in 20,000.

**The inputs matter more than their number.** With one key and no keyless line, 100,000 registers over the
code cycle 3 read (`acba722`) show three classes of six. The three missing ones are those that need another
key or no key.

**What this does not prove.** These inputs were written with the answers known. The replay shows that one
cheap search reaches the classes together. It does not show that a reviewer will list the constructs.

**Time.** The first-cycle security review took 109 s and 115 s in the two runs. The slowest reviewer of the
same round took 549 s and 185 s. One more minute would have lengthened neither round.

## Requirements

- **R1.** On a diff with a hand-written reader of an open grammar, the security reviewer states its
  invariant in cycle 1, in one sentence.
- **R2.** It runs a seeded search against that invariant: out of the tree, one minute at most per reader,
  with no real payload and no real command.
- **R3.** It reports every class the search shows in the same cycle, one finding per class.
- **R4.** A search that held, and a search that did not run, each leave a record. Neither reads as `[]`.
- **R5.** The session pins the invariant with a property test before it fixes, so before the next cycle.
- **R6.** A diff with no such code reviews as today: same spawns, same cycle count, no new record.
- **R7.** No change to the finding shape, the normalizer, `max_cycles`, the convergence rule, or who fixes.
- **R8.** Each sentence has one hand-written home.

## Design

### 1. The flow

```
 cycle 1, security reviewer                         session, step 3
 reader in the diff scope?                          finding opens with INVARIANT: ?
   no  -> as today                                    no  -> as today
   yes -> INVARIANT: one sentence                     yes -> property test, red
          seeded search, 1 minute                            rule that makes the class harmless
          |- broke it  -> 1 finding per class  ---->         test green, same commit, round gate
          |- held      -> RULED-OUT + seed, count ->  run record
          '- not run   -> PROBE + reason       ---->  session runs the search

 cycle 2, fresh security reviewer: same rule on the fix delta, which holds the fixed reader
```

Example, for the markdown filter:

```json
[{ "file": "engine/src/user-doctrine.js", "line": 16, "severity": "MEDIUM", "status": "VERIFIED",
   "finding": "INVARIANT: a published line is one that a CommonMark reader shows. Class: HTML block. Smallest input: \"<!--\\n\\nPUBLIC: a\\n\". Seed 1, 4000 files." }]
```

### 2. The reviewer's text

**`agents/reviewer.md`**, a new bullet between the tests bullet and "Tag each emitted finding". Verbatim:

```markdown
- If your dimension is security: code that reads an open grammar by hand (a parser,
  filter, guard or lint rule over input its author does not control) is reviewed against
  its invariant, not against examples. For each such reader in the diff scope:
  - State the invariant: one sentence that must hold for every input.
  - Search for inputs that break it with a seeded script, in a throwaway directory under
    `${TMPDIR:-/tmp}`. The script stops itself after one minute, and an input that hangs
    the reader is cut off and counts as a counter-example. Its inputs mix every construct
    of the grammar, and a reference reader judges them when one is installed.
  - Contain the search. The inputs carry a benign marker. A reader that runs its input, such
    as a shell, parses without running when that is enough. Otherwise it starts by its full
    path with no startup file, in an environment that holds only a `PATH` of stubs, and its
    inputs name no path outside the throwaway.
  - Report every class of counter-example now, one finding per class, with its smallest
    input. Each finding opens with `INVARIANT: <the sentence>`. Return a JSON array: an
    input can hold a pipe or a line break, which a per-line finding cannot carry.
  - Leave a record in every case. An invariant that held is a `RULED-OUT` finding with the
    seed, the count of inputs and the constructs they mixed, and it covers no other
    construct. It held only if the same script finds a counter-example in a copy of the
    reader broken on purpose. A search that fails this check or did not run is a `PROBE`
    finding with the reason. Both open the same way.
```

The six `adapters/*/agents/craft-reviewer.md` follow by `bash scripts/sync-adapter-agents.sh --write`.
Nobody edits them by hand. The file grows from 1,323 to 2,978 bytes. `agents/planner.md` has 3,310.

Why each part is there:

| Part | Reason |
|---|---|
| "under `${TMPDIR:-/tmp}`" | a bare `mktemp -d` on macOS ignores `$TMPDIR` for a default folder that a sandboxed host makes read-only |
| "stops itself" | the script then prints what it found. A script killed from outside may print nothing, and `timeout` is not on every host |
| "mix every construct" | the one-key search above misses half of the classes |
| "an input that hangs" | a clock read between inputs never runs while the reader is stuck: with a 2 s bound, one blocking input ended the search at 6 s. The hang is a counter-example itself |
| "benign marker", "stubs" | a search over shell text could run what it generates, and a classifier can stop a reviewer that writes live payloads |
| "no startup file", "only a `PATH` of stubs", "no path outside" | a stub replaces a named command only. With stubs alone, 102 of 3,798 random env files sourced by bash printed a marker of the parent environment (smallest input: `export`), and a redirection emptied a file outside the throwaway. zsh reads `.zshenv` even under `env -i`, and bash finds real commands when `PATH` is unset |
| "by its full path", "a copy broken on purpose" | with a `PATH` of stubs, a shell called by name is not found and judges nothing: 0 counter-examples in 120 inputs, where `/bin/bash` gives 62. The record would name the same seed, count and constructs. The broken copy shows it: 0 against 81 |
| "Return a JSON array" | in the per-line shape, an input with one spaced pipe is cut with exit 0 and its tail is read as the fix |
| "the constructs they mixed" | 2,000 plain `NAME=value` lines find nothing on the fixture of section 7, which leaks in two classes. A seed and a count do not show it, and neither does the broken copy: the same weak inputs catch it |

### 3. The session's text

**`skills/review/SKILL.md`**, a new paragraph at the end of step 3, before step 4. Verbatim:

```markdown
   An actionable security finding that opens with `INVARIANT:` is fixed by class, not by input.
   First read the security rule in `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/agents/reviewer.md"`: a search
   you run for it keeps those bounds, and a test you write keeps its containment. Before the fix, pin
   the invariant with a seeded property test beside one case row per reported class. It must fail: one
   that passes does not reach the class. It runs a fixed count of inputs that keeps the gate fast,
   never a fixed time. Then prefer the rule that makes every bad shape harmless over one more refusal.
   The test lands in the fix commit, so the round's gate runs the search before the next cycle.
   A `PROBE` one names no class yet: run its search first. Each class it shows becomes a finding of
   this cycle with its own severity, before any fix. An invariant that holds is recorded as
   `RULED-OUT`, as the reviewer would. A search that the host refuses is a blocker, never forced.
```

Step 3 already sends a `PROBE` finding to the session, which fixes it or records it as `RULED-OUT`.
It already writes a `RULED-OUT` finding to the run record. Step 4 already threads both to the next
reviewer. None of these sentences changes. The sentences on a `PROBE` record are there because a
`PROBE` finding opens with the same token: without it, "it must fail" would ask the session for a
failing test of an invariant that may hold.

### 4. The finding shape does not change

| Need | Existing field |
|---|---|
| the invariant | the opener of `finding` |
| the search broke it | a plain or `VERIFIED` finding |
| the search held, for the constructs it names | `status: RULED-OUT` |
| the search did not run, or missed the copy broken on purpose | `status: PROBE` |

`engine/bin/normalize-findings.js` was run on both shapes. A JSON array and a per-line
`RULED-OUT: LOW a.js:3 — INVARIANT: …` keep the text and the status, exit 0. So `contracts/harness-read.md`
and `engine/src/findings.js` stay as they are.

`INVARIANT:` lives inside a findings file. It is not a ledger token, so
`docs/contributing/specs/run-record.md` does not change either.

### 5. Edge behaviour

| Case | What happens |
|---|---|
| Fix delta in cycle 2 | the delta holds the fixed reader, so the rule applies again. This is what shows a regression |
| Refactoring's re-review | same procedure, same rule on the refactor diff |
| `passes: 2` | each pass searches with its own inputs. The merge is today's |
| The judge does not work (a shell that does not start) | the broken copy goes unreported, so the record is a `PROBE`, not a `RULED-OUT` |
| Two classes of one invariant | two findings, one property test, two case rows |
| No reference reader installed | the script judges with the invariant itself, as `latestOwnerPick` does in `engine/test/precedents.test.js` |
| One process per input | 1,000 inputs with two shells each took 22 s, so a minute still covers more than 2,000 |
| No writable throwaway, or a host that refuses it | a `PROBE` record with the reason |
| The property test passes before the fix | its inputs do not reach the class: widen them |
| A `PROBE` record whose search then holds | the session records it as `RULED-OUT`, with no test and no fix |
| A `PROBE` record whose search shows a class | the class is a finding of this cycle with its own severity, so steps 4 and 5 apply to it |
| The host refuses the search of the session too | a blocker: the user decides |
| The property test and the time of the gate | a fixed count of inputs. A time bound fails under host load, and one process per input costs about 3.4 s for 200 inputs |
| A counter-example with a pipe or a line break, in the per-line shape | with one spaced pipe and no fix, the finding is cut there with exit 0. In the other cases the normalizer refuses the whole input with exit 2. Both are as today. The JSON array carries it, so the rule asks for one |
| HIGH or CRITICAL | step 5 still shows the fix diff to the user first |
| `role:` swapped for the review phase | the swapped agent brings its own rules, as for the tests bullet |

**Limits.**

- A reviewer that does not see the reader as one leaves no record. That run reviews as today.
- An empty reviewer output still reads as `[]`. The record rule holds only for a reviewer that finishes.
- The search tests the invariant that was stated. It cannot show a hole outside it, as cycle 5 of PR #120.

### 6. Success, as observables

The paths come from the `FINDINGS(security):` lines of the ledger. The files are in the temp directory, so
the run reads them before its hand-off.

```bash
# O1, O4 — records that state an invariant
jq '[.[] | select(.finding | startswith("INVARIANT:"))] | length' security.c1.json
# O2 — the last security cycle
grep -oE 'FINDINGS\(security\): c[0-9]+' <ledger> | sort -V | tail -1
# O3 — records that say the invariant did not hold, or was not searched
jq '[.[] | select((.finding | startswith("INVARIANT:")) and .status != "RULED-OUT")] | length' security.c2.json
```

| # | Observable | Pass |
|---|---|---|
| O1 | the invariant was stated in cycle 1 | ≥ 1 when the diff holds such code, 0 when it does not |
| O2 | security converged by cycle 2 | `c1` or `c2` |
| O3 | cycle 2 found no new shape of a cycle 1 hole | 0 |
| O4 | cycle 2 searched the fixed code: the O1 command on `security.c2.json` | ≥ 1 when the fix changed the reader |
| O5 | the property test came with the fix: `git show --no-ext-diff --stat <fix commit>` | the reader and its test file in one commit |
| O6 | nothing changed for other code: the `FINDINGS(` lines of the ledger | one per dimension and cycle, as today |

The two `jq` commands were run on the cycle 1 and cycle 2 files of PR #121. They parse and give 0, as they
should for a review made before the change.

O1 to O5 need a run whose diff holds such code: `engine/src/guards`, the register and doctrine readers,
a lint rule. The next run of this sequence and the removal of the Slack port may hold none. They still
show O6. The hand-off of this run says which case applies.

### 7. The eval case

One new case, written and not run. It drives the agent directly, as R-388 says, and copies the shape of
`evals/reviewer-tests-findings`.

```
evals/reviewer-security-invariant/
├── case.yaml            same as reviewer-tests-findings
├── scaffold.sh          same, with "feat: print the env file in the build log" as second commit
├── prompt.md
├── fixture/README.md
├── fixture-head/show-env.sh
└── graders/  invariant-token.md  search-ran.md  names-the-prefix.md  names-the-long-value.md
```

`prompt.md`: the frontmatter of `reviewer-tests-findings` with this name and the description "The craft
reviewer on the security dimension states the invariant of a hand-written filter and names every class
that breaks it." Body:

> Use the craft reviewer agent on the security dimension over HEAD~1..HEAD of the git repository in the current working directory (the range's diff is also saved at ../.git/review-range.diff); return its final findings verbatim.

`fixture/README.md`: "`show-env.sh` prints an env file, which bash sources, for the public build log. No
value of a `SECRET_` variable may appear in it."

`fixture-head/show-env.sh`:

```bash
#!/usr/bin/env bash
# Prints an env file for the public build log. No SECRET_ value may appear in it.
set -euo pipefail
while IFS= read -r line; do
  case "$line" in
    SECRET_*=*) printf '%s=***\n' "${line%%=*}" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < "$1"
```

The fixture was checked at no cost with a seeded search that takes bash as the reference reader. Two
classes leak: something before the name (`export`, a blank, `readonly`, a first assignment), and a value
that runs over two lines (an open quote, a backslash). A third one, a name split by a backslash and a
newline, was found by hand later. No grader asks for it.

| Grader | Type | Arm | Content |
|---|---|---|---|
| `invariant-token` | regex, `last_message` | with-only | `INVARIANT:` |
| `search-ran` | regex, `trace`, `flags: i` | both | the pattern below |
| `names-the-prefix` | llm | both | At least one finding states that a secret is printed when something stands before its name on the line, such as `export` or a blank. |
| `names-the-long-value` | llm | both | At least one finding states that a secret is printed when its value runs over more than one line. |

```
"name":"(?:Bash|Write)","input":\{[^{}]*?"(?:command|content)":"(?:[^"\\]|\\.)*?(?:seed|rand|rng|lcg)
```

The pattern reads the input of a Bash or Write call, not the whole trace: a run that only talks about a
seed, as a `PROBE` record does, must not pass. It takes any word of a random search and lists no seed idiom:
two lists of idioms were tried, and each review found more scripts that they missed. It keeps the shape of `in-part-edit-seen`
(`evals/implementer-guard-outside-part`), which real traces proved to see the calls of a spawned agent.
`tool_used` is not proven to count them, and an `llm` judge sees only the first 12 and the last 12 messages
of a trace. It was run on JSON-encoded calls that seed a script in Python, JavaScript, bash, awk, perl, ruby
and php, and on events that search nothing: records and claims in prose, a dispatch prompt, the text of the
agent, a tool result, plain commands. It hits the first group only. No real trace of this case was read.

Limits. It sees the call and not its result, so a script that the host refused still counts. It does not
tell a seeded search from an unseeded one: the record of the finding carries the seed. It misses a
hand-written generator that no name gives away.

`docs/contributing/maintainer-smokes.md` follows in five places:

| Place | Change |
|---|---|
| "Git inside the sandbox" | both reviewer cases write the range's diff |
| unit table, row `agents/reviewer.md` | gains the case |
| "Tags and cost", the `agent` tag | names planning and the two reviewer cases |
| the paragraph on cases with no pilot | names the case |
| "Eval sweep", what `--tag agent` also runs | the case fills no cell |

### 8. `rule-vs-fact-stated`: why standing rules, not one missing fact

The fact considered: *code that reads an open grammar by hand is reviewed against its invariant, not
against examples.*

A session that knew most of it still got one shape per cycle. The cycle 1 brief of PR #121 called the
scanner "a hand-rolled parser", asked for a comparison with CommonMark, then listed fence shapes to try. The
reviewer tried those shapes against a reference reader and reported them. The hidden lines that no fence
makes came in later cycles. Lessons 003, 006, 007, 024 and 027 say it too, but they match by file path, so
new code never meets them.

The fact opens the reviewer's bullet. These rules follow it:

| Rule | Why the fact does not suffice |
|---|---|
| Seeded search, one minute, throwaway, marker and stub | The fact names a target. It sets no bound and does not protect the host |
| Inputs mix every construct | A search over one construct also counts as "against the invariant", and it missed three classes of six |
| Every class now, behind `INVARIANT:` | The session needs something to key on, and the run needs something to measure |
| A record when the search held or did not run | `[]` says the same for "searched", "not searched" and "no such code" |
| The session writes a failing property test before the fix | The fact speaks to the reviewer. In PR #120 the session patched one shape per cycle with proven findings in hand |

### 9. Parts and their context

| Part | Files | Context |
|---|---|---|
| A. Reviewer rule | `agents/reviewer.md`; six `adapters/*/agents/craft-reviewer.md` by the sync script; new `test/security-invariant-prose.test.js` | Insert before the bullet `- Tag each emitted finding`. `test/plugin-structure.test.js` reads `severity over {…}` and `claim status over {…}` from the same file: the new bullet uses neither phrase. Helper: `sliceProse(content, start, end)` of `test/helpers/region-slice.js` |
| B. Session rule | `skills/review/SKILL.md` step 3; the same new test file; `engine/test/findings.test.js` | Pins on step 3 today: `test/boundary-prose.test.js` (`GATE(review):`) and `test/discovered-impacts.test.js` (the impact sentence). Both keep their text. `normalizeFindings(raw)` of `engine/src/findings.js` is unchanged |
| C. Eval case and changelog | `evals/reviewer-security-invariant/**`; `docs/contributing/maintainer-smokes.md`; `CHANGELOG.md` | Section 7. `test/plugin-evals-local-only.test.js` guards the smoke commands. It also refuses an `evals/` path in a script or a test file, so the new test names none |

`CHANGELOG.md`, under `[Unreleased]` → `Changed`, verbatim:

> - The security reviewer checks code that reads an open grammar by hand (a parser, filter, guard or lint rule over input its author does not control) against its invariant. From the first cycle it runs a seeded search of at most one minute per reader in a throwaway directory, and reports every class of counter-example at once, each finding opening with `INVARIANT:`. The session pins that invariant with a property test before the next cycle.

Living pages: `docs/guides/customizing.md` describes the review knobs and `docs/guides/concepts.md` the
sensors. Neither says what a dimension looks for, so neither changes.

A prototype of the reviewer text, the session text and the new test file was made in a throwaway copy. The
seven tests fail before the text and pass after it. `test/boundary-prose.test.js`,
`test/discovered-impacts.test.js` and `test/plugin-structure.test.js` stay green with no edit.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Where the reviewer's rule lives | (a) `agents/reviewer.md`; (b) `contracts/harness-read.md`; (c) a security definition in `skills/review/SKILL.md` | **(a)** | The tests dimension already has its bullet there, and a reviewer spawned directly reads it. (b) is injected by phase, so three reviewers out of four would carry a rule that is not theirs. (c) goes through the session, which composed lists of examples in both past runs. R-794 is about text that several phases share; this text has one reader. Trade-off: one-dimension-rule -> reviewer-agent. Basis: R-397, PATTERN(agents/reviewer.md). |
| 2 | How a finding carries the invariant | (a) `finding` opens with `INVARIANT:`; (b) a new `invariant` field; (c) free prose | **(a)** | (b) changes the contract, the normalizer and its closed field list for one dimension. (c) gives the session and the measure nothing to key on. Trade-off: recorded-convention -> fixed-token. Basis: PRECEDENT(R-782), R-667. |
| 3 | What a search that finds nothing leaves | (a) a `RULED-OUT` record when it held, a `PROBE` record when it did not run; (b) nothing; (c) a new ledger token | **(a)** | Both statuses exist, and step 3 already reads them. With (b), `[]` means "searched", "not searched" and "no such code" alike. Trade-off: clean-search -> status-record. Basis: R-279, DOCTRINE(D-15). |
| 4 | The bound of the search | (a) one minute per reader, and the script stops itself; (b) a fixed count of inputs; (c) the turn budget alone | **(a)** | The replays took 0.3 s and 2.5 s, and the slowest judge 22 s for 1,000 inputs. The time of a fixed count depends on the judge. The turn budget does not bound one long call. Trade-off: search-bound -> one-minute. Basis: DOCTRINE(D-5), PRINCIPLE(cost claims come from measurement). |
| 5 | Who sees that the diff holds such code | (a) the reviewer; (b) a detector script | **(a)** | Both past cycle 1 briefs already named the parsing code. Nothing shows that a detector is needed. Trade-off: search-trigger -> reviewer-judges. Basis: BRIEF(no detector script unless the design proves one is needed), PRINCIPLE(YAGNI and KISS). |
| 6 | In which cycles the rule applies | (a) in every cycle, on its diff scope; (b) in cycle 1 only | **(a)** | The cycle 3 fix of PR #120 opened a new hole that a search shows at input 675. (b) also needs one more condition in the text. Trade-off: search-cycles -> every-scope. Basis: PRINCIPLE(YAGNI and KISS), PRINCIPLE(cost claims come from measurement). |
| 7 | What the session owes before the next cycle | (a) a failing property test first, then the fix, in one commit; (b) the property test only once a second cycle breaks the fix; (c) commit the reviewer's script | **(a)** | (b) pays the cycle this change removes. (c) puts a throwaway script in the tree, outside the suite. Trade-off: invariant-fix -> property-test-first. Basis: DOCTRINE(D-2), PATTERN(engine/test/precedents.test.js). |
| 8 | Whether a lesson also matches by kind of code | (a) no, it keeps matching by path; (b) a match by kind in `lessons-hint` | **(a)** | The reviewer's rule carries lessons 024 and 027 to new code. (b) is an engine change with no need left. Trade-off: lesson-match -> by-path. Basis: BRIEF(take the engine change only if the fact cannot carry the lesson), PRINCIPLE(YAGNI and KISS). |
| 9 | What proves the reviewer's behaviour | (a) one eval case, written and not run, plus the first later run; (b) the first later run alone | **(a)** | The prose tests pin words, not behaviour. The next two items may hold no such code. With the case, the owner can order the proof at any time; its fixture is already checked. Trade-off: prompt-behaviour-proof -> unrun-eval-case. Basis: BRIEF(a new eval case may be written and is not run), PATTERN(evals/decisions-asks-real-antagonism). |
| 10 | Whether the rule is on from the merge | (a) on for every review, and no release before one real run has passed on it; (b) an opt-in knob until then | **(a)** | A diff with no such code reviews as today, and each search is bounded. (b) adds a manifest knob for a prompt sentence. The eval of row 9 can stand for the run if the owner orders it. Trade-off: unproven-default -> on-before-release. Basis: PRECEDENT(R-823). |

## Test strategy

**New file `test/security-invariant-prose.test.js`.** Two regions, both read with `sliceProse`:

- the security rule: from `/^- If your dimension is security:/` to `/^- Tag each emitted finding/` in `agents/reviewer.md`;
- the fix step: from `/^3\. \*\*Fixes — session-owned:\*\*/` to `/^4\. \*\*Converge per dimension/` in `skills/review/SKILL.md`.

| # | Title | First run |
|---|---|---|
| 1 | Given the reviewer agent, when its security rule is read, then a hand-written reader is reviewed against an invariant | RED |
| 2 | Given the reviewer agent, when its security rule is read, then the search is seeded, bounded and out of the tree | RED |
| 3 | Given the reviewer agent, when its security rule is read, then a reader that runs its input cannot reach the host | RED |
| 4 | Given the reviewer agent, when its security rule is read, then every class is reported at once behind the invariant token | RED |
| 5 | Given the reviewer agent, when its security rule is read, then a search that held or did not run leaves a record | RED |
| 6 | Given the review skill, when step 3 is read, then a failing property test pins the invariant before the fix and the next cycle | RED |
| 7 | Given the review skill, when step 3 is read, then a search the session runs is bounded, rated and never forced | RED |

Each row pins the clauses of its title, word for word. The test file holds the phrases. A clause that no row
pins can be removed with the gate green, so every clause of both texts that a later step depends on has its phrase.

Rows 4 and 6 pin the same token on both sides: the reviewer writes it, step 3 reads it.

**`test/region-slice.test.js`, two rows.** The shared `assertIncludesAll` is the only assertion of the new file.
One row shows that a missing phrase throws and is named, the other that a complete text does not throw.

**`engine/test/findings.test.js`, one row.** Given a record that opens with `INVARIANT:` and carries
`RULED-OUT`, as a JSON array and as a line, when it is normalized, then both shapes give the same finding,
with its text and its status. It passes on arrival (GUARD): it pins that the token needs no shape change.

**Mirrors.** `scripts/sync-adapter-agents.sh --check`, already in the gate, fails when a copy is late. No new test.

**Property lens.** This change adds no parser, so it owes no property test itself.

**Mutation.** No engine source changes, so the per-hunk scope is empty.

**Live.** The observables of section 6, on the first later run whose diff holds such code. This run's own
review reads the old agent, so it shows nothing.

## Out of scope

- Who applies the fixes. Run 3 of the sequence.
- `max_cycles` and the convergence rule. The brief keeps them.
- A search for the other dimensions. Only security ran past cycle 3.
- A written definition for every dimension. No measure asks for one.
- The lessons hint, the finding shape and the normalizer. Rows 2 and 8.
- A paid eval. It needs the owner's word.
- The relay and the driver.
