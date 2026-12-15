# Ask relay

A background Claude Code session sometimes stops to ask you a question (`AskUserQuestion`). The ask relay puts that question to one person in Slack and returns the answer to the session. If nobody answers, the session falls back to its own prompt after 24 hours.

The relay is separate from `examples/decisions-remote`, which polls Slack through an MCP server for the decisions phase only. The relay works for any question a relayed session asks.

## How it fits together

- A daemon holds the Slack connection and the tokens. It listens on one Unix socket per lane and on one control socket.
- A lane is one session of one task on one project. It gets its own thread in the project's channel.
- A lane is static or registered. A static lane is a row of the `lanes` file, read when the daemon starts. A registered lane is created while the daemon runs, when the craft plugin's hook asks the control socket for it.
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
| `config.json` | you | tokens, allow-list, optional channels and mention mode |
| `lanes` | you, optional | one static lane per row |
| `sock/_register.sock` | the daemon | the control socket |
| `sock/<lane-id>.sock` | the daemon | the socket of a static lane |
| `sock/p_<16 hex>.sock` | the daemon | the socket of a registered lane |
| `state/daemon.pid`, `state/daemon.out`, `state/relay.log` | the daemon and `relay.sh` | pid, daemon output, log |
| `sessions/<lane-id>.settings.json` | `relay.sh session` | settings for a relayed session |
| `sessions/<lane-id>.<h>.settings.json` | `relay.sh session --driver-state` | settings for a driven relayed session; `<h>` is the first 16 hex digits of the sha256 of the state dir |

Make the directory mode 0700 and `config.json` mode 0600. The directory must sit outside any git work tree. A dotfiles repository at `<home>` counts: the relay then refuses to start, so set `CRAFT_RELAY_HOME` outside it.

`config.json`:

```json
{"appToken":"xapp-…","botToken":"xoxb-…","allowList":["<member-id>"],"projects":{"<project>":"<channel-id>"},"mention":"here"}
```

- `allowList` is a non-empty list of member ids. Only these members can answer. A member id is `U` or `W` followed by two or more capital letters or digits. A name or an email is refused.
- `projects` maps a project to a channel id. It is optional.
- `mention` is `here` or `answerers`. It is optional and defaults to `here`. Each question post starts with `<!here>`, or with one `<@member-id>` per allow-listed member.

Every question is posted in a thread. Slack says an `@here` mention does not notify people when it is used in a thread, or when their notifications are paused. In a live check on 2026-12-15, with one person in one workspace, `<!here>` in a thread did notify, on desktop and phone, with the channel set to "Mentions". `"mention":"answerers"` pings the allow-listed members one by one, and notified in the same check. Your workspace may behave as Slack says, so see one question reach your phone before you rely on either mode.

`lanes` is optional. It has one row per static lane: `<lane-id> <project> <task…>`. Lines starting with `#` and blank lines are ignored. The table is read once, when the daemon starts. A `lanes` file that exists but holds no row makes `start` fail.

A socket path longer than 104 bytes is refused. Keep the relay home path and the lane ids short. A relay home whose `sock/` path is over 80 bytes is refused too, because a registered lane's socket name adds 24 bytes.

## Opt a repository in

A repository opts in with one top-level key in its committed `.claude/workflow.md`, in the fenced frontmatter:

```yaml
---
relay: slack
---
```

The key says yes and nothing else. It names no channel, token or Slack id. Those stay in your relay home.

A session is relayed when all of these hold:

- The session is a background session: `CLAUDE_JOB_DIR` is set. A nested `claude -p` inside one counts.
- Craft is enabled for the session, so its `AskUserQuestion` hook runs.
- The daemon is running.
- `.claude/workflow.md` at the `HEAD` of the main checkout holds `relay: slack`. The hook reads it through the git common dir. A worktree, a branch or an uncommitted edit does not count. Commit the key on the branch the main checkout has checked out.

