# Plan — relay-driven-session

> Source: design doc `docs/contributing/design/relay-driven-session.md` · Rulings R-752, R-753,
> R-754, R-755, R-756 (settled, never re-opened here), doctrine D-16; earlier rulings on these
> paths R-634, R-743, R-744, R-751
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

Three parts, in order: the node writer (part 1) defines the argv the launcher calls (part 2),
and the docs (part 3) describe both. Parts 1 and 2 are not merged: different languages,
different test files, and part 2's suite spawns a daemon per row while part 1's runs in process.

## Requirement map

| Req | Delivered by |
|---|---|
| 1 driver state dir written into the settings, byte for byte | Part 1 (argv, buildSettings, round-trip row), Part 2 (launcher passes it as one word) |
| 2 settings hold exactly RELAY_SOCKET, the hook, optional CRAFT_DRIVER_STATE; caller settings flags still refused | Part 1 (deep-equal and key rows), Part 2 (forbidden rows repeated with the flag) |
| 3 `claude` never inherits CRAFT_DRIVER_STATE; one stderr note when set, non-empty and no flag | Part 2 |
| 4 empty, relative, missing, non-dir, unwritable dir refused, exit 2, nothing written | Part 2 |
| 5 undriven launch unchanged | Part 1 (GUARD rows), Part 2 (GUARD rows) |
| 6 tokens never reach the session | Part 2 (sentinel rows) |
| 7 two driven sessions never share a file | Part 1 (naming rows) |
| 8 guide, relay spec, driver spec agree; guide limit row removed | Part 3 |

Public-surface decisions, made here:

- `relay.sh session <lane> [--driver-state <dir>] [--] [claude args...]`: PUBLIC (a user
  command). Its surface gates: the `usage` line and header comment of the script (part 2), the
  guide, the relay spec, the driver spec and a CHANGELOG `### Added` line (part 3).
- `relay-session <lane> [--driver-state <dir>]` (engine bin argv): INTERNAL; the launcher is its
  only documented caller. Documented in the relay spec only (part 3).
- `buildSettings` keeps its export (already exported, tests only); it gains an optional
  `driverState` field. The file-name helper part 1 adds is NOT exported.

## Part 1 — relay-session takes an optional driver state dir

### Context

Files this part edits: `engine/src/relay/session-main.js`, `engine/test/relay/session-main.test.js`.

Current code in engine/src/relay/session-main.js (verified against the file):

- L1-6 imports: node:fs, node:net, node:os, node:path, node:url, ./lanes.js. Add
  `import { createHash } from 'node:crypto';` — the relay import boundary
  (engine/test/relay/import-boundary.test.js) allows `node:` built-ins and relay-local files
  only. Never import engine/src/driver-state-main.js: the dir is checked by the launcher, not
  here. Hash precedent: engine/src/relay/answer-mapping.js L26-30
  (`createHash('sha256').update(…).digest('hex').slice(0, 16)`).
- L11-17 constants. L17: `const USAGE = 'usage: relay-session <lane>';` becomes
  `'usage: relay-session <lane> [--driver-state <dir>]'`. Add named constants (no magic
  values): `DRIVER_STATE_FLAG = '--driver-state'`, `DRIVER_STATE_HASH_HEX_DIGITS = 16`,
  `SETTINGS_SUFFIX = '.settings.json'` (or equivalent names).
- L27-34 `export const buildSettings = ({ socketPath, hookPath }) => ({ env: { RELAY_SOCKET: socketPath }, hooks: {…} })`.
  New signature `({ socketPath, hookPath, driverState })`. When `driverState === undefined`
  the env object is exactly `{ RELAY_SOCKET }` — the key must be ABSENT, not set to
  undefined. Otherwise `{ RELAY_SOCKET, CRAFT_DRIVER_STATE: driverState }`, in that key order.
  Hooks unchanged.
- L77-93 `writeSettings(relayHome, id, settings)` builds the file as
  join(dir, id + '.settings.json'). Change the second parameter to the file name (computed by
  the caller); keep the staging dir, mode 0600 file, mode 0700 dir, rename and the existing
  comment untouched.
- New private helper (not exported), for example `settingsFileName(id, driverState)`:
  undriven → id + '.settings.json'; driven → id + '.' + first 16 hex digits of sha256 of the
  exact dir string + '.settings.json'.
