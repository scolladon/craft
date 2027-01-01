---
subjects:
  - engine/src/**/*.js
  - scripts/*.sh
phases: [review, validation]
kind: trap
trigger: a review fix makes a reader refuse input it accepted when the acceptance check was run
evidence:
  - docs/contributing/design/unpinned-sentences.md:60-63
source: { run: unpinned-sentences, phase: validation, date: 2026-12-27 }
status: active
supersedes: []
last-verified: 2027-01-01
---
# 040 — A review fix can refuse the input of the acceptance check

## Context

The acceptance check of a script was a real commit: 30 survivors out of 91 sentences. It passed at the end of the implementation. A security fix of the review then made the hook reader refuse every format that is not one plain quoted string. The gate stayed green, and two later review cycles saw nothing.

## Lesson

The fixtures of a test suite hold the forms its author thought of. The commit of the acceptance check held one more, an apostrophe between two quoted parts, and the fixed script refused the whole commit. Only a second run of the check showed it.

## How to apply

- Run the acceptance check again after the last fix of the review, on the same real input.
- Before a reader gets stricter, run it over every real file it reads today, and over the input of the acceptance check.
- When the refusal is right, write in the design which measured inputs it now refuses.

## Evidence

`docs/contributing/design/unpinned-sentences.md:60-63` names the two measured commits that the shipped script refuses, and the quoted form that it stopped reading. The script is no longer in the tree. It is in the tree of `809c2ac9`: run that `scripts/unpinned-sentences.sh` in a checkout of `bbe87e9e` and it exits 1 on line 75 of `hooks/reorient-after-compact.sh`.