Then the first question registers a lane, with no `lanes` row and no restart.

- The channel is named after the repository directory, lower-cased, with each run of other characters turned into `-`. `my_repo` stays `my_repo`; `My Repo` becomes `my-repo`. The daemon creates the public channel on the first question, or reuses it by name, and invites the allow-list. `projects` maps a project to a channel id instead.
- Two repositories whose directories share a name share the channel. Each has its own lane and its own thread.
- The task is the craft run bound to the session's transcript, cut to 80 characters. With no run, it is `job-<job id>`.
- The daemon's home must reach the session. With the default home nothing is needed. With another `CRAFT_RELAY_HOME`, set `env.CRAFT_RELAY_HOME` in your user settings.

Set `mention` as described above. A session that starts a craft run after its first question moves to a new thread.

## Run it

```bash
scripts/relay.sh start
scripts/relay.sh status
scripts/relay.sh stop
```

- `start` waits up to 10 seconds for the control socket and every static lane socket, then prints `relay: started (pid <n>)`. It prints `relay: already running (pid <n>)` if the daemon is up. A missing `lanes` file is fine. On failure it prints `relay: failed to start` and the last 20 lines of `state/daemon.out`.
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

`--setting-sources user` means a session started by `relay.sh session` loads user settings only. Enable craft at user scope so it loads there. The repository's own `.claude/settings*.json` does not apply.

A session routed by the plugin hook has no launcher. It loads the repository's settings like any `claude --bg` session. When `RELAY_SOCKET` is set, the plugin hook steps aside, so one question makes one post.

## Dry run

```bash
scripts/relay.sh start --adapter canned --canned-delay-s 5
```

The canned adapter answers a session's questions by itself, with no human. Use it for dry runs only, never for real work. It also accepts `--canned-choice` and `--canned-script`. It reads no config, so a dry run works with or without `config.json` and loads no token.

## Security model

- A lane socket accepts one verb, `ask`. Any other request is refused, and so is a request over 1 MiB.
- The control socket accepts one verb, `register`. It refuses, with a reason the hook prints: `not JSON`, `request must be an object`, `only register is accepted`, `repo must be 16 hex digits`, `project cannot name a Slack channel`, `task must be a slug`, `owner must be a slug`, `lane limit reached`, `request too large` (over 4 KiB) and `lane unavailable`. A request that carries a field it does not name is not refused: the extra field is ignored.
- The hook's git calls drop every environment variable that starts with `GIT_`, and set `GIT_NO_LAZY_FETCH`, which tells git not to fetch a missing object. A git too old to know that variable ignores it. Other variables, your own git config and the repository's `.git/config` still apply. The hook does nothing when the project directory is a bare repository or a git directory.
- Each program the hook starts is stopped after 30 seconds. The session prompt then appears. A program started by that one may stay behind.
- The hook reads the manifest blob only up to 64 KiB (65536 bytes). A larger one is refused, and so is a directory or a submodule at that path. A symlink is not followed: its target path is read as the manifest text.
- The repository can only say yes. The channel, the workspace, the answerers and the mention mode come from your `config.json`.
- An opted-in repository you do not trust can still do this, once you run a background session in it with craft enabled and the daemon up: post each question of that session in a public channel named after its directory, which the daemon creates, or reuses if the bot is already in it; mention `<!here>` or your answerers in that channel; take one registered lane out of 64; and have the allow-listed people's answers reach that session.
- These pass unchecked: the question text, the channel chosen by directory name, and the repository's own settings. Those settings can add a hook that answers `AskUserQuestion` itself, set `env.RELAY_SOCKET`, or set `env.CRAFT_RELAY_HOME` so the hook talks to another socket directory.
- The tokens are read once, at daemon start, from `config.json`. They are never passed to a session: not through its environment, its settings or the hook.
- The daemon refuses a config file that is readable by group or others, one whose directory is, and one under a directory holding a `.git` entry.
- No token is read from the environment, even when token-shaped variables are set.
- The hook prints nothing on any failure and exits 0, so the session falls back to its own prompt. It writes one reason line on stderr: `relay-hook: <reason>; falling back to the session prompt`.
- The permission prompt that follows a timeout is not relayed. A session waiting on a permission request waits until someone attaches to it.
- In the message itself, question text and option labels are posted verbatim: Slack turns none of it into a mention or a link there. The mention at the top of a question post is built by the relay and stays live. The thread title is escaped. The update that settles a post drops that mention. It names the person who answered with a live `<@member-id>`.
- Only allow-listed members can answer. An answer from anyone else, the bot included, is dropped. The first answer to a question wins.
- The daemon keeps no journal. A restart forgets every open question and replays nothing.
- The lane comes from the socket the request arrived on. A lane named inside the request is ignored.
- A session started by `relay.sh session` loads user settings only. A session routed by the plugin hook loads the repository's settings.
- Sessions share one OS user with the daemon. A session can register a lane with another session's fields and so reach that session's thread.
- The launcher removes `CRAFT_DRIVER_STATE` from the environment it gives `claude`, every time, so a launch that starts the background service cannot leak it into later background sessions.
- Through the launcher, one thing can be added to the session's settings file: `env.CRAFT_DRIVER_STATE`, with `--driver-state`. No other env name, hook or permission enters that file.
- The arguments after `--` go to `claude` as given, except `--settings`, `--setting-sources` and `--driver-state`. They can carry a permission mode, allowed tools, a plugin directory or an MCP config. The relay does not check them.

