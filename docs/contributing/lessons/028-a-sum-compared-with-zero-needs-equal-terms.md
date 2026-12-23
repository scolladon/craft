---
subjects:
  - engine/src/**/*.js
  - adapters/*/src/**/*.js
phases: [implementation, review]
kind: trap
trigger: testing a count built by adding several lengths that the code only compares with zero
evidence:
  - engine/src/owner-hint-main.js:54-55
  - engine/test/owner-hint-main.test.js:127-141
source: { run: doctrine-user-level, phase: validation, date: 2026-12-22 }
status: active
supersedes: []
last-verified: 2026-12-23
---
# 028 — A sum compared with zero needs a case with equal terms

## Context

A function adds three list lengths and asks whether the total is zero. Its tests cover each list alone, and all lists empty. A mutation run turns one `+` into `-` and every test still passes.

## Lesson

With one list filled, a flipped sign changes the total and never makes it zero. Only equal counts on both sides of the flipped sign cancel out. With one rule and one refused line the mutant reads zero, and the function reports an empty file.

## How to apply

- For a sum that is only compared with zero, add one case per `+` where both sides are equal and not zero.
- Assert the whole output of that case, so the wrong branch shows.
- Or test each list for emptiness and drop the sum.

## Evidence

`engine/src/owner-hint-main.js:54-55` adds the three lengths and compares the total with zero. `engine/test/owner-hint-main.test.js:127-141` holds the two cases with equal counts. Replace either `+` on line 54 with `-` and one of them fails.
