---
subjects:
  - engine/src/**/*.js
  - adapters/*/src/**/*.js
phases: [validation]
kind: trap
trigger: scoping a per-hunk mutation run when a changed hunk sits inside a multi-line string or template literal
evidence:
  - engine/src/rulings.js:184-190
  - skills/validation/SKILL.md:127-132
source: { run: doctrine-learning, phase: validation, date: 2026-12-22 }
status: active
supersedes: []
last-verified: 2026-12-22
---
# 025 — A hunk inside a multi-line literal gets no mutant

## Context

A per-hunk mutation run scopes one range per changed hunk. A change edits three lines in the middle of a template literal. The run is green and those lines were never mutated.

## Lesson

Stryker keeps a mutant only when it starts inside the range. A literal has one mutant, at its first line. A range that begins further down holds none, and the total count hides it: the other hunks still add up.

## How to apply

- After the run, list the hunks that hold no mutant and read each one.
- For a hunk inside a multi-line literal, run again with the range starting at the literal's first line.
- Comments, imports and plain calls hold no mutant: record that, do not widen them.

## Evidence

`--mutate "engine/src/rulings.js:186-188"` instruments no mutant. `--mutate "engine/src/rulings.js:184-190"` instruments one `StringLiteral` mutant, killed. `skills/validation/SKILL.md:127-132` derives one range per changed hunk.