- L95-106 `session(argv, io, deps)`. L97 `if (argv.length !== 1) throw new Refusal(USAGE);`
  and L98 `const [id] = argv;` become an argv parse, for example a private
  `parseArgv(argv)` returning `{ id, driverState }`. Accepted shapes only: `[lane]`, and
  `[lane, '--driver-state', dir]` with `dir !== ''`. Every other shape throws
  `new Refusal(USAGE)` before any read or write. No character class is refused in `dir` and
  `hookPathProblem` is NOT applied to it (the value is written as a JSON string, never pasted
  into a command). No existence/absolute/writable check here: the launcher runs
  `driver-state.sh active` first.
- L105 passes `buildSettings({ socketPath, hookPath, driverState })` and the computed file
  name to `writeSettings`. Order of checks unchanged otherwise: argv, lane table, hook path,
  socket probe, write.
- `main` (L108-117) unchanged: a `Refusal` prints `relay-session: refused: <message>\n`,
  exit 2.
- engine/bin/relay-session.js passes `process.argv.slice(2)` straight through: no change.

Test file engine/test/relay/session-main.test.js conventions (follow them): semicolons,
`const sut = <function>;` in Arrange, `// Arrange` / `// Act` / `// Assert` comments, titles
`Given …, When …, Then …`. Fixtures: `home` is a short temp root from mkdtempSync under the
system tmp with prefix r- (keep it: socket path ≤ 104 bytes); lane table `a craft task`;
a live listener on home/sock/a.sock; `io` with `CRAFT_RELAY_HOME: home`; `HOOK`
= '/opt/craft/relay-hook.js'. Helpers: `settingsFile(id)` (L19, the undriven path),
`refusal(reason)` and `assertRefused(result, reason)` (L39-45). Describes: `buildSettings`
(L97-112), `main` (L148-532); usage rows loop at L332-346 (title template
`Given ${word}, When the settings are written, Then the usage is refused`, asserts exit 2,
the exact usage stderr and no sessions dir). Add `import { createHash } from 'node:crypto';`
to the test imports for the computed-name rows, and a local helper
`drivenFile(dir, id = 'a')` returning join(home, 'sessions', id + '.' + sha256-hex(dir).slice(0, 16) + '.settings.json').

Pinned bytes (computed offline with node:crypto):

| dir value | driven file name for lane a |
|---|---|
| /srv/state/entry-1 | a.b9b36e1ed9d11497.settings.json |
| /srv/state/entry-2 | a.2df299644e38911d.settings.json |

These dirs need not exist: relay-session does not check them. Use them as string literals so
the algorithm, the digit count and the separators are pinned independently of the test's own
createHash call.

Mutation scope: engine/src/relay/session-main.js is inside engine/stryker.conf.json `mutate`.
Each new branch and literal below has a killing row: the two accepted argv shapes and each
refused shape, the usage text, `sha256`, the 16-digit prefix, the `.` separators, the
undriven name, the absent key, the env key order.

### TDD steps

1. RED — `buildSettings`: `Given a socket, a hook path and a driver state, When built, Then env holds RELAY_SOCKET then CRAFT_DRIVER_STATE and the hooks are unchanged`.
   Arrange `const sut = buildSettings;` Act `sut({ socketPath: '/s/a.sock', hookPath: HOOK, driverState: '/srv/state/entry-1' })`.
   Assert deep-equal `{ env: { RELAY_SOCKET: '/s/a.sock', CRAFT_DRIVER_STATE: '/srv/state/entry-1' }, hooks: <the L108 object> }`
   AND `Object.keys(result.env)` deep-equals `['RELAY_SOCKET', 'CRAFT_DRIVER_STATE']`.
   Fails today: buildSettings ignores `driverState`, env holds RELAY_SOCKET only.
2. GUARD — `buildSettings`: `Given no driver state, When built, Then env has the RELAY_SOCKET key alone`.
   Call once without the field and once with `driverState: undefined`; assert
   `Object.keys(result.env)` deep-equals `['RELAY_SOCKET']` and `Object.hasOwn(result.env, 'CRAFT_DRIVER_STATE')` is false for both.
   Passes today: env is a literal with one key. Kept to kill a mutant that writes the key with
   an undefined value (JSON.stringify would hide it in the file).
3. GUARD — the existing `buildSettings` row (L98) and the existing `main` row at L149
   (`Given lane a with a live socket, … holds exactly the socket env and one AskUserQuestion hook`)
   stay unchanged: they deep-equal the parsed undriven file (so no CRAFT_DRIVER_STATE key) and
   assert `readdirSync(sessions)` is `['a.settings.json']`, pinning the undriven name.
   Passing today; they must still pass after GREEN.
