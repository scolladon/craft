# Plan — relay-project-optin

> Source: design doc `docs/contributing/design/relay-project-optin.md` · Rulings R-757, R-758,
> R-759, R-760, R-761, R-762, R-763, R-764, R-765, R-766 (settled, never re-opened here); R-744
> and R-748 superseded in part; doctrine D-1, D-2, D-5, D-8, D-11, D-14, D-16, D-17, D-18;
> earlier rulings on these paths R-743, R-745, R-747, R-750, R-751, R-752..R-756, R-508
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.
> `plan-lint.sh` enforces the schema below — the plan phase cannot close without it.

## Sizing rules

- Every part costs a full agent lifecycle (spin-up, zero-context rebuild, gate) — it
  must earn it. No standalone test-only parts for FEATURE code: coverage/interop/property
  tests fold into the implementation part whose code they exercise. EXCEPTION:
  test-infra-only and docs-only parts (tooling config, test helpers, fixtures,
  harness/ADV/property suites, docs/prose) with no `src/` delta ARE standalone — they
  have no implementation part to fold into.
- A part that would be a pure test pass over already-landed code merges into its
  neighbour.
- A part should land in ~100 tool calls. More than ~5 RED→GREEN cycles, or more than 6
  files in its `### Context` block, is two parts. What counts is a backticked path:
  backtick the files the part CREATES or EDITS, and write read-only reference paths in
  plain text.

Nine parts, in dependency order. One shared working tree: each part builds on the ones before.

```
P1 relay verdict + manifest key ─────────────────────────────────────────────┐
P2 project names + lane registry ──► P3 home names + discovery ──► P6 runPluginHook ──► P7 root + bin ──► P8 relay.sh + hooks.json ──► P9 docs
                 └──────────────► P4 daemon control socket ──────────────────┘
P5 Slack mentions + config (needs P2's createOnce.forget only)
```

## Requirement map

| Req | Delivered by |
|---|---|
| 1 `relay: slack` in the committed manifest; no channel, token or id in it | Part 1 (key and verdict), Part 3 (read from the main `HEAD`), Part 9 (guide, customizing row) |
| 2 lint and hook accept exactly the same `relay` values; no pipeline change | Part 1 (one verdict, lint case, pipeline GUARD), Part 7 (hook uses the same verdict; lint bin rows) |
| 3 routes only when every check holds, else silent stdout | Part 3 (rows 5–9), Part 6 (rows 1–4, 10, 11) |
| 4 stderr empty until a manifest blob is found or `relay` is refused; one line otherwise | Part 3 (silent outcomes), Part 6 (exact lines), Part 7 (parser lines) |
| 5 interactive, launcher and no-repo sessions never load `js-yaml`; no crash without `node_modules` | Part 7 (lazy import, call-count rows, import lens) |
| 6 `GIT_*` stripped, bare layout refused, blob bounded | Part 3 |
| 7 lanes registered at run time; project from the repo, task from the run or job; busy lanes untouched | Part 2 (ids, registry), Part 3 (task), Part 4 (daemon) |
| 8 ask lane from its socket; no request field names a lane; honest sessions never share | Part 2 (owner in the id), Part 4 (register vs ask sockets), Part 6 (lane joined only after the reply check) |
| 9 a `relay.sh session` session gets zero plugin-hook connections | Part 6 (yield proof), Part 8 (both hooks registered) |
| 10 a routed session is an ordinary `claude --bg` | Part 8 (plugin registration, no launcher involved), Part 9 (limit row reworded) |
| 11 `<!here>` by default, `answerers` switch, user text inert, root and update carry no mention | Part 5 |
| 12 `relay.sh start` with no `lanes`, waits for the control socket | Part 4 (daemon), Part 8 (script) |
| 13 `relay.sh session` unchanged | Part 8 (GUARD rows) |
| 14 guide, relay spec, driver spec, customizing guide agree; three limit rows reworded; `<!here>` limit stated | Part 9 |

## Public-surface decisions

- `relay: slack` in `.claude/workflow.md`: PUBLIC (consumer manifest key). Surface gates:
  `TOP_KEYS` and the `validateManifest` switch (part 1), the customizing guide Ports table,
  the ask-relay guide and a CHANGELOG `### Added` line (part 9). `craft:init` and `init-emit`
  do not emit it (design § 2); engine/test/init-emit.test.js keeps its own key copy unchanged.
- `"mention": "here" | "answerers"` in the relay home `config.json`: PUBLIC. Gates: config
  schema (part 5), guide and relay spec (part 9).
- `relay.sh start` with no `lanes` file: PUBLIC behaviour change. Gates: script (part 8),
  guide and CHANGELOG (part 9).
- The control socket wire (`register`): INTERNAL, documented in the relay spec only (part 9).
- `engine/bin/ask-hook.js`: INTERNAL to the plugin (its only caller is the hooks.json binding).
  Gates: executable mode and shebang (part 7), the hooks.json binding, the hooks test and the
  CRAFT_ROOT shim count (part 8), relay spec subjects (part 9). The symlink bin test
  (engine/test/bin-entry-symlink.bin.test.js) picks it up by itself: empty stdin prints
  `relay-hook: unparseable stdin; …` on stderr, which that test accepts.
- Every new JS export below is engine-internal. Each part names the later part that reaches an
  export it lands before its consumer. No lint refuses an unreferenced export or a new bin:
  scripts/ci.sh and scripts/static-lints.sh hold none; engine/stryker.conf.json globs
  `engine/src/**/*.js` and `engine/test/**/*.test.js`, so new files join mutation scope with no
  edit; test/every-test-file-registers.test.js only needs each new test file to call `it`/`test`.

## Shared rules for every part

- Work only in this worktree. Git: `/usr/bin/git` with literal paths (an `rtk` rewrite of
  `git` is refused by the worktree guard). Stage the part's own files by explicit path, never
  `-a`, never `add .`. Commit with `/usr/bin/git commit -m "<message>"`. A message holding
  `"`, `$`, a backtick, a backslash or `!` goes in a file outside the tree, committed with `-F`.
- This repository's rules ask for a `/verify` check before a commit that touches source. Part
  agents cannot run it: commit as usual when the gate is green; leave the part uncommitted
  only when the gate is red, and hand back `{ unit, reason, ≤3 options }`.
- Tests: `node:test`, `node:assert/strict`, titles `Given …, When …, Then …`, bodies with
  `// Arrange`, `// Act`, `// Assert`, the function under test in `const sut`. Engine test
  files use ESM and semicolons; the relay-sh suite uses no semicolons (follow the file).
- No ruling id, requirement number, part number, phase name or design-fact id (`P13`, `R-761`,
  `Part 2`) in any source, test title or comment: test/source-hygiene.test.js refuses them.
  In shipped code (engine/src, engine/bin, hooks, scripts) it also refuses a bare `R1`, `T2`,
  `F3`-shaped word. No raw control character, U+2028 or U+2029 inside a test title (the
  Stryker tap dry run breaks); build such values with escapes in the test body.
- Unix socket paths over 104 bytes are cut on macOS: every socket test roots its dir at
  `mkdtempSync('/tmp/r-')`. A test that waits for a socket or a reply has a deadline. No
  wall-clock upper bound on work under load (a lower bound such as "times out after 50 ms" is
  fine). A test that runs git pins `PATH`, `GIT_CONFIG_GLOBAL=/dev/null`,
  `GIT_CONFIG_NOSYSTEM=1`, and passes `-c user.name=t -c user.email=t@t -c commit.gpgsign=false`
  (precedent: engine/test/lessons-hint.bin.test.js `PINNED_ENV` and `git()` at L20-25, L57-60).
  Tests never touch the default relay home, always pass an explicit `env` to children (never
  `process.env` wholesale: the runner may itself sit inside a background session with
  `CLAUDE_JOB_DIR` or `RELAY_SOCKET` set) and only signal processes they spawned.
- Functions under 20 lines, no boolean parameter, nesting ≤ 2, named constants, comments only
  for why. No `eslint-disable`, `@ts-ignore` or coverage ignore. No swallowed error.
- Gate commands run from the worktree root. Full gate once per part, niced, output to a file:
  `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` and read only its tail. If the
  1-minute load average is over 15, wait before running it (a loaded host fails bounded-time
  tests). No Stryker run in any part: validation mutates the touched hunks once.

## Part 1 — relay opt-in verdict and the manifest key

Size: S (pure module + validator case). Next parts rely on: `relayProblem(value)` and
`relayOptInOf(manifest)` from engine/src/relay-opt-in.js (part 7 calls `relayOptInOf`).

### Context

Files this part creates or edits: `engine/src/relay-opt-in.js` (new),
`engine/test/relay-opt-in.test.js` (new), `engine/src/manifest-vocabulary.js`,
`engine/src/manifest.js`, `engine/test/manifest.test.js`,
`engine/test/pipeline-resolve-main.test.js`.

