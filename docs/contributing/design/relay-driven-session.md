# Design — relay-driven-session

> Brief: a background session launched with `scripts/relay.sh session` can receive
> `CRAFT_DRIVER_STATE`, so one session is both relayed (its questions go to Slack) and driven
> (it writes its status for a driver), while the launcher's settings file stays the only one.
> Status: draft → self-reviewed ×3 → revised against R-752..R-756

## Context

**The limit today.**

- `scripts/relay.sh:143-153` `refuse_settings_flags` exits 2 on any caller `--settings`,
  `--settings=*`, `--setting-sources`, `--setting-sources=*`. The review of PR #108 asked for
  it: the launcher's settings file must stay the only settings a relayed session loads.
- `scripts/relay.sh:155-163` `cmd_session` writes the settings through
  `engine/bin/relay-session.js <lane>`, then runs
  `exec claude --bg --setting-sources user --settings "$settings" "$@"`. `exec` hands the
  launcher's whole environment to `claude --bg`.
- `engine/src/relay/session-main.js:27-34` `buildSettings({ socketPath, hookPath })` returns
  `{ env: { RELAY_SOCKET }, hooks: { PreToolUse: [one AskUserQuestion hook] } }`.
- `docs/contributing/specs/driver.md:21-31` makes a settings file the only route for
  `CRAFT_DRIVER_STATE` into a background session, and forbids exporting it in a shell that may
  start the background service.
- `docs/guides/ask-relay.md:147` lists "A relayed session cannot carry other settings" as a
  known limit.

So a relayed session cannot be driven: the only route for the variable is refused.

**Rulings that constrain this design.**

| Ruling | Constraint here |
|---|---|
| R-619 | A driven run finds its state dir in `CRAFT_DRIVER_STATE`. The variable name and its meaning are fixed. |
| R-628 | The driver-state verdict lives in `engine/src/driver-state-main.js`, with a bin and `scripts/driver-state.sh`. |
| R-634 | `CRAFT_DRIVER_STATE` reaches a session through `--settings` env, never a launcher export. |
| R-743 | Relay code stays under `engine/src/relay`, tests under `engine/test/relay`, inside the mutation scope. |
| R-744 | The relay hook comes from the settings file the launcher writes. |
| R-751 | The relay home is `CRAFT_RELAY_HOME`, default `<home>/.config/craft-relay`. |
| R-752 | A caller of `relay.sh session` can add `CRAFT_DRIVER_STATE` to the session settings, and no other name. |
| R-753 | The dir arrives as `--driver-state <dir>` right after the lane, never through the launcher's environment. |
| R-754 | `relay.sh session` checks the dir with `driver-state.sh active` before any write. `relay-session` does not check it again. |
| R-755 | `relay.sh session` always unsets `CRAFT_DRIVER_STATE` before `exec claude`, and says so on stderr when it was set and no `--driver-state` was given. |
| R-756 | A driven session gets `sessions/<lane-id>.<h>.settings.json` (`<h>` = first 16 hex of sha256 of the dir). An undriven one keeps `sessions/<lane-id>.settings.json`. |

Doctrine that applies: D-1 (an unmodelled input fails closed), D-2 (close the class, not the
vector), D-11 (one verdict, one implementation), D-16 (an input a tool discards is named on
stderr).

**House constraints.**

- `engine/test/relay/import-boundary.test.js`: relay modules and `engine/bin/relay-*.js`
  import only each other and `node:` built-ins. `session-main.js` cannot import
  `driver-state-main.js`.
- `driver.md` already pins, so this design does not re-probe: a settings `env` entry reaches
  hooks and the Bash tool, wins over the background service's env, and is restored on
  `claude --bg --resume`. Whether a resume re-reads the settings file or uses a saved copy is
  not pinned. The file must stay in place until the entry ends.
- `skills/run/SKILL.md:19-25`: when `driver-state.sh active` exits 2 the run surfaces the
  error and continues undriven. A bad state dir at launch therefore leaves the driver waiting
  for a status that never comes.

