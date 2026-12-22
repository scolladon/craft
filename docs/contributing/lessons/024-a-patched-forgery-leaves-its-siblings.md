---
subjects:
  - engine/src/precedents.js
  - engine/src/rulings.js
  - engine/src/doctrine.js
phases: [implementation, review]
kind: trap
trigger: fixing a reviewer-proven way to forge a result from a rule that reads the rulings register
evidence:
  - engine/test/precedents.test.js:775-794
  - engine/src/precedents.js:225-229
source: { run: doctrine-learning, phase: review, date: 2026-12-22 }
status: active
supersedes: []
last-verified: 2026-12-22
---
# 024 — A patched forgery leaves its siblings until the invariant is tested

## Context

A reviewer proves a register shape that forges a doctrine promotion. The fix refuses that shape. The next cycle proves a sibling, and one fix opens a new hole.

## Lesson

A refusal closes one shape, and the rule stays wrong for the others. Three cycles went to variants of one hole because the invariant was stated only at the third. Once it was a property test over seeded random registers, the remaining shapes and the regression showed in seconds.

## How to apply

- Before the fix, write the invariant the forgery breaks, in one sentence.
- Pin it with a property test over seeded random registers, beside the case rows.
- Run that search before asking for the next review cycle.
- Prefer the rule that makes the forged shape harmless over one more refusal.

## Evidence

`engine/test/precedents.test.js:775-794` holds the two properties: a promotion names the pick of the owner's latest ruling on its key, and its lines qualify as the evidence of an entry. `engine/src/precedents.js:225-229` is the rule they pin. Replace its last line with `return pick;` and the first property fails.
