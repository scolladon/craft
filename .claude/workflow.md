---
paths:
  design: docs/contributing/design
  plan: docs/contributing/plan
  lessons: docs/contributing/lessons
  rulings: docs/contributing/RULINGS.md
  dod: docs/contributing/DOD.md
  doctrine: docs/contributing/DOCTRINE.md
gates:
  part: "node --test <touched-tests> && bash scripts/static-lints.sh"
  phase: "bash scripts/ci.sh"
phases:
  review:
    context: docs/contributing/review-tests-only.md
  validation:
    harness:
      techniques:
        - id: mutation
          probe: "test -f engine/stryker.conf.json && npx --no-install --prefix engine stryker --version"
          run: "npm --prefix engine run mutation"
          mode: triage
          run-style: background
          commit-prefix: test
  architecture:
    enabled: true
    harness:
      techniques:
        - id: boundaries
          probe: "test -f test/architecture-boundaries.test.js"
          run: "node --test test/architecture-boundaries.test.js"
          mode: gate
          commit-prefix: fix
---

# craft consumer manifest

Declares craft's own validation technique so `/craft:validation` runs mutation
coverage instead of no-opping for lack of a declared technique.

The `mutation` technique runs Stryker via the `engine` package script, which
invokes `cd .. && stryker run engine/stryker.conf.json`. Surviving mutants are
triaged by the generic `harness-triager` agent using the repo's established
`// equivalent mutant (…)` convention documented in `engine/src` comments.

## Gates

A part gates on its own tests and the static lints. The full `scripts/ci.sh` is the phase
gate: it runs once after the last part, not once per part. Without `gates.part`, the
planner wrote the full gate into each part.
A suite that runs from its own folder keeps that form in a part's Gate section, for
example `(cd engine && node --test test/<file>.test.js)`.

## Review context

The `review` context file is for the `tests` reviewer alone. The contract block carries its text to every
reviewer: its first and last paragraphs tell the other dimensions what to skip.

## Per-hunk mutation scope

Per-hunk scope: emit ONE combined `--mutate "fileA:r1,fileB:r2"` (not separate
`--mutate` flags per hunk — two separate flags silently drop all but the last,
faking a clean score). Verify the instrumented mutant count is >= the adjacent-hunk count
before trusting a green score.

## Architecture boundaries

The `boundaries` technique runs `node --test test/architecture-boundaries.test.js`,
a plain node:test suite that scans the tracked observability import graph for
adapter-boundary violations (a pure core reaching into an adapter, one adapter
reaching into a sibling adapter, or a non-composition-root module wiring an
adapter directly). It needs no dependency-analysis tool and reports gate
pass/fail, same as `<validation gate>`.