**Pinned here (offline, throwaway relay home).** Two calls of the real `session-main.js`
`main(['a'])` against one live socket print the same path, and the second replaces the first
file: `inode1 2145735799 inode2 2145735805 replaced true`. One settings file per lane is shared
by every session launched on that lane. Today every launch on a lane writes the same content,
so the replacement is harmless. Once the file carries a per-entry state dir it is not, hence
R-756.

## Requirements

1. `relay.sh session` accepts a driver state dir from the caller and writes it into the
   launcher's settings file as `env.CRAFT_DRIVER_STATE`, byte for byte as given.
2. The settings file a relayed session loads holds exactly `env.RELAY_SOCKET`, the
   `AskUserQuestion` hook, and, when driven, `env.CRAFT_DRIVER_STATE`. No other key, hook or
   permission. Caller `--settings` and `--setting-sources` stay refused.
3. The `claude --bg` process the launcher starts never inherits `CRAFT_DRIVER_STATE` from the
   launcher's environment, so a launch that starts the background service cannot leak it into
   later background sessions. When the caller's environment holds a non-empty
   `CRAFT_DRIVER_STATE` and no `--driver-state` was given, the launcher prints one stderr note
   saying it dropped the variable. The launch goes on: settings written, `claude` run, exit
   status `claude`'s. With the flag given, the drop is silent.
4. A driver state dir that is empty, relative, missing, not a directory or not writable is
   refused with exit 2 before any file is written and before `claude` runs.
5. A launch with no driver state dir behaves as today: same argv, same settings content.
6. The Slack tokens never reach the session. `config.json` is read by the daemon only, and the
   new surface adds one key whose value is the caller's path.
7. Two driven sessions never share a settings file, so a later launch on the same lane cannot
   change the state dir an earlier session resumes with.
8. `docs/guides/ask-relay.md`, `docs/contributing/specs/relay.md` and
   `docs/contributing/specs/driver.md` describe the same surface. The guide's limit row at
   L147 is removed.

## Design

The design follows the rulings R-752..R-756. The alternatives they refused are not open.

### Surface

```
relay.sh session <lane> [--driver-state <dir>] [--] [claude args...]
```

`--driver-state` is read only in the position right after `<lane>`. One form only: a
separate value word. The value passes to `relay-session` as one quoted argv word.

### Flow in `cmd_session`

```
caller env ─► inherited = CRAFT_DRIVER_STATE non-empty?   (read once, first)
lane ─► [--driver-state <dir> ─► driver-state verdict on <dir>] ─► [--]
     ─► refuse_settings_flags(claude args)   (now also --driver-state / --driver-state=*)
     ─► relay-session <lane> [--driver-state <dir>]   (writes the settings file)
     ─► inherited and no flag ? stderr note : silent
     ─► unset CRAFT_DRIVER_STATE
     ─► exec claude --bg --setting-sources user --settings <file> <claude args>
```

Every refusal comes before `relay-session`, the only writer. The note comes after it, on the
only path that reaches `exec`, so a refused launch prints its refusal line alone. Sketch:

