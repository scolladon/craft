---
subjects:
  - engine/test/**/*.test.js
  - engine/stryker.conf.json
phases: [implementation, validation]
kind: trap
trigger: asserting a file mode or an executable bit in a suite the mutation run collects
evidence:
  - test/relay-bins.test.js
  - engine/stryker.conf.json:6
source: { run: ask-relay-v1, phase: validation, date: 2026-12-10 }
status: active
supersedes: []
last-verified: 2026-12-10
---
# 017 — A file-mode check fails in the mutation sandbox

## Context

The first mutation run of ask-relay-v1 stopped at its dry run and tested no mutant. A row under `engine/test` asserted that a bin is executable. Stryker runs the suites in a sandbox copy of the tree, and the copy does not keep file modes, so the row failed there while it passed in the gate. Left in place, it would have broken the repo's own full mutation run after the merge.

## Lesson

Every suite matched by `tap.testFiles` in `engine/stryker.conf.json` also runs inside the sandbox copy. A property of the working tree that the copy does not keep, such as a file mode, cannot be asserted there.

## How to apply

- Put a mode or executable-bit check in the root `test/` suite, which the mutation corpus does not collect.
- After adding a suite under `engine/test`, run the full config once with `--dryRunOnly`.
- Read a dry-run failure first: no mutant is tested until the dry run passes.

## Evidence

`test/relay-bins.test.js` holds the check. Move it under `engine/test/relay` (matched by `engine/stryker.conf.json:6`) and `engine/node_modules/.bin/stryker run engine/stryker.conf.json --dryRunOnly` fails on that row.
