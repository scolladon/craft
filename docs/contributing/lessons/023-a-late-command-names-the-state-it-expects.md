---
subjects:
  - scripts/run-ledger.sh
  - skills/run/SKILL.md
  - skills/run/rebuild.md
  - skills/run/resolve.md
  - hooks/progress/boundary.ts
phases: [design, implementation, review]
kind: trap
trigger: adding a command that advances shared state and that a second or late caller can run
evidence:
  - scripts/run-ledger.sh:481-486
  - scripts/run-ledger.sh:490-496
  - test/run-ledger-cross.test.js:231
source: { run: phase-boundary, phase: review, date: 2026-12-15 }
status: active
supersedes: []
last-verified: 2026-12-25
---
# 023 — A command that can arrive late names the state it expects

## Context

`cross <run-id>` took whichever boundary was pending when it ran. The claim was atomic, so each boundary
was crossed once. A session that had left the run at one split could still take a later boundary that
another session had yielded, and walk on with its own approvals. Review reproduced it as a HIGH. The
next cycle found the same gap in the rebuild text, for a joiner whose session id is empty.

## Lesson

An atomic claim proves that one caller wins. It does not prove that the right caller wins, or that the
caller meant this state. "Whatever is pending" is resolved when the command runs, not when the caller
decided.

## How to apply

- Make the caller name the state it was told to advance, and refuse when the current one differs.
- When only the current holder may go on, compare the holder too, and refuse an empty identity.
- Test the late caller: advance the state once more, then replay the old command and expect a refusal.
- Apply the same check to every reader that decides from that state, prose instructions included.

## Evidence

`require_pending_boundary` at `scripts/run-ledger.sh:481-486` compares the named boundary and
`require_holding_session` at `:490-496` the session. The test at `test/run-ledger-cross.test.js:231` leaves
the run at a later boundary and fails when the name check is dropped.
