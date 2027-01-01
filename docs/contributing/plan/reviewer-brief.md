# Plan — reviewer-brief

> Source: design doc `docs/contributing/design/reviewer-brief.md` · Rulings R-946 to R-952
> Two parts, in order: both edit the same skill and the same test file.

## Decisions taken by this plan

- **The text and the tests below were rehearsed** in a throwaway clone: every RED fails for the reason
  given, every GREEN passes, and the unpinned-sentences script counts 0 of 12. Copy the blocks as they
  are. Do not re-word a sentence: the tests pin each one whole.
- **Public surface: none.** No exported symbol, command, engine module or eval is added.
- **Why two parts share two files.** The design settles two parts, each with its own commit: they bind two
  independent rules, in step 1 and in step 3, and each one can be reverted alone.
- **No part touches** CHANGELOG.md, docs/contributing/RULINGS.md, the design doc, this plan, `evals/` or
  the adapters.

| Requirement | Part |
|---|---|
| R1, R2, R3, R4 | 1 |
| R5, R6 | 2 |
| R7 | 1 and 2; counted after the commit of 2 |
| R8 | 1 and 2: test/skill-text.test.js is in both gates |

## Part 1 — The brief, in step 1 of the review skill

### Context

Files edited:

- `skills/review/SKILL.md`
- `test/review-fixer-prose.test.js`

**What the change does.** The review skill tells the session what each reviewer prompt carries. It now
also asks for a brief written for the change, with three parts: what the change does, what carries it,
the limits already accepted.

**The skill text.** Step 1 starts at line 36 (`1. **Round 1 — full scope:**`) and step 2 at line 47
(`2. **Normalize findings:**`). Only line 43 changes. Lines 42 to 44 today:

```
   the working directory; the diff scope; the design doc path (if any); global +
   review-phase `context:` files verbatim. Perf
   calibrates to the diff — zero findings legitimate. Tests dimension: do NOT run the executing-harness techniques (a dedicated phase owns
```

**Helpers**, already imported at line 6 of the test file from test/helpers/region-slice.js (read-only):

- sliceProse(content, start, end) returns the text from the first line that matches the RegExp start to
  the line before the next one that matches the RegExp end. Each whitespace run becomes one space, so a
  wrapped sentence matches as one phrase. A start or an end that is not found fails the test.
- assertIncludesAll(sut, phrases) fails with `missing: <phrase>` on the first phrase that sut lacks.

The constant `review`, already in the test file, holds the text of the skill.

**Limits.** No phase, ruling or backlog reference in the skill text or in the tests. test/skill-text.test.js
(read-only) keeps the entry of the review phase under 28,000 characters; the change fits.

### TDD steps

**RED.** In `test/review-fixer-prose.test.js`, add these two constants just above
`const STEP_3 = /^3\. \*\*Triage, then one fixer:\*\*/;` (line 20):

```js
const STEP_1 = /^1\. \*\*Round 1 — full scope:\*\*/;
const STEP_2 = /^2\. \*\*Normalize findings:\*\*/;
```

Then add these three tests just above the test titled `Given step 3, when the triage is read, then a
finding is judged from its text`:

```js
test('Given step 1, when a reviewer is spawned in any cycle, then it carries a brief with the three parts', () => {
  const sut = sliceProse(review, STEP_1, STEP_2);

  assertIncludesAll(sut, [
    'Every reviewer, of this round and of each later cycle, also carries a brief that you write for this change.',
    'The brief says what the change does, in one or two sentences.',
    'It names the files and functions that carry the change.',
    'It names the limits that the design doc and its rulings already accept, so that no reviewer raises one again.',
  ]);
});

test('Given step 1, when the change has no design doc, then the brief says that no accepted limit is known', () => {
  const sut = sliceProse(review, STEP_1, STEP_2);

  assertIncludesAll(sut, ['With no design doc, it says that no accepted limit is known.']);
});

test('Given step 1, when the session writes the brief, then it does no review of its own', () => {
  const sut = sliceProse(review, STEP_1, STEP_2);

  assertIncludesAll(sut, [
    'Write it from the diff, the design doc and its rulings.',
    'Open no file to look for a defect, and name no finding of your own in it.',
  ]);
});
```

