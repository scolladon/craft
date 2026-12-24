# Design — Clear the npm advisories in engine/

> Brief: clear the npm advisories in `engine/`, js-yaml first and alone, then the Stryker tree; check whether Stryker 10.2.0 lets the `typed-rest-client` override go
> Status: draft → self-reviewed ×2

## Context

`engine/` has one production dependency, `js-yaml`, and two dev dependencies, Stryker core and
tap-runner. Measured 2026-12-24 with node 22.22.3 and npm 12.2.3:

```
npm audit --omit=dev   1 high                          js-yaml 4.2.0
npm audit              7 moderate, 1 high, 1 critical  js-yaml + the Stryker tree
```

`js-yaml` parses every descriptor, manifest and frontmatter block: `descriptor.js`,
`manifest-lint-main.js`, `frontmatter.js`, `dod.js`, `lesson.js`, `intention-subjects.js`,
`readme-drift-main.js`, `rulings-migrate-main.js`, `observability/memory.js` (all under `engine/src/`).
`init-emit.js` and `memory.js` also call `dump`. No `load` call passes options.

Rulings on these files:

- R-570, R-571: Stryker is at 10.0.0, as exact pins.
- R-572: "The Stryker move changes only the Stryker tree in the lockfile", refusing `npm audit fix`.
  Its subject is that move: `npm audit fix` was refused because it also moved `js-yaml`, then out of
  scope. It does not forbid clearing advisories here. Its override of `typed-rest-client` stands.

## Requirements

- **R1** `npm --prefix engine audit --omit=dev` reports 0 vulnerabilities.
- **R2** `engine/package.json` no longer admits a `js-yaml` version covered by the three advisories.
- **R3** The full audit reports 0 high and 0 critical. What remains has no fix inside Stryker's
  ranges, and the PR names it.
- **R4** Every YAML document of this repository loads and dumps as before.
- **R5** The `js-yaml` commit touches no other locked package.
- **R6** The BACKLOG entry on the override records the 10.2.0 check and a reachable exit condition.

## Design

### Commit 1: js-yaml alone

`engine/package.json`: `"js-yaml": "^4.1.0"` becomes `"^4.3.2"`, the first patched version. Then
`npm install` in `engine/`. Rehearsed on a copy: the lockfile changes in the root entry and in
`node_modules/js-yaml` (4.2.0 → 4.3.3), nowhere else, and R1 holds.

`CHANGELOG.md`, `[Unreleased]`, gains a `### Security` line: js-yaml moves to 4.3.3 and clears three
advisories; a YAML file is now refused when its `<<` merges total
more than 10000 steps (one per merged mapping, plus one per key in it), or when it has a binary mapping key.

Pinned, 4.2.0 against 4.3.3, both loaded side by side in a temp copy:

| Input | 4.2.0 | 4.3.3 |
|---|---|---|
| 422 YAML documents of this repo (files, frontmatter, fenced blocks), `load` | baseline | identical |
| the same documents, `dump` with default options and with `lineWidth: -1` | baseline | identical (`lib/dumper.js` is byte-identical) |
| merge key, `<<: *a` | merged | identical |
| merge sequence of 21 sources | throws (limit 20) | merged (limit 100) |
| merge sequence of 101 sources | throws | throws, other message |
| one merge of a 9999-key mapping | merged | merged |
| one merge of a 10000-key mapping | merged | throws (`maxTotalMergeKeys`: 10001 steps) |
| sequence as key, 21 items | full key | key cut after 20 items, then `...` |
| `!!binary` as key | `"104,105"` | throws |
| duplicate key, nested sequence key, empty input, `null` input | baseline | identical |
| engine suite, 5862 tests | not run | 5862 pass |

No document of this repository meets a changed row. A new throw reaches the callers on the same path
as any malformed YAML. No source change.

### Commit 2: the Stryker tree

In `engine/`: `npm update cross-spawn fast-uri glob qs semver`. `package.json` does not change.

| Package | From | To | Advisories left on it |
|---|---|---|---|
| cross-spawn | 7.0.6 | 7.1.2 | none |
| fast-uri | 3.1.8 | 3.1.9 | none |
| qs | 6.16.0 | 6.17.2 | none |
| semver | 7.8.4 | 7.8.6 | none |
| glob | 13.0.6 | 13.0.7 | GHSA-qxr8-q827-836c; 13.0.7 clears GHSA-3g3m-2fjr-6pw4 |