## Edge behaviour

| Case | Behaviour |
|---|---|
| The daemon is down when the session asks | The hook prints nothing and the session prompt appears. |
| The daemon stops while a hook waits | The socket closes, the hook prints nothing, the session prompt appears. The post stays open in Slack. |
| The hook is killed at 86400 s | The session raises a permission request for the question. It is not relayed. The daemon marks the post expired after 120 s. |
| A session joined with `/craft:run --join <run-id>` | It prints the run-key through `run-ledger.sh cross` before it asks anything, so its first relayed question already names the run. |
| Two sessions on one lane | Both work. Typed replies are refused while both have an open question. Buttons work. |
| Two driven sessions on one lane | Each gets its own settings file, named by its state dir. A later launch never changes the state dir an earlier session resumes with. |
| `CRAFT_DRIVER_STATE` exported in the launching shell | Dropped, with the note on stderr. The session runs undriven. Pass `--driver-state` to drive it. |
| A lane is added to `lanes` while the daemon runs | It is not seen until restart. `relay.sh session` refuses it: no socket. |
| The daemon restarts | A registered lane is gone. The next question registers it again, in a new thread. |
| 64 registered lanes exist | A new lane replaces the least recently registered idle one. If every lane is busy, the new one is refused with `lane limit reached`. |
| The repository holds `relay` with another value, or a manifest that does not parse | The hook prints one line on stderr and the session prompt appears. |
| The socket path is longer than 104 bytes | The daemon refuses to start and names the lane. |
| Slack is unreachable | The daemon retries, doubling the wait from 5 s up to 5 min. Open questions are caught up when the connection returns. |
| `claude` is not on `PATH` | `relay.sh session` fails with the shell's `command not found`. The settings file stays for reuse. |
| The config is under a git work tree | The daemon refuses to start (`config refused: inside a git work tree`). |

The plugin hook stays silent, and the session prompt appears, when the payload is not a question, when `RELAY_SOCKET` is set, when `CLAUDE_JOB_DIR` is unset, when the project directory is not a regular git checkout, and when `.claude/workflow.md` is missing at `HEAD` or has no `relay` key.

When the plugin hook fails, it prints nothing on stdout and one line on stderr: `relay-hook: <reason>; falling back to the session prompt`. The reasons are:

| Reason | Meaning |
|---|---|
| `unparseable stdin` | the hook payload is not JSON |
| `repository lookup failed (<cause>)` | git could not start, or was stopped |
| `manifest refused: not a file` | `.claude/workflow.md` at `HEAD` is a directory or a submodule |
| `manifest refused: over 65536 bytes` | the manifest is larger than 64 KiB |
| `manifest lookup failed (<cause>)` | a git call failed |
| `manifest parser unavailable (<code>)` | the YAML parser did not load |
| `manifest unparseable: <line>` | the frontmatter does not parse. The line is the parser's first line. It may quote a tag or an alias name from the file. |
| `relay refused: <problem>` | `relay` is not the string `slack` |
| `project name cannot name a Slack channel` | the directory name slugs to nothing Slack accepts |
| `unreadable job id` | `CLAUDE_JOB_DIR` does not end in a usable job id |
| `task lookup failed (<cause>)` | the run ledger lookup failed |
| `unrelayable payload` | the question cannot be mapped to a post |
| `relay not running (<code>)` | the control socket is unreachable |
| `register timed out` | no reply from the control socket within 5 seconds |
| `daemon refused: <reason>` | the daemon refused the request; the reasons are listed above |
| `unparseable reply` | the daemon's reply is not JSON |
| `reply without a valid lane` | the reply names no registered lane |
| `registration failed (<message>)` | an unexpected error while registering |

`<cause>` is `exit <n>`, or an error code or a signal such as `ENOENT`, `ETIMEDOUT` or `SIGKILL`. In every reason, control and formatting characters become spaces, and the text is cut to 300 characters.

After registration, the hook asks on the lane socket, and the reasons of the launcher hook apply.

## Known limits

| Limit | Consequence |
|---|---|
| Sessions and the relay share one OS user | A session can read another lane's answer (not change it), the token file, and the user settings file a restarted session loads. |
| The relay keeps no record of its questions | A restart orphans open posts and opens a new thread for the task. |
| A question that leads to a paid step looks like any other | The person cannot tell them apart from the post. |
| Permission requests are not relayed | A session waiting on one waits until someone attaches to it. |
| Several open questions in one thread | Typed replies are refused until one is left. Buttons still work. |
| A late typed reply | It can answer a newer question, if that is the only one open. |
| The static table is read at daemon start | A new static row needs a restart, which forgets every open question. Registered lanes are added while the daemon runs. |
| `<!here>` in a thread may notify nobody | Slack says `@here` does not notify in a thread or when notifications are paused. It did notify in a thread in the one live check, with one person in one workspace. `"mention":"answerers"` pings the allow-listed members instead, and notified too. |
| Two repositories with one directory name | They share one channel. Their lanes and threads are separate. |
| No restart after a reboot | The daemon and its sessions are gone until started again by hand. |
| Questions go to a public channel | Every member of the workspace can read them. |
| Driven settings files stay in `sessions/` | One small file per driven entry. The relay deletes none; remove them by hand once their entries end. |
| The launcher does not check `claude` arguments | Permission, plugin and MCP flags pass through. Only the settings files are restricted. |
| A second person answering | Never tried live. |
| A session started by `relay.sh session` loads user settings only | The repository's own `.claude/settings*.json` (permissions, hooks) does not apply. A plugin-routed session loads them. |
| An unanswered question | It falls back to the session after 24 h. |
| The host sleeps | The relay and the session pause with it. |
| The notification preview was only partly checked live | Slack builds it from a plain fallback text: the mention prefix, then the first question. The question showed in a live notification. How the prefix shows, and whether Slack links a bare URL or a mention there, is not verified. |
| A plugin hook waits 86400 s | Not checked live over the full time. The longest wait seen is 27 min 38 s, past Claude Code's default hook timeout of 600 s. |
| Whether print mode offers `AskUserQuestion` | Never checked live. A nested `claude -p` may never ask. |
| The log is never rotated | `state/relay.log` and `state/daemon.out` grow until you truncate them: about 60 KB a day when idle. |