4. RED — `main`: `Given lane a and a driver state, When the settings are written, Then the file is named by the first 16 hex digits of the sha256 of the dir, mode 0600, and holds exactly the socket env, the driver state and one AskUserQuestion hook`.
   Act `sut(['a', '--driver-state', '/srv/state/entry-1'], io, { hookPath: HOOK })`.
   Assert result 0; `io.stdout.text` equals join(home, 'sessions', 'a.b9b36e1ed9d11497.settings.json') + '\n';
   `readdirSync(join(home, 'sessions'))` deep-equals `['a.b9b36e1ed9d11497.settings.json']`
   (no undriven file, no staging left); file mode 0600; the parsed file deep-equals
   `{ env: { RELAY_SOCKET: join(home, 'sock', 'a.sock'), CRAFT_DRIVER_STATE: '/srv/state/entry-1' }, hooks: <L163 object> }`;
   `Object.keys(parsed.env)` deep-equals `['RELAY_SOCKET', 'CRAFT_DRIVER_STATE']`.
   Fails today: argv of length 3 is refused with `usage: relay-session <lane>`, exit 2.
5. RED — `main`: `Given a driver state holding a double quote, a dollar sign, a backtick, a backslash and a newline, When the settings are written, Then it is accepted and parses back byte-equal`.
   Value: '/srv/' followed by those five characters and 'x', built in JS with escapes
   (for example `['/srv/', '"', '$', String.fromCharCode(96), '\\', '\n', 'x'].join('')`).
   Assert result 0, empty stderr,
   `JSON.parse(readFileSync(drivenFile(value), 'utf8')).env.CRAFT_DRIVER_STATE === value`.
   Fails today: usage refusal (argv length 3).
6. RED — `main`: `Given the same driver state written twice, When the settings are written, Then sessions holds one driven file`.
   Two calls with '/srv/state/entry-1' (reset `io.stdout` between, or use two io objects);
   assert both results 0 and `readdirSync(sessions)` deep-equals `['a.b9b36e1ed9d11497.settings.json']`.
   Fails today: usage refusal.
7. RED — `main`: `Given two driver states, When written in turn, Then two files exist and the first keeps its inode and content`.
   Write entry-1, record `statSync(file1).ino` and its text; write entry-2; assert
   `readdirSync(sessions).sort()` deep-equals `['a.2df299644e38911d.settings.json', 'a.b9b36e1ed9d11497.settings.json']`,
   file1 inode and text unchanged, file2 env.CRAFT_DRIVER_STATE is '/srv/state/entry-2'.
   Fails today: usage refusal.
8. RED — `main`: `Given an undriven settings file for lane a, When a driven launch writes, Then the undriven file keeps its inode and content`.
   Write `['a']` first, record inode and text of `settingsFile()`; write
   `['a', '--driver-state', '/srv/state/entry-1']`; assert both unchanged and the driven file exists.
   Fails today: the second call is refused with usage, exit 2 (assert result 0 fails).
9. RED — usage rows: replace the L332 rows and the expected stderr. New rows
   (word, argv): `['no argument', []]`, `['two arguments', ['a', 'b']]`,
   `['a bare --driver-state', ['a', '--driver-state']]`,
   `['an empty driver state', ['a', '--driver-state', '']]`,
   `['another flag before a dir', ['a', '--other', '/x']]`,
   `['a word after the driver state', ['a', '--driver-state', '/x', 'extra']]`.
   Expected stderr for every row:
   `relay-session: refused: usage: relay-session <lane> [--driver-state <dir>]\n`, exit 2,
   `existsSync(join(home, 'sessions'))` false.
   Fails today: every row prints the old `usage: relay-session <lane>` line.
10. GREEN — implement the Context changes in engine/src/relay/session-main.js: USAGE, the
    argv parse, `buildSettings` with the optional key, the private file-name helper, the
    `writeSettings` file-name parameter, `session` wiring.
11. REFACTOR — keep each function under 20 lines, no boolean parameter (the file-name helper
    branches on `driverState === undefined`, not on a flag), no nesting over 2. Run Stryker on
    this file alone (Gate) and kill every survivor with a row in this file; report any
    survivor you judge equivalent in the handback with the temp-copy check that shows it.

### Gate

```bash
cd engine && node --test test/relay/session-main.test.js test/relay/import-boundary.test.js
```

Mutation, this file only, throttled (from the worktree root):

```bash
nice -n 19 engine/node_modules/.bin/stryker run engine/stryker.conf.json --mutate engine/src/relay/session-main.js --concurrency 1 > <tmpfile> 2>&1; echo $?
```

If the dry run dies with `Worker exited unexpectedly`, narrow the test corpus (an override
config whose tap testFiles list only engine/test/relay/session-main.test.js) rather than
retrying. Read the tail of the output only. Then once:

```bash
nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?
```

### Commit

`feat(relay): relay-session writes an optional driver state into a per-dir settings file`

## Part 2 — relay.sh session takes --driver-state and drops an inherited CRAFT_DRIVER_STATE

### Context

Files this part edits: `scripts/relay.sh`, `engine/test/relay/relay-sh.test.js`.

Depends on part 1's argv contract, already landed in the shared tree:
`node engine/bin/relay-session.js <lane>` writes sessions/<lane>.settings.json;
`node engine/bin/relay-session.js <lane> --driver-state <dir>` (dir non-empty, unchecked)
writes sessions/<lane>.<first 16 hex of sha256(dir)>.settings.json holding
`env.CRAFT_DRIVER_STATE = dir`; both print the file path on stdout and exit 0; any other argv
exits 2 with `relay-session: refused: usage: relay-session <lane> [--driver-state <dir>]`.

Current scripts/relay.sh (verified):

- L2 header comment: `# Operate the ask relay daemon: start | stop | status | session <lane> [--] [claude args...]`
  → insert `[--driver-state <dir>] ` before `[--]`.
- L6 `SCRIPTS_DIR` locates scripts/driver-state.sh (read-only reference; it runs
  `node engine/bin/driver-state.js "$@"`; `active` exits 0 printing the dir, 1 when the
  variable is unset or empty, 2 with one stderr line otherwise, from
  engine/src/driver-state-main.js `resolveStateDir` L42-63:
  `driver-state: CRAFT_DRIVER_STATE is not an absolute path: <v>`,
  `driver-state: CRAFT_DRIVER_STATE does not exist: <v>`,
  `driver-state: CRAFT_DRIVER_STATE is not a directory: <v>`,
  `driver-state: CRAFT_DRIVER_STATE is not writable: <v>: <error message>`).
- L23-26 `usage()` text becomes exactly:
  `usage: relay.sh start [daemon flags...] | stop | status | session <lane> [--driver-state <dir>] [--] [claude args...]`
- L142-153 `refuse_settings_flags`: add a separate case before or after the existing one:
  `--driver-state | --driver-state=*)` → `echo "relay: --driver-state goes right after the lane" >&2; exit 2`.
- L155-163 `cmd_session` → the design's sketch (design doc section "Flow in cmd_session",
  reproduced here as the target):

```bash
readonly DROPPED_DRIVER_STATE_NOTE="relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session"

require_driver_state() {
  local status=0
  CRAFT_DRIVER_STATE="$1" bash "$SCRIPTS_DIR/driver-state.sh" active >/dev/null || status=$?
  case "$status" in
    0) ;;
    1) echo "relay: --driver-state needs a directory" >&2; exit 2 ;;
    *) exit 2 ;;
  esac
}

cmd_session() {
  local lane="${1:-}" settings inherited_state="${CRAFT_DRIVER_STATE:-}" driven=""
  [ -n "$lane" ] || usage
  shift
  local -a session_args=("$lane")
  if [ "${1:-}" = "--driver-state" ]; then
    [ "$#" -ge 2 ] || usage
    require_driver_state "$2"
    session_args+=(--driver-state "$2")
    driven="yes"
    shift 2
  fi
  if [ "${1:-}" = "--" ]; then shift; fi
  refuse_settings_flags "$@"
  settings="$(CRAFT_RELAY_HOME="$RELAY_HOME" node "$ENGINE_DIR/bin/relay-session.js" "${session_args[@]}")" || exit 2
  if [ -n "$inherited_state" ] && [ -z "$driven" ]; then
    echo "$DROPPED_DRIVER_STATE_NOTE" >&2
  fi
  unset CRAFT_DRIVER_STATE
  exec claude --bg --setting-sources user --settings "$settings" "$@"
}
```

  `inherited_state` is read on the function's first line. The `VAR=value cmd` prefix scopes
  the flag's value to the driver-state child only. The note is printed after the only writer
  succeeds, so a refused launch prints its refusal line alone. Must run under bash 3.2
  (macOS /bin/bash) and `set -u`: `session_args` is never empty. Comments in the script say
  why, never what (for example, above `unset`: an exported value would otherwise reach the
  background service and every later session). No ruling or doctrine id in the script.