New module engine/src/relay-opt-in.js. It sits OUTSIDE engine/src/relay on purpose and imports
nothing (the relay import boundary in engine/test/relay/import-boundary.test.js scans only
engine/src/relay and engine/bin/relay-*.js; this file is out of its reach and must stay
import-free so the hook's composition root can load it without the YAML parser). Exports:

- `RELAY_KEY = 'relay'` (reached by manifest.js as its switch case).
- `relayProblem(value)` → `null` when `value === 'slack'`; `'relay must be the string slack'`
  when `typeof value !== 'string'`; otherwise `unknown relay: <v> (expected slack)` where
  `<v>` is the value JSON-escaped without its quotes (`JSON.stringify(value).slice(1, -1)`), so
  a value holding a newline still prints as one line (the hook's stderr contract is one line
  per fallback). Plain values print unchanged: `zulip` → `unknown relay: zulip (expected slack)`,
  `''` → `unknown relay:  (expected slack)` (two spaces). Keep `'slack'` in one private
  constant used by both messages and the comparison.
- `relayOptInOf(manifest)` → `{ optedIn: false }` when `manifest` is not a plain mapping
  (`null`, a string, a list, a number) or has no OWN `relay` key (`Object.hasOwn`); otherwise
  `{ optedIn: true }` when `relayProblem` is null, else `{ problem }` (the bare problem, no
  prefix; the composition root adds `relay refused: ` in part 7).

engine/src/manifest-vocabulary.js L7-11 `TOP_KEYS` (a frozen Set): add `'relay'` (append it
after `'lessons'`).

engine/src/manifest.js `validateManifest` (L557-623). L565-568 rejects keys outside `TOP_KEYS`
with `unknown top-level key: <key>`; L570-616 is the `switch (key)`. Add an import of
`relayProblem` and `RELAY_KEY` from './relay-opt-in.js' and a case, following the house shape
(each case calls a small `validateX(value, errors)`):

    case RELAY_KEY:
      validateRelay(value, errors);
      break;

with a module-private `validateRelay` that pushes `relayProblem(value)` when non-null. Nothing
else reads `relay`: resolve.js, pipeline-resolve-main.js (it validates only the `policy` block,
L231 and L278), contract-assemble-main.js, tune-plan.js, promote-plan.js need no change.

Test conventions:

- engine/test/manifest.test.js: ESM, imports at L6-8 (`validateManifest` …), constants
  `ALWAYS_EXISTS` L10. Model row at L2553-2560 (`Given a manifest carrying an adr key, …`):
  `const sut = validateManifest; const result = sut({…}, { fileExists: ALWAYS_EXISTS });`.
  Append the new rows after it.
- engine/test/pipeline-resolve-main.test.js: its FIRST import must stay
  `restoreEmptyHome` (L4). Helpers: `writeTmp(name, content)` L19-26, `makeCaptureIo()`,
  `pipelinePath` L15. `main(argv, io)` returns the exit code synchronously; stdout via
  `io.stdout.joined()`.

Probe already run (throwaway dir): pipeline-resolve on default.yml with a manifest holding only
`relay: slack` and with an empty fenced block prints byte-identical output, exit 0 both.

### TDD steps

1. RED — engine/test/relay-opt-in.test.js, `describe('relayProblem')`:
   `Given the string slack, When checked, Then there is no problem` → `null`.
   Fails: the module does not exist (`ERR_MODULE_NOT_FOUND` on import).
2. RED — same describe, one `it` per row, title template
   `Given ${label}, When checked, Then the problem is ${expected}`:
   strings `'Slack'`, `'yes'`, `'zulip'`, `''` → `unknown relay: <v> (expected slack)`;
   `null`, `true`, `1`, `['slack']`, `{ adapter: 'slack', channel: 'x' }` →
   `relay must be the string slack`. Plus
   `Given a string holding a newline, When checked, Then the problem is one line with the newline escaped`:
   value `['a', 'b'].join('\n')` → exactly the string `unknown relay: a\\nb (expected slack)` as
   written in JS source (a backslash then `n`), and `result.includes('\n')` is false.
   Fails: module missing.
3. RED — `describe('relayOptInOf')`: `null`, `'We use craft.'`, `['relay']`, `{ Note: 'x' }`,
   `Object.create({ relay: 'slack' })` (inherited key) → deep-equal `{ optedIn: false }`;
   `{ relay: 'slack' }` → `{ optedIn: true }`; `{ relay: 'zulip' }` →
   `{ problem: 'unknown relay: zulip (expected slack)' }`; `{ relay: null }` →
   `{ problem: 'relay must be the string slack' }`. Fails: module missing.
   Lens row: `Given a fixed sample of values, When each is checked, Then a value is opted in exactly when it has no problem and only the string slack has none`.
   Sample: `['slack', 'Slack', 'slack ', ' slack', '', 'zulip', null, undefined, true, false, 0, 1, [], ['slack'], {}, { adapter: 'slack' }]`.
   For each `v`: `(relayProblem(v) === null) === (v === 'slack')` and
   `(relayOptInOf({ relay: v }).optedIn === true) === (relayProblem(v) === null)`.
4. GREEN — write engine/src/relay-opt-in.js as in Context.
5. RED — engine/test/manifest.test.js:
   `Given a manifest with relay: slack, when validateManifest runs, then it is ok with no error`
   (`sut({ relay: 'slack' }, …)` → `{ ok: true, errors: [] }`). Fails: `unknown top-level key: relay`.
   Rows `Given relay ${label}, when validateManifest runs, then the only error is the relay problem`:
   `'zulip'` → `['unknown relay: zulip (expected slack)']`; `null`, `['slack']`,
   `{ adapter: 'slack', channel: 'x' }` → `['relay must be the string slack']` (deep-equal the
   whole `errors` array, which also proves no `unknown top-level key: relay`).
   Fails: today the only error is `unknown top-level key: relay`.
6. GREEN — `TOP_KEYS` gains `'relay'`; the `case RELAY_KEY` and `validateRelay` in manifest.js.
7. GUARD — engine/test/pipeline-resolve-main.test.js:
   `Given the same manifest with and without relay: slack, when main runs, then both resolutions are identical`.
   `writeTmp('with-relay.md', '---\nrelay: slack\n---\n# W\n')` and
   `writeTmp('without-relay.md', '---\n---\n# W\n')`; run `main([pipelinePath, file], io)` for
   each with its own `makeCaptureIo()`; assert both return 0 and the two stdout texts are equal.
   Passes before and after: pipeline resolution never reads `relay` (probe above).
8. GUARD — engine/test/init-emit.test.js L177 (`every top-level frontmatter key is in TOP_KEYS`)
   keeps passing unchanged: init-emit never emits `relay`.
9. REFACTOR — no `any`-style escape; keep `validateRelay` beside the other `validateX` helpers.

### Gate

```bash
cd engine && node --test test/relay-opt-in.test.js test/manifest.test.js test/pipeline-resolve-main.test.js test/init-emit.test.js
```

Then once, from the worktree root: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`feat(manifest): accept relay: slack as the ask relay opt-in`

## Part 2 — project names and the registered-lane registry

Size: M (two pure modules, one small helper change). Next parts rely on, from
engine/src/relay/project.js: `CHANNEL_NAME`, `slug(text)`, `projectOf(commonDir)`,
`repoKeyOf(realCommonDir)` (part 3); from engine/src/relay/lanes.js: `laneIdOf(fields)`,
`registerProblem(request)`, `MAX_REGISTERED_LANES`, `OWNER_ID`, `createLaneRegistry({ cap, isBusy })`
(parts 3, 4); from engine/src/relay/adapters/slack-channels.js: `createOnce().forget(key)`
(part 5 calls it from the Slack adapter's `forget`).

### Context

Files this part creates or edits: `engine/src/relay/project.js` (new),
`engine/test/relay/project.test.js` (new), `engine/src/relay/lanes.js`,
`engine/test/relay/lanes.test.js`, `engine/src/relay/adapters/slack-channels.js`,
`engine/test/relay/adapters/slack-channels.test.js`.

Relay modules may import only each other and `node:` built-ins (the import-boundary test).

**project.js (new).** Exports:

- `CHANNEL_NAME = /^[a-z0-9][a-z0-9_-]{0,79}$/` — MOVED from slack-channels.js L4 (one home).
- `slug(text)`: lowercase; every run of characters outside `[a-z0-9_-]` becomes one `-`;
  strip leading characters outside `[a-z0-9]`; cut to 80 characters. Output is `''` or matches
  `CHANNEL_NAME`. Examples: `tsgit` → `tsgit`; `My.App` → `my-app`; `日本` → `''`;
  `_x` → `x`; `a.` → `a-`.
- `projectOf(commonDir)`: when `basename(commonDir) === '.git'`, `slug(basename(dirname(commonDir)))`;
  otherwise the slug of `basename(commonDir)` with one trailing ".git" removed. /x/tsgit/.git → `tsgit`;
  /x/tsgit.git → `tsgit`; /x/My.App/.git → `my-app`.
- `repoKeyOf(realCommonDir)`: first 16 hex digits of the sha256 of the string. Pinned:
  /x/tsgit/.git → `63e0c54cce89673d`; /y/tsgit/.git → `e0595663d871ae4f`.
  Hash precedent: engine/src/relay/answer-mapping.js L25-29.

**lanes.js.** Current L1-31 holds `MIN_FIELDS`, `LANE_ID = /^[a-z0-9][a-z0-9-]{0,62}$/`,
`refuse`, `parseRow`, `isRow`, `sharesThread`, `parseLaneTable(text)` — all unchanged. Add an
import of `createHash` from node:crypto and of `CHANNEL_NAME` from './project.js'. New exports:

- `MAX_REGISTERED_LANES = 64`.
- `OWNER_ID = /^[a-z0-9][a-z0-9-]{0,62}$/` (the job id shape; part 3's discovery checks the
  owner with it, the daemon refuses with it: one verdict).
- `laneIdOf({ repo, project, task, owner })` → `'p_'` + first 16 hex digits of the sha256 of
  `repo + '\n' + project + '\n' + task + '\n' + owner`. Pinned: repo `0123456789abcdef`,
  project `tsgit`, task `relay-mention`, owner `1f2e3d4c` → `p_de307eba1d86a66f`; task
  `job-1f2e3d4c` instead → `p_eb6c6271c3b12e7e`; owner `8a1b2c3d` instead → `p_9ec5c6a126c5d34e`.
  A static lane id can never collide: `LANE_ID` forbids `_`.
- `registerProblem(request)` → `null` or, checked in this order:
  `request must be an object` (not a plain object: reuse `isObject` from './json.js'),
  `only register is accepted` (`op !== 'register'`), `repo must be 16 hex digits`
  (`/^[0-9a-f]{16}$/`), `project cannot name a Slack channel` (`CHANNEL_NAME`),
  `task must be a slug` (`/^[a-z0-9][a-z0-9-]{0,79}$/`: a run id, or `job-` plus a 63-char
  owner), `owner must be a slug` (`OWNER_ID`). Every field check first requires
  `typeof value === 'string'`: `RegExp.test` coerces, so `['tsgit']` would pass otherwise.
  Extra fields are ignored.
- `createLaneRegistry({ cap = MAX_REGISTERED_LANES, isBusy })` → `{ register(fields), remove(id) }`.
  Holds registered lanes only, in a Map whose insertion order is registration recency. Static
  lanes never enter it, so they neither count nor get evicted (the design sketched a
  `staticLanes` parameter; it has no use once static lanes stay in the daemon's own map).
  `register({ repo, project, task, owner })` (fields already validated):
  - known id → move it to most recent (delete then set), return `{ lane, added: false }`;
  - new id, size below `cap` → add, return `{ lane, added: true }`;
  - new id at `cap` → the oldest id with `isBusy(id) === false` is deleted and the new one
    added: `{ lane, added: true, evicted: <old id> }`; when every id is busy:
    `{ refused: 'lane limit reached' }` and nothing changes.
  `lane` is `{ id, project, task }` (the relay's `Lane` shape, engine/src/relay/relay.js L9).
  `remove(id)` deletes (the daemon calls it when listening on a new lane fails).

**slack-channels.js.** L4 `const CHANNEL_NAME = …` is deleted and imported from '../project.js'
(used at L64 `assertNameable`). `createOnce` (L10-21) gains `forget: (key) => attempts.delete(key)`
beside `run`, so a forgotten key starts a fresh attempt on the next `run`. No other change.

Test conventions: engine/test/relay/lanes.test.js (ESM, `describe('lane table')` L5, each `it`
with `const sut = parseLaneTable;`); engine/test/relay/adapters/slack-channels.test.js (imports
at its top; its `build(…)` helper and `CONFIG` L5). Add `createOnce` to that file's import.
Hand-rolled lens (no property library in engine/package.json): a seeded generator in the test,
for example mulberry32, over an alphabet holding `a-z`, `A-Z`, digits, dot, underscore, hyphen, space,
`#`, `@`, `<`, `é`, `日`; 500 strings of length 0-100.

### TDD steps

1. RED — engine/test/relay/project.test.js `describe('slug')`: one row per example in Context,
   title `Given ${input}, When slugged, Then it is ${expected}` (write `日本` in the title as
   `two CJK characters` to keep titles ASCII). Plus
   `Given a 120-character name, When slugged, Then it is cut to 80`.
   Lens: `Given 500 seeded random names, When slugged, Then each result is empty or a valid channel name`
   (`result === '' || CHANNEL_NAME.test(result)`). Fails: module missing.
2. RED — `describe('projectOf')` (the three paths in Context) and `describe('repoKeyOf')`
   (the two pinned keys; `Then two paths give two keys`). Fails: module missing.
3. GREEN — project.js. Then REFACTOR slack-channels.js to import `CHANNEL_NAME`; GUARD: the
   existing slack-channels.test.js and engine/test/relay/adapters/slack.test.js `slack adapter refusals`
   rows (L707+) still pass unchanged.
4. RED — lanes.test.js `describe('laneIdOf')`: the three pinned ids;
   `Then the id matches p_ and 16 hex digits`. `describe('registerProblem')`: one row per
   refusal with the exact message, plus `['tsgit']` as project →
   `project cannot name a Slack channel`, `'ABCDEF0123456789'` as repo →
   `repo must be 16 hex digits`, a 64-character owner → `owner must be a slug`, an 81-character
   task → `task must be a slug`, a valid request with an extra `lane: 'a'` field → `null`.
   Fails: `laneIdOf` / `registerProblem` are not exported (TypeError: not a function).
5. RED — `describe('createLaneRegistry')`, `isBusy` a stub reading a Set of busy ids:
   - `Given the same fields twice, When registered, Then one lane is added and the second call reports it known`
     (`added` true then false, same `lane` deep-equal `{ id: 'p_de307eba1d86a66f', project: 'tsgit', task: 'relay-mention' }`);
   - `Given a full registry with an idle oldest lane, When a new lane registers, Then the oldest idle lane is evicted`;
   - `Given a full registry whose oldest lane is busy, When a new lane registers, Then the next oldest idle lane is evicted`;
   - `Given a lane registered again, When the registry fills, Then the re-registered lane is evicted after older ones` (recency);
   - `Given a full registry with every lane busy, When a new lane registers, Then it is refused with lane limit reached and nothing is evicted`;
   - `Given a removed lane, When its fields register again, Then it is added anew`.
   Use `cap: 2` or `3`. Fails: `createLaneRegistry` not exported.
6. RED — slack-channels.test.js:
   `Given a settled attempt for a key, When the key is forgotten, Then the next run makes a new attempt`
   (`createOnce()`, `run('k', make)` twice with one `forget('k')` between; `make` called twice).
   Fails: `forget` is not a function.
7. GREEN — lanes.js additions; `createOnce.forget`.
8. REFACTOR — each function under 20 lines; the registry's eviction pick is its own small
   function.

### Gate

```bash
cd engine && node --test test/relay/project.test.js test/relay/lanes.test.js test/relay/adapters/slack-channels.test.js test/relay/adapters/slack.test.js test/relay/import-boundary.test.js
```

Then once: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`feat(relay): derive project names and keep registered lanes in a capped registry`

## Part 3 — relay home names and repository discovery

Size: L (the hook's git and manifest checks; real-git integration rows). Next parts rely on,
from engine/src/relay/home.js: `CONTROL_SOCKET` (part 4), `REGISTERED_LANE` (part 6); from
engine/src/relay/discover.js: `discoverRegistration({ env, payload, run, readOptIn })` (part 6).

### Context

Files this part creates: `engine/src/relay/home.js`, `engine/test/relay/home.test.js`,
`engine/src/relay/discover.js`, `engine/test/relay/discover.test.js`.

**home.js (new).** Exports `CONTROL_SOCKET = '_register.sock'` and
`REGISTERED_LANE = /^p_[0-9a-f]{16}$/`. Part 6 moves `relayHomeOf` here too.

**discover.js (new)** — rows 5–9 of the design's decision table. Imports: node:fs
(`realpathSync`), node:path (`basename`), node:url (`fileURLToPath`), './project.js'
(`CHANNEL_NAME`, `projectOf`, `repoKeyOf`), './lanes.js' (`OWNER_ID`). Exports:

- `MANIFEST_PATH = '.claude/workflow.md'`, `MAX_MANIFEST_BYTES = 65536`.
- `RUN_LEDGER = fileURLToPath(new URL('../../../scripts/run-ledger.sh', import.meta.url))`
  (engine/src/relay → repository root → scripts).
- `gitEnvOf(env)` → a copy of `env` without every name starting `GIT_` (closes the class:
  an inherited `GIT_DIR`, `GIT_COMMON_DIR` or `GIT_OBJECT_DIRECTORY` redirects discovery or the
  blob read).
- `manifestEntryOf(line)` over one `git cat-file --batch-check` output line (trailing newline
  already removed) → `{ missing: true }` for exactly `HEAD:.claude/workflow.md missing`;
  `{ sha }` for `^([0-9a-f]{40,64}) blob ([0-9]+)$` with size ≤ 65536;
  `{ reason: 'manifest refused: over 65536 bytes' }` for a blob over it;
  `{ reason: 'manifest refused: not a file' }` for `^[0-9a-f]{40,64} [a-z]+ [0-9]+$` of any
  other type (tree, commit, tag); `null` for anything else.
- `discoverRegistration({ env, payload, run, readOptIn })` → `Promise` of `{ silent: true }`,
  `{ reason }` or `{ request: { op: 'register', repo, project, task, owner } }`.

The injected `run(command, args, options)` returns `{ status, stdout, error }` (stdout a utf8
string; `error` is spawnSync's, `error.code === 'ENOBUFS'` past `maxBuffer`, with `status`
null). `options` carries only the keys a call needs: `env`, and `input`, `maxBuffer` or `cwd`.
Every call passes `env: gitEnvOf(env)`. Order (stop at the first outcome):

| Step | Call | Outcome |
|---|---|---|
| a | `env.CLAUDE_PROJECT_DIR` unset or empty | silent, no call |
| b | `git -c safe.bareRepository=explicit -C <projectDir> rev-parse --path-format=absolute --git-common-dir --is-inside-git-dir` | status ≠ 0 → silent; second stdout line ≠ `false` → silent; first line is `common` |
| c | `realpathSync(common)` | throws → silent (the dir vanished between two calls: not a repository any more) |
| d | `git --git-dir <common> cat-file --batch-check`, `input: 'HEAD:.claude/workflow.md\n'` | status ≠ 0 → `manifest lookup failed (exit <status>)`; `manifestEntryOf` → missing: silent; reason: that reason; null: `manifest lookup failed (exit 0)` |
| e | `git --git-dir <common> cat-file blob <sha>`, `maxBuffer: 65537` | `error.code === 'ENOBUFS'` → `manifest refused: over 65536 bytes`; status ≠ 0 → `manifest lookup failed (exit <status>)` |
| f | `await readOptIn(stdout)` | `{ problem }` → `{ reason: problem }` (as given); `optedIn` not true → silent |
| g | `projectOf(common)` | not `CHANNEL_NAME` → `project name cannot name a Slack channel` |
| h | owner = `basename(env.CLAUDE_JOB_DIR).toLowerCase()` | not `OWNER_ID` → `unreadable job id` |
| i | `bash <RUN_LEDGER> locate --transcript <payload.transcript_path or ''>`, `cwd: <projectDir>` | status ≠ 0 → `task lookup failed (exit <status>)`; task = first space-separated word of stdout, trimmed; empty → `job-<owner>` |

`repo = repoKeyOf(<realpath of common>)`. Every reason string is the bare reason; part 6 adds
`relay-hook: ` and `; falling back to the session prompt`. `run-ledger.sh locate --transcript`
(scripts/run-ledger.sh L405-415, L426-433) prints `<run-id> <ledger>` for the newest run whose
key the transcript holds, nothing (exit 0) when none or when the path is empty; it resolves the
git common dir from its cwd with `safe.bareRepository=explicit` itself (L72-77).

Test helpers to write in discover.test.js: `stubRun(responder)` recording `{ command, args, options }`
and answering by the args (`rev-parse`, `--batch-check`, `blob`, `locate`); an `optedIn`
responder set (rev-parse → `{ status: 0, stdout: '<common>\nfalse\n' }`, batch-check →
`{ status: 0, stdout: '<40 hex> blob 20\n' }`, blob → `{ status: 0, stdout: '---\nrelay: slack\n---\n' }`,
locate → `{ status: 0, stdout: '' }`); `common` is a REAL dir `<tmp>/tsgit/.git` made with
`mkdirSync` (step c needs it to exist); env `{ CLAUDE_PROJECT_DIR: '<tmp>/tsgit', CLAUDE_JOB_DIR: '/jobs/1f2e3d4c' }`;
`readOptIn` a stub recording its argument. For the integration rows a real `run`:
`(command, args, options) => { const r = spawnSync(command, args, { encoding: 'utf8', ...options }); return { status: r.status, stdout: r.stdout ?? '', error: r.error }; }`
and a `git(cwd, ...args)` setup helper with the pinned env of the shared rules.

### TDD steps

1. RED — home.test.js: `Given p_ and 16 hex digits, When matched against the registered lane pattern, Then it matches`;
   rows refused: `p_0123456789abcde` (15), `p_0123456789abcdef0` (17), `p_0123456789ABCDEF`,
   `../x`, `p_0123456789abcdef/x`, `a`; and `Then the control socket is _register.sock`.
   Fails: module missing. GREEN: home.js.
2. RED — discover.test.js `describe('gitEnvOf')`:
   `Given GIT_DIR, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY, GIT_WORK_TREE and PATH, When filtered, Then only PATH and the non-git names remain`
   (also keep `HOME` and `GITHUB_TOKEN`: only the `GIT_` prefix goes).
   `describe('manifestEntryOf')`: rows `HEAD:.claude/workflow.md missing` → missing; 40-hex
   `blob 65536` → `{ sha }`; `blob 65537` → over; 64-hex blob → `{ sha }`; `tree 12` → not a
   file; `commit 3` → not a file; `garbage` → `null`; `<sha> blob 12 extra` → `null`; a
   two-line string → `null`. Fails: module missing.
3. RED — `describe('discoverRegistration')` silent and lookup rows (stub run):
   - `Given CLAUDE_PROJECT_DIR unset, When discovered, Then it is silent and runs nothing`;
   - `Given rev-parse, When discovered, Then git runs with safe.bareRepository=explicit, -C the project dir and no GIT_ variable`
     (deep-equal the first call's `command`/`args`; `Object.keys(options.env)` holds no `GIT_` name
     when the input env held `GIT_DIR`);
   - rev-parse status 128 → silent; second line `true` → silent; common dir that does not exist → silent;
   - batch-check `missing` → silent and `readOptIn` never called; status 1 →
     `{ reason: 'manifest lookup failed (exit 1)' }`; `tree` line → not a file; over → over;
     garbage → `manifest lookup failed (exit 0)`; the batch-check call carries
     `input: 'HEAD:.claude/workflow.md\n'` and `--git-dir <common>`.
   Fails: `discoverRegistration` not exported.
4. RED — blob and opt-in rows: blob call args `['--git-dir', common, 'cat-file', 'blob', sha]`
   with `maxBuffer: 65537`; `{ error: { code: 'ENOBUFS' }, status: null }` → over; status 128 →
   `manifest lookup failed (exit 128)`; `readOptIn` receives the blob text exactly;
   `{ optedIn: false }` → silent; `{ problem: 'relay refused: unknown relay: zulip (expected slack)' }`
   → that reason.
5. RED — derivation rows: common `<tmp>/日本/.git` (real dir) → `project name cannot name a Slack channel`;
   `CLAUDE_JOB_DIR: '/jobs/Bad_Id'` → `unreadable job id`; `/jobs/1F2E3D4C` → owner `1f2e3d4c`;
   locate call `command: 'bash'`, args `[RUN_LEDGER, 'locate', '--transcript', '/t/x.jsonl']`,
   `cwd: '<tmp>/tsgit'`; locate stdout `relay-mention /x/ledger.jsonl\n` → task `relay-mention`;
   empty → `job-1f2e3d4c`; status 2 → `task lookup failed (exit 2)`; no `transcript_path` → the
   argument is `''`; full row deep-equals
   `{ request: { op: 'register', repo: repoKeyOf(realpathSync(common)), project: 'tsgit', task: 'job-1f2e3d4c', owner: '1f2e3d4c' } }`.
6. GREEN — discover.js per the Context table; small private helpers per step.
7. GUARD — integration rows on real repos (each in its own `mkdtempSync(join(tmpdir(), 'discover-'))`,
   removed in `afterEach`), real `run`, `readOptIn` stub returning `{ optedIn: true }` and
   recording its text. They pass once GREEN lands:
   - `Given a worktree nested under the main checkout whose working file differs, When discovered from a subdir of it, Then the main HEAD blob is read`
     (main repo commits `.claude/workflow.md` = `---\nrelay: slack\n---\n`; `git worktree add -q .claude/worktrees/wt`;
     write `---\nrelay: zulip\n---\n` in the worktree's file uncommitted; `CLAUDE_PROJECT_DIR` =
     `<wt>/sub` made with mkdir; `readOptIn` text equals the main blob; request project is the
     main dir's slug);
   - `Given GIT_DIR, GIT_COMMON_DIR and GIT_OBJECT_DIRECTORY pointing at another repository, When discovered, Then the project's own blob is read`
     (another repo with a different committed manifest);
   - `Given a committed directory laid out as a bare repository, When discovered from it, Then it is silent and no blob is read`
     (`git init -q --bare evil` inside a normal repo, `CLAUDE_PROJECT_DIR` = that dir);
   - `Given a bare clone with a linked worktree, When discovered from the worktree, Then the project is the clone name without .git`
     (`git clone -q --bare <main> tsgit.git`; `git --git-dir <tsgit.git> worktree add -q <bw>`);
   - `Given a directory outside any repository, When discovered, Then it is silent`.
   The real locate prints nothing (no run ledger), so task is `job-1f2e3d4c`.
8. REFACTOR — functions under 20 lines; no nesting over 2.

### Gate

```bash
cd engine && node --test test/relay/home.test.js test/relay/discover.test.js test/relay/import-boundary.test.js
```

Then once: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`feat(relay): discover a repository's relay opt-in at the main checkout's HEAD`

## Part 4 — the daemon registers lanes at run time

Size: L (daemon wiring, eviction, bin row). Next parts rely on: the control socket
`<sock-dir>/_register.sock` answering `{"op":"register","repo","project","task","owner"}` with
`{"ok":true,"lane":"p_<16 hex>"}` or `{"ok":false,"reason"}`, and a listening
`<sock-dir>/p_<16 hex>.sock` before the reply is written (parts 6, 7, 8); `--lanes <path>` may
name a missing file; `adapter.forget?.(laneId)` called on eviction (part 5 implements it for
Slack); `relay.isIdle(laneId)`.

### Context

Files this part edits: `engine/src/relay/relay.js`, `engine/test/relay/relay.test.js`,
`engine/src/relay/daemon-main.js`, `engine/test/relay/daemon-main.test.js`,
`engine/test/relay/relay-daemon.bin.test.js`.

**relay.js.** `createRelay` (L62-212) returns `{ ask, startHeartbeat, close }` (L211). Entries
are keyed by `scopedKey(request, lane)` (L29-30), and `track(request, scoped, postRef)`
(L164-168) builds `{ request, scoped, postRef, state, waiters }`. Pass the lane to `track`
from `postNew` (L170-176) and store `laneId: lane.id` on the entry; add
`isIdle(laneId)` → no entry in `entries` has that `laneId`. An orphaned entry (grace armed, no
waiter) is still an entry, so busy. Return `{ ask, startHeartbeat, close, isIdle }`.

**daemon-main.js** (current, verified):

- L106-112 `readStartInputs`: `parseLaneTable(readFileSync(args.lanes, 'utf8'))`. New: read
  the table only when `existsSync(args.lanes)`; otherwise an empty `Map`. A path that exists
  but cannot be read (a directory, EACCES) still refuses as today. `parseOptions` L90-97 is
  unchanged: `--lanes` stays required, so relay.sh's `DAEMON_ARGV` and `is_relay_pid` match as
  before.
- L70 `MAX_SOCKET_PATH_BYTES = 104`, L75-81 `socketPathProblem(sockDir, lanes)` checks each
  static lane. Keep that loop first, then check the registered worst case
  `join(sockDir, 'p_' + '0'.repeat(16) + '.sock')` (sock dir + 24 bytes): over 104 →
  `registered lanes: socket path is <n> bytes, over 104`. A start with that problem refuses,
  so a register can never fail on length.
- L71 `MAX_REQUEST_BYTES`; add `export const MAX_REGISTER_BYTES = 4096`. L171-182
  `firstLineReader(onLine)` gains a second parameter `maxBytes` (default `MAX_REQUEST_BYTES`).
- L185-198 `handle(context)` adds each socket to `context.sockets` (today ONE Set shared by all
  lanes, made at L241). Make it one Set per lane context, so eviction can see a lane's open
  connections; `close` (L246-252) then destroys the sockets of every lane and of the control
  socket.
- L200-215 `listenOn(context, sockDir)`: generalise into a helper that listens on a given path
  with a given connection handler (rm a stale file first, chmod 0600 on listen) so it serves
  static lanes, registered lanes and the control socket.
- New `export const handleRegister = (context) => (socket) => …`: same first-line discipline
  as `handle`, bound `MAX_REGISTER_BYTES` (`request too large` then `destroySoon`), then
  `parseJson` (undefined → `not JSON`), `registerProblem` from './lanes.js', then
  `await context.register(request)` → `{ id }` → `socket.end(JSON.stringify({ ok: true, lane: id }) + '\n')`,
  or `{ refused }` → `refuseRequest(socket, refused, log)` (L154-157). Its socket error log:
  `socket-error control error=<message>`.
- A registered-lane manager built inside `serveLanes` (L238-253), module-private:
  `createLaneRegistry({ cap: io.laneCap ?? MAX_REGISTERED_LANES, isBusy })` from './lanes.js';
  `isBusy(id)` is true while the lane is not yet listening, has an open connection, or
  `!relay.isIdle(id)`. `register(fields)`: registry outcome `refused` → return it; `evicted` →
  await the evicted lane's server close, `rmSync(<its socket path>, { force: true })`,
  `adapter.forget?.(id)`, log `evicted lane=<id>`; `added` → start listening and log
  `registered lane=<id> project=<p> task=<t>`; known → nothing. Every register (added or
  known) awaits that lane's listening promise before it returns `{ id }`, so a reply never
  names a socket that is not there yet. A listen failure → `registry.remove(id)`, log
  `register-failed lane=<id> error=<message>`, return `{ refused: 'lane unavailable' }`.
- `serveLanes` also listens on `join(sockDir, CONTROL_SOCKET)` (CONTROL_SOCKET from
  './home.js'). The `listening adapter=… lanes=<n>` log keeps the static count. A static lane
  is never evicted and never counted.
- `io.laneCap` (optional, tests only, default `MAX_REGISTERED_LANES`) is read where
  `io.createAdapter` (L136) is.

Test helpers in daemon-main.test.js (verified): `sandbox()` L119-145 with `layout(laneRows)`,
`argvOf(layout, extra)`, `start(argv, io)`, `cleanup`; `fakeAdapter(overrides)` L281-299
(add a `forget` override when needed); `sendLine(path, request)` L301-315; `sendRaw(path, chunks)`
L603-621; `questionAsk(key)` L317; `logOf(layout)` L318; `waitFor(condition)` L470-477.
`laneIdOf` may be imported from '../../src/relay/lanes.js' for expected ids.
relay-daemon.bin.test.js: `startDaemon(dir, laneRows, extraArgs)` L47-60 always writes a lanes
file; `untilExists(path)` L18-24; `sendAndAwait(path, request)` L72+; `SOCKET_DEADLINE_MS`.

Existing rows that change meaning:

- daemon-main.test.js L198-207 `Given an unreadable lane table, When the daemon starts, Then it refuses`
  points `--lanes` at a missing file: it now starts. Rewrite it (step 3).
- L76-114 (`describe('socketPathProblem')`): the four rows size the sock dir so lane `a` lands
  at 104 bytes; the registered worst case is then 121 bytes and wins. Re-size them with a
  20-character lane id (`'l'.repeat(20)`, socket suffix 26 bytes, longer than the registered 24)
  and keep each row's intent and exact message (`lane <id>: socket path is <n> bytes, over 104`).
- L922-946 writes `allowList: ['U1']`. Part 5 tightens the allow-list to member ids
  (`^[UW][A-Z0-9]{2,}$`), which refuses `U1`. Change it here to `['U0123ABCD']`: it passes
  today and after part 5.

### TDD steps

1. RED — relay.test.js `describe('relay')`: `Given no ask on a lane, When asked if idle, Then it is`;
   `Given an open ask on lane a, When asked, Then a is busy and lane b is idle`;
   `Given an ask that settles, When asked after, Then the lane is idle again`;
   `Given an ask whose only waiter left, When asked before the grace ends, Then the lane is busy`.
   Use `setup()` (L78-84), `lane`, `oneQuestion`, `waiter()`, `closableWaiter()`, `push`.
   Fails: `isIdle` is not a function. GREEN: relay.js.
2. RED — socketPathProblem: re-sized static rows (Context) plus
   `Given a sock dir of 80 bytes, When checked with no static lane, Then there is no problem` and
   `Given a sock dir of 81 bytes, When checked with no static lane, Then the problem names registered lanes and 105 bytes`
   (`new Map()` as lanes). Fails: the registered case is not checked (null for 81).
3. RED — `describe('main refusals')`: the rewritten L198 row
   `Given a lane table path that does not exist, When the daemon starts with the canned adapter, Then it starts, opens no static lane socket and listens on the control socket`
   (`result.code` 0, `_register.sock` is a socket, mode 0600). Fails today: refused with ENOENT.
   GUARD `Given a lane table path that is a directory, When the daemon starts, Then it refuses`
   (passes today with EISDIR and after).
4. RED — new `describe('main registering lanes')` (canned args, injected adapters):
   - refusals through the control socket with exact replies: raw `nope\n` (via `sendRaw`) →
     `{"ok":false,"reason":"not JSON"}`; `questionAsk()` → `only register is accepted`;
     `{ op: 'register', repo: 'xyz', … }` → `repo must be 16 hex digits`; a first line of
     4097 bytes → `request too large`;
   - `Given a register sent to a static lane socket, When served, Then it is refused with only ask is accepted`;
   - `Given valid fields, When registered, Then the reply names p_de307eba1d86a66f, its socket exists with mode 0600 and the log holds registered lane=p_de307eba1d86a66f project=tsgit task=relay-mention`;
   - `Given a registered lane, When an ask arrives on its socket, Then the adapter posts it on that lane`
     (adapter `post` records `lane`; deep-equal `{ id: 'p_de307eba1d86a66f', project: 'tsgit', task: 'relay-mention' }`);
   - `Given the same fields registered twice, When the log is read, Then one registered line exists and both replies name the same lane`.
   Fails: no control socket (connect ENOENT).
5. RED — eviction (`io.laneCap: 2`, adapter with `forget` recording ids and a `candidates`
   that never yields, as `fakeAdapter()` L293 does):
   - `Given a full registry whose oldest lane is idle, When a third lane registers, Then the oldest is evicted, its socket is gone, the adapter forgets it and the log holds evicted lane=<id>`;
   - `Given an open ask on the oldest lane, When a third lane registers, Then the next idle lane is evicted and the ask stays open`
     (the ask's client socket is still open and has no reply);
   - `Given every registered lane busy (one open ask, one open connection), When another lane registers, Then it is refused with lane limit reached`;
   - `Given a static lane and a full registry, When a lane registers, Then the static socket stays`.
   Fails: no eviction exists.
6. RED — relay-daemon.bin.test.js new `describe('relay daemon registered lanes')`:
   `Given no lanes file and the canned adapter, When a lane registers and asks, Then the answer comes back`
   (spawn the bin with `--lanes <dir>/missing`, `--canned-delay-s 0`; wait for
   `sock/_register.sock`; register; `sendAndAwait` the ask on the returned lane socket → `ok: true`);
   `Given an open ask on a registered lane, When a second lane registers, Then the first ask is still open`
   (write a local `startBareDaemon(dir, extraArgs)` beside `startDaemon`: it writes no lanes file, passes `--lanes <dir>/missing` and waits for `sock/_register.sock` with `untilExists`; second daemon with `--canned-delay-s 30`; open ask held; register another; the held client
   has no reply and is not closed after the register reply; kill the daemon in `finally`).
   Fails: no control socket.
7. GREEN — daemon-main.js per the Context. The U1 fixture change (L928) in the same step.
8. REFACTOR — split `serveLanes` so no function exceeds 20 lines; the manager is a
   module-private factory; no shared mutable state outside it.

### Gate

```bash
cd engine && node --test test/relay/relay.test.js test/relay/daemon-main.test.js test/relay/relay-daemon.bin.test.js test/relay/relay-sh.test.js test/relay/import-boundary.test.js
```

Then once: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`feat(relay): the daemon registers lanes at run time on a control socket`

## Part 5 — Slack mentions, escaped titles and the member-id config

Size: M. Next parts rely on: nothing new by name; the docs (part 9) describe `mention`, the
member-id allow-list and the post shapes.

### Context

Files this part edits: `engine/src/relay/config.js`, `engine/test/relay/config.test.js`,
`engine/src/relay/adapters/slack-wire.js`, `engine/test/relay/adapters/slack-wire.test.js`,
`engine/src/relay/adapters/slack.js`, `engine/test/relay/adapters/slack.test.js`.

**config.js** (current): `SCHEMAS.slack` L15-22 (`allowList: isNonEmptyList`), `OPTIONAL`
L24 (`['projects']`), `normalise` L64-67 maps `allowList` entries through `String`, `loadConfig`
L69-78 validates then freezes. New:

- `MEMBER_ID = /^[UW][A-Z0-9]{2,}$/`; `allowList` valid only as a non-empty list whose every
  entry is a string matching it. Refusal stays `config refused: missing or invalid key allowList`.
- `mention`: optional, `'here'` or `'answerers'`; anything else → `missing or invalid key mention`.
  `OPTIONAL.slack` becomes `['projects', 'mention']`.
- `normalise` goes: a number can never be a member id, so the `String` mapping is dead.
  `loadConfig` returns `Object.freeze({ mention: 'here', ...raw })` after validation (named
  constant for `'here'`).
- Fixture consequence: config.test.js L12 `SLACK.allowList: ['U1']` becomes `['U0123ABCD']`;
  L60-69 `Given numeric ids, When loaded, Then allowList holds strings` becomes a refusal row.

**slack-wire.js** (current): `title` L16 (private), `renderSlackRoot(lane)` L22 returns
`{ text: title(lane) }` UNESCAPED; `renderSlackAsk(lane, ask)` L51-54 with
`text: title(lane) + ': ' + escapeMrkdwn(firstLine(ask))` (title unescaped) and
`blocks: questionBlocks(…)`; `renderSlackSettled(lane, ask, outcome)` L61-68, text starts with
the unescaped title. `section(text)` L19 is a verbatim mrkdwn section. New:

- `export const HERE_MENTION = '<!here>'`.
- `export const mentionOf = ({ allowList, mention })` → `'answerers'`: the de-duplicated
  allow-list as `<@ID>` joined by one space; anything else: `HERE_MENTION` (the config is
  validated upstream; the canned adapter never renders).
- `export const titleOf = (lane)` → `project · task` (raw; was `title`).
- `renderSlackRoot(lane)` → `{ text: escapeMrkdwn(titleOf(lane)) }` (no mention).
- `renderSlackAsk(lane, ask, mention)` → `text`: mention, one space, escaped title, `: `,
  escaped first question; `blocks`: `section(mention)` first, then today's question blocks
  (one mention for the whole post, whatever the question count).
- `renderSlackSettled(title, ask, outcome)` — first parameter is now the raw title string;
  text starts with `escapeMrkdwn(title)`; no mention block. The `answered by <@author>` lines
  stay live as today (L58-59).

**slack.js** (current): `post` L190-195 returns
`{ laneId, channel, rootTs, ts, at, kind, body }`; `settle` L171-176 reads
`lanes.get(postRef.laneId)` (undefined for a lane the start-time map never held);
`threads = createOnce()` L26, `threadOf` L60. New: `const mention = mentionOf(config)` once;
`post` renders with `mention` and adds `title: titleOf(lane)` to the postRef; `settle` renders
with `postRef.title` (no `lanes` read); new member `forget: (laneId) => threads.forget(laneId)`
(the `forget` of `createOnce` landed in part 2). `start` (L160-164) keeps asserting only the
start-time lanes. The `PostRef` JSDoc in relay.js stays as it is: the `title` field is
adapter-private.

Test helpers: slack-wire.test.js `LANE` L13, `questionPayload`, `question`, `askOf` L16-27,
`mrkdwnObjects` L58-63 inside `describe('slack render')`. slack.test.js `CONFIG` L11 (no
`mention`, `allowList: ['U-1']`, passed straight to the adapter, not through `loadConfig`),
`LANE`, `LANES`, `ASK` L12-14, `callsOf(fake, method)` L29, `startFakeSlack()` from
engine/test/relay/helpers/fake-slack.js (its `calls` hold `{ method, authorization, form }`).
config.test.js `SLACK` L9-13 and `write(…)` helper.

Existing slack-wire rows that change: every `renderSlackAsk(LANE, ask)` call in the file passes
`HERE_MENTION` as a third argument; L285-306 (exact blocks) gains the mention block first and
text `<!here> craft · task one: Q?`; L308-325 reads `result.blocks[2]` (was `[1]`); L78-89,
L150-182 and L327-347 call `renderSlackSettled('craft · task one', …)`.

### TDD steps

1. RED — config.test.js: `Given an allow-list entry that is not a member id, When loaded, Then it is refused`
   (rows `'U1'`, `'u012ab'`, `'<!here>'`, `'U012 AB'`, `7`) → `config refused: missing or invalid key allowList`;
   `Given W-prefixed and U-prefixed member ids, When loaded, Then they are kept`.
   Fails: today any non-empty list passes.
2. RED — `Given no mention key, When loaded, Then mention is here`; `Given mention answerers, …`
   kept; `Given mention everyone, When loaded, Then it is refused naming mention`.
   Fails: no default, no check. GREEN: config.js.
3. RED — slack-wire.test.js `describe('slack mentions')`:
   `mentionOf` rows: `{ allowList: ['U01', 'W02'] }` → `<!here>`; `mention: 'here'` → `<!here>`;
   `mention: 'answerers'`, `['U01', 'W02', 'U01']` → `<@U01> <@W02>`;
   `Given a three-question ask, When rendered with a mention, Then one mention block leads the post and the text starts with the mention`;
   `Given the root, the settled render and the expiry, When rendered, Then none holds <!here> or a member mention other than answered by`.
   Fails: `mentionOf` not exported; ask has no mention block.
4. RED — escaping: `Given a lane whose project and task hold <!channel> and <@U1>, When root, ask and settled are rendered, Then those markers appear only escaped`.
   Lens: `Given 300 seeded random questions, labels, projects and tasks, When rendered, Then no string outside the mention holds <@, <! or <#`
   (alphabet with `<`, `>`, `&`, `@`, `!`, `#`, `|`, letters, space; collect every string
   value of root, ask and an expired settle; drop `blocks[0].text` and the leading mention of
   `text`). Fails: root and title are unescaped today.
5. GREEN — slack-wire.js; update the existing rows listed in Context.
6. RED — slack.test.js: `Given an ask on a lane absent from the start-time map, When it settles, Then chat.update carries that lane's title`
   (post on `{ id: 'p_0123456789abcdef', project: 'craft', task: 'job-x' }`, settle answered;
   update `form.text` starts with `craft · job-x: `);
   `Given a forgotten lane, When it posts again, Then a new thread root is opened`
   (two root `chat.postMessage` calls without `thread_ts`);
   `Given the default config, When an ask is posted, Then its text starts with <!here>`;
   `Given mention answerers, When an ask is posted, Then its text starts with <@U-1>`.
   Fails: settle reads `lanes.get` (undefined lane → TypeError), no `forget`, no mention.
7. GREEN — slack.js.
8. REFACTOR — `title` helper renamed `titleOf` everywhere; no unused import.

### Gate

```bash
cd engine && node --test test/relay/config.test.js test/relay/adapters/slack-wire.test.js test/relay/adapters/slack.test.js test/relay/daemon-main.test.js test/relay/relay-daemon.bin.test.js
```

Then once: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`feat(relay): mention each question post and escape every title`

## Part 6 — the plugin hook entry

Size: L. Next parts rely on: `runPluginHook({ stdin, env, stdout, stderr, connect, run, home, readOptIn, registerDeadlineMs })`
from engine/src/relay/hook-main.js (part 7); `relayHomeOf(env, home)` now in
engine/src/relay/home.js.

### Context

Files this part edits: `engine/src/relay/hook-main.js`, `engine/test/relay/hook-main.test.js`,
`engine/src/relay/home.js`, `engine/test/relay/home.test.js`,
`engine/src/relay/session-main.js`, `engine/test/relay/session-main.test.js`.

**Move `relayHomeOf`.** session-main.js L25-26 defines
`relayHomeOf = (env, home) => env.CRAFT_RELAY_HOME ? resolve(env.CRAFT_RELAY_HOME) : join(home, '.config', 'craft-relay')`,
used at L115. Move it verbatim into home.js (import `join`, `resolve` from node:path); in
session-main.js import it from './home.js' and drop `resolve` from the node:path import at L5
if nothing else uses it (only L26 does). Move its three tests (session-main.test.js L51-86,
`describe('relayHomeOf')`) into home.test.js unchanged and drop `relayHomeOf` from the
session-main.test.js import at L9 (`isAbsolute` stays imported there only if still used).

**hook-main.js** (current, 70 lines): `requestOf(payload)` L5-12, `replyProblem` L14-19,
`firstOutcomeOf(socket)` L22-30, `exchange({ connect, socketPath, request }, onReplyLine, fallBack)`
L32-47 (error → `daemon unreachable (<code>)`, close → `daemon closed without a reply`),
`answerWith` L49-55, `runHook` L57-70 (UNCHANGED in behaviour and messages, including
`RELAY_SOCKET unset`). New imports: `join` from node:path, `discoverRegistration` from
'./discover.js', `CONTROL_SOCKET`, `REGISTERED_LANE`, `relayHomeOf` from './home.js'.

- `exchange` gains two optional fields: `unreachable` (code → reason; default the current
  `daemon unreachable (<code>)`) and `deadline` (`{ ms, reason }`). With a deadline, a timer
  calls the first-outcome guard with `fallBack(deadline.reason)`; every outcome clears it
  (`firstOutcomeOf(socket, onFirst)` runs `onFirst` before the action).
- `export const REGISTER_DEADLINE_MS = 5000`.
- `export const runPluginHook = (…)` decision order (stop at the first outcome):

| # | Check | Outcome |
|---|---|---|
| 1 | stdin parses to a non-null value | else `unparseable stdin` |
| 2 | `isRelayable(payload)` (PreToolUse + AskUserQuestion) | else silent |
| 3 | `env.RELAY_SOCKET` unset or empty | else silent: no connect, no run (the launcher hook owns it) |
| 4 | `env.CLAUDE_JOB_DIR` set and non-empty | else silent (interactive session) |
| 5–9 | `await discoverRegistration({ env, payload, run, readOptIn })` | `{ silent }` → silent; `{ reason }` → that reason |
| — | `requestOf(payload)` | undefined → `unrelayable payload` (checked only now, so a non-opted-in session stays silent) |
| 10 | control socket `join(relayHomeOf(env, home), 'sock', CONTROL_SOCKET)`, request `found.request`, deadline `registerDeadlineMs` with reason `register timed out`, `unreachable` → `relay not running (<code>)` | reply: undefined/null → `unparseable reply`; `ok !== true` → `daemon refused: <reason>`; `lane` not a string matching `REGISTERED_LANE` → `reply without a valid lane` (checked before the lane is joined to a path) |
| 11 | lane socket `join(<sock dir>, <lane> + '.sock')`, the ask request of `requestOf` (no lane field), today's `answerWith` | today's reasons |

Every non-silent fallback writes exactly `relay-hook: <reason>; falling back to the session prompt\n`
on stderr; stdout stays empty; the promise resolves (the bin exits 0). Share one fallback
helper with `runHook`.

Test file conventions (hook-main.test.js, verified): `askPayload` L8-26, `capture()` L28,
`run(stdin, env)` L30-35 for `runHook`, `within(promise, ms)` L37-41, `describe('runHook')`
L43 with `dir = mkdtempSync('/tmp/r-')` and `listen(name, onConnection)` L57-62 (one `server`
variable; the new describe needs two servers, so keep a list and close all in `afterEach`).
New describe `runPluginHook` with helpers: `optedInRun(common)` (stub `run` answering
rev-parse `<common>\nfalse\n`, batch-check `<40 hex> blob 20`, blob `---\nrelay: slack\n---\n`,
locate empty) recording calls; `common = join(dir, 'tsgit', '.git')` made with mkdirSync;
env `{ CLAUDE_JOB_DIR: '/jobs/1f2e3d4c', CLAUDE_PROJECT_DIR: join(dir, 'tsgit'), CRAFT_RELAY_HOME: dir }`;
`readOptIn: async () => ({ optedIn: true })`; a counting `connect` wrapper around node:net
`connect`; the control socket at `join(dir, 'sock', '_register.sock')` (mkdir `sock`); lane
`p_0123456789abcdef`.

### TDD steps

1. REFACTOR first (behaviour-preserving) — move `relayHomeOf` to home.js with its three tests.
   GUARD: home.test.js and session-main.test.js pass unchanged in content.
2. RED — `describe('runPluginHook')`:
   `Given RELAY_SOCKET set and listening control and lane sockets, When the plugin hook runs on an ask, Then it connects zero times, runs nothing and prints nothing`;
   `Given CLAUDE_JOB_DIR unset or empty, When it runs, Then it runs nothing and prints nothing`;
   `Given a PermissionRequest or another tool, When it runs, Then it prints nothing`;
   `Given stdin that is not JSON, When it runs, Then stderr is the unparseable stdin line`.
   Fails: `runPluginHook` is not exported (TypeError: sut is not a function).
3. RED — discovery outcomes: rev-parse status 128 → nothing printed, zero connects;
   batch-check `<sha> tree 4` → stderr exactly
   `relay-hook: manifest refused: not a file; falling back to the session prompt\n`;
   `readOptIn` → `{ problem: 'relay refused: unknown relay: zulip (expected slack)' }` → that line;
   opted in, no control socket → `relay-hook: relay not running (ENOENT); falling back to the session prompt\n`;
   opted in, payload whose question has no options → `unrelayable payload`, zero connects.
4. RED — register replies (control server writes one line): `{"ok":false,"reason":"lane limit reached"}`
   → `daemon refused: lane limit reached`; `garbage` → `unparseable reply`; lanes `../x`,
   `p_ZZ`, `p_0123456789abcdef/../x` → `reply without a valid lane` and the lane server sees
   zero connections; the register request deep-equals
   `{ op: 'register', repo: <16 hex>, project: 'tsgit', task: 'job-1f2e3d4c', owner: '1f2e3d4c' }`
   (assert `repo` with `/^[0-9a-f]{16}$/`).
5. RED — `Given a control socket that never replies, When the deadline is 50 ms, Then stderr is the register timed out line`
   (resolves within `within(…, 2000)`; no wall-clock upper bound beyond that guard).
6. RED — `Given an opted-in session and a daemon that answers, When the plugin hook runs, Then stdout holds the answers and the ask carries no lane field`
   (`JSON.parse(stdout).hookSpecificOutput.updatedInput.answers` deep-equals `{ 'Pick one?': 'A' }`;
   the lane server's request has `op: 'ask'` and no `lane`/`channel` key).
7. GREEN — `exchange` options, `runPluginHook`, shared fallback.
8. GUARD — every existing `describe('runHook')` row passes unchanged.
9. REFACTOR — `runPluginHook` under 20 lines: extract the register step and the reply check.

### Gate

```bash
cd engine && node --test test/relay/hook-main.test.js test/relay/home.test.js test/relay/session-main.test.js test/relay/import-boundary.test.js
```

Then once: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`feat(relay): the plugin hook entry routes an opted-in background session`

## Part 7 — the composition root and the ask-hook bin

Size: M. Next parts rely on: an executable `engine/bin/ask-hook.js` (part 8 binds it in
hooks.json).

### Context

Files this part creates or edits: `engine/src/ask-hook-main.js` (new),
`engine/test/ask-hook-main.test.js` (new), `engine/bin/ask-hook.js` (new, mode 0755),
`engine/test/ask-hook.bin.test.js` (new), `test/manifest-lint.test.js`,
`test/relay-bins.test.js`.

**ask-hook-main.js** sits outside engine/src/relay and its name does not start with `relay-`,
so the relay import boundary does not cover it. Static imports: ONLY `runPluginHook` from
'./relay/hook-main.js' and `relayOptInOf` from './relay-opt-in.js'. The YAML parser is
reached only through the dynamic import of './frontmatter.js' (engine/src/frontmatter.js L6
imports js-yaml at load; `parseManifestContent(content)` L56-60). Exports:

- `readOptInWith(loadParser)` → `async (text)` →
  `loadParser()` rejects → `{ problem: 'manifest parser unavailable (<error.code>)' }`;
  `parseManifestContent(text)` throws → `{ problem: 'manifest unparseable: <first line of error.message>' }`
  (a js-yaml message's first line holds the reason and a position, never file text; the lines
  after it quote the file); otherwise `relayOptInOf(manifest)`, a `problem` prefixed
  `relay refused: `.
- `runAskHook({ stdin, env, stdout, stderr, connect, run, home, loadParser })` with
  `loadParser` defaulting to a dynamic import of './frontmatter.js', calls
  `runPluginHook({ stdin, env, stdout, stderr, connect, run, home, readOptIn: readOptInWith(loadParser) })`.

**engine/bin/ask-hook.js** (thin, model: engine/bin/relay-hook.js, 6 lines): shebang
`#!/usr/bin/env node`; reads stdin with `readFileSync(0, 'utf8')`; passes `process.env`,
`process.stdout`, `process.stderr`, node:net `connect`, `homedir()` and a `run` wrapper over
`spawnSync` that returns `{ status, stdout, error }` with `encoding: 'utf8'` plus the given
options. `chmod 755` it; git records 100755.

Pinned parser facts (probed): a duplicated `relay:` key, fenced or not → `YAMLException`,
first message line `duplicated mapping key (2:1)`; fence-less `We use craft.` → the string
`We use craft.` (not opted in, silent); `relay: [slack]` → `{ relay: ['slack'] }`.

test/manifest-lint.test.js (CommonJS): `runLint(path)` L11-24 runs scripts/manifest-lint.sh,
exit 0 valid, 2 invalid with `INVALID manifest`. Add three rows that write their manifest into
a `fs.mkdtempSync(path.join(os.tmpdir(), 'relay-lint-'))` dir (removed in a `finally`) — not
committed fixtures, to keep this part within six files:
`---\nrelay: slack\n---\n# W\n` (exit 0), `---\nrelay: zulip\n---\n` (exit 2, output holds
`unknown relay: zulip (expected slack)`), `---\nrelay: { adapter: slack, channel: x }\n---\n`
(exit 2, `relay must be the string slack`).

test/relay-bins.test.js L13-16: the `[file, shebang]` list gains
`['engine/bin/ask-hook.js', '#!/usr/bin/env node']`.

### TDD steps

1. RED — ask-hook-main.test.js `describe('readOptInWith')`:
   `Given a parser that fails to load with ERR_MODULE_NOT_FOUND, When read, Then the problem is manifest parser unavailable (ERR_MODULE_NOT_FOUND)`;
   with the real loader: duplicated key text whose body holds `SECRET` →
   `{ problem: 'manifest unparseable: duplicated mapping key (2:1)' }` and no `SECRET`;
   `We use craft.` → `{ optedIn: false }`; `---\nrelay: zulip\n---\n` →
   `{ problem: 'relay refused: unknown relay: zulip (expected slack)' }`;
   `---\nrelay: slack\n---\n` → `{ optedIn: true }`. Fails: module missing.
2. RED — `describe('runAskHook')` with a counting `loadParser` and a stub `run` (its rev-parse answer names a REAL dir made with mkdirSync, for example `<tmp>/tsgit/.git`: discovery takes its realpath before the manifest lookup; env as in part 6's plugin rows): interactive
   (`CLAUDE_JOB_DIR` unset), launcher (`RELAY_SOCKET` set), no repository (rev-parse 128), no
   manifest (batch-check `HEAD:.claude/workflow.md missing`) → `loadParser` called 0 times,
   stdout and stderr empty; `loadParser` rejecting with `{ code: 'ERR_MODULE_NOT_FOUND' }` on a
   found blob → stderr exactly
   `relay-hook: manifest parser unavailable (ERR_MODULE_NOT_FOUND); falling back to the session prompt\n`.
3. RED — `Given ask-hook-main.js, When its import specifiers are read, Then frontmatter.js is reached only through a dynamic import`
   (re-declare the three patterns of engine/test/relay/import-boundary.test.js L11-13 in this
   test; static + side-effect specifiers deep-equal `['./relay/hook-main.js', './relay-opt-in.js']`
   in any order; dynamic ones deep-equal `['./frontmatter.js']`).
4. GREEN — ask-hook-main.js.
5. RED — ask-hook.bin.test.js:
   `Given a payload for another tool, When the bin runs, Then it exits 0 and prints nothing`;
   `Given an opted-in repository and a canned daemon, When the bin runs on an ask, Then stdout holds the answers`
   (git repo in `mkdtempSync('/tmp/r-')` with `.claude/workflow.md` = `---\nrelay: slack\n---\n`
   committed; relay home another `/tmp/r-` dir; spawn engine/bin/relay-daemon.js with
   `--adapter canned --canned-delay-s 0 --lanes <home>/lanes --sock-dir <home>/sock --state <home>/state`
   (no lanes file); wait for `<home>/sock/_register.sock` under a 15 s deadline; spawn the hook
   bin with the ask payload on stdin and env
   `{ PATH, HOME: <tmp>, CRAFT_RELAY_HOME: <home>, CLAUDE_JOB_DIR: '/jobs/1f2e3d4c', CLAUDE_PROJECT_DIR: <repo> }`;
   `answers` deep-equal the first option of each question; SIGKILL the daemon in `finally`).
   test/relay-bins.test.js row for ask-hook.js. Fails: the bin does not exist.
6. GREEN — engine/bin/ask-hook.js, chmod 755.
7. GUARD — the three test/manifest-lint.test.js rows: they pass (part 1 landed the lint);
   kept here as the bin-level proof that the lint and the hook give one verdict.
   GUARD — engine/test/bin-entry-symlink.bin.test.js enumerates the new bin and passes
   (empty stdin → `unparseable stdin` on stderr). GUARD — import-boundary test unchanged.

### Gate

```bash
cd engine && node --test test/ask-hook-main.test.js test/ask-hook.bin.test.js test/bin-entry-symlink.bin.test.js test/relay/import-boundary.test.js
```

```bash
node --test test/manifest-lint.test.js test/relay-bins.test.js
```

Then once: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`feat(relay): ask-hook composition root and bin`

## Part 8 — relay.sh starts without a lane table; the plugin registers the hook

Size: M. Next parts rely on: the shipped behaviour only (part 9 documents it).

### Context

Files this part edits: `scripts/relay.sh`, `engine/test/relay/relay-sh.test.js`,
`hooks/hooks.json`, `test/hooks.test.js`, `test/craft-root-shim.test.js`.

**scripts/relay.sh** (verified): L10 `LANES`, L11 `SOCK_DIR`, L16 `DAEMON_ARGV` (keeps
`--lanes "$LANES"`: `is_relay_pid` L32-36 matches on it), L43-45 `lane_ids`, L47-52
`sockets_ready` (every static socket), L73-94 `cmd_start` whose L75-78 refuse a missing
`lanes` (`relay: no lane table at …`, exit 1). New:

- a named constant `CONTROL_SOCKET="_register.sock"` near L11;
- `cmd_start`: delete L75-78. L85 `rm -f "$SOCK_DIR"/*.sock` already clears the control socket;
- `sockets_ready`: first `[ -S "$SOCK_DIR/$CONTROL_SOCKET" ] || return 1`; then, only when
  `[ -f "$LANES" ]`, the existing loop over `lane_ids`. An empty but present `lanes` still
  fails start through the daemon (`lane table refused: no rows`);
- `session`, `stop`, `status`: unchanged.

**hooks/hooks.json** `PreToolUse` (L4-11) holds one Bash binding. Append a second entry,
keeping the Bash one first (the hooks test's `registeredCommand(event)` L671-674 reads the
first binding):

```json
{
  "matcher": "AskUserQuestion",
  "hooks": [
    { "type": "command", "command": "\"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/ask-hook.js\"", "timeout": 86400 }
  ]
}
```

test/hooks.test.js (CommonJS, no `// Arrange` comments in this file — follow it): helpers
`readHooksConfig()` L667, `expandHookCommand(command, env)` L677-681, `withSpacedRoots(act)`
L683-693, `assertExecutableFile(path)` L695-699, `TOOL_EVENTS` and `bindsTool` L750-752.
Rows that change: L737-752 deep-equals `PreToolUse` to the Bash binding alone; L754-763
asserts NO binding matches AskUserQuestion. test/craft-root-shim.test.js L16 pins
`{ file: 'hooks/hooks.json', count: 3 }`; the new command adds a fourth shimmed path.

engine/test/relay/relay-sh.test.js (no semicolons): `run(args)` L48-53, `writeLanes` L65-68,
`pidFile`, `recordedPid`, `isAlive`, `DAEMON_FLAGS` L22 (canned), `beforeEach` L124-143 (root
`mkdtempSync('/tmp/r-')`, stub `claude` writing argv and env). L190-201
`Given no lane table, When relay.sh start runs, Then it exits 1 naming the missing table and records no pid`
inverts.

### TDD steps

1. RED — relay-sh.test.js, replace L190-201:
   `Given no lane table, When relay.sh start runs, Then it exits 0 once the control socket exists and records a live pid`
   (status 0, `relay: started (pid <n>)`, `statSync(<home>/sock/_register.sock).isSocket()`,
   `isAlive(recordedPid())`). Fails: exit 1, `relay: no lane table at …`.
   Extend L159-172 (`Given a lane table and the canned adapter …`) to also assert the control
   socket exists; GUARD for the static sockets.
   `Given an empty lanes file, When relay.sh start runs, Then it exits 1 with the daemon refusal`
   (`lane table refused: no rows`): GUARD (passes today, must stay).
2. GREEN — relay.sh.
3. GUARD — every `describe('session')` row of relay-sh.test.js passes unchanged (the launcher's
   surface and behaviour do not move).
4. RED — test/hooks.test.js:
   - replace L737-752 with `Given hooks/hooks.json, when parsed, then PreToolUse binds Bash to the git hook and AskUserQuestion to the quoted ask-hook command with a one-day timeout`
     (deep-equal both entries);
   - replace L754-763 with `Given hooks/hooks.json, when parsed, then exactly one tool event binding matches AskUserQuestion`
     (result deep-equals `['PreToolUse:AskUserQuestion']`);
   - add `Given a plugin root containing a space, when the AskUserQuestion command is expanded by sh, then it is one word naming the executable ask-hook bin under that root`
     (`withSpacedRoots`, expand the second PreToolUse command, deep-equal
     `[path.join(plugin, 'engine', 'bin', 'ask-hook.js')]`, `assertExecutableFile`) and its
     `CRAFT_ROOT wins` twin.
   test/craft-root-shim.test.js L16 count 3 → 4.
   Fails: no AskUserQuestion binding; shim count 3.
5. GREEN — hooks/hooks.json.

### Gate

```bash
cd engine && node --test test/relay/relay-sh.test.js
```

```bash
node --test test/hooks.test.js test/craft-root-shim.test.js
```

Then once: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`feat(relay): start without a lane table and register the plugin AskUserQuestion hook`

## Part 9 — documentation

Size: M (docs only, no `src/` delta).

### Context

Files this part edits: `docs/guides/ask-relay.md`, `docs/contributing/specs/relay.md`,
`docs/contributing/specs/driver.md`, `docs/guides/customizing.md`, `CHANGELOG.md`.

Read first: the design doc (§ 2 opt-in and "What an untrusted clone can cause", § 5 lanes,
§ 6, § 7 table, § 9 mentions) and the code as landed: engine/src/relay-opt-in.js,
engine/src/relay/discover.js, engine/src/relay/lanes.js (`registerProblem`), engine/src/relay/daemon-main.js
(control socket), engine/src/relay/hook-main.js (`runPluginHook`), engine/src/relay/config.js,
engine/src/relay/adapters/slack-wire.js. Lesson docs/contributing/lessons/019-a-security-claim-is-written-from-the-refusal-list.md:
write every "only", "never", "cannot" from the code's refusal list, name what passes unchecked
in the same paragraph, and re-read each such word against the code before committing.
README.md already lists the guide (L317); it needs no row. Its corpus count line counts
designs and plans only, not guides.

**ask-relay guide** (current headings L7, L13, L43, L71, L87, L103, L111, L128, L144):

- "How it fits together" (L7-11): the daemon also listens on a control socket; a lane is
  static (a `lanes` row) or registered at run time by the plugin hook.
- New section after "Run it": **Opt a repository in** — `relay: slack` as a top-level key
  in the committed .claude/workflow.md (fenced frontmatter); read from the main checkout's
  `HEAD` through the git common dir, so a worktree, a branch or an uncommitted edit does not
  count; only background sessions (`CLAUDE_JOB_DIR` set, a nested `claude -p` included) with
  craft enabled, the daemon running; channel named after the repository directory (slugged),
  `projects` maps a project to a channel id; two repositories with one directory name share the
  channel, with separate lanes and threads; task = the craft run bound to the transcript, else
  `job-<job id>`; the person's daemon home must reach the session: set `env.CRAFT_RELAY_HOME`
  in user settings when it is not the default.
- Relay home table (L47-54) and config (L58-69): sock/_register.sock, `sock/p_<16 hex>.sock`;
  `allowList` member ids only (`U…`/`W…`, two or more capitals or digits after the letter);
  optional `mention`: `here` (default, posts `<!here>`) or `answerers` (posts the allow-listed
  members); `lanes` optional; a relay home whose sock/ path is over 80 bytes is refused.
- "Run it" L79: `start` waits for the control socket and every static socket; drop the
  `no lane table` sentence.
- "Launch a relayed session" L101: reword — a `relay.sh session` session loads user settings
  only; a plugin-routed session loads the repository's settings as any `claude --bg`; the
  plugin hook steps aside when `RELAY_SOCKET` is set, so one question makes one post.
- "Security model" L111-126: add, from the refusal lists — control socket accepts `register`
  only (refusals: `not JSON`, `request must be an object`, `only register is accepted`,
  `repo must be 16 hex digits`, `project cannot name a Slack channel`, `task must be a slug`,
  `owner must be a slug`, `lane limit reached`, `request too large` over 4 KiB,
  `lane unavailable`); the hook's git calls drop every `GIT_` variable and refuse a bare
  layout; the manifest blob is read up to 64 KiB; the repository can only say yes, the
  channel, workspace, answerers and mention are the machine owner's; what an opted-in
  untrusted clone can cause (the design's § 2 list) and what passes unchecked (question text,
  channel chosen by directory name, the repository's own settings, which can set
  `env.RELAY_SOCKET` or add a hook); a session may register another session's fields and so
  reach its thread (same OS user, unchanged limit). Reword L119 (verbatim text) for the
  mention block and the escaped title; reword L123.
- "Edge behaviour": static rows stay; add a registered lane after a restart (re-registers,
  new thread), the cap (64; least recently registered idle lane evicted; refused when all busy),
  a repository with a refused `relay` value or an unparseable manifest (one stderr line), a
  session that starts a craft run after a first question (moves to a new thread).
- Hook stderr reasons, plugin route: `unparseable stdin`, `manifest refused: not a file`,
  `manifest refused: over 65536 bytes`, `manifest lookup failed (exit <n>)`,
  `manifest parser unavailable (<code>)`, `manifest unparseable: <line>`,
  `relay refused: <problem>`, `project name cannot name a Slack channel`, `unreadable job id`,
  `task lookup failed (exit <n>)`, `unrelayable payload`, `relay not running (<code>)`,
  `register timed out`, `daemon refused: <reason>`, `unparseable reply`,
  `reply without a valid lane`, then the ask reasons of the launcher hook.
- "Known limits" L146-164: remove `Lanes are fixed at daemon start` (reword: the static table
  is read at start; registered lanes are added while it runs); reword
  `A relayed session loads user settings only` to the launcher route only; add
  `<!here> in a thread may notify nobody` (Slack: `@here` does not notify in threads or
  when notifications are paused; switch: `"mention":"answerers"`); add the same-name
  repositories row; keep the notification-preview row, now naming the mention prefix; add the
  open rows never checked live: the plugin hook sees `CLAUDE_JOB_DIR`; a plugin hook waits
  86400 s; what `<!here>` and member mentions notify in a thread reply; whether print mode
  offers `AskUserQuestion`.

**relay spec**: `subjects:` (L2-20) add engine/src/relay/home.js, engine/src/relay/project.js,
engine/src/relay/discover.js, engine/src/ask-hook-main.js, engine/src/relay-opt-in.js,
engine/bin/ask-hook.js (all exist by now; intention-lint checks they resolve). AskPort table:
optional `forget(laneId)`. L41 paragraph: mention block, escaped title, settled update carries
no mention. "Wire": a **Control socket** subsection (request/reply lines, refusals, idempotent
register, `p_` + 16 hex of sha256 of `repo\nproject\ntask\nowner`, reply only once the lane
socket listens, `MAX_REGISTER_BYTES` 4096). "Lifecycle constants": `MAX_REGISTERED_LANES` 64,
`REGISTER_DEADLINE_MS` 5000, `MAX_MANIFEST_BYTES` 65536. "Relay home" table: control socket,
registered sockets, config.json `mention`, `lanes` optional, sock dir bound 80 bytes. "Hook":
the plugin entry ask-hook.js with its decision order and reasons; the launcher hook
unchanged; git hardening.

**driver spec** L33-37: a driven session in an opted-in repository is routed by the plugin hook
with no launcher (the driver passes `CRAFT_DRIVER_STATE` through `--settings` env as today);
`relay.sh session --driver-state` stays for static lanes.

**customizing guide** Ports table (L213-224): one row
`| **relay** *(Tier 0)* | `relay: slack` sends a background session's questions to Slack through your running relay daemon | only `.claude/workflow.md` at the main checkout's `HEAD` counts; the key names no channel, token or Slack id (those stay in your relay home) | [ask relay guide](ask-relay.md) |`
and add "relay" to the section title list at L211.

**CHANGELOG** `[Unreleased]` `### Added` (L13-16): one line for the opt-in
(`relay: slack` in .claude/workflow.md routes a background session's questions through the
running relay with no lane row and no restart; channel per repository; `mention` in
config.json); `### Changed`: `relay.sh start` no longer needs a `lanes` file; the Slack
`allowList` now accepts member ids only; each question post mentions `<!here>` by default.

### TDD steps

1. GUARD — `node --test test/ask-relay-guide.test.js` (it requires `CRAFT_RELAY_HOME`,
   `--adapter canned` and `--setting-sources user` in the guide; keep all three) and
   `node --test test/living-corpus.test.js`.
2. Write the docs above. Every security sentence comes from a refusal list in the code; probe
   one unlisted input per new "only"/"never" claim with a stub before writing it (lesson above).
3. GUARD — `node engine/bin/intention-lint.js docs/contributing/specs/relay.md docs/contributing/specs/driver.md`
   and `node engine/bin/readme-drift.js` exit 0.

### Gate

```bash
node --test test/ask-relay-guide.test.js test/living-corpus.test.js test/source-hygiene.test.js
```

Then once: `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?`.

### Commit

`docs(relay): project opt-in, registered lanes and mentions`
