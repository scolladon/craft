# Design — reviewer-brief

> Brief: the review skill asks for a reviewer brief written for the change, and a finding the session raises itself gets its scope verdict before any fixer.
> Status: draft → self-reviewed ×2

## Context

Two changes, both in `skills/review/SKILL.md`. "The run brief" below is the resolved input of this run.

```
 CHANGE 1, step 1                              CHANGE 2, step 3
 each reviewer carries                         the session sees a defect after a hand-back
   dimension + definition     (today)
   working dir, diff scope    (today)          today   fixer -> rule read -> revert
   design doc path, context   (today)
   watch-items                (today)          after   rule read -> verdict
   + what the change does     (new)                      in the diff scope, not deferred -> findings file -> fixer
   + what carries it          (new)                      any other                       -> impact
   + limits already accepted  (new)
```

Example of a brief, for a change that reads the session holder from one phase only:

```
Change: every reader takes the holder of a run from the SESSION: records of phase resolve only.
Carried by: last_record and require_holding_session (scripts/run-ledger.sh), sessionRecords (engine/src/run-state.js).
Accepted limits: a forged SESSION: line inside a resolve append (R-906). append refuses nothing (R-905).
```

### What was measured

From the spike's evidence. It is settled and not redone here.

| Fact | Value |
|---|---|
| Cycle 1 with a fixed line per dimension | nothing above LOW in 2 of 2 runs |
| Cycle 1 with a brief written for the change | a verified MEDIUM in 4 of 4 runs |
| Size of the briefs of the two sessions | 2.9k to 9.5k characters; both sizes found the same gap |
| Session that fixed its own finding before the verdict | 1 of 2 runs: 13 turns, 318k, two commits that cancel out |

**A session that skips the brief was never observed.** Both sessions wrote one unasked. Change 1 binds a
behaviour that holds today. It repairs no failure, and the PR body says so.

**The finding of that session sat inside the diff scope.** It was `security#6`, at
`scripts/run-ledger.sh:53`, a line the reviewed commit added. The session reverted the fix after it read
the fold-or-defer rules. A test of the locus alone would have sent it to the fixer again. This decides
row 4.

### What the two sessions added to a reviewer prompt, and who holds it

"Agent" is `agents/reviewer.md`. "Contract" is the contract block of `review`.

| Item | Held today by | Bound by this change |
|---|---|---|
| Watch-items | the skill, preamble step 3 | no |
| Contract block | the run skill, **Agent spawns**. In a standalone review no sentence asks for it, and both sessions carried it | no (row 1) |
| Definition turned to the change | step 1 asks for "its dimension + definition"; the first two parts of the brief turn it to the change | no |
| What the change does | nobody | **yes** |
| Files and functions that carry it | nobody | **yes** |
| Rulings that accept a limit | nobody. Step 4 covers only claims already closed in this review | **yes** |
| Evidence rule | contract: "never invent issues to look thorough"; agent: `SUSPECT` and `PROBE` for a claim with no proof. The sessions' longer wording came from the owner's own instructions | no |
| Throwaway-directory rule | agent, for the security search; contract, "Read-only: never edit, never commit" for every dimension | no |
| Containment of injection probes | agent: benign marker, stub `PATH`, no path outside the throwaway | no |
| Format of the final message | contract, "Structured findings"; agent, "Final message" | no |

### Rulings kept

- R-376 and R-381: respawn rule and findings files are untouched.
- R-709: fold or defer is a cross-phase invariant. Its text stays in one place, `skills/run/SKILL.md`.
- R-824: a rule for one dimension goes to the reviewer agent. The brief binds every dimension, so it
  goes to the skill.
- R-864: a part of a skill that one moment needs is printed by `scripts/skill-text.sh`.
- R-867: a rule of the whole run stays in the core of the run skill. The core holds 44,928 characters
  of its 45,000 (R-868), and this change adds none.
- R-878: the session opens no file to check a finding.
- D-22: the change is on from the merge, with no switch. No release is cut before one real review has
  met it.

No living page governs `skills/review/**`. `skills/run/*.md` is not edited, so
`docs/contributing/specs/run-record.md` stays as it is.

### Why a fact would not suffice

The fact considered for change 1: "a brief written for the change finds more than a fixed line". A session
that reads it still has no list of what the brief holds, and a test cannot pin a habit.

The fact considered for change 2: "a fix was reverted once". The skill tells the session nothing about a
finding of its own, so the session still acts first and reads the rule after.

| New standing rule | Why a fact does not suffice |
|---|---|
| Every reviewer carries a brief with three parts | The carry list is closed today. A fact beside it does not add a part to it |
| With no design doc, the brief says that no accepted limit is known | A missing part reads the same as a forgotten one |
| The brief comes from the diff, the design doc and its rulings, and names no finding | "The reviewers find the defects" does not say where writing a brief stops |
| The run rule is printed when it is not in the context | The skill names that rule today, and a standalone review holds no copy of it |
| A finding of the session gets its verdict before a fixer | Knowing the rule does not fix the order. The session read it four minutes after the spawn |