Test file engine/test/relay/relay-sh.test.js conventions (follow them): no semicolons,
2-space indent, `// Arrange` / `// Act` / `// Assert`, titles `Given …, When …, Then …`, the
unit is driven through the `run(args)` helper (L39-44, spawnSync bash relay.sh with `env`);
the file uses no `sut` variable, keep that. Fixtures in `beforeEach` (L99-116): `root` from
mkdtempSync with the short r- prefix under the system tmp (keep it: socket path ≤ 104 bytes),
`home = join(root, 'h')`, `argvFile = join(root, 'argv.txt')`, a stub claude in root/bin
written at L104-108 as `#!/bin/bash\nprintf '%s\n' "$@" > "$CLAUDE_ARGV"\n`, and `env`
(L110-115) = `{ PATH, HOME: root, CRAFT_RELAY_HOME: home, CLAUDE_ARGV: argvFile }` — it never
carries the test runner's CRAFT_DRIVER_STATE. Helpers: `writeLanes(LANES)` (L56), `DAEMON_FLAGS`
(canned adapter, L20), `run(['start', ...DAEMON_FLAGS])`. The canned daemon never reads
config.json (engine/src/relay/daemon-main.js L99-103), so a config with sentinel tokens is
safe to plant.

Extend the fixtures (test-only):

- Stub claude also dumps its environment: append `env > "$CLAUDE_ENV"\n` to the stub text;
  add `envFile = join(root, 'claude-env.txt')` and `CLAUDE_ENV: envFile` to `env`.
- Helpers: `claudeEnv = () => readFileSync(envFile, 'utf8')`;
  `claudeHasDriverState = () => /^CRAFT_DRIVER_STATE=/m.test(claudeEnv())` (catches set-empty
  too); `stateDir(name)` creating join(root, name) with mkdirSync and returning it;
  `drivenSettingsFile(dir)` = join(home, 'sessions', 'a.' + sha256-hex(dir).slice(0, 16) + '.settings.json')
  (add `import { createHash } from 'node:crypto'`); `readSettings(file)` = JSON.parse of the file.
- Exact strings as constants in the test: `NOTE = 'relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session\n'`,
  `USAGE_LINE = 'usage: relay.sh start [daemon flags...] | stop | status | session <lane> [--driver-state <dir>] [--] [claude args...]\n'`.

Existing rows in `describe('session')` (L418-499): the launch row L419-446, lane missing
L448-460, no lane L462-473, the four forbidden-settings rows L475-498. They stay.

### TDD steps

All new rows go in `describe('session')`. Every success row first runs `writeLanes(LANES)` and
`run(['start', ...DAEMON_FLAGS])`; every refusal row does too, so "no sessions dir" proves the
refusal came before the writer, not from a dead socket. Steps are ordered so that each RED
fails against the code as it stands at that step.

1. RED — `Given a running relay and a driver state dir, When relay.sh session a runs with --driver-state and extra args, Then claude gets the driven settings file, the settings env holds the dir, and claude sees no CRAFT_DRIVER_STATE`.
   Act `run(['session', 'a', '--driver-state', dir, '--', '-p', 'hi'])` with `dir = stateDir('ds')`.
   Assert status 0, stderr '', argv deep-equals
   `['--bg', '--setting-sources', 'user', '--settings', drivenSettingsFile(dir), '-p', 'hi']`,
   mode 0600, `readSettings(...).env` deep-equals `{ RELAY_SOCKET: sockOf('a'), CRAFT_DRIVER_STATE: dir }`,
   `Object.keys(settings)` deep-equals `['env', 'hooks']`, `settings.hooks.PreToolUse.length` 1,
   `claudeHasDriverState()` false.
   Fails today: `--driver-state <dir> --` reaches claude as plain args and the undriven
   a.settings.json is written, so the argv differs.
2. RED — `Given a driver state dir and no -- separator, When relay.sh session a --driver-state <dir> -p hi runs, Then claude gets the same argv as with the separator`.
   Fails today: the argv holds `--driver-state <dir>` after the settings path.
3. RED — `Given CRAFT_DRIVER_STATE set in the caller env and --driver-state given, When relay.sh session a runs, Then the settings hold the flag's dir, nothing is printed and claude sees no CRAFT_DRIVER_STATE`.
   `env.CRAFT_DRIVER_STATE = stateDir('b')`, flag dir `stateDir('a-dir')`. Assert status 0,
   stderr '', the argv names `drivenSettingsFile(flagDir)`, whose env holds
   `CRAFT_DRIVER_STATE: flagDir`; `existsSync(drivenSettingsFile(envDir))` false;
   `claudeHasDriverState()` false.
   Fails today: argv holds the flag words and claude's env holds the caller's value.