Run `node --test test/review-fixer-prose.test.js`. Exactly these three tests fail, because step 1 closes
its carry list after the `context:` files and asks for no brief:

- `missing: Every reviewer, of this round and of each later cycle, also carries a brief that you write for this change.`
- `missing: With no design doc, it says that no accepted limit is known.`
- `missing: Write it from the diff, the design doc and its rulings.`

**GREEN.** In `skills/review/SKILL.md`, replace line 43 (the one that ends with `verbatim. Perf`) with
these seven lines. The lines around it stay as they are.

```
   review-phase `context:` files verbatim.
   Every reviewer, of this round and of each later cycle, also carries a brief that you write for
   this change. The brief says what the change does, in one or two sentences. It names the files and
   functions that carry the change. It names the limits that the design doc and its rulings already
   accept, so that no reviewer raises one again. With no design doc, it says that no accepted limit
   is known. Write it from the diff, the design doc and its rulings. Open no file to look for a
   defect, and name no finding of your own in it. Perf
```

The last word `Perf` starts the sentence that goes on at the next line (`calibrates to the diff`).

**REFACTOR.** None.

### Gate

```
node --test test/review-fixer-prose.test.js test/skill-text.test.js && bash scripts/static-lints.sh
```

### Commit

`feat(review): ask for a brief written for the change`

## Part 2 — The verdict on a finding of the session, in step 3 of the review skill

### Context

Files edited:

- `skills/review/SKILL.md`
- `test/review-fixer-prose.test.js`
- `test/discovered-impacts.test.js`
- `test/craft-root-shim.test.js`

**What the change does.** A finding that the session raises itself gets its scope verdict before any
fixer gets it. The rule that judges it is a bullet of the run skill, **Impacts: fold or defer at
discovery**. A review run alone does not hold the run skill, so the review skill now gives a command that
prints that one bullet.

**The skill text, once Part 1 is in.** Part 1 added six lines, so the line numbers below count them.
The **Impact** bullet of step 3 is lines 76 to 78:

```
   - **Impact.** A finding whose locus is outside the review's diff scope is an impact, not an
     actionable finding: it gets its verdict under the run skill invariant **Impacts: fold or
     defer at discovery**.
```

The `FOUND` and `HELD` bullets of **Answers** are lines 132 to 134:

```
     - `FOUND`: Append it at the end of the cycle's findings file: it counts for convergence, and from
       then on its id is its place in that file.
     - `HELD`: step 5, before any other fixer of the round.
```

**The command.** scripts/skill-text.sh (read-only, no edit) run with the argument `run` prints
skills/run/SKILL.md. The `awk` filter keeps the lines from the title of the bullet to the line before the
next top-level bullet. The prefix `${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/` is the form every skill uses.
`test/craft-root-shim.test.js` counts it per file. Line 31 today:

```js
  { file: 'skills/review/SKILL.md', count: 5 },
```

**`test/discovered-impacts.test.js` today:**

- line 5: `const path = require('node:path');`, then the import of sliceProse, sliceRegion and TO_END from
  test/helpers/region-slice.js;
- `ROOT` is the repository root; `read(...segments)` reads a file under it as text;
- line 89: `const RUN_SKILL = readRunSkill('core');`, the text of skills/run/SKILL.md;
- line 92, the only use of the two region patterns:
  `const sut = sliceProse(RUN_SKILL, /^- \*\*Impacts: fold or defer at discovery\*\*/, /^- \*\*Artifact is the handoff\*\*/);`

**Helpers** of test/helpers/region-slice.js (read-only):

- sliceRegion(content, start, end) returns the raw lines from the first match of start to the line before
  the next match of end. sliceProse does the same, then turns each whitespace run into one space.
- assertIncludesAll(sut, phrases) fails with `missing: <phrase>` on the first phrase that sut lacks.

**`test/review-fixer-prose.test.js`:** `ANSWER_RULES` is a table of `[when, phrase]` rows. A loop below it
makes one test per row, titled `Given step 3, when <when>, then the rule is stated`, over the text of
step 3. A new row is a new test. No new constant is needed there.

**Limits.** No phase, ruling or backlog reference in the skill text or in the tests.
test/skill-text.test.js (read-only) keeps the entry of the review phase under 28,000 characters.

### TDD steps

**Cycle 1 — the print call.**

