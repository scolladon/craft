---
subjects:
  - engine/src/relay/hook-main.js
  - engine/test/relay/hook-main.test.js
  - engine/test/ask-hook-main.test.js
phases: [planning, implementation, review]
kind: trap
trigger: passing a deadline or delay down to setTimeout through an optional parameter
evidence:
  - engine/src/relay/hook-main.js:128
  - engine/test/relay/hook-main.test.js:802
  - engine/test/ask-hook-main.test.js:232
source: { run: relay-project-optin, phase: implementation, date: 2026-12-15 }
status: retired
supersedes: []
last-verified: 2026-12-15
---
# 022 — An omitted timer delay fires at once

## Context

A hook took its register deadline as a parameter, and every unit test passed one. The caller that ships did not. `setTimeout(fn, undefined)` waits about one millisecond, so the deadline nearly always beat the daemon's reply. Every unit test was green. The first test through the real program failed in about 5 runs of 6, with a timeout message that pointed at the daemon.

## Lesson

A missing delay is not an error and not "no deadline": it is the shortest one. The failure is intermittent and blames the other side.

## How to apply

- Give the delay its default where the timer is armed, not in one of the callers.
- Test the call with the delay left out, and assert the delay the timer received.
- Run the shipped entry point once end to end: unit tests that inject the delay cannot see this.

## Evidence

`engine/src/relay/hook-main.js:128` holds the default. `engine/test/relay/hook-main.test.js:802` leaves the delay out and asserts 5000 ms. `engine/test/ask-hook-main.test.js:232` goes through the shipped caller against a server that answers after 100 ms.
