# Design — ask-relay-v1

> Brief: ship the spike's Slack ask relay into craft, so a background Claude Code session puts
> its `AskUserQuestion` calls to a person in Slack and carries on with the answer, through a
> shipped daemon, a relayed-session launcher, a guide, and tests gated by `bash scripts/ci.sh`.
> Status: draft → self-reviewed ×3

## Context

**Source.** Frozen spike commit `f81e21a` (branch `feat/autonomy-ask-relay-spike`, never merged):
`spike/autonomy/relay/` (code), `spike/autonomy/REPORT.md`, `spike/autonomy/evidence/`, and
`docs/contributing/design/autonomy-ask-relay-spike.md`. Code is copied, never merged. Spike
rulings exist only on that branch; this doc cites them by text.

**What main has.** No relay. `hooks/hooks.json` declares `PreToolUse[Bash]` (git guard),
`SessionStart[compact]`, `PreCompact`, and no `AskUserQuestion` entry. `docs/contributing/specs/driver.md`
pins how env reaches a `--bg` session: through `claude --bg --settings <file>` holding `{"env":{…}}`.
The settings env reaches hooks and wins over the background service's env. Exported shell env does not.

**House patterns the relay must follow.**

| Pattern | Where | Consequence |
|---|---|---|
| ESM production under `engine/src/**/*.js`, tests `engine/test/**/*.test.js` | `engine/package.json` (`"type":"module"`) | `.mjs` → `.js`; tests leave the source dir |
| Thin bin + `*-main.js` | `engine/bin/driver-state.js` → `engine/src/driver-state-main.js` | daemon and hook logic become importable functions |
| Thin shell wrapper over a bin | `scripts/driver-state.sh` | `scripts/relay.sh` |
| `run_suite` enumerates `*.test.js` only, zero files = error | `scripts/ci.sh:15-46` | spike `*.test.mjs` beside sources are invisible to CI as-is |
| Stryker mutates `engine/src/**/*.js` | `engine/stryker.conf.json` | relay under `engine/src` is mutated; a top-level dir is not |
| Every `engine/bin/*.js` must exit non-zero or print, on argv `/nonexistent` through a symlink | `engine/test/bin-entry-symlink.bin.test.js` | each relay bin must be loud on bad input |
| Provenance refs and home paths banned in shipped code | `test/source-hygiene.test.js` (`engine/src`, `engine/bin`, `scripts`, `hooks`) | strip spike comments such as `(Q1.4 probe only)`, `driver-owned` |
| Plugin-source word bans (Class A: mutation-tool names; Class C: `-claude.js` file names) | `test/source-hygiene.test.js` `SCANNED_PATHS` includes `engine/src` | no such words or file names under `engine/src/relay` |
| Hook commands quote the whole plugin-root path | R-508 | the generated settings quote the hook path the same way |

**Doctrine that bears on the open choices.** D-1 (fail closed), D-4 (delete code no caller reaches),
D-5 (fixed bounds), D-7 (known failure mode protected now), D-8 (ship the confirmed contract, record
the rest), D-12 (no provenance, no home paths), D-14 (pin facts by probe).

**Pinned external behaviour.** No live probe in this run: no `claude` session, no Slack call. Facts
come from the spike's evidence at `f81e21a` (Claude Code 2.1.337, Slack free workspace,
2026-12-06..08) and from free local probes run in a `mktemp -d` throwaway.