4. RED — `Given CRAFT_DRIVER_STATE set but empty in the caller env, When relay.sh session a runs, Then nothing is printed, the launch is undriven and claude sees no CRAFT_DRIVER_STATE`.
   `env.CRAFT_DRIVER_STATE = ''`. Assert status 0, stderr '', `claudeHasDriverState()` false,
   settings a.settings.json with env keys `['RELAY_SOCKET']`.
   Fails today: claude's env dump holds a `CRAFT_DRIVER_STATE=` line (exec passes it through).
5. RED — dir-verdict refusal rows, one `it` per row from a table, title
   `Given ${word}, When relay.sh session runs, Then it exits 2 with the refusal line, writes no settings file and claude is never run`.
   Each asserts status 2, the exact stderr, `existsSync(join(home, 'sessions'))` false,
   `existsSync(argvFile)` false. Rows (word → args → stderr); rows hold a builder function so
   root-based paths are made inside the `it`:
   - `an empty driver state` → `['session', 'a', '--driver-state', '']` → `relay: --driver-state needs a directory\n`
   - `a relative driver state` → `['session', 'a', '--driver-state', 'rel/dir']` → `driver-state: CRAFT_DRIVER_STATE is not an absolute path: rel/dir\n`
   - `a missing driver state dir` → dir join(root, 'nope') → `driver-state: CRAFT_DRIVER_STATE does not exist: <dir>\n`
   - `a driver state that is a regular file` → a file written under root → `driver-state: CRAFT_DRIVER_STATE is not a directory: <file>\n`
   Fails today: every row exits 0 (the flag words go to claude) and writes a.settings.json.
6. RED — `Given a driver state dir without write permission, When relay.sh session runs, Then it exits 2 with driver-state's not-writable line, writes no settings file and claude is never run`,
   `{ skip: process.getuid() === 0 }`. chmod the dir 0o500, restore 0o700 in `finally`.
   Assert status 2; stderr starts with `driver-state: CRAFT_DRIVER_STATE is not writable: ${dir}: `,
   ends with '\n' and holds one line; no sessions dir; no argv file.
   Fails today: exit 0.
7. GREEN — in `cmd_session`: the flag parse right after the lane, `require_driver_state`,
   `session_args` passed to relay-session, `unset CRAFT_DRIVER_STATE` before `exec`.
   Steps 1-6 pass.
8. RED — `Given CRAFT_DRIVER_STATE set in the caller env and no --driver-state, When relay.sh session a runs, Then it prints the drop note once, launches undriven and claude sees no CRAFT_DRIVER_STATE`.
   `env.CRAFT_DRIVER_STATE = stateDir('inherited')`. Assert status 0, `result.stderr === NOTE`,
   argv file exists, `readdirSync(join(home, 'sessions'))` deep-equals `['a.settings.json']`,
   its env keys `['RELAY_SOCKET']`, `claudeHasDriverState()` false.
   Fails at this step: stderr is '' (the variable is already unset by step 7, no note yet).
9. GUARD — `Given CRAFT_DRIVER_STATE set in the caller env and a forbidden --settings argument, When relay.sh session a runs, Then it exits 2 and prints the refusal line alone`.
   Act `run(['session', 'a', '--', '--settings', 'other.json'])` with
   `env.CRAFT_DRIVER_STATE = stateDir('inherited')`. Assert status 2,
   `result.stderr === 'relay: session arguments may not set --settings or --setting-sources\n'`,
   no sessions dir, no argv file. Passes at this step: no note exists yet and the refusal
   exits first; it pins, after step 10, that the note never precedes a refusal.
10. GREEN — `inherited_state` read on the first line of `cmd_session`, `driven`, the
    `DROPPED_DRIVER_STATE_NOTE` constant and the note `if` after relay-session succeeds.
11. RED — misplaced-flag rows, same table form and title as step 5:
    - `--driver-state with no value` → `['session', 'a', '--driver-state']` → `USAGE_LINE`
      (fails at this step: the old usage text is printed)
    - `--driver-state after the separator` → `['session', 'a', '--', '--driver-state', dir]` → `relay: --driver-state goes right after the lane\n`
    - `--driver-state=<dir> right after the lane` → `['session', 'a', '--driver-state=/x']` → same line
    - `--driver-state=<dir> among claude args` → `['session', 'a', '--', '-p', 'hi', '--driver-state=/x']` → same line
    - `--driver-state given twice` → `['session', 'a', '--driver-state', dir, '--driver-state', dir]` → same line
    The last four fail at this step: the misplaced words reach claude, exit 0.
12. GREEN — the `--driver-state | --driver-state=*` case in `refuse_settings_flags`, the new
    `usage` text and the L2 header comment.
