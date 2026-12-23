---
subjects:
  - agents/reviewer.md
  - skills/review/SKILL.md
  - engine/test/**/*.differential.test.js
phases: [design, implementation, review]
kind: trap
trigger: a seeded search or a differential test compares a reader with a reference program and reports no counter-example
evidence:
  - evals/reviewer-security-invariant/fixture-head/show-env.sh
  - agents/reviewer.md:35-39
  - test/security-invariant-prose.test.js:64
source: { run: security-invariant-first-cycle, phase: review, date: 2026-12-23 }
status: active
supersedes: []
last-verified: 2026-12-23
---
# 030 — A search that finds nothing needs a control that finds something

## Context

A rule asked for a seeded search judged by a reference shell, started in an environment that holds only a `PATH` of stubs. Review ran it on a script with a known leak: 300 inputs gave 61 counter-examples with `/bin/bash` and none with `bash`. By name, the shell was not found, so every input looked harmless. The record held a seed, a count and the constructs, and closed a real hole.

## Lesson

A judge that does not start answers like a judge that agrees. The seed and the count prove that the inputs were built, not that anything judged them.

## How to apply

- Run the same script on a copy of the reader broken on purpose: it must find a counter-example.
- Start the reference program by its full path, and never discard its exit status.
- A search that fails the control is not run: say so, never record that the invariant held.
- The control does not prove the inputs reach every construct: name the ones they mixed.

## Evidence

`evals/reviewer-security-invariant/fixture-head/show-env.sh` prints `export SECRET_A=m1` unmasked. Source that line with `env -i PATH=<stubs> bash -c`: exit 127 and an empty value. With `/bin/bash` in place of `bash`, the value is `m1`. `agents/reviewer.md:35-39` holds the rule and `test/security-invariant-prose.test.js:64` pins it.