| # | Fact | Pinned value | Source |
|---|---|---|---|
| P1 | `PreToolUse` payload for `AskUserQuestion` in a `--bg` session | `hook_event_name`, `tool_name`, `tool_input.questions[{question, header, options[{label,description}], multiSelect}]`, `session_id`, `tool_use_id`, `permission_mode: auto` | `evidence/Q1.1-pretooluse-askuserquestion-payload.json` |
| P2 | Hook output that answers | `hookSpecificOutput{hookEventName:PreToolUse, permissionDecision:allow, updatedInput{…tool_input, answers{question→label}}}` reaches the model | `evidence/Q1.1-hook-fires-in-bg.md` |
| P3 | Answer mapping | free text verbatim; multiSelect joined `", "`; three questions in one call | `evidence/Q1.3-answer-mapping.md` |
| P4 | Long wait | hook `timeout: 86400` accepted; 21 h 33 min wait answered | `evidence/Q1.2-overnight-result.md`, `evidence/Q2-slack.md` |
| P5 | Hook timeout fallback | the session raises a `PermissionRequest` for `AskUserQuestion` itself; an `allow` there releases the question unanswered | `evidence/Q1.2-long-waits.md` |
| P6 | Killed session | supervisor `--resume` in 12 s; re-ask under a new `tool_use_id`; content key reattaches, no second post | `evidence/Q1.2-long-waits.md` |
| P7 | Self-answer | socket refuses `op:answer`; a project-settings hook runs in a fresh session; with `--setting-sources user` it does not, and the `--settings` relay hook still answers | `evidence/Q1.6-self-answer.md` rows A, D-fresh, D-fresh + `--setting-sources user` |
| P8 | Permission relay | `PermissionRequest` answered by `decision.behavior` only; canned answers only, never Slack | `evidence/Q1.4-permission-relay.md` |
| P9 | Slack | question to phone ≤ 12.2 s; answer to hook 0.07–0.40 s; channel per project and thread per session; one person only | `evidence/Q2-slack.md` |
| P10 | CLI flags | `--bg`, `--settings <file-or-json>`, `--setting-sources <user,project,local>` exist | `claude --help`, 2.1.337, local, no session started |
| P11 | Unix socket path length (Node 22.22.3, Darwin 27.2.0) | 104-byte path listens and exists; a 126-byte path listens on a name silently truncated to 104 bytes, and `connect` with the long path reaches it | local probe in `mktemp -d` |
| P12 | Slack Socket Mode with two connections on one app token | NOT PINNED; matters only for choice 6 alternative (b) | — |

## Requirements

Security conditions (S) carry the test that pins them. "port" = spike test carried over, renamed to the
house layout; "new" = written in this run.

| # | Requirement | Pinned by |
|---|---|---|
| S1 | A lane socket accepts `op:"ask"` only; any other op is refused with `only ask is accepted` | port: daemon test `op answer is refused` |
| S2a | The bot and app tokens are read once at daemon start from `config.json`, mode 0600, in a 0700 dir | port: config tests `0644 file refused`, `0755 dir refused` |
| S2b | The daemon refuses a config file with a `.git` entry in its own dir or any ancestor | new: config test, fixture dir with a `.git` file two levels up |
| S2c | No token is read from env: `--adapter slack` without `--config` refuses to start, even with token-shaped env vars set | port + change: daemon test (spike: zulip without `--config`) now slack, with `SLACK_BOT_TOKEN` set |
| S3 | The hook writes nothing to stdout on any failure (no `RELAY_SOCKET`, unreachable socket, refusal, unparseable stdin, unparseable reply) and exits 0 | port: hook tests (3); new: unparseable stdin, unparseable reply, reply without `answers` |
| S4 | `AskUserQuestion` is relayed on `PreToolUse` only; its `PermissionRequest` sends no request and prints nothing | port: answer-mapping test `PermissionRequest for AskUserQuestion is not relayed`; new: hook test with that payload and a listening socket that records zero connections |
| S5a | An answer counts only from an allow-listed author id; any other author, the bot included, is dropped | port: core `authorise` tests; relay test `bot own post dropped`; slack test `thread reply from the bot yields nothing` |
| S5b | Permissions are not relayed in v1 (choice 3): the daemon refuses `kind:"permission"` | new: daemon-main test |
| S6 | No journal or answer file is read at start; a restart forgets its asks | port: daemon tests `old journal.jsonl ignored`, `SIGKILL then restart re-posts` |
| S7 | A request key with a control character (`\p{Cc}`, U+2028, U+2029) is refused; logged text never starts a line of its own | port: daemon test `tool name holding a heartbeat line`; new: daemon-main key rows (`\n`, U+2028) |
| S8 | The lane comes from the socket; a client field naming another lane is ignored | port: daemon test `ask carrying channel b on socket a is posted under a` |
| S9 | A relayed session starts with `--setting-sources user` | new: relay.sh test, stub `claude` on `PATH` records argv |

Functional requirements (F).