## Requirements

- **R1.** Step 1 asks for a brief in every reviewer prompt: what the change does, the files and functions
  that carry it, the limits already accepted.
- **R2.** A review with no design doc has a stated path: the first two parts, and a sentence that no
  accepted limit is known.
- **R3.** A reviewer of a later cycle carries the same brief, plus what step 4 already asks for.
- **R4.** The skill says what the brief is written from, and that writing it is not a review.
- **R5.** A finding the session raises itself gets its verdict under the fold-or-defer invariant before any
  fixer gets it.
- **R6.** When the run skill is not in the context, one command prints that invariant, whole and alone.
- **R7.** Each added rule sentence is pinned: `scripts/unpinned-sentences.sh` counts zero survivors.
- **R8.** The review phase entry stays under 28,000 characters.

## Design

The text below is final. It was rehearsed in a throwaway clone with its pins (see "Rehearsal").

### Part 1 — the brief, in step 1

In `skills/review/SKILL.md`, step 1, between "`context:` files verbatim." and "Perf":

```
   the working directory; the diff scope; the design doc path (if any); global +
   review-phase `context:` files verbatim.
   Every reviewer, of this round and of each later cycle, also carries a brief that you write for
   this change. The brief says what the change does, in one or two sentences. It names the files and
   functions that carry the change. It names the limits that the design doc and its rulings already
   accept, so that no reviewer raises one again. With no design doc, it says that no accepted limit
   is known. Write it from the diff, the design doc and its rulings. Open no file to look for a
   defect, and name no finding of your own in it. Perf
   calibrates to the diff — zero findings legitimate. Tests dimension: [unchanged]
```

- **The later cycles are in the first sentence.** Step 4 is not edited. Its prior findings are a payload
  of their own, which is why the last sentence says "of your own".
- **The brief is not a second review.** The last two sentences say so. The watch-items stay apart: they
  come from the memory store, not from a reading of this diff.
- **No size number.** The evidence gives none.
- **Security.** `agents/reviewer.md` already contains a probe, so the skill adds nothing.

### Part 2 — the verdict, in step 3

**Impact** gains one sentence and one command:

````
   - **Impact.** A finding whose locus is outside the review's diff scope is an impact, not an
     actionable finding: it gets its verdict under the run skill invariant **Impacts: fold or
     defer at discovery**. When the run skill is not in the context, print that rule first:
     ```
     "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" run | awk '/^- \*\*/ { on = /Impacts: fold or defer/ } on'
     ```
````

**Answers** gains one bullet, between `FOUND` and `HELD`:

```
     - A finding you raise yourself gets its scope verdict before any fixer gets it. Judge it by the
       rule that **Impact** names, even when its locus is inside the diff scope. Inside that scope and
       not deferred, append it like a `FOUND` one. Any other is an impact.
```

**The print call.** `skill-text.sh <skill> <section>` prints `skills/<skill>/<section>.md`. The sections of
`run` are `resolve`, `load`, `rebuild` and `done`. None holds the invariant: it is a bullet of the core.
With no section the script prints the whole core, about 45,000 characters. The `awk` filter keeps the one
bullet, 4,376 characters. No script and no run skill file changes.

| Case of the filter | Result |
|---|---|
| The bullet exists | printed from its title to the line before the next top-level bullet |
| `skills/run/SKILL.md` is missing | `skill-text.sh` names the file on stderr, nothing is printed |
| The title of the invariant changes | nothing is printed; the test of R6 is red, so this cannot merge |

### The five cases

| Case | Path |
|---|---|
| Review with no design doc | the first two parts, then the sentence that no accepted limit is known |
| Standalone review | step 1 needs no run skill. At **Impact** the command prints the rule. That rule already says what to do with no open run: `defer` refuses, and the impacts are listed in the final output. No ledger line, as the end of step 3 says |
| Fix-delta round | the same brief, plus the prior findings and the fix diff of step 4 |
| Finding of the session, inside the diff scope | not deferred: the end of the cycle's findings file, counted for convergence, then the second fixer. Deferred (listed out of scope by the design, needs a probe, adds feature behaviour): an impact, no fixer |
| Finding of the session, outside the diff scope | an impact, folded or deferred by the rule |

A finding whose fix needs a choice goes to **Found gap**, as the printed rule says. A finding the session
raises while it reads the last round follows the same bullet. What is still open after the second fixer
is a blocker, as today.

### Size