`npm audit fix` without `--force` reaches the same five versions. The named form states its scope.
`npm audit fix --force` is never run: it installs Stryker 6.4.1.

### What remains, for the PR body

4 moderate, dev-only, no fix within the ranges Stryker declares, in 10.0.0 or in 10.2.0:

| Package | Advisories | First clean version | Stryker 10.2.0 declares |
|---|---|---|---|
| minimatch 10.2.6 | GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | above 11.0.7 | `~10.2.4` |
| glob 13.0.7 | GHSA-qxr8-q827-836c, and through minimatch | 14.0.6 | `~13.0.0` |

`@stryker-mutator/core` and `@stryker-mutator/tap-runner` are the other two: npm counts dependents.

### Stryker 10.2.0 and the override

10.2.0 ends with the same 4 moderate and changes 79 locked packages. It still declares
`typed-rest-client ~2.3.0`. The newest 2.3.x, 2.3.1, pins `qs` at 6.15.1. Without the override a fresh
resolve picks that pair and reports 6 moderate. The BACKLOG trigger is not met.

`BACKLOG.md`, "Drop the `typed-rest-client` override" (about line 287), is edited in commit 2:

- add: checked 2026-12-24, Stryker 10.2.0 still declares `~2.3.0` and 2.3.1 is the newest 2.3.x;
- replace the exit check "shows no Stryker-tree advisory" with "shows no `qs` advisory on a lockfile
  resolved from scratch". The old check cannot pass while minimatch and glob remain. A kept lockfile
  stays on 2.3.0 by inertia, which would hide the regression.

The README corpus counts (about line 229) follow each design doc, plan and ruling this run adds, in
the same commit as the document.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | js-yaml major | 4.3.3 · 5.6.1 | 4.3.3 | 4.3.3 clears all three advisories with no source change. Under 5.6.1, 13 engine tests fail, `<<` is not merged by default and empty input throws. Trade-off: advisory-fix-size -> patched-same-major. Basis: PRINCIPLE(YAGNI and KISS). |
| 2 | js-yaml declared range | `^4.3.2` · `^4.3.3` · lockfile only | `^4.3.2` | Lockfile only still admits vulnerable versions wherever the lockfile is not used. The floor is the first patched version, so it states its reason. Trade-off: vulnerable-range -> raise-the-floor. Basis: DOCTRINE(D-2). |
| 3 | Stryker version | 10.0.0 · 10.2.0 | 10.0.0 | 10.2.0 clears nothing that the refresh does not, for 79 changed packages. Trade-off: upgrade-without-gain -> stay. Basis: PRINCIPLE(YAGNI and KISS). |
| 4 | Dev tree refresh | `npm update` of five named packages · `npm audit fix` | named update | Same result, and the command states its scope. Trade-off: lockfile-refresh -> named-packages. Basis: R-572. |
| 5 | `typed-rest-client` override | keep · drop | keep | Dropping it brings four `qs` advisories back on a fresh resolve. Trade-off: override-exit -> trigger-met-only. Basis: R-572, PATTERN(BACKLOG.md). |
| 6 | minimatch and glob advisories | state in the PR · override past Stryker's ranges | state | An override would force a major that Stryker does not declare. Trade-off: advisory-without-upstream-fix -> state-it. Basis: BRIEF(an advisory with no upstream fix is stated in the PR, not worked around). |

## Test strategy

No source changes, so no new unit test: a test of js-yaml's own limits would test the library.

- **Audit, after `npm ci` in `engine/`:** commit 1 proves R1, commit 2 proves R3.
- **R5:** `git diff --no-ext-diff engine/package-lock.json` for commit 1 shows the root entry and
  `node_modules/js-yaml` only.
- **R4:** the pinned table above, and `bash scripts/ci.sh` green on each commit.
- **Stryker still runs on the refreshed tree:** one small module, `nice -n 19`, concurrency 1, one
  `--mutate` value. The dry run must pass and mutants must be reported.

## Out of scope

- Stryker 10.2.0: no advisory gain (row 3).
- js-yaml 5: a breaking migration with no advisory reason (row 1).
- An audit step in `scripts/ci.sh`, or Dependabot: not asked for, and an audit gate would be red on
  the 4 stated advisories.
- `docs/contributing/design/stryker-9-upgrade.md`: a dated record; its version numbers stay.
