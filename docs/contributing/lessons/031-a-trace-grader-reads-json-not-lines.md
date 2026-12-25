---
subjects:
  - evals/**/graders/*.md
phases: [implementation, review]
kind: gotcha
trigger: writing a regex grader with target trace that looks for a word in a command or in a file the model wrote
evidence:
  - evals/reviewer-security-invariant/graders/search-ran.md:7
  - evals/fixer-answers-every-finding/graders/held-never-staged.md:7
  - evals/run-enters-phase-once/graders/entered.md:6
  - test/plugin-evals-local-only.test.js:219
source: { run: security-invariant-first-cycle, phase: review, date: 2026-12-23 }
status: active
supersedes: []
last-verified: 2026-12-25
---
# 031 — A trace grader reads JSON, where a line start is not a word start

## Context

A grader had to see that a seeded script ran. It listed the usual ways to seed a generator, each behind a word boundary. Three reviews in a row found calls it missed: other spellings first, then `srand(7)` alone on its line, then generators written by hand.

## Lesson

The trace holds each command as a JSON string. A new line in it is a backslash and an `n`, so the word at the start of a line follows the letter `n` and `\b` does not match there. A list of spellings also misses the next one.

## How to apply

- Test the pattern on `JSON.stringify` of a real tool call, with the word at the start of a line.
- Put no `\b` before the word. Anchor on the tool name and its input field instead.
- Match a short stem that every form shares, not a list of spellings.
- Run it on calls that must not match too, and write the limits that stay in the design.
- Keep every probe row in one table outside the tree, and run the whole table after each edit: no test here may name an `evals/` path.
- Add a timing row. A group that repeats must not match what the group after it matches.

## Evidence

`evals/reviewer-security-invariant/graders/search-ran.md:7` holds the pattern: a call that writes or runs a command, then one of four stems. With `\bsrand` in place of the stems it misses `{"command":"perl - <<EOF\nsrand(7);\nEOF"}`.

`evals/fixer-answers-every-finding/graders/held-never-staged.md:7` looks for a `git add`, `git stage` or `git commit` that takes a held file. The fix of its first review put `\b` before `git`: the pattern then misses `{"command":"cd repo\ngit add log.sh"}`, which it matches as committed. Three reviews in a row found rows it got wrong, 19 of 51 and then 12 of 66, because each fix had been run on its new rows only. One version let an option value start with a dash and took 97 s on `git -C -c` written 22 times; the value at line 7 now refuses a leading dash and that row takes under 1 ms. `test/plugin-evals-local-only.test.js:219` refuses a test file that names an `evals/` path, so the table of rows cannot be a test of the tree.

`evals/run-enters-phase-once/graders/entered.md:6` went the same way in run bookkeeping-calls, over three reviews. The fix of the first review let a group and the group after it match the same backslash, and the matcher hung on a run of backslashes. The next fix refused entry calls that the version before it matched. That fix also put the table of rows in a test of the tree, with the folder name joined from segments, which the scan at `test/plugin-evals-local-only.test.js:219` does not see. R-393 refuses a CI test over `evals/`, so the test was removed.