```bash
readonly DROPPED_DRIVER_STATE_NOTE="relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session"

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

`inherited_state` is read on the first line, before any other statement. It is the caller's
own value only: the `CRAFT_DRIVER_STATE="$1"` prefix inside `require_driver_state` scopes the
flag's value to the `driver-state.sh` child and never assigns it in the launcher's shell, and
reading first makes that independent of call order anyway.

**Set but empty counts as not set: no note.** An empty `CRAFT_DRIVER_STATE` already means
undriven (`driver-state.sh active` exits 1, `SKILL.md` runs undriven). Dropping it changes
nothing a caller could have meant, and D-16 names an input only when a caller may have supplied
it on purpose. The `unset` still runs, so the child env never holds the empty variable either.

`refuse_settings_flags` gains the `--driver-state | --driver-state=*` case with its own
message. The sketch calls `require_driver_state` before it, so a misplaced flag is refused
whichever comes first. Both refusals write nothing, so the order between them changes only
which message shows when both apply.

### Value check: one verdict (`require_driver_state`)

```bash
require_driver_state() {
  local status=0
  CRAFT_DRIVER_STATE="$1" bash "$SCRIPTS_DIR/driver-state.sh" active >/dev/null || status=$?
  case "$status" in
    0) ;;
    1) echo "relay: --driver-state needs a directory" >&2; exit 2 ;;
    *) exit 2 ;;
  esac
}
```

The verdict is `engine/src/driver-state-main.js:42-63` `resolveStateDir`, reached through its
wrapper. Nothing is copied (D-11). The relay import boundary is kept, since bash calls the
wrapper and no relay module imports it. Exit 1 means empty. Exit 2 prints driver-state's own
line (for example `driver-state: CRAFT_DRIVER_STATE does not exist: <dir>`), and the launcher
passes it through. The `VAR=value cmd` prefix scopes the variable to that one child. The
launcher's own shell never holds it.

### `relay-session` argv and settings

`engine/src/relay/session-main.js`:

- `USAGE` becomes `usage: relay-session <lane> [--driver-state <dir>]`.
- Accepted argv: `[lane]` or `[lane, '--driver-state', dir]` with `dir` non-empty. Any other
  shape is a usage `Refusal`, exit 2, nothing written. `relay-session` does not re-check the
  directory: the launcher is its only documented caller (D-4).
- `buildSettings({ socketPath, hookPath, driverState })` adds
  `env.CRAFT_DRIVER_STATE = driverState` only when `driverState` is given. Key order in `env`
  is `RELAY_SOCKET` first.
- No character class is refused in the value. `UNQUOTABLE` exists because the hook path is
  pasted into a shell command string (`command: "\"<path>\""`). An env value is never pasted
  into one: `JSON.stringify` escapes every character, and Claude Code sets it as an env value.
  The same value is accepted when a driver writes its own settings file under `driver.md`.
  Refusing more here would make a second verdict (D-11).

### Settings file name

| Launch | File |
|---|---|
| undriven | `sessions/<lane-id>.settings.json` (unchanged) |
| driven | `sessions/<lane-id>.<h>.settings.json`, `<h>` = first 16 hex digits of sha256 of the dir value |

The write path stays `writeSettings` (`session-main.js:77-93`): private staging dir, rename,
mode 0600, dir 0700. Same dir value, same file, so relaunching one entry rewrites its own
file. Two entries never share a file. An undriven launch never touches a driven file. One
file per driven entry stays in `sessions/`. The relay never deletes them, as it deletes no
file today. `relay.js` and `answer-mapping.js` already hash with `node:crypto`, which the
import boundary allows.

### Environment of `exec claude`

The launcher runs `unset CRAFT_DRIVER_STATE` before `exec`, always (R-755). The value reaches
the session through the settings file only (R-753). The launcher never reads the caller's
value as a state dir: it reads it only to decide whether to print the note.

| Caller env `CRAFT_DRIVER_STATE` | `--driver-state` | stderr | Settings `env.CRAFT_DRIVER_STATE` | `claude` env |
|---|---|---|---|---|
| unset | absent | nothing | absent | unset |
| set, empty | absent | nothing | absent | unset |
| set, non-empty | absent | the note | absent | unset |
| any | given | nothing | the flag's dir | unset |

The note is for a caller who exported the variable expecting a driven session, typically a
driven parent session whose Bash tool holds its own state dir (D-16). It tells them the child
is undriven and how to drive it. Without the `unset`, a launch that starts the background
service would put the variable into the service env (`driver.md:27-31`), and every later
background session would look driven.

### Error semantics

| Case | Layer | Exit | stderr | Written | `claude` runs |
|---|---|---|---|---|---|
| `--driver-state` with no value | relay.sh `usage` | 2 | `usage: relay.sh … session <lane> [--driver-state <dir>] …` | nothing | no |
| value empty | relay.sh | 2 | `relay: --driver-state needs a directory` | nothing | no |
| value relative, missing, not a dir, not writable | driver-state.sh, via relay.sh | 2 | `driver-state: CRAFT_DRIVER_STATE …` | nothing | no |
| `--driver-state` among claude args, or `--driver-state=*` anywhere | relay.sh | 2 | `relay: --driver-state goes right after the lane, its directory as the next word` | nothing | no |
| caller `--settings` / `--setting-sources` | relay.sh (unchanged) | 2 | unchanged | nothing | no |
| bad argv shape to `relay-session` directly | relay-session | 2 | `relay-session: refused: usage: relay-session <lane> [--driver-state <dir>]` | nothing | n/a |
| lane missing, socket dead | relay-session (unchanged) | 2 | unchanged | nothing | no |
| caller env `CRAFT_DRIVER_STATE` non-empty, no `--driver-state` (a note, not a refusal) | relay.sh | `claude`'s | `relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session` | undriven settings file | yes, variable unset |
| caller env `CRAFT_DRIVER_STATE` set, `--driver-state` given | relay.sh | `claude`'s | nothing | driven settings file (flag's dir) | yes, variable unset |

### Security boundary

- New keys a caller can add to the settings: `env.CRAFT_DRIVER_STATE` only, its value an
  existing writable absolute dir. No hook, no permission, no other env name.
- The Slack tokens stay in `config.json`, read by the daemon only. The settings file and the
  `claude` env gain nothing from it. A variable the caller already exports (any name but
  `CRAFT_DRIVER_STATE`) still reaches `claude` as it does today. That is the caller's
  environment, not the relay's, and this change does not alter it.

### Doc changes

- `docs/guides/ask-relay.md`: "Launch a relayed session" (L86-96) gains the flag, the third
  settings item, the new refusals, and the note printed when an exported
  `CRAFT_DRIVER_STATE` is dropped (exact line quoted, launch continues). "Security model"
  (L106-118) gains: the launcher drops `CRAFT_DRIVER_STATE` from its own env, always, and only
  that one variable can be added. "Edge
  behaviour" gains a row for two driven sessions on one lane (separate files). The limit row
  L147 goes. A new limit row covers the driven settings files that stay in `sessions/`.
- `docs/contributing/specs/relay.md`: Relay home row L86 lists both file names and the optional
  `env.CRAFT_DRIVER_STATE`. The Wire bullet L57 states the `relay-session` argv and that the
  driver state value is not character-checked.
- `docs/contributing/specs/driver.md` Activation: one paragraph. A relayed session takes the
  variable through `scripts/relay.sh session <lane> --driver-state <dir>`. The launcher writes
  it into its settings file. An exported value is dropped with a stderr note, never used, so
  the export rule holds.

### Parts and their pre-chewed context

**P1 — `engine/src/relay/session-main.js`.** Symbols: `USAGE` (L17), `buildSettings` (L27),
`writeSettings(relayHome, id, settings)` (L77, takes the file name from `id`: change it to a
file stem or a full name), `session(argv, io, deps)` (L95, argv check at L97). Tests:
`engine/test/relay/session-main.test.js`, the `buildSettings` describe (L97), the `main`
describe (L148), `settingsFile(id)` helper (L19), `assertRefused` (L40), usage rows (L332).
Hash precedent: `engine/src/relay/answer-mapping.js:26`.

**P2 — `scripts/relay.sh`.** `usage` (L23-26) and the header comment (L2) gain the flag.
`refuse_settings_flags` (L143-153), `cmd_session` (L155-163), new `require_driver_state`.
`SCRIPTS_DIR` (L6) locates `driver-state.sh`. Tests:
`engine/test/relay/relay-sh.test.js` `describe('session')` (L418-499). Stub `claude` (L104-108)
writes argv to `$CLAUDE_ARGV`. Extend it to also write `${CRAFT_DRIVER_STATE-<unset>}` and the
token sentinels' presence to a second file named by a new env entry (`env` set at L110-115).
Keep temp roots under `/tmp/r-` (socket path ≤ 104 bytes).

**P3 — docs.** The three pages above, plus the `README.md` corpus count only if a new design or
plan doc lands.

## Decision candidates

All five are settled. None is open.

| # | Choice | Alternatives (≤3) | Settled | Why |
|---|---|---|---|---|
| 1 | What the caller may pass | A: `CRAFT_DRIVER_STATE` alone · B: a fixed allow-list of names · C: any `NAME=value` | R-752: A | Narrowest, as the PR #108 security review argued. No other name has a use today. C would let a caller set `RELAY_SOCKET`, `PATH` or a Claude Code setting through `env`, which is a caller-supplied settings key. |
| 2 | The surface | A: launcher flag `--driver-state <dir>` before `--` · B: the launcher reads `CRAFT_DRIVER_STATE` from its env · C: the launcher reads a distinct name (for example `CRAFT_RELAY_DRIVER_STATE`) | R-753: A | Visible in argv and never inherited. B cannot tell a deliberate value from one inherited from a driven parent session, and it sanctions the export `driver.md:27` forbids. C has the same inheritance hazard under another name. |
| 3 | What the launcher checks about the value | A: run `driver-state.sh active` on it before writing · B: `relay-session` re-implements absolute, directory and writable in node · C: no launch check, the run's own probe reports later | R-754: A | One verdict (D-11), and the import boundary is kept. B copies the verdict, since the boundary forbids importing it. C lets a bad dir through: the run continues undriven (`SKILL.md:23-24`) and the driver waits forever. |
| 4 | `CRAFT_DRIVER_STATE` already in the launcher's env | A: `unset` before `exec`, silently · B: refuse the launch while it is set · C: pass it through, as today | R-755: `unset` always, plus one stderr note when it was set and no flag was given. All three drafted options refused; the draft had recommended A | Closes the service-env leak whatever the surface (D-2), and the caller who exported it learns the child is undriven (D-16, harvested from this ruling). A drops it with no word. B blocks a driven parent session from starting a relayed child, since its Bash tool always holds the variable. C keeps the leak `driver.md` describes. |
| 5 | Settings file when sessions on one lane carry different state dirs | A: one file per lane and dir (`<lane>.settings.json` undriven, `<lane>.<h16>.settings.json` driven) · B: a fresh file per launch · C: keep one file per lane, document "one driven session per lane at a time" | R-756: A | The probe shows a second launch replaces the lane's file. If a resume re-reads it (unpinned), the earlier session would write its status into the later entry's dir. A is deterministic, and a relaunch of the same entry reuses its file. B grows by launch, not by entry. C leaves a silent wrong-status path. |

## Test strategy

TDD, Given/When/Then titles, AAA bodies, `sut`. Run files with a quoted glob or a file list
(`node --test <dir>` fails on Node 22).

**`engine/test/relay/session-main.test.js` (P1, in the mutation scope).**

- `buildSettings` given a `driverState`: deep-equals `{ env: { RELAY_SOCKET, CRAFT_DRIVER_STATE }, hooks: <unchanged> }`.
  The existing test without one stays as is (requirement 5).
- `main(['a', '--driver-state', dir])`: the printed path is `sessions/a.<h16>.settings.json`,
  mode 0600, and the parsed file deep-equals the full expected object, so no other key exists
  (requirement 2).
- Value round-trip: a dir string holding `"`, `$`, a backtick, a backslash and a newline is
  written and parses back byte-equal (no class refused, the hook-path check not applied).