13. GUARD — the four forbidden rows repeated with the flag, a second loop over the same
    `forbidden` table, title
    `Given --driver-state <dir> and the caller argument ${forbidden[0]}, When relay.sh session runs, Then it exits 2, writes no settings file and claude is never run`.
    Args `['session', 'a', '--driver-state', stateDir('ds'), '--', '-p', 'hi', ...forbidden]`;
    same assertions as L490-496. Passes: the flag is consumed, then `refuse_settings_flags`
    scans the remaining args.
14. GUARD — tokens, a two-row table (word `undriven`, args `['session', 'a', '--', '-p', 'hi']`;
    word `driven`, args with `'--driver-state', stateDir('ds')` after the lane), title
    `Given a config.json holding sentinel tokens, When relay.sh session runs ${word}, Then neither sentinel is in the settings file or in claude's environment`.
    Before `start`, write join(home, 'config.json') mode 0o600 holding
    `{"appToken":"xapp-SENTINEL-APP","botToken":"xoxb-SENTINEL-BOT","allowList":["U1"]}` and
    chmod `home` 0o700. Assert status 0 and, for each sentinel, absent from the settings file
    text (the path at argv index 4) and from `claudeEnv()`.
    Passes: neither the launcher nor relay-session reads config.json.
15. GUARD — `Given --driver-state <dir> and a lane missing from the table, When relay.sh session runs, Then it exits 2 with the relay-session refusal and claude is never run`.
    Args `['session', 'zz', '--driver-state', stateDir('ds')]`. Assert status 2, stderr exactly
    `relay-session: refused: lane zz is not in the lane table\n`, no argv file.
    Passes: the dir check succeeds, relay-session refuses the lane, no note (no env value).
16. GUARD — the existing rows L419-498 unchanged (undriven argv and settings, lane missing,
    `/usage: relay\.sh/` match, the four forbidden rows): an undriven launch behaves as before.
17. REFACTOR — `cmd_session` stays readable (extract a helper if it passes ~20 lines);
    `shellcheck scripts/relay.sh` clean when shellcheck is installed.

### Gate

```bash
cd engine && node --test test/relay/relay-sh.test.js test/relay/session-main.test.js
```

Then once, from the worktree root:

```bash
nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?
```

Read the tail only. relay.sh is bash and outside Stryker; the rows above cover its branches.

### Commit

`feat(relay): relay.sh session takes --driver-state and drops an inherited CRAFT_DRIVER_STATE`

## Part 3 — docs describe the driven relayed session

### Context

Files this part edits: `docs/guides/ask-relay.md`, `docs/contributing/specs/relay.md`,
`docs/contributing/specs/driver.md`, `CHANGELOG.md`.

The behaviour is landed by parts 1 and 2; read scripts/relay.sh `cmd_session` once to quote
it right. No ruling, doctrine, part or PR id in these pages. In the pages, put file names, commands and quoted lines in backticks as the pages already do. Exact strings to quote:
the note `relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session`,
the refusals `relay: --driver-state needs a directory`, `relay: --driver-state goes right after the lane`,
driver-state's own `driver-state: CRAFT_DRIVER_STATE …` lines, and
`usage: relay-session <lane> [--driver-state <dir>]`.

docs/guides/ask-relay.md (current lines verified):

- "Relay home, config and lanes" table, L53 row
  `sessions/<lane-id>.settings.json | relay.sh session | settings for a relayed session`:
  add a row below it: path `sessions/<lane-id>.<h>.settings.json`, writer
  `relay.sh session --driver-state`, content "settings for a driven relayed session; `<h>` is
  the first 16 hex digits of the sha256 of the state dir".
- "Launch a relayed session" (L86-96):
  - L89 usage block → `scripts/relay.sh session <lane-id> [--driver-state <dir>] -- <claude args>`.
  - L92 "The settings hold two things: …" → the settings hold `RELAY_SOCKET` in `env` set to
    the lane socket, a `PreToolUse` hook on `AskUserQuestion` with a `timeout` of 86400
    seconds, and, with `--driver-state <dir>`, `CRAFT_DRIVER_STATE` in `env` set to `<dir>` as
    given. A driven launch writes `sessions/<lane-id>.<h>.settings.json` instead, so each
    driven entry keeps its own file and relaunching the same entry reuses it.
  - New paragraph after L94: `--driver-state` goes right after the lane id, its value a
    separate word. The launcher checks the dir with `scripts/driver-state.sh active` before
    writing anything: an empty value exits 2 with `relay: --driver-state needs a directory`;
    a relative, missing, non-directory or non-writable dir exits 2 with driver-state's own
    line (`driver-state: CRAFT_DRIVER_STATE …`). `--driver-state` anywhere else, or as
    `--driver-state=<dir>`, exits 2 with `relay: --driver-state goes right after the lane`.
  - New paragraph: the launcher never hands `CRAFT_DRIVER_STATE` from its own environment to
    `claude`. When the variable is set, non-empty, and no `--driver-state` is given, it prints
    the note (quote it exactly) on stderr and launches the session undriven; the exit status
    is `claude`'s. An empty value is dropped without a note.
  - L94 (refuses `--settings` / `--setting-sources`) stays.
