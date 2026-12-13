# Ask relay

A background Claude Code session sometimes stops to ask you a question (`AskUserQuestion`). The ask relay puts that question to one person in Slack and returns the answer to the session. If nobody answers, the session falls back to its own prompt after 24 hours.

The relay is separate from `examples/decisions-remote`, which polls Slack through an MCP server for the decisions phase only. The relay works for any question a relayed session asks.

## How it fits together

- A daemon holds the Slack connection and the tokens. It listens on one Unix socket per lane.
- A lane is one session of one task on one project. It gets its own thread in the project's channel.
- A hook in the session sends each question to its lane socket and waits for the reply.

## Slack app setup

Create a Slack app from this manifest. It turns on Socket Mode, interactivity and the `message.channels` event, and leaves token rotation off.

```yaml
display_information:
  name: craft relay
features:
  bot_user:
    display_name: craft relay
    always_online: true
oauth_config:
  scopes:
    bot:
      - chat:write
      - channels:history
      - channels:read
      - channels:manage
settings:
  event_subscriptions:
    bot_events:
      - message.channels
  interactivity:
    is_enabled: true
  socket_mode_enabled: true
  token_rotation_enabled: false
```

Install the app to your workspace. Keep two tokens: the app-level token (`xapp-…`) and the bot token (`xoxb-…`).

## Relay home, config and lanes

Everything lives in the relay home: `<home>/.config/craft-relay`. Set `CRAFT_RELAY_HOME` to use another directory.

| Path under `<relay-home>` | Written by | Content |
|---|---|---|
| `config.json` | you | tokens, allow-list, optional channels |
| `lanes` | you | one lane per row |
| `sock/<lane-id>.sock` | the daemon | the lane socket |
| `state/daemon.pid`, `state/daemon.out`, `state/relay.log` | the daemon and `relay.sh` | pid, daemon output, log |
| `sessions/<lane-id>.settings.json` | `relay.sh session` | settings for a relayed session |
| `sessions/<lane-id>.<h>.settings.json` | `relay.sh session --driver-state` | settings for a driven relayed session; `<h>` is the first 16 hex digits of the sha256 of the state dir |

Make the directory mode 0700 and `config.json` mode 0600. The directory must sit outside any git work tree. A dotfiles repository at `<home>` counts: the relay then refuses to start, so set `CRAFT_RELAY_HOME` outside it.

`config.json`:

```json
{"appToken":"xapp-…","botToken":"xoxb-…","allowList":["<member-id>"],"projects":{"<project>":"<channel-id>"}}
```

- `allowList` is a non-empty list of member ids. Only these members can answer.
- `projects` maps a project to a channel id. It is optional.

`lanes` has one row per lane: `<lane-id> <project> <task…>`. Lines starting with `#` and blank lines are ignored. The table is read once, when the daemon starts.

A lane socket path longer than 104 bytes is refused. Keep the relay home path and the lane ids short.

## Run it

```bash
scripts/relay.sh start
scripts/relay.sh status
scripts/relay.sh stop
```

- `start` waits up to 10 seconds for every lane socket, then prints `relay: started (pid <n>)`. It prints `relay: already running (pid <n>)` if the daemon is up, and `relay: no lane table at <path>` if `lanes` is missing. On failure it prints `relay: failed to start` and the last 20 lines of `state/daemon.out`.
- `status` prints `relay: running (pid <n>)` with the last listening and heartbeat lines of the log, or `relay: not running` (exit 1).
- `stop` prints `relay: stopped`, `relay: not running`, or `relay: removed a stale pid file`. It drops the connections of waiting sessions, which then fall back to their own prompt. If the daemon is still alive after 5 seconds it prints `relay: still running (pid <n>)`, exits 1 and keeps the pid file.

The daemon's default adapter is `slack`. Without `config.json` it refuses to start (`relay: refused to start: adapter slack requires --config`). No token is read from the environment.

`start` passes `--config <relay-home>/config.json` only when that file exists. Its other arguments go to the daemon. `--heartbeat-s` must be a positive number, `--canned-delay-s` zero or more, both at most 2147483 seconds, and `--canned-choice` a positive integer. Anything else is refused at start.

## Launch a relayed session

```bash
scripts/relay.sh session <lane-id> [--driver-state <dir>] -- <claude args>
```

This writes `<relay-home>/sessions/<lane-id>.settings.json` and runs `claude --bg --setting-sources user --settings <file>` followed by your arguments. The settings hold `RELAY_SOCKET` in `env`, set to the lane socket, a `PreToolUse` hook on `AskUserQuestion` with a `timeout` of 86400 seconds, and, with `--driver-state <dir>`, `CRAFT_DRIVER_STATE` in `env`, set to `<dir>` as given. A driven launch writes `sessions/<lane-id>.<h>.settings.json` instead, so each driven entry keeps its own file and relaunching the same entry reuses it.

The command refuses with exit 2, without starting `claude`, when the lane is not in the table or its socket is not live (`relay-session: refused: lane <id> has no live socket: start the relay first`). It also refuses arguments that set `--settings` or `--setting-sources`: the launcher's own must stay the only ones.

`--driver-state` goes right after the lane id, its value a separate word. The launcher checks the dir with `scripts/driver-state.sh active` before it writes anything. An empty value exits 2 with `relay: --driver-state needs a directory`. A relative, missing, non-directory or non-writable dir exits 2 with driver-state's own line (`driver-state: CRAFT_DRIVER_STATE …`). `--driver-state` anywhere else, or as `--driver-state=<dir>`, exits 2 with `relay: --driver-state goes right after the lane, its directory as the next word`. A flag with no value exits 2 with the `usage: relay.sh …` line.