- Usage rows added to L332: `['a', '--driver-state']`, `['a', '--driver-state', '']`,
  `['a', '--other', '/x']`, `['a', '/x']`, `['a', '--driver-state', '/x', 'extra']`. Each is
  refused with the new usage line, with no `sessions` dir.
- Naming: the same dir twice gives one file. Two dirs give two files, and the first is
  untouched (inode and content). A driven launch leaves `a.settings.json` absent or
  unchanged. The hash prefix equals sha256 of the value, first 16 hex.

**`engine/test/relay/relay-sh.test.js` (P2).**

- Driven launch with an existing dir under `root`: exit 0. The `claude` argv has the same
  shape as L431-439 with the driven file path. The settings env holds the dir. The stub sees
  `CRAFT_DRIVER_STATE` unset (requirements 1, 3).
- Caller env `CRAFT_DRIVER_STATE=<dir>` with no flag: exit 0, the stub runs and sees the
  variable unset, the settings hold no `CRAFT_DRIVER_STATE`, and stderr is exactly
  `relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session`
  followed by a newline (requirement 3).
- Caller env `CRAFT_DRIVER_STATE=<dir-b>` and `--driver-state <dir-a>`, both existing: exit 0,
  the stub sees the variable unset, the settings hold `<dir-a>` (not `<dir-b>`), the file name
  hashes `<dir-a>`, and stderr is empty (requirement 3).
