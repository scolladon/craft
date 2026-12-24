---
subjects:
  - contracts/*.md
  - skills/*/SKILL.md
  - agents/*.md
  - templates/*.md
phases: [design]
kind: gotcha
trigger: designing a change that adds or replaces a contract line or a skill line that encodes a decision procedure
evidence:
  - docs/contributing/DOD.md:52-54
  - docs/contributing/design/doctrine-learning.md:62-75
  - templates/design.md
source: { run: doctrine-learning, phase: validation, date: 2026-12-22 }
status: active
supersedes: []
last-verified: 2026-12-24
---
# 026 — A design that adds a standing rule says why a fact would not suffice

## Context

The Definition of Done asks every new standing rule to state why one missing fact would not have sufficed. The design template has no heading for it. The design doc of a change that replaced two rules said nothing, and the gap showed only at validation.

## Lesson

The criterion is checked at the end and written at the start. A designer who does not know it leaves it out, and the validation phase then finds an unmet criterion on a finished change.

## How to apply

- When the design adds or replaces a contract or skill rule, add a section named for the criterion.
- Name the one fact considered, and say why it would not change the outcome.
- Then one row per rule: the rule, and why a fact does not suffice.
- A change with no standing rule writes nothing: the criterion does not apply.

## Evidence

`docs/contributing/DOD.md:52-54` is the criterion. `templates/design.md` holds no line about it. `docs/contributing/design/doctrine-learning.md:62-75` is the section, written after the validation phase found it missing.