- "Security model" (L106-118): add two bullets: the launcher removes `CRAFT_DRIVER_STATE` from
  the environment it gives `claude`, every time, so a launch that starts the background
  service cannot leak it into later background sessions; and a caller can add one setting,
  `env.CRAFT_DRIVER_STATE` through `--driver-state`, never another env name, hook or
  permission. The token bullet (L108) stays true: the settings and `claude` env gain nothing
  from config.json.
- "Edge behaviour" table (L120-132): add rows
  "Two driven sessions on one lane | Each gets its own settings file, named by its state dir. A later launch never changes the state dir an earlier session resumes with." and
  "`CRAFT_DRIVER_STATE` exported in the launching shell | Dropped, with the note on stderr. The session runs undriven. Pass `--driver-state` to drive it."
- "Known limits" table: DELETE the L147 row "A relayed session cannot carry other settings |
  …". Add a row "Driven settings files stay in sessions/ | One small file per driven entry. The relay deletes none; remove them by hand once their entries end."

docs/contributing/specs/relay.md:

- Wire section, after the L57 bullet (`relay-session` forces sessions/ to mode 0700 …): new
  bullet — `relay-session` takes `<lane>` or `<lane> --driver-state <dir>` with `<dir>`
  non-empty; any other argv exits 2 with `relay-session: refused: usage: relay-session <lane> [--driver-state <dir>]`.
  It does not check the dir (`relay.sh session` runs `driver-state.sh active` first) and
  refuses no character in it: the value is written as a JSON string, never pasted into a
  command, unlike the hook path.
- Same section, one more bullet: `relay.sh session` unsets `CRAFT_DRIVER_STATE` before
  `exec claude`, always, and prints the note when the variable was set, non-empty, with no
  `--driver-state`.
- "Relay home" table, L86 row stays for the undriven file; add a row:
  `sessions/<lane-id>.<h>.settings.json` | 0600 | relay-session.js | the same, plus
  `env.CRAFT_DRIVER_STATE`; `<h>` = first 16 hex digits of the sha256 of the dir.

docs/contributing/specs/driver.md, "Activation": insert one paragraph after L31 (the "Never
export …" paragraph, which stays): a relayed session takes the variable through
`scripts/relay.sh session <lane> --driver-state <dir>` (see docs/guides/ask-relay.md). The
launcher checks `<dir>` with `driver-state.sh active`, writes it into the settings file it
passes as `--settings`, and unsets `CRAFT_DRIVER_STATE` before it runs `claude`. An exported
value is dropped with a stderr note, never used, so the export rule above holds. The L24-25
"not pinned" sentence stays.

CHANGELOG.md, `## [Unreleased]` → `### Added` (after the ask relay line): one line —
`scripts/relay.sh session <lane> --driver-state <dir>` launches a relayed session that is
also driven: the dir reaches the session through the launcher's settings file, and an
exported `CRAFT_DRIVER_STATE` is dropped with a note; see `docs/guides/ask-relay.md`.

Other statements this change makes false: `grep -rn "relay.sh session\|relay-session\|cannot carry other settings"`
over README.md, skills/, docs/guides/ and docs/contributing/specs/ finds hits only in
docs/guides/ask-relay.md (L53, L89, L94, L128, L131, L147) and docs/contributing/specs/relay.md
(L19 subject list, L57, L86). L128 and L131 stay true; L19 needs no change. None in README.md
or skills/. No README corpus count changes in this part (no new design or plan doc).

### TDD steps

1. GUARD — docs-only part, no `src/` delta: no RED test. Run
   `grep -n "cannot carry other settings" docs/guides/ask-relay.md` → no output after the edit.
2. GREEN — apply the edits above.
3. REFACTOR — re-read each touched section once for a contradiction with scripts/relay.sh as
   landed (flag position, exact note, refusal lines, file names).

### Gate

```bash
nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?
```

Read the tail only (intention-lint covers the specs, readme-drift the corpus count).

### Commit

`docs(relay): document driving a relayed session with --driver-state`
