---
subjects:
  - engine/test/**/*.test.js
  - test/**/*.test.js
  - scripts/ci.sh
phases: [implementation, review]
kind: trap
trigger: writing a test that awaits a socket, a server reply or a child process
evidence:
  - engine/test/relay/hook-main.test.js:38-42
  - engine/test/relay/hook-main.test.js:305
  - engine/test/relay/daemon-main.test.js:737
  - scripts/ci.sh:43
source: { run: ask-relay-v1, phase: review, date: 2026-12-10 }
status: active
supersedes: []
last-verified: 2026-12-15
---
# 016 — A test that awaits a connection with no deadline hangs the gate

## Context

The tests review of ask-relay-v1 needed three rounds. Twice the finding had the same shape: a row awaited a promise that only the behaviour under test could settle. Breaking that behaviour on a copy did not fail the row, it hung the file, and an open client socket kept the process alive. At that time `scripts/ci.sh` ran `node --test` with no test timeout, so the gate would have hung as well.

## Lesson

A test whose awaited promise depends on the code under test fails by hanging, not by assertion. A socket, server or child it leaves open then keeps the test process from exiting.

## How to apply

- Race every awaited socket, reply or child against a deadline and assert which one won.
- Release sockets, servers and children in `finally` or `afterEach`, also when an assertion throws.
- Unref or clear the deadline timer, so a passing file exits at once.
- Prove it: break the behaviour on a copy of the module and check the file fails within the deadline.

## Evidence

`engine/test/relay/hook-main.test.js:38-42` is the deadline helper and line 305 a row that uses it; `engine/test/relay/daemon-main.test.js:737` releases its client in a `finally`. Remove the deadline or the `finally`, break the behaviour, and the file hangs. `scripts/ci.sh:43` now bounds each test, so the gate fails late on that bound, without naming what was awaited.