- Caller env `CRAFT_DRIVER_STATE=` (set, empty) with no flag: exit 0, the stub sees it unset,
  the settings hold no `CRAFT_DRIVER_STATE`, and stderr is empty (requirement 3).
- Caller env `CRAFT_DRIVER_STATE=<dir>` with a refused launch (for example `--settings x`):
  exit 2, stderr is the refusal line alone, no note.
- Tokens: `config.json` in the relay home with sentinel `appToken` and `botToken` (canned
  daemon, which ignores it). Neither sentinel appears in the settings file text nor in the
  stub's recorded environment (requirement 6).
- Refusal rows, each asserting exit 2, the exact stderr line, no `sessions` dir, no argv file:
  missing value, empty value, relative path, missing dir, a regular file, a dir without write
  permission (skipped as root), `--driver-state` after `--`, `--driver-state=/x` (requirement 4).
- The four existing forbidden-settings rows (L475-498) stay, also with `--driver-state <dir>`
  given, to prove the flag opens no settings route (requirement 2).

**Mutation.** Stryker on `engine/src/relay/session-main.js` alone, concurrency 1, with a
narrowed corpus if the dry run dies. `relay.sh` is bash, outside Stryker. Its branches are
covered by the rows above.

**Docs.** `bash scripts/design-lint.sh` on this doc. The readme-drift check in `scripts/ci.sh`
covers the corpus count.

