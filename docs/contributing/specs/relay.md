---
subjects:
  - engine/src/relay/lanes.js
  - engine/src/relay/config.js
  - engine/src/relay/core.js
  - engine/src/relay/answer-mapping.js
  - engine/src/relay/relay.js
  - engine/src/relay/connection.js
  - engine/src/relay/daemon-main.js
  - engine/src/relay/lane-manager.js
  - engine/src/relay/sockets.js
  - engine/src/relay/hook-main.js
  - engine/src/relay/home.js
  - engine/src/relay/project.js
  - engine/src/relay/discover.js
  - engine/src/ask-hook-main.js
  - engine/src/relay-opt-in.js
  - engine/src/relay/json.js
  - engine/src/relay/one-line.js
  - engine/src/relay/session-main.js
  - engine/src/relay/adapters/canned.js
  - engine/src/relay/adapters/routing.js
  - engine/src/relay/adapters/slack.js
  - engine/src/relay/adapters/slack-wire.js
  - engine/src/relay/adapters/slack-channels.js
  - engine/bin/relay-daemon.js
  - engine/bin/relay-hook.js
  - engine/bin/ask-hook.js
  - engine/bin/relay-session.js
  - scripts/relay.sh
---
# Ask relay spec

The relay puts a background session's `AskUserQuestion` calls to a person and returns the answer. A daemon owns the chat connection. A hook in the session talks to the daemon over a Unix socket. The user-facing steps are in `docs/guides/ask-relay.md`.

## AskPort

The daemon talks to a chat service through one port. An adapter implements:

| Member | Role |
|---|---|
| `post` | publish a question to the lane's thread |
| `candidates` | yield answers as they arrive, with author ids |
| `settle` | mark a post answered or expired (`{answered}` or `{expired: true}`) |
| `notice` | send a short note into the thread (for example `already answered by <name>`) |
| `botId` | the adapter's own author id, so its own posts are dropped |
| `start`, `stop` | optional: open and close the connection |
| `forget(laneId)` | optional: drop what the adapter holds for an evicted lane, such as its thread |

Adapters: `slack` (default) and `canned`. The canned adapter answers by itself with no person and exists for dry runs. It reads no config: `--config` is ignored beside `--adapter canned`.

Each question post starts with a mention block: `<!here>` by default, or one `<@id>` per allow-listed member with `mention: answerers`. The relay builds it, so it stays live. The thread title is escaped. The update that settles a post drops that mention and names the person who answered with a live `<@id>`. Slack says `@here` does not notify in a thread, so `answerers` is the mode meant to ping a person. In a live check on 2026-12-15, with one person in one workspace, both modes notified from a thread.

The Slack adapter posts every text object of its blocks with `verbatim: true`, so Slack turns no question text or label into a mention or a link in the message. The plain fallback `text` Slack uses for notifications carries the first question, escaped. The question showed in a live notification; whether Slack links a bare URL there was never checked live. After a lost connection it retries, doubling the wait from 5 s up to 5 min, and a `hello` resets the wait. A frame it cannot read is logged and dropped.

## Wire

One request per connection, one JSON line each way.

Request:

```json
{"op":"ask","key":"<key>","kind":"question","body":{"questions":[{"question":"…","options":["…"],"multiSelect":false}]}}
```

Reply: `{"ok":true,"answers":…,"authors":…}` or `{"ok":false,"reason":"<reason>"}`.

