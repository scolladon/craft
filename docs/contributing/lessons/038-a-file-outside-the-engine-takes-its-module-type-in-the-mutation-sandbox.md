---
subjects:
  - engine/test/**/*.test.js
  - engine/stryker.conf.json
  - test/helpers/*.js
phases: [implementation, validation]
kind: trap
trigger: an engine test imports a file that lives outside the engine folder
evidence:
  - test/package.json
  - engine/stryker.conf.json:47
  - engine/test/run-rebuild.bin.test.js:13
source: { run: bookkeeping-calls, phase: validation, date: 2026-12-25 }
status: active
supersedes: []
last-verified: 2026-12-26
---
# 038 — A file outside the engine takes the engine's module type in the mutation sandbox

## Context

The first mutation run of bookkeeping-calls stopped at its dry run and tested none of its 775 mutants. Two new engine tests imported a helper of the root `test/` folder, the first engine tests to do so. The helper is CommonJS and nothing said so: the repo root has no `package.json`, and Node reads such a `.js` file as CommonJS. The gate was green.

## Lesson

Stryker copies the whole repo into `engine/.stryker-tmp`. Every copied file then sits under `engine/package.json`, which says `"type": "module"`. A `.js` file outside `engine/` that had no `package.json` above it is read as an ES module there, and its `module.exports` gives no default export.

## How to apply

- Give a folder of CommonJS files its own `package.json` with `"type": "commonjs"`, or name the files `.cjs`.
- After an engine test first imports from outside `engine/`, run the full config once with `--dryRunOnly`.
- Read a dry-run failure first: no mutant is tested until the dry run passes.

## Evidence

`engine/test/run-rebuild.bin.test.js:13` imports `test/helpers/craft-run.js`, and `engine/stryker.conf.json:47` puts the sandbox under `engine/`. Remove `test/package.json`: `node --test` on that file still passes, and `engine/node_modules/.bin/stryker run engine/stryker.conf.json --dryRunOnly` fails with `The requested module '../../test/helpers/craft-run.js' does not provide an export named 'default'`.
