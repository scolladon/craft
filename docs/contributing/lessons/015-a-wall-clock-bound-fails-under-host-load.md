---
subjects:
  - engine/test/**/*.test.js
  - test/**/*.test.js
phases: [implementation, review, validation]
kind: trap
trigger: a gate goes red on a timing assertion while the machine is busy with other work
evidence:
  - engine/test/guards/helpers/timed.js:8
  - engine/test/manifest.test.js:4023
  - engine/test/findings.test.js:823
source: { run: ask-relay-v1, phase: implementation, date: 2026-12-10 }
status: active
supersedes: []
last-verified: 2026-12-26
---
# 015 — A wall-clock bound in a test fails when the host is loaded

## Context

During ask-relay-v1 the full gate went red several times on two tests the change did not touch. One asserts a parse finishes under 3000 ms and took 3468 to 3808 ms while the load average was about 72. The other asserts a time ratio between two input sizes. Another project's mutation run was using the machine. Each test passed when run alone or once the load dropped, with no source change.

## Lesson

A test that asserts elapsed time measures the machine as well as the code. A ratio of two timings taken on the same loaded machine flakes too: the two measurements do not slow down equally.

## How to apply

- When the only red line is a timing assertion, check `uptime` and re-run that file alone two or three times.
- A pass alone with no tracked-source change is an environmental red: re-run the gate once.
- Never widen the bound or touch the code under test to clear it.
- In a new test, assert an operation count, an injected clock or process CPU time, not elapsed time.
- Run heavy jobs one at a time and under `nice`.

## Evidence

`engine/test/manifest.test.js:4023`, the row "Given tool names 12x apart in length", is a ratio check on wall time. Run it while a mutation run occupies every core: it fails. Run it alone: it passes. The guard tests failed the same way on a 3000 ms bound; `engine/test/guards/helpers/timed.js:8` now holds that bound against process CPU time, which a loaded host does not stretch.

`engine/test/findings.test.js:823` is a second ratio check. It failed once in a full gate at a load of 7 under `nice -n 19` (ratio 24 against a limit of 20, on samples under one millisecond) and passed 3 of 3 alone, with no source change. It failed once more in a full gate of the review-fixer run, while another project's jobs held the machine, and the single re-run was green.
