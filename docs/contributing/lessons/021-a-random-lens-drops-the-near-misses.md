---
subjects:
  - engine/src/relay-opt-in.js
  - engine/test/relay-opt-in.test.js
phases: [implementation, review]
kind: trap
trigger: replacing a fixed sample of test values by a seeded random generator
evidence:
  - engine/test/relay-opt-in.test.js:62-66
  - engine/src/relay-opt-in.js
source: { run: relay-project-optin, phase: review, date: 2026-12-15 }
status: retired
supersedes: []
last-verified: 2026-12-15
---
# 021 — A random lens drops the near misses a fixed sample held

## Context

A test of an exact-match check listed 16 values by hand, two of them the accepted word with a space before or after it. A review asked for the house conventions, and the rewrite replaced the list by 500 seeded random strings over the same letters. All tests stayed green. None of the 500 strings held the accepted word, so a check that trimmed its input passed every test. The next review cycle caught it.

## Lesson

Random values over an alphabet almost never land next to the one accepted value. A lens shows that far values are refused. Only named near misses show that the match is exact.

## How to apply

- List what the old sample covered before replacing it, and keep each near miss by name.
- For an exact match, name the padded, recased and extended forms of the accepted value.
- Keep the random tail as an addition, never as the replacement.
- Prove the rewrite: loosen the check on a temp copy (trim, lower-case, prefix) and watch a test fail.

## Evidence

`engine/test/relay-opt-in.test.js:62-66` runs the padded forms beside the random ones. With `relayProblem` in `engine/src/relay-opt-in.js` changed to trim its input, three tests now fail; before the padded forms came back, none did.