- The daemon accepts `op:"ask"` only, and `kind:"question"` only.
- A first line over 1 MiB (`MAX_REQUEST_BYTES`) on a lane socket is refused with `request too large` and the connection is dropped.
- `relay-session` forces `sessions/` to mode 0700, writes the settings inside a fresh private directory under it and moves the file into place, so a file or symlink planted beforehand is replaced, never written through. It refuses a hook path holding `"`, `$`, a backtick, a backslash or a control character.
- `relay-session` takes `<lane>` or `<lane> --driver-state <dir>` with `<dir>` non-empty; any other argv exits 2 with `relay-session: refused: usage: relay-session <lane> [--driver-state <dir>]`. It does not check the dir (`relay.sh session` runs `driver-state.sh active` first) and refuses no character in it: the value is written as a JSON string, never pasted into a command, unlike the hook path.
- `relay.sh session` unsets `CRAFT_DRIVER_STATE` before `exec claude`, always, and prints the note when the variable was set, non-empty, with no `--driver-state`.
- Other refusals, each as `{"ok":false,"reason":…}`: `not JSON`, `request must be an object`, `only ask is accepted`, `key must be a non-empty string`, `key must hold no control character`, `kind must be one of question`, `body must be an object`, `question needs questions each with a question and options`, `ask failed: <message>`.
- The key is `session_id:` followed by the first 16 hex digits of the sha256 of the body. A key holding a control character, U+2028 or U+2029 is refused.
- The daemon scopes the key to the lane and the body hash. The lane comes from the socket, never from a request field.
- A repeated ask while one is pending reattaches to it.
- The first answer per question wins. Later answers get `already answered by <name>`.
- An ask leaves memory when it settles or expires. Nothing is replayed after a restart.
- A multi-select answer with no label selected is not an answer: it is logged `invalid-value` and the question stays open.
- On close the daemon cancels every grace timer, drops the open connections and then closes the lane sockets. A waiting hook sees its connection closed and falls back to the session prompt.

### Control socket

`<relay-home>/sock/_register.sock` takes one request per connection, one JSON line each way, like a lane socket.

```json
{"op":"register","repo":"<16 hex>","project":"<slug>","task":"<slug>","owner":"<slug>"}
```

Reply: `{"ok":true,"lane":"p_<16 hex>"}` or `{"ok":false,"reason":"<reason>"}`.

- The daemon accepts `op:"register"` only. A field the request does not need is ignored.
- Refusals: `not JSON`, `request must be an object`, `only register is accepted`, `repo must be 16 hex digits`, `project cannot name a Slack channel`, `task must be a slug`, `owner must be a slug`, `lane limit reached`, `request too large`, `lane unavailable`. A first line over 4096 bytes (`MAX_REGISTER_BYTES`) is `request too large`.
- The lane id is `p_` and the first 16 hex digits of the sha256 of `repo\nproject\ntask\nowner`. Registering the same fields again is idempotent and returns the same lane.
- The reply comes only once the lane socket listens. A socket that fails to open gives `lane unavailable`, and the lane is forgotten.
- At `MAX_REGISTERED_LANES` the least recently registered idle lane is evicted: its sockets are closed, its socket file is removed and the adapter's `forget` runs. When every lane is busy the request is refused with `lane limit reached`. A failed eviction is logged `evict-failed lane=<id> error=<message>`; a failed registration is logged `register-failed lane=<id> error=<message>`.
- A lane registered at run time lives in memory only. A restart removes every `sock/*.sock` file and forgets them.

## Lifecycle constants

| Constant | Value | Meaning |
|---|---|---|
| `EXPIRY_GRACE_S` | 120 | seconds after the last waiter leaves an unsettled post before it is marked expired |
| `LATE_ANSWER_WINDOW_S` | 900 | seconds a settled post keeps listening for late answers, to send a notice |
| `HEARTBEAT_S` | 60 | seconds between heartbeat lines in `relay.log` |
| hook `timeout` | 86400 | seconds the session waits on the hook |
| `MAX_REGISTERED_LANES` | 64 | registered lanes at once |
| `REGISTER_DEADLINE_MS` | 5000 | milliseconds the plugin hook waits for the control socket's reply |
| `MAX_MANIFEST_BYTES` | 65536 | bytes of `.claude/workflow.md` the plugin hook reads |
| `MAX_REGISTER_BYTES` | 4096 | bytes of a control request's first line |

## Relay home

`CRAFT_RELAY_HOME`, default `<home>/.config/craft-relay`, mode 0700, outside every git work tree.