**Live smoke (needs the owner's OK; not run by this design).** Canned daemon
(`relay.sh start --adapter canned --canned-delay-s 5`), then
`relay.sh session a --driver-state <tmp-dir> -- --model haiku -p "<prompt>"`. The prompt asks
the session to run `printenv CRAFT_DRIVER_STATE` and `scripts/driver-state.sh active` in Bash,
and to ask one `AskUserQuestion`. Pass: the Bash output shows the dir, `active` exits 0, the
canned answer arrives. When that launch started the background service, a second undriven
`claude --bg` session's `printenv CRAFT_DRIVER_STATE` is empty, so the service env took no
copy. This proves requirement 1
end to end. The offline tests stop at the settings content and the `claude` argv and env.

## Out of scope

- Permission requests through the relay: R-745, not in v1.
- A second person answering: unchanged, still never tried live.
- Restart after a reboot: R-747.
- A spend cap for relayed sessions: a separate brief.
- The spike driver (`spike/autonomy/driver/`): never merged, not a shipped caller.
- Zulip: R-746.
- Pinning whether `claude --bg --resume` re-reads the settings file: R-756 makes the
  answer harmless for relayed sessions. The open row stays in `driver.md`.
- Cleaning up stale settings files in `sessions/`: the relay deletes none today, and the cost
  is one small file per driven entry.
- Stripping other inherited variables from `exec claude`: no proven leak beyond
  `CRAFT_DRIVER_STATE`.