| # | Requirement | Pinned by |
|---|---|---|
| F1 | Relay modules import only each other and `node:` built-ins: no engine module, no npm package | new: import-boundary test over `engine/src/relay/**` and `engine/bin/relay-*.js` |
| F2 | The daemon refuses to start when any lane's socket path exceeds 104 bytes (P11), naming the lane | new: daemon-main test with a long sock dir |
| F3 | `relay.sh start` detaches the daemon, records its pid, and reports success only once every lane socket exists (bounded wait 10 s); a live recorded pid refuses a second start | new: relay.sh test, canned adapter |
| F4 | `relay.sh stop` sends `TERM` only to a pid whose command line names `relay-daemon.js`; a stale pid file is removed with a message | new: relay.sh test |
| F5 | `relay.sh session <lane> [args…]` refuses a lane missing from the lane table or without a live socket, writes `<relay-home>/sessions/<lane>.settings.json` (0600), then runs `claude --bg --setting-sources user --settings <file> [args…]` | new: relay.sh test, stub `claude` |
| F6 | The generated settings hold exactly `env.RELAY_SOCKET` and one `PreToolUse[AskUserQuestion]` hook, `timeout: 86400`, command = the double-quoted absolute hook path | new: session-main test |
| F7 | A hook path holding `"`, `$`, `` ` ``, `\` or a control character is refused, not escaped (D-1) | new: session-main test |
| F8 | `hooks/hooks.json` declares no `AskUserQuestion` hook (choice 2) | new: `test/hooks.test.js` row |
| F9 | Every relay test runs under `bash scripts/ci.sh` with no token and no network | the `engine` `run_suite` line; fake Slack binds 127.0.0.1 |
| F10 | The guide documents setup, the security model, and the known limits below | review |

## Design

### 1. Shape

```
person's shell
  relay.sh start ──> relay-daemon.js (owns Slack adapter + tokens; config read once)
                       lanes fixed at start: <relay-home>/sock/<lane>.sock (0600, dir 0700)
  relay.sh session <lane> -- <claude args>
     ├─ relay-session.js <lane> ──> <relay-home>/sessions/<lane>.settings.json (0600)
     └─ exec claude --bg --setting-sources user --settings <that file> <claude args>
                                      └─ AskUserQuestion ─ PreToolUse ─> relay-hook.js
                                            {op:ask,key,kind:"question",body} ──> <lane>.sock
