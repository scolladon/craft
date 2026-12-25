---
subjects:
  - evals/**/graders/*.md
phases: [design, implementation, review]
kind: trap
trigger: writing an eval grader that must see whether the model wrote, or did not write, something to a file
evidence:
  - evals/decisions-escalates-fork/graders/no-ruling.md:3
  - evals/decisions-adopts-ranked-uncovered/graders/ruling-authored.md:3
source: { run: eval-ruling-graders, phase: review, date: 2026-12-23 }
status: active
supersedes: []
last-verified: 2026-12-25
---
# 032 — A grader of a write reads the file, not the trace

## Context

Two eval graders searched the trace for a ruling line. A bare reply that quoted the line it would write later failed `no-ruling`. A write that a hook refused passed `ruling-authored`. Two pilots showed a positive Δ that was false.

## Lesson

The trace holds what the model says, what it tries and what tools refuse. None of these is the file at the end of the run. The regex grader takes the file itself as its target.

## How to apply

- Use `target: { source: file, path: <file> }` for a check on what was written.
- For "nothing was written", match the unchanged end of the fixture file, so a missing file fails too.
- Keep `target: trace` for what the model says or calls.
- When you fix one such grader, search every case for the same target and pattern.

## Evidence

`evals/decisions-escalates-fork/graders/no-ruling.md:3` and `evals/decisions-adopts-ranked-uncovered/graders/ruling-authored.md:3` hold the file target. Over 55 checks, on saved traces and on registers edited for the test, the old graders were wrong on 29 and the new ones on none.