RED, two edits.

1. In `test/craft-root-shim.test.js`, line 31 becomes:

```js
  { file: 'skills/review/SKILL.md', count: 6 },
```

2. In `test/discovered-impacts.test.js`, add this import just below `const path = require('node:path');`:

```js
const { execFileSync } = require('node:child_process');
```

Add three constants just below `const RUN_SKILL = readRunSkill('core');`:

```js
const IMPACTS_INVARIANT = /^- \*\*Impacts: fold or defer at discovery\*\*/;
const HANDOFF_INVARIANT = /^- \*\*Artifact is the handoff\*\*/;
const PRINT_CALL = /When the run skill is not in the context, print that rule first:\s+```\n(.+)\n\s+```/;
```

The existing test just below uses the first two in place of its literals:

```js
  const sut = sliceProse(RUN_SKILL, IMPACTS_INVARIANT, HANDOFF_INVARIANT);
```

Add this test just below the one titled `Given the review fix step, when read, then an out-of-scope
finding is an impact`:

```js
test('Given the run skill is not in the context, when the print call of the review fix step is run, then it prints the whole impacts invariant and nothing else', () => {
  const sut = read('skills', 'review', 'SKILL.md').match(PRINT_CALL);
  const invariant = sliceRegion(RUN_SKILL, IMPACTS_INVARIANT, HANDOFF_INVARIANT);

  assert.ok(sut, 'expected the print call under its sentence');
  const result = execFileSync('bash', ['-c', sut[1]], { encoding: 'utf8', env: { PATH: process.env.PATH, CRAFT_ROOT: ROOT } });

  assert.strictEqual(result.trim(), invariant.trim());
});
```

Run `node --test test/discovered-impacts.test.js test/craft-root-shim.test.js`. Exactly two tests fail,
because **Impact** names the rule and gives no command to print it:

- the new test: `expected the print call under its sentence`;
- the shim count of `skills/review/SKILL.md`: `5 !== 6`.

GREEN. In `skills/review/SKILL.md`, the last line of the **Impact** bullet (`defer at discovery**.`) is
replaced by these four lines:

````
     defer at discovery**. When the run skill is not in the context, print that rule first:
     ```
     "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" run | awk '/^- \*\*/ { on = /Impacts: fold or defer/ } on'
     ```
````

Run the same command: both are green.

**Cycle 2 — the verdict.**

RED. In `test/review-fixer-prose.test.js`, add these four rows to `ANSWER_RULES`, just above the row
`['a dirty file has no held line', 'never goes into a commit of yours'],`:

```js
  ['the session raises a finding itself', 'A finding you raise yourself gets its scope verdict before any fixer gets it.'],
  ['a finding of the session sits inside the diff scope',
    'Judge it by the rule that **Impact** names, even when its locus is inside the diff scope.'],
  ['a finding of the session stays in the round', 'Inside that scope and not deferred, append it like a `FOUND` one.'],
  ['a finding of the session leaves the round', 'append it like a `FOUND` one. Any other is an impact.'],
```

Run `node --test test/review-fixer-prose.test.js`. Exactly these four rows fail, each with `missing:` and
its phrase, because **Answers** covers only what the fixer hands back.

GREEN. In `skills/review/SKILL.md`, add this bullet between the `FOUND` bullet and the `HELD` bullet of
**Answers**:

```
     - A finding you raise yourself gets its scope verdict before any fixer gets it. Judge it by the
       rule that **Impact** names, even when its locus is inside the diff scope. Inside that scope and
       not deferred, append it like a `FOUND` one. Any other is an impact.
```

Run the same command: all green.

**REFACTOR.** None beyond the two region constants of cycle 1.

### Gate

```
node --test test/review-fixer-prose.test.js test/discovered-impacts.test.js test/craft-root-shim.test.js test/skill-text.test.js && bash scripts/static-lints.sh
```

After the commit, one check that is not a gate. The script reads the head commit in a clone of its own:

```
bash scripts/unpinned-sentences.sh main 2>&1 | tail -15
```

Expected last line: `UNPINNED: 0 of 12 added sentences survive`, then the two shas. Report that line in the
handback. A line `nice: setpriority: Operation not permitted` is harmless.

### Commit

`feat(review): judge a finding of the session before a fixer gets it`
