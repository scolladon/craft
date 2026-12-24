# Plan — Clear the npm advisories in engine/

> Source: design doc docs/contributing/design/clear-engine-npm-advisories.md · Rulings R-846..R-851
> Two parts, in order, one commit each. No source file changes. Both were rehearsed on a copy on
> 2026-12-24 (node 22.22.3, npm 12.2.3): the versions and counts below are measured.

## Part 1 — js-yaml alone

### Context

Edit exactly three files:

- `engine/package.json`: `"js-yaml": "^4.1.0"` becomes `"js-yaml": "^4.3.2"`. Nothing else.
- `engine/package-lock.json`: written by npm, never by hand. Only two entries change: the root
  entry's js-yaml range, and node_modules/js-yaml (4.2.0 to 4.3.3: version, resolved, integrity).
- `CHANGELOG.md`: directly under the `## [Unreleased]` line, which has no subsection today, insert a
  blank line and this exact text, keeping one blank line before the 4.0.0 heading:

```
### Security
- `js-yaml`, the production YAML parser, moves from 4.2.0 to 4.3.3. This clears GHSA-52cp-r559-cp3m, GHSA-5p4m-2wfm-xmqj and GHSA-2883-xcg3-v3hh. A YAML file is now refused when its `<<` merges total more than 10000 steps (one per merged mapping, plus one per key in it), or when it has a binary mapping key.
```

npm rules:

- `export npm_config_cache=<tmp-npm-cache>` first, in every shell: a writable directory outside the
  repo. The default cache holds root-owned files.
- npm needs registry.npmjs.org and write access to the worktree. If the sandbox refuses either, use
  its permission route; do not work around it.
- Run `npm --prefix engine ci` before you read any audit. A stale node_modules gives a wrong answer.
- Never run `npm audit fix`, with or without `--force`. `--force` installs Stryker 6.4.1.
- Do not touch Stryker, the override, or any other package here.

### TDD steps

- RED: `npm --prefix engine ci`, then `npm --prefix engine audit --omit=dev` exits 1 with
  "1 high severity vulnerability", because the lockfile holds js-yaml 4.2.0.
- GREEN: edit the range, run `npm --prefix engine install`, then `npm --prefix engine ci`. The same
  audit exits 0 with "found 0 vulnerabilities". Add the CHANGELOG text.
- GUARD: `git diff --no-ext-diff engine/package-lock.json` shows the two entries above and no other
  package. It passes because npm keeps every other locked version. If another package moved, stop
  and report it.
- GUARD: the engine suite, inside the gate, passes. 4.3.3 loads and dumps this repository's YAML as
  4.2.0 does.
- REFACTOR: none.

### Gate

```
npm --prefix engine audit --omit=dev
bash scripts/ci.sh
```

### Commit

`fix(deps): move js-yaml to 4.3.3 to clear three advisories`

## Part 2 — The Stryker tree and the override entry

### Context

Starts from part 1's tree. Edit exactly two files:

- `engine/package-lock.json`: written by npm. Five packages move: cross-spawn 7.0.6 to 7.1.2,
  fast-uri 3.1.8 to 3.1.9, glob 13.0.6 to 13.0.7, qs 6.16.0 to 6.17.2, semver 7.8.4 to 7.8.6.
- `BACKLOG.md`, about line 287, the entry "Drop the `typed-rest-client` override once Stryker
  resolves past the exact `qs` pin." Keep the entry through "that unpins it." Replace its last
  sentence ("Then remove the override, … shows no Stryker-tree advisory.") with this exact text:

```
Checked 2026-12-24: not met. Stryker 10.2.0 still declares `~2.3.0`, and 2.3.1 is the newest 2.3.x.
Once met, remove the override, delete `engine/node_modules` and `engine/package-lock.json`, run
`npm install` in `engine/`, and confirm `npm --prefix engine audit` shows no `qs` advisory. The
lockfile must be resolved from scratch: a kept one stays on 2.3.0 and hides the regression.
```

engine/package.json does not change: Stryker stays pinned at 10.0.0 and the override stays.
The npm rules of part 1 apply unchanged: temp cache, registry and write access, `npm ci` before an
audit, never `npm audit fix`.

What remains is expected and has no fix inside Stryker's ranges. The PR body states it; do not work
around it:

- minimatch 10.2.6: GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4
- glob 13.0.7: GHSA-qxr8-q827-836c. The report says "fix available via `npm audit fix`" for it. That
  is wrong: in the rehearsal the command left the lockfile unchanged.
- @stryker-mutator/core and @stryker-mutator/tap-runner, counted as dependents

Stryker rules: `nice -n 19`, `--concurrency 1`, and one comma-separated `--mutate` (a repeated flag
drops all but the last). Stryker opens a local port, so a sandbox that refuses `listen` fails it with
EPERM; that is not a tree defect. Run it from the worktree root. Write its config at
`<tmp>/stryker-smoke.json`, outside the repo:

```
{"testRunner":"tap","coverageAnalysis":"perTest","tap":{"testFiles":["engine/test/archetype.test.js"]},"tempDirName":"engine/.stryker-tmp","reporters":["clear-text"]}
```

### TDD steps

- RED: `npm --prefix engine ci`, then `npm --prefix engine audit --audit-level=high` exits 1 and
  lists 1 critical, because the lockfile holds cross-spawn 7.0.6.
- GREEN: `npm --prefix engine update cross-spawn fast-uri glob qs semver`, then
  `npm --prefix engine ci`. The same audit exits 0 and ends with "4 moderate severity
  vulnerabilities": minimatch, glob, core, tap-runner. Without `--audit-level` it still exits 1.
- GUARD: `npm --prefix engine audit --omit=dev` still finds 0 vulnerabilities, from part 1.
- GUARD: `git diff --no-ext-diff engine/package.json` is empty, and the lockfile diff moves the
  version of the five packages only. If another version moved, stop and report it.
- GUARD: Stryker still runs on the new tree. The command below exits 0, its dry run succeeds, and
  39 mutants are reported killed. Then check that `git status --short` lists only the two files.

```
nice -n 19 engine/node_modules/.bin/stryker run <tmp>/stryker-smoke.json --mutate engine/src/archetype.js --concurrency 1
```

- Then make the BACKLOG edit. REFACTOR: none.

### Gate

```
npm --prefix engine audit --audit-level=high
bash scripts/ci.sh
```

### Commit

`chore(deps): refresh the Stryker tree to clear its patched advisories`
