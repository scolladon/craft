---
subjects:
  - engine/src/relay/lanes.js
  - engine/src/relay/config.js
  - engine/src/relay/core.js
  - engine/src/relay/answer-mapping.js
  - engine/src/relay/relay.js
  - engine/src/relay/daemon-main.js
  - engine/src/relay/hook-main.js
  - engine/src/relay/json.js
  - engine/src/relay/session-main.js
  - engine/src/relay/adapters/canned.js
  - engine/src/relay/adapters/routing.js
  - engine/src/relay/adapters/slack.js
  - engine/src/relay/adapters/slack-wire.js
  - engine/src/relay/adapters/slack-channels.js
  - engine/bin/relay-daemon.js
  - engine/bin/relay-hook.js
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

Adapters: `slack` (default) and `canned`. The canned adapter answers by itself with no person and exists for dry runs. It reads no config: `--config` is ignored beside `--adapter canned`.

The Slack adapter posts every text object of its blocks with `verbatim: true`, so Slack turns no question text or label into a mention or a link in the message. The plain fallback `text` Slack uses for notifications carries the first question, escaped; how Slack treats it was never checked live. After a lost connection it retries, doubling the wait from 5 s up to 5 min, and a `hello` resets the wait. A frame it cannot read is logged and dropped.

## Wire

One request per connection, one JSON line each way.

Request:

```json
{"op":"ask","key":"<key>","kind":"question","body":{"questions":[{"question":"…","options":["…"],"multiSelect":false}]}}
```

Reply: `{"ok":true,"answers":…,"authors":…}` or `{"ok":false,"reason":"<reason>"}`.

- The daemon accepts `op:"ask"` only, and `kind:"question"` only.
- A first line over 1 MiB (`MAX_REQUEST_BYTES`) is refused with `request too large` and the connection is dropped.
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

## Lifecycle constants

| Constant | Value | Meaning |
|---|---|---|
| `EXPIRY_GRACE_S` | 120 | seconds after the last waiter leaves an unsettled post before it is marked expired |
| `LATE_ANSWER_WINDOW_S` | 900 | seconds a settled post keeps listening for late answers, to send a notice |
| `HEARTBEAT_S` | 60 | seconds between heartbeat lines in `relay.log` |
| hook `timeout` | 86400 | seconds the session waits on the hook |

## Relay home

`CRAFT_RELAY_HOME`, default `<home>/.config/craft-relay`, mode 0700, outside every git work tree.

| Path | Mode | Writer | Content |
|---|---|---|---|
| `config.json` | 0600 | person | `appToken`, `botToken`, `allowList`, optional `projects` |
| `lanes` | 0600 | person | rows `<lane-id> <project> <task…>`; `#` comments |
| `sock/<lane-id>.sock` | 0600 | daemon | lane socket |
| `state/relay.log`, `state/daemon.pid`, `state/daemon.out` | 0600 | daemon, `relay.sh` | log, pid, output of the detached daemon |
| `sessions/<lane-id>.settings.json` | 0600 | `relay-session.js` | `env.RELAY_SOCKET` and the `PreToolUse` hook on `AskUserQuestion` |
| `sessions/<lane-id>.<h>.settings.json` | 0600 | `relay-session.js` | the same, plus `env.CRAFT_DRIVER_STATE`; `<h>` is the first 16 hex digits of the sha256 of the dir |

## Hook

`relay-hook.js` reads the hook payload on stdin and sends it to `RELAY_SOCKET`. On any failure it prints nothing on stdout, writes `relay-hook: <reason>; falling back to the session prompt` on stderr, and exits 0. Reasons: `RELAY_SOCKET unset`, `daemon unreachable (<code>)`, `daemon refused: <reason>`, `daemon closed without a reply`, `unparseable stdin`, `unparseable reply`, `reply without answers`, `unrelayable payload`.

Only `PreToolUse` for `AskUserQuestion` is relayed. A permission request sends nothing.