| Measure | Before | After | Bound |
|---|---|---|---|
| `skills/review/SKILL.md`, characters | 13,462 | 14,494 | none on the file |
| Entry of the review phase, with the largest lessons hint | 21,601 | 22,638 | 28,000, in `test/skill-text.test.js` |

The budget left after the change is 5,362 characters. The entry was measured in the throwaway clone: the
printed text holds the path of the plugin root, so a longer path adds a few hundred characters.

### Parts for the plan

Two parts, in order: both edit the same skill and the same test file.

| Part | Files | Targeted gate | Commit |
|---|---|---|---|
| 1 | `skills/review/SKILL.md`, `test/review-fixer-prose.test.js` | `node --test test/review-fixer-prose.test.js test/skill-text.test.js && bash scripts/static-lints.sh` | `feat(review): ask for a brief written for the change` |
| 2 | `skills/review/SKILL.md`, `test/review-fixer-prose.test.js`, `test/discovered-impacts.test.js`, `test/craft-root-shim.test.js` | `node --test test/review-fixer-prose.test.js test/discovered-impacts.test.js test/craft-root-shim.test.js test/skill-text.test.js && bash scripts/static-lints.sh` | `feat(review): judge a finding of the session before a fixer gets it` |

`CHANGELOG.md` belongs to the documentation phase, and the register lines to the decisions phase.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | What step 1 binds | (a) the three parts; (b) also the contract block in a standalone review and the evidence rule | (a) | Both sessions carried the contract block, and no run shows one without it. The evidence rule is held by the contract and the agent, in other words. Level: story. Trade-off: reviewer-brief-content -> missing-parts-only. Basis: BRIEF(three parts are bound in step 1), BRIEF(what the reviewer agent already holds is not said twice). |
| 2 | Where the later cycles get the brief | (a) the first sentence of step 1 names them; (b) a sentence in step 4 | (a) | One sentence, one place. Step 4 keeps its list. With neither, step 1 reads as the rule of round 1 only. Level: mechanics. Trade-off: later-cycle-brief -> one-sentence. Basis: BRIEF(no new rule for it), PRINCIPLE(DRY). |
| 3 | Where the rule on the session's own finding sits | (a) the verdict in **Answers**, the print call in **Impact**; (b) all in **Impact**; (c) all in **Answers** | (a) | The session raises it while it reads a hand-back, so the verdict sits there. The print call also serves a reviewer's finding outside the scope, which has the same gap in a standalone review. Level: mechanics. Trade-off: section-home -> moment-of-use. Basis: PRECEDENT(R-866), PRECEDENT(R-938), BRIEF(the design phase chooses where the sentence sits). |
| 4 | What judges a finding of the session inside the diff scope | (a) the whole invariant; (b) its locus alone | (a) | The invariant defers a finding the design lists as out of scope "whatever the boundary says", and it names "the session's own observation". The one observed case sat inside the scope: (b) would have spawned the same fixer. Inside the scope and not deferred, it is appended as the run brief says. Level: story. Trade-off: own-finding-verdict -> whole-invariant. Basis: R-709, PATTERN(skills/run/SKILL.md), BRIEF(no fixer before that verdict). |
| 5 | How a review with no run skill gets the rule | (a) the existing script and a one-line filter; (b) a new section file `skills/run/impacts.md`; (c) a copy of the rule in the review skill | (a) | (b) moves a rule of the whole run out of the core, against R-867, and makes every run print it at each impact. (c) is a second copy that drifts. (a) changes no script, and a test runs the command. Level: mechanics. Trade-off: on-demand-text -> printed-by-script. Basis: PRECEDENT(R-864), R-867, PRINCIPLE(DRY). |
| 6 | The list "Your invocation carries" of `agents/reviewer.md` | (a) unchanged; (b) name the brief there | (a) | The prompt holds the brief itself, and a reviewer of the spike used one with this agent text. (b) also changes six adapter copies. Level: mechanics. Trade-off: reviewer-agent-list -> unchanged. Basis: BRIEF(two changes both in the review skill), PRINCIPLE(YAGNI and KISS). |
| 7 | What proves the behaviour | (a) text pins, one run of the print call, then the next review after the merge; (b) also an eval case that is written and not run, as R-832 does | (a) | The run brief fixes the proof. R-832 wants a case for a prompt change that no free test proves. Here a case on the brief would pass on the old text too, because both sessions already write one, so it would prove nothing. No case can make a session raise a finding of its own on demand. Level: mechanics. Trade-off: local-prompt-proof -> next-real-review. Basis: BRIEF(the measure is read on the next review after the merge), R-928. |

## Test strategy

Each test slices one step with `sliceProse` and checks phrases with `assertIncludesAll`, both from
`test/helpers/region-slice.js`. No new file. A pin goes away with its sentence.