The launcher never hands `CRAFT_DRIVER_STATE` from its own environment to `claude`. When the variable is set, non-empty, and no `--driver-state` is given, it prints `relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session` on stderr and launches the session undriven. With the flag given, an exported value is dropped silently and the flag's dir is used. An empty value is dropped without a note. The exit status is `claude`'s.

`--setting-sources user` means the session loads user settings only. Enable craft at user scope so it loads in a relayed session. The repository's own `.claude/settings*.json` does not apply.

## Dry run

```bash
scripts/relay.sh start --adapter canned --canned-delay-s 5
```

The canned adapter answers a session's questions by itself, with no human. Use it for dry runs only, never for real work. It also accepts `--canned-choice` and `--canned-script`. It reads no config, so a dry run works with or without `config.json` and loads no token.

## Security model

- A lane socket accepts one verb, `ask`. Any other request is refused, and so is a request over 1 MiB.
- The tokens are read once, at daemon start, from `config.json`. They are never passed to a session: not through its environment, its settings or the hook.
- The daemon refuses a config file that is readable by group or others, one whose directory is, and one under a directory holding a `.git` entry.
- No token is read from the environment, even when token-shaped variables are set.
- The hook prints nothing on any failure and exits 0, so the session falls back to its own prompt. It writes one reason line on stderr: `relay-hook: <reason>; falling back to the session prompt`.
- The permission prompt that follows a timeout is not relayed. A session waiting on a permission request waits until someone attaches to it.
- In the message itself, question text and option labels are posted verbatim: Slack turns none of it into a mention or a link there.
- Only allow-listed members can answer. An answer from anyone else, the bot included, is dropped. The first answer to a question wins.
- The daemon keeps no journal. A restart forgets every open question and replays nothing.
- The lane comes from the socket the request arrived on. A lane named inside the request is ignored.
- A relayed session loads user settings only.
- The launcher removes `CRAFT_DRIVER_STATE` from the environment it gives `claude`, every time, so a launch that starts the background service cannot leak it into later background sessions.
- Through the launcher, one thing can be added to the session's settings file: `env.CRAFT_DRIVER_STATE`, with `--driver-state`. No other env name, hook or permission enters that file.
- The arguments after `--` go to `claude` as given, except `--settings`, `--setting-sources` and `--driver-state`. They can carry a permission mode, allowed tools, a plugin directory or an MCP config. The relay does not check them.

## Edge behaviour

| Case | Behaviour |
|---|---|
| The daemon is down when the session asks | The hook prints nothing and the session prompt appears. |
| The daemon stops while a hook waits | The socket closes, the hook prints nothing, the session prompt appears. The post stays open in Slack. |
| The hook is killed at 86400 s | The session raises a permission request for the question. It is not relayed. The daemon marks the post expired after 120 s. |
| Two sessions on one lane | Both work. Typed replies are refused while both have an open question. Buttons work. |
| Two driven sessions on one lane | Each gets its own settings file, named by its state dir. A later launch never changes the state dir an earlier session resumes with. |
| `CRAFT_DRIVER_STATE` exported in the launching shell | Dropped, with the note on stderr. The session runs undriven. Pass `--driver-state` to drive it. |
| A lane is added to `lanes` while the daemon runs | It is not seen until restart. `relay.sh session` refuses it: no socket. |
| The socket path is longer than 104 bytes | The daemon refuses to start and names the lane. |
| Slack is unreachable | The daemon retries, doubling the wait from 5 s up to 5 min. Open questions are caught up when the connection returns. |
| `claude` is not on `PATH` | `relay.sh session` fails with the shell's `command not found`. The settings file stays for reuse. |
| The config is under a git work tree | The daemon refuses to start (`config refused: inside a git work tree`). |

## Known limits

| Limit | Consequence |
|---|---|
| Sessions and the relay share one OS user | A session can read another lane's answer (not change it), the token file, and the user settings file a restarted session loads. |
| The relay keeps no record of its questions | A restart orphans open posts and opens a new thread for the task. |
| A question that leads to a paid step looks like any other | The person cannot tell them apart from the post. |
| Permission requests are not relayed | A session waiting on one waits until someone attaches to it. |
| Several open questions in one thread | Typed replies are refused until one is left. Buttons still work. |
| A late typed reply | It can answer a newer question, if that is the only one open. |
| Lanes are fixed at daemon start | A new lane needs a restart, which forgets every open question. |
| No restart after a reboot | The daemon and its sessions are gone until started again by hand. |
| Questions go to a public channel | Every member of the workspace can read them. |
| Driven settings files stay in `sessions/` | One small file per driven entry. The relay deletes none; remove them by hand once their entries end. |
| The launcher does not check `claude` arguments | Permission, plugin and MCP flags pass through. Only the settings files are restricted. |
| A second person answering | Never tried live. |
| A relayed session loads user settings only | The repository's own `.claude/settings*.json` (permissions, hooks) does not apply. |
| An unanswered question | It falls back to the session after 24 h. |
| The host sleeps | The relay and the session pause with it. |
| The notification preview was never checked live | Slack builds it from a plain fallback text holding the first question. Whether Slack links a bare URL or a mention in that preview is not verified. |
| The log is never rotated | `state/relay.log` and `state/daemon.out` grow until you truncate them: about 60 KB a day when idle. |
