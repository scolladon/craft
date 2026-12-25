---
subjects:
  - hooks/*.sh
  - scripts/*.sh
  - test/reorient-print-call.test.js
phases: [implementation, review]
kind: trap
trigger: testing a function that quotes or escapes text with seeded random inputs, or with one input that joins every special character
evidence:
  - test/reorient-print-call.test.js:31-36
  - test/reorient-print-call.test.js:146
  - hooks/reorient-after-compact.sh:57-60
source: { run: skill-context-split, phase: review, date: 2026-12-25 }
status: active
supersedes: []
last-verified: 2026-12-25
---
# 035 — One input that joins every special character tests one form of a quoting function

## Context

A property test drew 16 folder names from a list of fragments with a fixed seed, and pasted the quoted word into a shell. A review showed that a seed can miss a fragment. The first fix added one name that joined every fragment. With the hook changed to leave `;`, `|` and `<` unquoted, every test still passed.

## Lesson

`printf '%q'` has two forms. It puts a backslash before a special character, but one tab in the word switches the whole word to the `$'…'` form. The joined name held a tab, so the backslash form of the other characters was never written, and a break in that form stayed unseen. A seeded draw has the same gap from the other side: it may never draw the fragment at all.

## How to apply

- Add one input per fragment, with the fragment alone between two plain letters.
- Keep the seeded draw as an addition: it covers the combinations.
- Do not join every fragment into one input: one character can change the form of the whole output.
- Prove it: break the function for one fragment on a copy of the tree and expect a red test.

## Evidence

`test/reorient-print-call.test.js:31-36` builds `FRAGMENT_ROOTS`, one name per fragment, and the test at line 146 pastes each one. With `shell_word` of `hooks/reorient-after-compact.sh:57-60` changed to leave `;`, `|` and `<` unquoted, that test fails. The version with one joined name passed 7 of 7 on the same change.