`test/review-fixer-prose.test.js` gains two constants, `STEP_1 = /^1\. \*\*Round 1 — full scope:\*\*/` and
`STEP_2 = /^2\. \*\*Normalize findings:\*\*/`, three tests, and four rows in `ANSWER_RULES`. Each pin is
the whole sentence.

| Part | Test title | Sentences it pins |
|---|---|---|
| 1 | Given step 1, when a reviewer is spawned in any cycle, then it carries a brief with the three parts | "Every reviewer, of this round and of each later cycle, also carries a brief that you write for this change." · "The brief says what the change does, in one or two sentences." · "It names the files and functions that carry the change." · "It names the limits that the design doc and its rulings already accept, so that no reviewer raises one again." |
| 1 | Given step 1, when the change has no design doc, then the brief says that no accepted limit is known | "With no design doc, it says that no accepted limit is known." |
| 1 | Given step 1, when the session writes the brief, then it does no review of its own | "Write it from the diff, the design doc and its rulings." · "Open no file to look for a defect, and name no finding of your own in it." |
| 2 | Given step 3, when the session raises a finding itself, then the rule is stated | "A finding you raise yourself gets its scope verdict before any fixer gets it." |
| 2 | Given step 3, when a finding of the session sits inside the diff scope, then the rule is stated | "Judge it by the rule that **Impact** names, even when its locus is inside the diff scope." |
| 2 | Given step 3, when a finding of the session stays in the round, then the rule is stated | "Inside that scope and not deferred, append it like a `FOUND` one." |
| 2 | Given step 3, when a finding of the session leaves the round, then the rule is stated | "append it like a `FOUND` one. Any other is an impact." |
| 2 | Given the run skill is not in the context, when the print call of the review fix step is run, then it prints the whole impacts invariant and nothing else | "When the run skill is not in the context, print that rule first:" |

The last test goes in `test/discovered-impacts.test.js`, which already slices the invariant. It reads the
command from the skill, runs it, and compares:

```js
const PRINT_CALL = /When the run skill is not in the context, print that rule first:\s+```\n(.+)\n\s+```/;

test('Given the run skill is not in the context, when the print call of the review fix step is run, then it prints the whole impacts invariant and nothing else', () => {
  const sut = read('skills', 'review', 'SKILL.md').match(PRINT_CALL);
  const invariant = sliceRegion(RUN_SKILL, /^- \*\*Impacts: fold or defer at discovery\*\*/, /^- \*\*Artifact is the handoff\*\*/);

  assert.ok(sut, 'expected the print call under its sentence');
  const result = execFileSync('bash', ['-c', sut[1]], { encoding: 'utf8', env: { PATH: process.env.PATH, CRAFT_ROOT: ROOT } });

  assert.strictEqual(result.trim(), invariant.trim());
});
```

The file imports `execFileSync` from `node:child_process`. The two region patterns now serve two tests of
the file: name them as constants.

`test/craft-root-shim.test.js`: the count of `skills/review/SKILL.md` goes from 5 to 6. It is the red test
of the shim form.

**Other readers of the skill.** `test/boundary-prose.test.js`, `test/decision-tokens.test.js`,
`test/fan-out-advisory.test.js` and `test/run-record.test.js` need no edit.
`test/security-invariant-prose.test.js` reads the agents only.

### Rehearsal

| Step, in a throwaway clone | Result |
|---|---|
| The pins on the old skill text | the eight tests above and the shim count are red |
| The pins on the new text, nine test files | 304 pass, 0 fail |
| `scripts/unpinned-sentences.sh` against the base | `UNPINNED: 0 of 12 added sentences survive` |

**Mutation.** No source file changes, so the mutation technique has nothing to judge.

**Evals.** `evals/reviewer-tests-findings` and `evals/reviewer-security-invariant` name a dimension and a
range. Neither states the carry list, so neither changes. Neither drives the review skill, so the owner
has no eval to run after the merge for this change.

**The measure is not part of this run.** The live plugin root is the main checkout, so the reviewers of
this run are spawned by the old text. Two facts are read on the next review after the merge: each reviewer
brief names the three parts, and no fixer is spawned for a finding of the session before its verdict.

## Out of scope

- **The workflow script and the spike branch.** The owner dropped the script. Nothing is merged from it.
- **The two test gaps the spike replayed**, `engine/src/run-state.js:278` and `scripts/run-ledger.sh:497`.
  They are a separate, test-only run.
- **The blind spot of the usage miner on workflow agents.** No workflow ships.
- **`passes` above 1, and a reviewer that writes its own findings file.** Nobody measured them.
- **A sentence that asks for the contract block in a standalone review.** No run shows a reviewer without
  it (row 1).
- **The craftory PRD.** Another workstream.
- **Removing the unpinned-sentences script.** The owner decides. This run reports its count.
- **`docs/contributing/design/security-invariant-first-cycle.md`.** It quotes the old carry list. A dated
  design doc stays as written.
