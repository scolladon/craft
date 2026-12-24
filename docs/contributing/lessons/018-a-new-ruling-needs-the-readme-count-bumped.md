---
subjects:
  - docs/contributing/RULINGS.md
  - README.md
phases: [decisions, implementation]
kind: trap
trigger: appending a line to the rulings register
evidence:
  - README.md:230
  - engine/src/readme-drift-main.js:141
  - engine/test/readme-drift-main.test.js:304
source: { run: relay-driven-session, phase: implementation, date: 2026-12-11 }
status: active
supersedes: []
last-verified: 2026-12-24
---
# 018 — A new ruling needs the README rulings count bumped

## Context

During relay-driven-session the decisions phase appended five rulings, one commit each. The README states the number of rulings, and the readme-drift check compares that number with the register. Nothing failed until the first code part ran the full gate. It went red on a test the part had not touched, and the part stopped without committing.

## Lesson

The README count is a second copy of the register's length. The register lint passes on a new line. Only readme-drift, inside the full gate, sees the mismatch. The decisions phase runs no full gate, so the red surfaces later, in a phase that did not cause it.

## How to apply

- When a commit appends a ruling, bump the `[N rulings]` count in `README.md` in the same commit.
- After the last ruling commit, run `node engine/bin/readme-drift.js`: it must print nothing.
- When a part's gate is red on `readme-drift-main.test.js` and the part touched no doc, look at the register first.

## Evidence

`README.md:230` holds the count. `engine/src/readme-drift-main.js:141` builds the finding `rulings-counts: … claims N, register holds M`. `engine/test/readme-drift-main.test.js:304` is the test that fails. Append a line to the register without touching the README, then run `node engine/bin/readme-drift.js`: it exits 1 with that finding.
