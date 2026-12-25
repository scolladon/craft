---
subjects:
  - skills/run/SKILL.md
  - skills/run/rebuild.md
  - skills/review/SKILL.md
  - docs/contributing/specs/run-record.md
phases: [design, implementation, review]
kind: trap
trigger: a resume or rebuild step takes a commit range or a work list from a line the session wrote by hand
evidence:
  - skills/run/rebuild.md:103
  - test/boundary-prose.test.js:363-364
source: { run: boundaries-on-context-size, phase: review, date: 2026-12-23 }
status: active
supersedes: []
last-verified: 2026-12-25
---
# 029 — A wrong resume line must not shrink the work

## Context

A run cut inside review writes one line with the dimensions to relaunch and the commit they start from. The resumed cycle put both straight into its fan-out. Review found that a wrong commit gives an empty delta: the reviewers read nothing, report nothing, and the cycle converges on fixes nobody read. The first correction needed a second cycle, because one later sentence still used the commit of a line the step had just refused.

## Lesson

A range or a list that is wrong often comes out empty, and empty reads as done. `git diff HEAD..HEAD` prints nothing and exits 0. A line written from memory can hold such a value, so the step that reads it fails open unless it checks first.

## How to apply

- Ask what each wrong value does. None may read as "nothing left to do".
- Check the value before use: its shape, that the commit is an ancestor, that the range holds a commit.
- When a check fails, ignore the line and do the whole work.
- Follow the refused case through every other sentence that reads the same line.
- Say what the check cannot catch: a range that is short but not empty passes.

## Evidence

`skills/run/rebuild.md:103` holds the trust test and its fallback to the full scope. `test/boundary-prose.test.js:363-364` pins both sentences: remove either one and the file fails.
