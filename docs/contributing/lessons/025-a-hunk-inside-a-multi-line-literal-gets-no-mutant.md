---
subjects:
  - engine/src/**/*.js
  - adapters/*/src/**/*.js
phases: [validation]
kind: trap
trigger: scoping a per-hunk mutation run when a changed hunk sits inside a literal or a statement that runs over several lines, only passes arguments, or adds a call to a condition
evidence:
  - engine/src/rulings.js:184-190
  - engine/src/hygiene-lint-core.js:83-89
  - skills/validation/SKILL.md:127-132
  - engine/src/run-progress.js:166
  - engine/test/run-progress.test.js:396
  - engine/src/run-state.js:279
  - engine/test/run-state.test.js:734
source: { run: doctrine-learning, phase: validation, date: 2026-12-22 }
status: active
supersedes: []
last-verified: 2026-12-26
---
# 025 — A hunk inside a multi-line literal gets no mutant

## Context

A per-hunk mutation run scopes one range per changed hunk. A change edits three lines in the middle of a template literal. The run is green and those lines were never mutated.

## Lesson

Stryker keeps a mutant only when all of it lies inside the range. A literal has one mutant, which spans the whole literal. A range that covers only some of its lines holds none, and the total count hides it: the other hunks still add up. The same holds for a loop body: its mutant runs to the closing brace.

## How to apply

- After the run, list the hunks that hold no mutant and read each one.
- For a hunk inside a multi-line literal, run again with the range starting at the literal's first line.
- For a hunk that changes the head of a loop, run again over the whole loop.
- Comments and imports hold no mutant: record that, do not widen them.
- No mutant swaps a call's arguments: replace each one by hand on a scratch copy and expect a red test.
- No mutant drops a call from an `&&` condition: replace it with `true` by hand and expect a red test.

## Evidence

`--mutate "engine/src/rulings.js:186-188"` instruments no mutant. `--mutate "engine/src/rulings.js:184-190"` instruments one `StringLiteral` mutant, killed. `skills/validation/SKILL.md:127-132` derives one range per changed hunk. `--mutate "engine/src/hygiene-lint-core.js:85-86"` instruments no mutant, though the `BlockStatement` mutant of the loop body starts on line 85. `--mutate "engine/src/hygiene-lint-core.js:83-89"` instruments five, that one included, all killed.

`engine/src/run-progress.js:166` passes three arguments to a pure function. A run over the whole calling function instruments 13 mutants, all killed, and none swaps an argument. Put `[]` in place of `ids` there and 31 of 31 tests stayed green. The test at `engine/test/run-progress.test.js:396` now fails on it.

`engine/src/run-state.js:279` keeps a record when its phase matches `&&` its text starts with the token. A run over it reports every mutant killed: Stryker swaps `startsWith` for `endsWith` and never drops the call. Put `true` in its place and every engine test stayed green, while the holder became `null`. The test at `engine/test/run-state.test.js:734` now fails on it.