| Path | Mode | Writer | Content |
|---|---|---|---|
| `config.json` | 0600 | person | `appToken`, `botToken`, `allowList` (member ids `U`/`W` plus two or more capitals or digits), optional `projects`, optional `mention` (`here` default, or `answerers`) |
| `lanes` | 0600 | person | optional; rows `<lane-id> <project> <task…>`; `#` comments; present but empty is refused by the daemon (`lane table refused: no rows`) |
| `sock/_register.sock` | 0600 | daemon | control socket |
| `sock/<lane-id>.sock` | 0600 | daemon | static lane socket |
| `sock/p_<16 hex>.sock` | 0600 | daemon | registered lane socket |
| `state/relay.log`, `state/daemon.pid`, `state/daemon.out` | 0600 | daemon, `relay.sh` | log, pid, output of the detached daemon |
| `sessions/<lane-id>.settings.json` | 0600 | `relay-session.js` | `env.RELAY_SOCKET` and the `PreToolUse` hook on `AskUserQuestion` |
| `sessions/<lane-id>.<h>.settings.json` | 0600 | `relay-session.js` | the same, plus `env.CRAFT_DRIVER_STATE`; `<h>` is the first 16 hex digits of the sha256 of the dir |

## Hook

`relay-hook.js` reads the hook payload on stdin and sends it to `RELAY_SOCKET`. On any failure it prints nothing on stdout, writes `relay-hook: <reason>; falling back to the session prompt` on stderr, and exits 0. Reasons: `RELAY_SOCKET unset`, `daemon unreachable (<code>)`, `daemon refused: <reason>`, `daemon closed without a reply`, `unparseable stdin`, `unparseable reply`, `reply without answers`, `unrelayable payload`.

Only `PreToolUse` for `AskUserQuestion` is relayed. A permission request sends nothing.

The sock directory bound is 80 bytes: a registered socket name adds 24 bytes to it, and a socket path may not pass 104. The daemon refuses to start otherwise (`registered lanes: socket path is <n> bytes, over 104`).

### Plugin hook

`engine/bin/ask-hook.js` is registered by the plugin's `hooks/hooks.json` for `AskUserQuestion`, with the same 86400 s timeout. It routes a session with no launcher. Decision order:

1. The payload does not parse: reason `unparseable stdin`.
2. The payload is not a question, `RELAY_SOCKET` is set, or `CLAUDE_JOB_DIR` is unset: silent exit. The launcher hook owns a session with `RELAY_SOCKET`, so one question makes one post.
3. `CLAUDE_PROJECT_DIR` is unset, is not in a git checkout, or is a bare repository or a git directory: silent. Git cannot start or is stopped: `repository lookup failed (<cause>)`.
4. The manifest at `HEAD:.claude/workflow.md` of the git common dir. Missing: silent. A directory or submodule: `manifest refused: not a file`. Over 65536 bytes: `manifest refused: over 65536 bytes`. A failed git call: `manifest lookup failed (<cause>)`.
5. The parser does not load: `manifest parser unavailable (<code>)`. The frontmatter does not parse: `manifest unparseable: <line>`, the parser's first line only, which may quote a tag or an alias name from the file.
6. No `relay` key: silent. A value other than `slack`: `relay refused: <problem>`.
7. A project name that is not a channel name: `project name cannot name a Slack channel`. A job id that is not a slug: `unreadable job id`. A failed run ledger lookup: `task lookup failed (<cause>)`.
8. A question that cannot be mapped: `unrelayable payload`.
9. Register on the control socket: `relay not running (<code>)`, `register timed out`, `daemon refused: <reason>`, `unparseable reply`, `reply without a valid lane`.
10. Ask on the lane socket, with the reasons of the launcher hook.

Any other error is `registration failed (<message>)`. `<cause>` is `exit <n>`, else the error code or the signal of a child with no exit status. Every reason prints as `relay-hook: <reason>; falling back to the session prompt`, with nothing on stdout. In a reason, control and format characters become spaces, and the text is cut to 300 characters.

Every spawn drops the inherited `GIT_` variables, sets `GIT_NO_LAZY_FETCH=1` so a repository cannot have its own fetch command run for a missing object, and is stopped after 30 s (`SPAWN_TIMEOUT_MS`). The repository's `.git/config` still applies. The first, which finds the common dir, runs with `safe.bareRepository=explicit`. The blob is read by object name through `--git-dir <common dir>`, so a worktree's own files and an uncommitted edit are never read. The task is the first word `scripts/run-ledger.sh locate --transcript <path>` prints, cut to 80 characters (`MAX_TASK_LENGTH`), else `job-<job id>`.