Slack (channel per project, thread per lane) <── post / answer ──> daemon ──> hook ──> session
```

### 2. Module map (spike → shipped, choice 1 recommended layout)

| Spike `spike/autonomy/relay/` | Shipped | Delta |
|---|---|---|
| `hook.mjs` | `engine/src/relay/hook-main.js` + `engine/bin/relay-hook.js` | `runHook({stdin, env, stdout, stderr, connect})`; permission branch removed; try/catch around both `JSON.parse` calls (S3) |
| `daemon.mjs` | `engine/src/relay/daemon-main.js` + `engine/bin/relay-daemon.js` | top-level script → `main(argv, io)`; Zulip, `--canned-permission`, `clearPending` removed; `ASK_KINDS = ['question']`; `--adapter` defaults to `slack` (the spike's default was `canned`), so the canned adapter runs only on an explicit flag; socket-path bound (F2); server `error` refuses start |
| `relay.mjs` | `engine/src/relay/relay.js` | `writePending`, `openByLane`, permission branches removed |
| `core.mjs` | `engine/src/relay/core.js` | `owner` branch, `parseDecision`, `PERMISSION_GRAMMAR` removed |
| `answer-mapping.mjs` | `engine/src/relay/answer-mapping.js` | `toPermissionHookOutput`, permission body and key removed; `isRelayable` keeps the `PreToolUse`-only rule for `AskUserQuestion` and returns false for every other tool |
| `config.mjs` | `engine/src/relay/config.js` | `zulip` schema and `owner` removed; `.git` ancestor refusal (S2b) |
| `lanes.mjs` | `engine/src/relay/lanes.js` | none |
| `pending.mjs` | — | cut (choice 7) |
| `adapters/slack.mjs`, `slack-wire.mjs`, `slack-channels.mjs`, `routing.mjs` | `engine/src/relay/adapters/*.js` | permission blocks and `p.allow/deny` actions removed; `takesText` option removed (no caller left); `people = allowList` |
| `adapters/canned.mjs` | `engine/src/relay/adapters/canned.js` | `permissionVerdict` removed (choice 8) |
| `adapters/slack.manifest.yml` | inline YAML fence in the guide | not a code file |
| `adapters/fake-slack.mjs` | `engine/test/relay/helpers/fake-slack.js` | test helper, outside the mutated tree |
| `adapters/zulip*.mjs`, `fake-zulip.mjs` | — | cut (choice 4) |
| — | `engine/src/relay/session-main.js` + `engine/bin/relay-session.js` | new: settings writer (F5–F7) |
| — | `scripts/relay.sh` | new: `start`, `stop`, `status`, `session` |

Port `history(lane)`: the relay never calls it; the plan drops it from the port and the adapters
unless a ported test still needs it, in which case that test reads the relay log instead (D-4).

### 3. Wire and lifecycle (unchanged from the spike unless named)

- Request: one JSON line `{op:"ask", key, kind:"question", body:{questions[{question, options[], multiSelect}]}}`;
  one request per connection; reply one JSON line `{ok:true, answers, authors}` or `{ok:false, reason}`.
- Key: `session_id:` + sha256(body)[0..16]; the daemon scopes it to lane + sha256(body). A re-ask while
  pending reattaches (P6). An ask leaves memory when it settles or expires; nothing is replayed.
- First answer per question wins; later answers get `already answered by <name>`.
- Last waiter gone and unsettled: grace `EXPIRY_GRACE_S = 120`, then the post is marked expired.
- Settled posts keep listening `LATE_ANSWER_WINDOW_S = 900` for late-answer notices.
- Heartbeat line in `relay.log` every `HEARTBEAT_S = 60`.

### 4. Shipped surfaces

**Relay home** (choice 9). `CRAFT_RELAY_HOME`, default `<home>/.config/craft-relay`, 0700, outside every
repository (S2b):

| Path | Mode | Writer | Content |
|---|---|---|---|
| `config.json` | 0600 | person | `{appToken:"xapp-…", botToken:"xoxb-…", allowList:["<member-id>"], projects?:{"<project>":"<channel-id>"}}` |
| `lanes` | 0600 | person | rows `<lane-id> <project> <task…>`; `#` comments |
| `sock/<lane-id>.sock` | 0600 | daemon | lane socket |
| `state/relay.log`, `state/daemon.pid`, `state/daemon.out` | 0600 | daemon, `relay.sh` | log, pid, stderr of the detached daemon |
| `sessions/<lane-id>.settings.json` | 0600 | `relay-session.js` | settings below; kept until the session ends (driver spec: resume re-read not pinned) |

**`scripts/relay.sh`** (bash, `set -euo pipefail`, resolves `ENGINE_DIR` like `scripts/driver-state.sh`):

| Command | Behaviour | Exit |
|---|---|---|
| `start [--adapter slack\|canned] [canned flags]` | adapter `slack` unless the flag says otherwise; refuse on live pid; `nohup node relay-daemon.js --adapter <a> --config … --lanes … --sock-dir … --state …`; wait ≤ 10 s for every lane socket; else print the tail of `daemon.out` | 0 started, 1 refused or failed |
| `stop` | TERM to the recorded pid if its command names `relay-daemon.js`; remove the pid file | 0 stopped or not running |
| `status` | pid alive or not; last `heartbeat` and `listening` lines of `relay.log` | 0 running, 1 not |
| `session <lane> [claude args…]` | `relay-session.js <lane>` prints the settings path; `exec claude --bg --setting-sources user --settings <path> "$@"` | `claude`'s exit, or 2 refused |

**Generated settings** (F6), built with `JSON.stringify`, never by shell interpolation:

```json
{"env":{"RELAY_SOCKET":"<relay-home>/sock/<lane>.sock"},
 "hooks":{"PreToolUse":[{"matcher":"AskUserQuestion","hooks":[
   {"type":"command","command":"\"<plugin-root>/engine/bin/relay-hook.js\"","timeout":86400}]}]}}
```

`RELAY_SOCKET` reaches the hook through settings env, never through the launching shell's env: a `--bg`
session is not a child of that shell (driver spec). To run craft inside a relayed session, the guide
says to enable craft at user scope: the spike's sessions ran that way, and whether
`--setting-sources user` also drops a plugin enabled only in project settings is not pinned. The relay
hook itself does not depend on the plugin loading: it comes from `--settings`.

**Bins and the symlink test.** On argv `/nonexistent`: `relay-daemon.js` refuses the unknown
positional (exit 1); `relay-session.js` refuses the lane id (exit 2, stderr); `relay-hook.js` gets empty
stdin and writes its reason to stderr, exit 0, stdout empty (S3). Each passes
`bin-entry-symlink.bin.test.js`. Relay bins import only `../src/relay/*` (F1), so they skip
`isEntryPoint` from `engine/src/cli-io.js`.

**Docs.** `docs/guides/ask-relay.md` (new): what it does; Slack app setup with the manifest inline (scopes
`chat:write`, `channels:history`, `channels:read`, `channels:manage`; Socket Mode; `message.channels`;
interactivity); config and lanes; start, status, stop; launching a session; a dry run with
`--adapter canned`; the security model (S1–S9 in plain words); the known limits table below.
`docs/contributing/specs/relay.md` (new): `subjects:` = the relay files; the AskPort, the wire, the
lifecycle constants. `README.md`: one Docs-table row for the guide. `CHANGELOG.md` `[Unreleased] ### Added`:
one line.

**CI.** Tests in `engine/test/relay/**/*.test.js` are enumerated by the existing
`run_suite engine engine/test engine` line: no `scripts/ci.sh` change, no `SUITE_DIRS` change. Stryker's
`engine/src/**/*.js` and `engine/test/**/!(*.differential).test.js` globs cover them.

### 5. Edge behaviour

| Case | Behaviour |
|---|---|
| daemon down when the session asks | hook: `ECONNREFUSED`/`ENOENT` → stderr reason, stdout empty → session prompt |
| daemon stopped while a hook waits | socket closes → hook prints nothing → session prompt; the post stays open in Slack |
| hook killed at 86400 s | session raises `PermissionRequest` for the ask; not relayed (S4); daemon marks the post expired after 120 s |
| two sessions launched on one lane | both work; typed replies are refused while both have an open ask (buttons work) |
| lane added to `lanes` while running | not seen until restart (choice 6); `relay.sh session` refuses it: no socket |
| socket path > 104 bytes | daemon refuses to start, naming the lane (F2) |
| `claude` not on `PATH` | `relay.sh session` fails with the shell's `command not found`; settings file left for reuse |
| config under a git work tree | daemon refuses to start (S2b) |

### 6. Known limits (for the guide)

The spike report's table, minus what this run makes not applicable, plus what v1 adds. Each is a limit.

| Limit | Consequence |
|---|---|
| Sessions and the relay share one OS user | a session can read another lane's answer (not change it), the token file, and the user settings file a restarted session loads |
| The relay keeps no record of its questions | a restart orphans open posts and opens a new thread for the task |
| A question that leads to a paid step looks like any other | the person cannot tell them apart from the post |
| Permission requests are not relayed | a session waiting on one waits until someone attaches to it |
| Several open questions in one thread | typed replies are refused until one is left; buttons still work |
| A late typed reply | can answer a newer question, if that is the only one open |
| Lanes are fixed at daemon start | a new lane needs a restart, which forgets every open question |
| No restart after a reboot | the daemon and its sessions are gone until started again by hand |
| Questions go to a public channel | every member of the workspace can read them |
| A second person answering | never tried live |
| A relayed session loads user settings only | the repository's own `.claude/settings*.json` (permissions, hooks) does not apply |
| An unanswered question | falls back to the session after 24 h |
| The host sleeps | the relay and the session pause with it |

Dropped from the report's table: the first-heartbeat delay and `emit-metrics` seeing one session; both
concern the spike's driver and its split runs, which do not ship.

## Decision candidates

Each row says what changes if a non-recommended alternative is ruled, so a deviation is a revision.
"Rev." = reversible by reverting the PR. "Covered" = a main ruling (≤ R-742) or `DOCTRINE(D-n)` whose
trigger matches and whose rule picks the recommendation.

| # | Choice | Alternatives (≤3) | Recommendation | Why | Rev. | Covered | If another alternative |
|---|---|---|---|---|---|---|---|
| 1 | Relay home in the repo, CI and mutation | (a) `engine/src/relay/` + `engine/test/relay/`, `.js`; (b) top-level `relay/{src,bin,test}` with its own `package.json`, own `run_suite`, outside Stryker; (c) as (b) plus listed Stryker entries, like `adapters/*` | (a) | zero `ci.sh`/`SUITE_DIRS`/hygiene-pathspec change; the security verdicts (authorise, refusals, key scoping) get mutation cover like every engine verdict. Cost: about 1,100 mutated lines in this run's validation, run one module at a time | yes: files and config lines only | none | (b): add `run_suite relay relay/test relay` to `scripts/ci.sh`, a `SUITE_DIRS` row in `test/every-test-file-registers.test.js`, `relay/src` and `relay/bin` to `SHIPPED_CODE_PATHSPECS` and `relay/test` to `TEST_CODE_PATHSPECS` in `test/source-hygiene.test.js`, `relay/package.json` `"type":"module"`, bins out of the engine symlink test; (c): also one `mutate` and `tap.testFiles` entry per file, checked by `engine/test/mutation-config.test.js` (extend its `adapters/` prefix rule) |
| 2 | How a session gets the hook | (a) launcher-written settings file for relayed sessions only; (b) `hooks/hooks.json` for every session, inert without `RELAY_SOCKET`; (c) both | (a) | the env must come through `--settings` anyway (driver spec), so one file carries env and hook; no node spawn on every interactive question; works whatever scope enables the plugin | yes | none | (b): add `PreToolUse[AskUserQuestion]` to `hooks/hooks.json` with `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/relay-hook.js"` quoted whole (R-508) and `timeout: 86400`; hook silent on stderr when `RELAY_SOCKET` is unset; settings keep `env` only; F8 inverts; craft must be enabled at user scope for the hook to load |
| 3 | Permission requests in v1 | (a) not relayed, permission code deleted; (b) relayed, owner-only, post shows command/path/URL; (c) relayed, post shows the tool name only | (a) | the question contract is proven live in Slack; the permission path is proven with canned answers only. The rest stays a limit row | yes: additive later | DOCTRINE(D-8) | (b): keep the spike's permission code (`kind:"permission"`, `owner`, `parseDecision`, Slack allow/deny buttons, `toPermissionHookOutput`), add a `PermissionRequest` hook to the settings, port the spike's owner-only tests, S5b becomes "owner only", limit row becomes "permission posts show the command, path or URL"; (c): (b) with `ACTION_FIELDS` emptied |
| 4 | Zulip adapter | (a) cut; (b) shipped, marked unproven | (a) | run against a fake only; Slack passed live | yes | DOCTRINE(D-8) | (b): copy `zulip*.js` and `fake-zulip.js`, restore the `zulip` config schema and `--adapter zulip`, port `zulip*.test`, add an "unproven" row to the guide |
| 5 | Daemon life | (a) `relay.sh start/stop/status` only; (b) plus a launchd agent that starts it at login; (c) plus a `relay.sh install` that writes that agent | (a) | a restart after reboot was never exercised; restarted, it forgets every question, and the sessions are gone too | yes | none | (b)/(c): a plist template under `scripts/`, install and uninstall commands, a test on the plist shape; not reversible by revert: installed agents stay on users' machines |
| 6 | Lanes | (a) table fixed at start, one daemon, many sessions; (b) one lane per daemon; (c) fixed table plus add-only reload on `SIGHUP` | (a) | proven with two lanes; (b) runs several Socket Mode connections on one app, whose event delivery is not pinned (P12); (c) is new, untested code | yes | none | (b): `--lane <id> <project> <task>` replaces `--lanes`, one pid file per lane, and a Slack probe first; (c): `SIGHUP` handler that adds lanes, refuses rebinding an existing id, tests for both |
| 7 | Pending marker | (a) drop; (b) keep | (a) | only the spike driver reads it, and it does not ship; D-4's trigger (code no caller reaches) does not match a reached writer without a reader | yes | none | (b): copy `pending.js` and the `clearPending` start step; port the two pending tests |
| 8 | Canned adapter in the shipped daemon | (a) shipped as `--adapter canned` for dry runs and end-to-end tests; (b) test-only, injected through `daemon-main` | (a) | the bin-level daemon and `relay.sh` tests need a tokenless adapter through the real CLI; the guide's dry run uses it | yes | none | (b): canned moves to `engine/test/relay/helpers/`; daemon tests go in-process; `relay.sh` tests start a daemon on the fake Slack instead |
| 9 | Default relay home | (a) `<home>/.craft-relay`, the spike's; (b) `<home>/.config/craft-relay`, override `CRAFT_RELAY_HOME`; (c) no default, `CRAFT_RELAY_HOME` required | (b) | (a) is the live spike relay's dir on the owner's machine: a shipped start would delete its sockets | no: an outward path contract users configure once | none | (a): change the default only; (c): `relay.sh` refuses when the variable is unset |

## Test strategy

All tests run with no token and no network: the canned adapter, the fake Slack on 127.0.0.1, and a stub
`claude` script on `PATH`. Given/When/Then titles, AAA bodies, `sut`.

| Suite (`engine/test/relay/`) | Source | Change |
|---|---|---|
| `lanes.test.js` | spike daemon test's lane rows | none |
| `core.test.js` | `core.test.mjs` (27) | owner/permission rows removed |
| `answer-mapping.test.js` | `answer-mapping.test.mjs` (12) | permission body/key/output rows removed; S4 row kept |
| `config.test.js` | `config.test.mjs` (16) | zulip and owner rows removed; S2b added |
| `relay.test.js` | `relay.test.mjs` (28) | permission rows and pending assertions removed |
| `hook-main.test.js` | `hook.test.mjs` (5) | in-process; `toy.sh` row dropped; S3, S4 rows added |
| `relay-daemon.bin.test.js` | `daemon.test.mjs` (24) | spawns `engine/bin/relay-daemon.js`; pending, zulip and permission rows removed; the mid-post drop test uses a slow-post canned stub instead of stubbed Zulip; S2c with slack |
| `daemon-main.test.js` | new | request validation (S1, S5b, S7), socket-path bound (F2), server-error refusal |
| `adapters/slack*.test.js`, `canned.test.js` | spike suites (57 + 1) | permission rows removed; import fake from `../helpers/fake-slack.js` |
| `session-main.test.js` | new | F5–F7 |
| `import-boundary.test.js` | new | F1: every static and dynamic import specifier is relative inside `engine/src/relay` or starts with `node:` |
| `relay-sh.test.js` | new | S9, F3–F5: start canned, double start refused, session with stub `claude` (argv holds `--bg`, `--setting-sources user`, `--settings <file>`, the file is 0600 and parses to F6), stop, stale pid |

Plus `test/hooks.test.js`: F8. The bin symlink test covers the three new bins without edits.

Traps the tests must respect:

| Trap | Rule |
|---|---|
| Unix socket path ≤ 104 bytes on macOS, longer is silently truncated (P11) | temp roots via `mkdtempSync('/tmp/r-')`, not `os.tmpdir()` (about 50 bytes on macOS); lane ids ≤ 8 chars in tests |
| `node --test <dir>` fails on Node 22.22 | `run_suite` passes explicit files; local runs pass a quoted glob |
| A nested `node --test` inherits `NODE_TEST_CONTEXT` | any test spawning `node --test` deletes it (as `test/hermetic-suite.test.js` does); the relay tests spawn plain `node` only |
| Timers | relay and routing tests inject `now` and `timers` (the spike's seams); bin tests keep 1 s canned delays and a 5 s deadline |
| Mutation of spawned code | bin tests exercise code in a child process, which per-test coverage does not see: every verdict has an in-process test on its `*-main.js` or pure module |
| Stryker load | validation mutates one relay module per run at concurrency 1 |

## Out of scope

| Item | Why |
|---|---|
| The spike's driver, outward guard, budget code | another run is repairing them; a relayed session is launched by hand |
| One session per phase, a loop runner, parallel real runs | driver work, not the relay |
| Permission requests in Slack | choice 3 (a): proven with canned answers only |
| Zulip and every other adapter | choice 4; only Slack passed live |
| A second person answering; telling a paid question from a plain one | not proven, nothing to build on |
| Restart after reboot | choice 5; never exercised |
| A live Slack check | no token in this run; the owner runs it after the merge |
| The craft pack | another workstream |
