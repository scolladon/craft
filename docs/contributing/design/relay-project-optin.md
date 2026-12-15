# Design — relay-project-optin

> Brief: a consumer repository opts in once, in a committed file. Then every background Claude
> Code session in it with craft enabled sends its `AskUserQuestion` questions to Slack through the
> running relay daemon, with no lane row and no restart. Tokens, Slack ids and answerers stay in
> the relay home.
> Status: draft → self-reviewed ×3

## Context

**The limits today.**

| Limit | Where |
|---|---|
| Only `relay.sh session` wires the hook: `hooks/hooks.json` binds no `AskUserQuestion` | `engine/src/relay/session-main.js:27-34` `buildSettings`; `test/hooks.test.js:754` asserts the absence |
| A relayed session loads user settings only, so the repository's `.claude/settings*.json` does not apply | `scripts/relay.sh:193` `exec claude --bg --setting-sources user --settings "$settings"` |
| Lanes are fixed at start: `relay.sh start` refuses without `lanes`, the daemon requires `--lanes` | `scripts/relay.sh:75-78`, `engine/src/relay/daemon-main.js:96-99,110` |
| A post mentions nobody | `engine/src/relay/adapters/slack-wire.js:61-64` `renderSlackAsk` |
| The thread title (`project · task`) is posted unescaped in the root message and in every fallback `text` | `slack-wire.js:18,20,62,74` `title`, `renderSlackRoot` |
| The Slack adapter reads the lane of a settled post from the start-time map | `engine/src/relay/adapters/slack.js:175` `lanes.get(postRef.laneId)` |

**Rulings that constrain this design.**

| Ruling | Constraint here |
|---|---|
| R-743 | Relay code under `engine/src/relay`, tests under `engine/test/relay`, in Stryker scope. `engine/test/relay/import-boundary.test.js` lets a relay module import only relay modules and `node:` built-ins, so no `js-yaml`. |
| R-744 | `hooks/hooks.json` declares no `AskUserQuestion` hook. Refused: declared for every session; both. **The goal reverses it** (see Decision candidates). |
| R-745 | Permission requests are not relayed. Unchanged. |
| R-747 | The daemon is started by hand. Unchanged: the plugin hook never starts it. |
| R-748 | The lane table is fixed at daemon start. Refused: one lane per daemon; add-only `SIGHUP` reload. **The goal reverses its "fixed" half** (see Decision candidates). |
| R-750 | The canned adapter runs only on `--adapter canned`. Unchanged. |
| R-751 | Relay home `CRAFT_RELAY_HOME`, default `<home>/.config/craft-relay`. Unchanged. |
| R-752..R-756 | `relay.sh session` surface and its driven settings files. Unchanged under the recommendation. |
| R-508 | A hook command quotes the whole plugin-root path. |

Doctrine that applies: D-1 (unmodelled input fails closed), D-2 (close the class), D-5 (fixed
bound), D-8 (ship on the confirmed contract), D-11 (one verdict, one home), D-14 (probe first),
D-16 (a discarded input is named on stderr).

**Pinned facts.** Measured or read; nothing from memory.

| # | Fact | Source | Status |
|---|---|---|---|
| P1 | A `PreToolUse` hook in a `claude --bg` session sees `CLAUDE_JOB_DIR` and `CLAUDE_PROJECT_DIR` in its environment | live, Claude Code 2.1.347; settings hook, matcher `Bash` | pinned for a settings hook |
| P2 | The payload carries `cwd`, `session_id`, `transcript_path`, `tool_name`, `tool_input`, `hook_event_name` | live 2.1.347; `AskUserQuestion` payload in the spike (2.1.337, commit f81e21a `spike/autonomy/evidence/Q1.1-pretooluse-askuserquestion-payload.json`) | pinned |
| P3 | A settings `PreToolUse` hook on `AskUserQuestion` fires in a `--bg` session and its `updatedInput.answers` reaches the model | spike Q1.1, 2.1.337 | pinned |
| P4 | A nested `claude -p` started inside a background session inherits `CLAUDE_JOB_DIR`; its `session_id` differs from the parent's | live 2.1.347 | pinned |
| P5 | In two background sessions the job dir basename equalled the first 8 characters of the session id | live, compared with the transcript file name, not inside a hook | pinned, n=2 |
| P6 | `CLAUDE_CODE_SESSION_ATTENDED` is set in both hooks; `0` in the nested print-mode session | live 2.1.347 | background value not recorded |
| P7 | From a worktree nested at `.claude/worktrees/wt`, two levels deep, `git rev-parse --path-format=absolute --git-common-dir` prints the main checkout's `.git`; `git --git-dir=<common> cat-file -p HEAD:.claude/craft-relay.json` prints the main checkout's committed blob while the worktree's file differs. A bare clone with a worktree gives `<name>.git`. Outside a repo: exit 128 | probe in a `mktemp` dir, git 2.56.1 | pinned |
| P8 | `relay-hook.js` cold start with a non-ask payload: 70–90 ms; one `git rev-parse`: 10–20 ms | measured here, node 22.22.3 | pinned |
| P9 | A background session's env is the background service's env, fixed when the service starts; a settings `env` entry reaches hooks | `docs/contributing/specs/driver.md:21-31` | pinned |
| P10 | Block Kit `mrkdwn` with `verbatim: true`: no automatic parsing (bare `@here`, channel names, URLs stay text) but "manual parsing strings" such as `<@U…>` and `<!here>` are still processed | Slack docs, `reference/block-kit/composition-objects/text-object` | doc only |
| P11 | Top-level `text`: with blocks it is the notification fallback (mobile always uses it). Without `link_names` automatic parsing is off; bare URLs are still linked; manual `<@U…>`/`<!here>` are processed | Slack docs, `messaging/formatting-message-text` (Automatic parsing; Disabling automatic parsing), `chat.postMessage` | doc only |
| P12 | `plain_text` objects (button labels) parse no markup | Slack docs, `PlainTextObject` | doc only |

**Not pinned** (each is a row of the guide's open list after the change):

| # | Unknown | What breaks if it goes the wrong way |
|---|---|---|
| U1 | `CLAUDE_JOB_DIR` reaches a **plugin** hook (P1 is a settings hook) | Nothing routes. The hook exits at its first check, silently; every question shows the session prompt as today. Not unsafe; the feature is inert. The post-merge live proof catches it. |
| U2 | A plugin hook on `AskUserQuestion` with `timeout: 86400` waits that long in a background session | A shorter cap kills the wait; the session raises the permission request for the ask (as in v1's 86400 s case) and the post expires after 120 s. |
| U3 | How Claude Code merges two `PreToolUse` hooks that both return `updatedInput` | Avoided: the design never lets both answer (§ Two hooks). |
| U4 | Whether the session id changes under an unchanged job dir after `/clear` or a resume | Only alternative 3(b) depends on it. |
| U5 | Whether `AskUserQuestion` is offered in print mode | If it is not, the nested case never arises. |
| U6 | Whether a mention inside blocks, inside `text`, or both triggers the notification; whether `chat.update` notifies again | The design puts the mention in both on the post and in neither on the update (§ Mentions). |
| U7 | Where a hook's stderr shows when it exits 0 | Only the stated stderr lines depend on it; stdout silence is the contract. |

## Requirements

1. A repository opts in with one committed file holding no token and no Slack id. Ids, tokens,
   the allow-list and the mention mode stay in `<relay-home>/config.json`.
2. The plugin hook routes a question only when all hold: the payload is `PreToolUse` on
   `AskUserQuestion`; `RELAY_SOCKET` is unset; `CLAUDE_JOB_DIR` is set; the repository's
   main-checkout `HEAD` holds a valid opt-in; the daemon answers on its control socket. In any
   other case stdout stays empty and the session prompt appears.
3. Stderr is empty in every non-routed case until a committed opt-in file is found: not a
   question, a launcher session, an interactive session, no repository, no opt-in file. From a
   found opt-in on (a malformed one included), each fallback writes exactly one line
   `relay-hook: <reason>; falling back to the session prompt`. The one earlier line is today's
   `unparseable stdin`, for a payload Claude Code should never send.
4. A lane is registered at run time, without a restart and without a `lanes` row. The project
   comes from the repository, the task from the craft run bound to the transcript, else from
   the job. Registration never closes, rebinds or touches a lane with an open ask or a
   connected waiter.
5. The ask still travels on a lane socket, and its lane comes from that socket. No field of an
   ask request names a lane. Two honest sessions never get the same lane.
6. A session launched with `relay.sh session` is served by its launcher hook only: zero
   connections from the plugin hook, so one question makes one post.
7. A routed session is an ordinary `claude --bg`: the repository's own settings apply.
8. A post mentions the allow-listed answerers by default; `<!here>` replaces them when the
   relay home asks for it. Question text, labels, project and task can form no mention, no
   channel link and no special mention in any text object or in the fallback `text`. The
   settled update carries no mention. This holds for every post, static lane or registered.
9. `relay.sh start` works with no `lanes` file and waits for the control socket.
10. `relay.sh session` keeps its surface and behaviour.
11. Guide, relay spec and driver spec agree; the limit rows "lanes are fixed at daemon start",
    "a relayed session loads user settings only" and "posts carry no mention" are removed or
    reworded.

## Design

### 1. Shape

```
consumer repo (committed)                  relay home (private, 0700)
  .claude/craft-relay.json                   config.json  tokens, allowList, projects?, mention?
    {"relay":"slack"}                        lanes        static rows (optional now)
                                             sock/_register.sock   control socket   (new)
                                             sock/<static-id>.sock static lanes     (as today)
                                             sock/p_<16hex>.sock   registered lanes (new)

claude --bg (craft enabled, user or project scope)
  AskUserQuestion ─► PreToolUse ─► relay-hook.js --plugin
     1 env/payload checks (no I/O)
     2 opt-in: git common dir ─► HEAD:.claude/craft-relay.json
     3 project, task, repo key, owner
     4 connect _register.sock ─► {"op":"register",…} ─► {"ok":true,"lane":"p_3f…"}
     5 connect sock/p_3f….sock ─► {"op":"ask",…}  (unchanged wire) ─► answers
     6 stdout: updatedInput.answers
```

Example: `tsgit`, background job `1f2e3d4c`, craft run `relay-mention`.
Register `{"op":"register","repo":"9c1e…(16)","project":"tsgit","task":"relay-mention","owner":"1f2e3d4c"}`
→ lane `p_` + first 16 hex of sha256 of `9c1e…\ntsgit\nrelay-mention\n1f2e3d4c` → thread
`tsgit · relay-mention` in `#tsgit`.

### 2. The opt-in

File `.claude/craft-relay.json`, exactly `{"relay":"slack"}`. Any other key, any other value,
or text that is not a JSON object is refused (D-1): the hook writes
`relay-hook: opt-in refused: <why>; falling back to the session prompt`. A missing file means
not opted in, silently. The value names the relay, not the adapter: the daemon serves the
question with whatever adapter it runs (canned only on the person's own `--adapter canned`,
R-750). The file names no channel (choice 1, choice 5).

**Which revision.** The hook reads the blob at the main checkout's `HEAD`:

```
common = git -C "$CLAUDE_PROJECT_DIR" rev-parse --path-format=absolute --git-common-dir
blob   = git --git-dir="$common" cat-file -p HEAD:.claude/craft-relay.json
```

`HEAD` inside the common dir is the main worktree's `HEAD` (P7). A session's own worktree, its
branch and its uncommitted edits do not count. Two spawns, about 30 ms (P8), paid only in a
background session asking a question.

**What an untrusted clone can cause by opting in.** Once a person runs a background session in
it with craft enabled and the daemon up:

- each question of that session is posted in the workspace, in a public channel named after
  the clone's directory (§ 3), created on first use and joined by the allow-list;
- the channel may be an existing one the bot is already in (created for another project, or
  invited to): `adopt` refuses only a channel the bot cannot see, an archived one or one it is
  not a member of (`slack-channels.js:37-43`);
- one registered lane, out of the cap (§ 5);
- the answers of the allow-listed people reach that session, as for any relayed session.

What bounds it: the daemon must be running with this machine's `config.json` (the person's
own consent, R-747); only background sessions; only questions the session asks; only
allow-listed members answer (`core.js:22-27`); the lane cap. What passes unchecked: the
question text itself (posted escaped, verbatim), the choice of channel by directory name, and
the repository's own settings, which Claude Code already applies to the session. Those
settings can add any hook, including one that answers `AskUserQuestion` itself or sets
`env.RELAY_SOCKET` or `env.CRAFT_RELAY_HOME`. The relay adds no reach a trusted repository's
settings do not already have. All sessions and the relay share one OS user: a session can
write the main checkout and commit an opt-in. The opt-in is the person's consent signal, not a
boundary against a hostile session.

### 3. Project derivation

```
project = slug(basename(dirname(common)))      common ends in /.git
        | slug(basename(common) minus ".git")   bare common dir
repo    = first 16 hex of sha256(realpath(common))
slug(s) = lowercase → runs of [^a-z0-9_-] become "-" → strip leading [^a-z0-9] → cut to 80
```

| Input | Project |
|---|---|
| main checkout `…/tsgit`, its worktree `…/tsgit/.claude/worktrees/wt/sub` | `tsgit` both (P7) |
| `…/My.App` | `my-app` |
| `…/tsgit.git` bare + worktree `…/bw` | `tsgit` |
| `…/日本` | empty after slug → refused: `relay-hook: project name cannot name a Slack channel` |
| `…/a/tsgit` and `…/b/tsgit` | `tsgit` both; distinct `repo` keys |

The slug output always matches the channel-name pattern `^[a-z0-9][a-z0-9_-]{0,79}$`, which
moves from `slack-channels.js:4` to `engine/src/relay/project.js` (D-11). Two repositories with
one basename share the channel and get distinct lanes and threads (the `repo` key enters the
lane id), but their thread titles look alike (choice 6). The relay home's `projects` map still
maps a project name to a channel id; it cannot split two same-named repositories. The project
comes from `CLAUDE_PROJECT_DIR` (P1), not the payload `cwd`: a session that `cd`s into another
repository still asks under the project it was started in. `CLAUDE_PROJECT_DIR` unset or
outside a repository: not routed, silent (step 1 or 2 fails before the opt-in is read).

### 4. Task derivation

```
task = run-id      from  (cd "$CLAUDE_PROJECT_DIR" && scripts/run-ledger.sh locate --transcript "<transcript_path>")
     | "job-" + owner   when locate prints nothing
owner = basename(CLAUDE_JOB_DIR), lowercased, must match ^[a-z0-9][a-z0-9-]{0,62}$
```

`locate` prints `<run-id> <ledger>` for the newest run whose key the transcript holds
(`scripts/run-ledger.sh:405-415`); run ids match `^[a-z0-9][a-z0-9-]*$`. A session with no
craft run gets `job-1f2e3d4c`. A session that starts a run after asking a first question moves
to a new lane and a new thread for its run. The run ledger lives in the git common dir, so
locate answers the same from a worktree. The script is spawned through `node:child_process`,
which the import boundary allows. A locate exit other than 0 is a fallback with its reason
(`task lookup failed (exit <n>)`), never a silent `job-` task.

### 5. Lanes: registration, identity, lifetime

**Registration (choice 2).** The daemon listens on one more socket, `sock/_register.sock`. It
accepts one verb, `register`; the lane sockets keep accepting `ask` only. A static lane id can
never be `_register` or start with `p_`: `LANE_ID` (`lanes.js:2`) forbids `_`.

```
request  {"op":"register","repo":"<16 hex>","project":"<channel name>","task":"<slug>","owner":"<slug>"}
reply    {"ok":true,"lane":"p_<16 hex>"} | {"ok":false,"reason":"<reason>"}
```

Refusals, each `{"ok":false,…}`: `not JSON`, `request must be an object`,
`only register is accepted`, `repo must be 16 hex digits`, `project cannot name a Slack channel`,
`task must be a slug`, `owner must be a slug`, `lane limit reached`, `request too large`
(first line over 4 KiB). The ask socket's `only ask is accepted` already refuses a `register`
sent to a lane socket. Register is idempotent: the same four fields give the same lane and
leave it as it is. The hook registers before every ask and does not cache: after a daemon
restart the next question re-registers with no extra code.

The hook checks the reply's lane against `^p_[0-9a-f]{16}$` before it joins it to a path, so a
reply can never steer the hook to another file. Register and connect share one deadline of
5 s (`REGISTER_DEADLINE_MS`); past it: `relay-hook: register timed out`. The ask itself waits
as today, up to the hook timeout.

**Identity.** `lane = "p_" + hex16(sha256(repo + "\n" + project + "\n" + task + "\n" + owner))`,
computed by the daemon (one verdict). Two honest sessions differ in `owner` (their job ids), so
they never share a lane, a thread, or a typed-reply refusal. A nested session (choice 3)
shares its parent's `owner`; it shares the parent's lane when both resolve the same `task`
(§ 8).

What this closes and what stays possible, both under one OS user:

| A session that… | Outcome |
|---|---|
| puts a lane, project or task in an **ask** | ignored: the lane is the socket's (`relay.js:30-31` scopes the key to it) |
| asks on its own lane | its own thread only |
| sends `register` with **another session's** repo, project, task and owner | gets that session's lane id. The register verb adds no reach: the same session can already list `sock/` and connect to any lane socket, as with static lanes today. Joining then lets it post a second ask into that thread, which makes typed replies there refused while both are open (buttons still work), and lets it reattach to an open ask if it knows the session id and the exact body, and so read the answer. It cannot change an answer: authority is the allow-list. |
| floods `register` with distinct fields | fills the cap; § lifetime evicts only idle lanes, and refuses beyond |

This is the existing limit row "Sessions and the relay share one OS user", extended to
registered lanes. No socket mode, name secrecy or capability token changes it: the owner can
`chmod` and list its own directories.

**Lifetime (choice 4).** A registered lane lives until the daemon stops, or until it is evicted.
At most `MAX_REGISTERED_LANES = 64` (D-5; one listening fd each, under macOS's default 256 fd
limit with room for connections and the Slack socket). A register that would pass the cap
evicts the least recently registered lane that has no open ask (`relay.isIdle(laneId)`) and no
open connection; it closes its server, unlinks its socket and tells the adapter to forget its
thread (`adapter.forget?.(laneId)`). If every lane is busy the register is refused with
`lane limit reached`. An evicted lane that registers again opens a new thread. A static lane is
never evicted and does not count.

**Socket path.** The longest registered path is `<sock-dir>/p_<16 hex>.sock`: sock-dir plus 24
bytes. The daemon refuses to start when that, or a static lane path, passes 104 bytes
(`socketPathProblem` gains the registered case), so a register can never fail on length. This
refuses a relay home whose `sock/` is over 80 bytes, which a static-only setup with short lane
ids accepts today (guide: keep the relay home short).

**After a restart.** Every registered lane is gone and every open question is forgotten (as
today). A hook waiting at the stop falls back. The next question re-registers, gets the same
lane id, and opens a new thread: the adapter's thread map is memory only (existing limit row).

### 6. Two hooks, one question

A session launched by `relay.sh session` with craft enabled at user scope loads both the
launcher's settings hook and the plugin hook. The plugin hook's first check after the payload
is `RELAY_SOCKET`: set and non-empty → exit 0, nothing on stdout or stderr, no connection.
Only the launcher hook asks.

Proof it must carry (hook-main test): plugin mode, `RELAY_SOCKET` set, a listening control
socket and lane socket → the injected `connect` is called zero times and stdout is empty. Why
the yield is needed and not optional: two hooks sending one ask to one lane race in
`relay.js:180-187` `entryFor`: the second request arrives while the first awaits
`adapter.post`, finds no entry, and posts again. The yield removes the second request.

A repository whose settings set `env.RELAY_SOCKET` therefore turns the plugin hook off for
itself; with no launcher hook, its questions show the session prompt. That is a self-inflicted
fallback, not a reach into another lane.

### 7. Hook decision order and output

Cheapest first. Rows 1–4 read only stdin and the environment; row 5 is the first spawn.

| # | Check | Fails → stdout | stderr |
|---|---|---|---|
| 1 | stdin parses | empty | `unparseable stdin` (as today) |
| 2 | `PreToolUse` and `AskUserQuestion` | empty | none (as today) |
| 3 | `RELAY_SOCKET` unset or empty | empty | none (launcher hook owns it) |
| 4 | `CLAUDE_JOB_DIR` set, non-empty | empty | none (interactive session) |
| 5 | `CLAUDE_PROJECT_DIR` set, inside a git repo | empty | none |
| 6 | opt-in blob at main `HEAD` | empty | none when absent; `opt-in refused: <why>` when malformed |
| 7 | project, owner, task derived | empty | `project name cannot name a Slack channel`, `unreadable job id`, `task lookup failed (exit <n>)` |
| 8 | control socket answers within 5 s | empty | `relay not running (<code>)`, `register timed out`, `daemon refused: <reason>`, `unparseable reply` |
| 9 | ask on the lane socket | empty | today's reasons (`daemon unreachable`, `daemon closed without a reply`, …) |
| — | answer | `updatedInput.answers` | none |

Every stderr line has the form `relay-hook: <reason>; falling back to the session prompt`, exit
0. The launcher mode (no `--plugin`) keeps today's order and messages, including
`RELAY_SOCKET unset` on stderr. Cost in an interactive session: one node start, 70–90 ms (P8),
on each `AskUserQuestion`.

**Relay home** for the plugin hook: `relayHomeOf(env, home)` (moved from `session-main.js:23`
to `engine/src/relay/home.js`, D-11): `CRAFT_RELAY_HOME` if set, else
`<home>/.config/craft-relay` (R-751). The session's env is the background service's (P9), so a
person whose daemon uses another home sets `env.CRAFT_RELAY_HOME` in their user settings; an
export in a shell reaches the hook only if that shell started the service. A wrong home gives
row 8's `relay not running (ENOENT)`, only in opted-in repositories.

### 8. Nested sessions

`CLAUDE_JOB_DIR` is inherited by a `claude -p` run inside a background session (P4). Under the
recommendation (choice 3a), "background" means "`CLAUDE_JOB_DIR` set": the nested session is
unattended like its parent, so its question is routed too. Its transcript binds no run, so its
task is `job-<owner>` with the parent's `owner`. A parent that binds a craft run asks on
another lane; a parent with no run asks on the same lane, so while both have a question open,
typed replies in that thread are refused and buttons still work. Wrong outcome if it were not
routed: in print mode nobody can answer the prompt. Whether print mode offers
`AskUserQuestion` at all is U5.

### 9. Mentions

Config gains one optional key: `"mention": "answerers" | "here"`, default `answerers`. The
allow-list schema tightens for the Slack adapter to member ids, `^[UW][A-Z0-9]{2,}$`; any other
entry refuses the config (`missing or invalid key allowList`), so a relay-built mention can
never carry markup from the config. The canned adapter reads no config (unchanged).

| Message | Block text objects | Fallback `text` |
|---|---|---|
| thread root (`renderSlackRoot`) | none | `escape(project · task)`, no mention |
| ask post (`renderSlackAsk`) | first block: section, `mrkdwn` `verbatim:true`, text `<@U1> <@U2>` or `<!here>`; then one section per question `escape(question)`; buttons `plain_text` labels; checkbox labels `mrkdwn` `verbatim:true` `escape(label)` | `<@U1> <@U2> ` or `<!here> `, then `escape(project · task): escape(first question)` |
| several questions in one ask | one mention block for the post, not one per question | one mention prefix |
| settled update (`chat.update`, `renderSlackSettled`) | no mention block; `answered by <@author>: escape(label)` lines as today | `escape(project · task): …`, no mention |
| notices (`already answered by …`, expired, grammar) | none | relay text only, no mention |

Why user text is inert, per text object: `escape` maps `&`, `<`, `>` to entities, so no
manual parsing string `<@…>`, `<!…>`, `<#…>` can form (P10, P11). `verbatim:true` stops
automatic parsing of a bare `@here`, `#channel` or URL in block text (P10). What passes
unchecked: mrkdwn formatting (`*bold*`, `_italic_`, `~strike~`, backticks) still renders in
block text, as today. The fallback `text`
is sent without `link_names`, so a bare `@here` or `#general` there stays text (P11); a bare
URL there is still linked, as today (limit row kept). Button labels are `plain_text`, which
parses no markup (P12). The project and task are already slugs; they are escaped anyway, since
a static `lanes` row may hold any non-space text (D-2: close the class).

Not verified live (U6): which of block or `text` mention triggers the notification (the design
puts it in both), and whether `chat.update` notifies again (the update holds no mention line,
so it has none to repeat). The first live run after the merge records both.

### 10. `relay.sh`

- `start`: no longer refuses a missing `lanes`. `DAEMON_ARGV` keeps `--lanes "$LANES"` so
  `is_relay_pid` (`relay.sh:33-37`) matches as before; the daemon reads the file only when it
  exists. `sockets_ready` waits for `sock/_register.sock` and, when `lanes` exists, every static
  socket. An empty but present `lanes` stays refused (`lane table refused: no rows`).
- `session`: unchanged (choice 7a). It still refuses a lane not in `lanes`; a registered lane
  is not launchable by id.
- `status`, `stop`: unchanged. `rm -f "$SOCK_DIR"/*.sock` at start already clears the control
  socket.

### 11. Module map

| File | Change | Symbols / signatures |
|---|---|---|
| `engine/src/relay/home.js` (new) | relay home and socket names | `relayHomeOf(env, home)` moved from `session-main.js`; `CONTROL_SOCKET = '_register.sock'`; `REGISTERED_LANE = /^p_[0-9a-f]{16}$/` |
| `engine/src/relay/project.js` (new) | channel-name verdict, slug, keys | `CHANNEL_NAME` (moved from `adapters/slack-channels.js:4`), `slug(text)`, `projectOf(commonDir)`, `repoKeyOf(realCommonDir)` |
| `engine/src/relay/opt-in.js` (new) | opt-in parse | `OPT_IN_PATH = '.claude/craft-relay.json'`, `parseOptIn(text) → {optedIn:true} \| {problem}` |
| `engine/src/relay/discover.js` (new) | rows 5–7 of § 7 | `discoverRegistration({ env, payload, run }) → {silent:true} \| {reason} \| {request}`; `run(cmd, args, {cwd})` injected (`spawnSync` in the bin); `RUN_LEDGER` resolved from `import.meta.url` to `scripts/run-ledger.sh` |
| `engine/src/relay/lanes.js` | registry | `parseLaneTable(text)` unchanged; new `laneIdOf({repo,project,task,owner})`, `registerProblem(request)`, `MAX_REGISTERED_LANES = 64`, `createLaneRegistry({ staticLanes, cap, isBusy })` with `register(fields) → {lane, evicted?} \| {refused}` |
| `engine/src/relay/hook-main.js` | plugin mode | `runHook({ stdin, env, stdout, stderr, connect })` → `runHook({ stdin, env, stdout, stderr, connect, argv = [], run, home })`; `--plugin` selects §7; `exchange` reused for both sockets; deadline on register |
| `engine/bin/relay-hook.js` | pass `argv`, `run`, `home` | `process.argv.slice(2)`, `spawnSync` wrapper, `homedir()` |
| `engine/src/relay/daemon-main.js` | optional table, control socket | `readStartInputs` reads `--lanes` only if the file exists; `socketPathProblem(sockDir, lanes)` adds the registered worst case; new `handleRegister(context)`; `serveLanes` listens on `_register.sock` and adds or closes lane servers at run time; the shared `sockets` set becomes one set per lane, so eviction can see a lane's open connections; log `registered lane=<id> project=<p> task=<t>` and `evicted lane=<id>` |
| `engine/src/relay/relay.js` | idle query | `createRelay(...)` returns `{ ask, startHeartbeat, close, isIdle(laneId) }` |
| `engine/src/relay/adapters/slack.js` | dynamic lanes | `post` puts `title` on the postRef; `settle` reads `postRef.title` instead of `lanes.get`; `start` asserts static lanes only; new `forget(laneId)` |
| `engine/src/relay/adapters/slack-wire.js` | mentions, escaping | `renderSlackRoot(lane)` escapes; `renderSlackAsk(lane, ask, mention)`; `mentionOf({allowList, mention})`; `renderSlackSettled(title, ask, outcome)` escapes title |
| `engine/src/relay/adapters/slack-channels.js` | import `CHANNEL_NAME`; `createOnce` gains `forget(key)` for `slack.js` `forget` | no other behaviour change |
| `engine/src/relay/adapters/canned.js` | `forget` no-op not needed (`?.`) | none |
| `engine/src/relay/config.js` | schema | Slack `allowList`: non-empty list of member ids; optional `mention` in `answerers`, `here` |
| `engine/src/relay/session-main.js` | import `relayHomeOf` from `home.js` | none |
| `hooks/hooks.json` | one binding | `PreToolUse` `{ "matcher": "AskUserQuestion", "hooks": [{ "type": "command", "command": "\"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/relay-hook.js\" --plugin", "timeout": 86400 }] }` |
| `scripts/relay.sh` | `cmd_start`, `sockets_ready`, `lane_ids` | as § 10 |
| `docs/guides/ask-relay.md` | opt-in section, plugin route, mention key, start without lanes, security model, edge and limit rows | |
| `docs/contributing/specs/relay.md` | control socket wire, register refusals, hook reasons, relay-home rows, mentions | subjects add `home.js`, `project.js`, `opt-in.js`, `discover.js` |
| `docs/contributing/specs/driver.md:33-37` | a driven session in an opted-in repository is routed by the plugin hook with no launcher; `relay.sh session --driver-state` stays for static lanes | |

## Decision candidates

"Reverses" names the ruling a recommendation would overturn and the exact scope, so the
decisions phase can put it to the owner. Each row says what the other alternatives change.

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Where the opt-in lives | (a) `.claude/workflow.md` key `relay: slack`; (b) dedicated `.claude/craft-relay.json` `{"relay":"slack"}`; (c) (b) plus a project allow-list in `config.json` | (b) | The relay may import only relay modules and `node:` (R-743, import-boundary test): (b) is read with `JSON.parse`. (a) needs either `js-yaml` in the relay (reverses R-743's boundary) or a second hand-rolled frontmatter parser (breaks D-11), plus `TOP_KEYS` in `engine/src/manifest-vocabulary.js`, a validator in `manifest.js` and `docs/guides/customizing.md`; repositories with no manifest must add one. (c) adds a second, machine-side consent per project: safer against an untrusted clone, but breaks "opts in once" and adds a config key. Reverses: none. |
| 2 | How a lane is registered | (a) control socket `sock/_register.sock` with one `register` verb; (b) add-only `SIGHUP` reload of a `lanes.d/` dir the hook writes into; (c) the daemon watches `lanes.d/` | (a) | Each socket keeps one verb, so the ask wire and its refusals do not change; registration is synchronous and idempotent; no pid lookup, no signal from sessions. Security weight: the verb adds no reach under one OS user (§ 5 table). (b) needs the hook to read `daemon.pid`, re-implement `is_relay_pid` in node and signal; it is R-748's refused alternative. (c) rests on `fs.watch` on macOS, unpinned, and the hook polls for its socket. **Reverses R-748** in scope "the lane table is fixed at daemon start": lanes registered through `register` are added and evicted while the daemon runs; the static `lanes` rows stay fixed at start; the `SIGHUP` alternative stays refused; one daemon still serves every session. |
| 3 | What "background session" means for the hook | (a) `CLAUDE_JOB_DIR` set, nested `claude -p` included; (b) also require `basename(CLAUDE_JOB_DIR)` equal to the first 8 characters of `session_id`; (c) require `CLAUDE_CODE_SESSION_ATTENDED=0` | (a) | Matches the brief's condition; a nested print-mode session is as unattended as its parent. (b) excludes nested sessions but rests on P5 (n=2, outside a hook) and U4: if the session id changes under one job dir after `/clear` or a resume, a real background session silently stops routing and waits for an attach. (c): the background value is unrecorded (P6). Reverses: none. |
| 4 | Registered lane lifetime | (a) until restart, cap 64, refused beyond; (b) until restart or evicted: cap 64, evict the least recently registered idle lane on overflow, refuse when all are busy | (b) | (a) is simpler (no eviction, no `isIdle`, no `forget`), but a long-lived daemon stops routing after 64 tasks until a restart that forgets every open question. (b) never touches a lane with an open ask or connection. Reverses: none beyond choice 2. |
| 5 | May the opt-in name a channel | (a) no: the channel is the project's slug, and `config.json` `projects` maps it to an id; (b) yes, a channel name | (a) | (b) lets a repository name any channel the bot is in, another project's included: `adopt` checks only visibility, archive and membership, and nothing records which repository owns a channel across restarts. (a) has no such surface. Reverses: none. |
| 6 | Two repositories with one basename | (a) share the channel, distinct lanes and threads, limit row; (b) channel `<slug>-<4 hex of repo key>` always; (c) the daemon refuses a second repo key for a project name already registered | (a) | (b) gives distinct channels but unreadable names that change when the repository moves. (c) picks the winner by registration order, reset at every restart. Reverses: none. |
| 7 | Fate of `relay.sh session` | (a) kept unchanged, the plugin hook yields to `RELAY_SOCKET`; (b) thinned: its settings carry `env` only and the plugin hook serves `RELAY_SOCKET`; (c) retired | (a) | Driven and static-lane sessions keep working, with or without craft enabled. (b) requires craft enabled at user scope for every relayed session, rewrites `buildSettings` and the settings-shape tests, and reverses R-744 fully. (c) removes `cmd_session`, `session-main.js`, `relay-session.js`, R-752..R-756's surface and the driver spec's relayed route; a driven session would carry `CRAFT_DRIVER_STATE` through its own settings and be routed by the plugin hook only in an opted-in repository. **Reverses R-744** in scope: `hooks/hooks.json` gains one `PreToolUse` `AskUserQuestion` binding (`relay-hook.js --plugin`, timeout 86400) in every session where craft is enabled; R-744's refused "Both" becomes the shape, with the plugin hook yielding whenever `RELAY_SOCKET` is set. The launcher's settings file is unchanged. |
| 8 | Mention default and override | (a) answerers by default, `"mention":"here"` in `config.json`; (b) answerers by default, override in the opt-in file; (c) `<!here>` by default | (a) | Who gets paged is the machine owner's call, kept with the allow-list; (b) lets a repository page every active channel member. (c) pings people outside the allow-list, who cannot answer. Reverses: none. |
| 9 | Opt-in revision | (a) main checkout `HEAD` through the git common dir; (b) the session checkout's `HEAD`; (c) the session's working-tree file | (a) | Committed and outside the session's own branch and edits; a worktree made before the opt-in commit still sees it. (b) misses an opt-in committed on main after the worktree was made, and the session can commit to its own branch. (c) lets a session opt in by writing one file. Reverses: none. |

**Rulings the goal reverses, whatever the choices.**

- **R-744**, in scope: `hooks/hooks.json` gains one `PreToolUse` binding on `AskUserQuestion`,
  loaded in every session where craft is enabled; `test/hooks.test.js:754` inverts. Under 7(a)
  the launcher keeps its own settings hook, so R-744's refused "Both" becomes the shape, made
  safe by the yield of § 6. Under 7(b) or 7(c) the launcher's hook goes too. The goal ("no
  per-task lane row", "the repository's own settings apply") cannot be met through the
  launcher, which is the only other route for a hook.
- **R-748**, in scope: the "fixed at daemon start" half, for lanes added by registration. The
  static table, one daemon for every session and the refusal of `SIGHUP` reload stand under
  2(a); 2(b) would adopt R-748's refused alternative instead.
- **R-747** is reversed by no alternative here: the hook never starts the daemon.
- **R-743** stands under 1(b); 1(a) would strain its import boundary.

## Test strategy

No token, no network, no Claude session. Canned adapter, fake Slack on 127.0.0.1, a stub
`claude`, throwaway relay homes from `mkdtempSync('/tmp/r-')` (socket path bound), git repos
built in `mkdtemp` dirs. Given/When/Then titles, AAA, `sut`. Every verdict has an in-process
test on its pure or `*-main.js` module, since bin tests run in a child process Stryker does not
see.

| Suite | Cases |
|---|---|
| `engine/test/relay/opt-in.test.js` (new) | exact object accepted; extra key, other value, array, `null`, non-JSON, empty → `problem`; property lens: any object other than `{"relay":"slack"}` is refused |
| `engine/test/relay/project.test.js` (new) | slug table of § 3; slug output always matches `CHANNEL_NAME` (property lens over random strings: either empty or matching); `projectOf` for `/x/tsgit/.git`, `/x/tsgit.git`; `repoKeyOf` 16 hex, distinct for two paths |
| `engine/test/relay/discover.test.js` (new) | with a stub `run`: not in repo → silent; no blob → silent; malformed blob → reason; locate prints a run → task = run id; locate empty → `job-<owner>`; locate exit 2 → reason; owner with a `/` or uppercase-only after lowercase invalid → reason. One integration case on a real `mkdtemp` repo with a worktree and a differing working-tree file (P7 replayed) |
| `engine/test/relay/lanes.test.js` | `laneIdOf` deterministic, `p_` + 16 hex, changes with each field; `registerProblem` refusal table; registry: idempotent register; cap refuses when all busy; eviction picks the oldest idle; a busy lane (open ask) and a lane with a connection are never evicted; static lanes neither count nor evict |
| `engine/test/relay/hook-main.test.js` | plugin mode rows 1–9 of § 7, each asserting stdout empty and the exact stderr (or none); `RELAY_SOCKET` set → `connect` called 0 times (§ 6 proof); `CLAUDE_JOB_DIR` unset → 0 `run` calls; register reply lane `../x` or `p_ZZ` → refused before connect; register deadline with a socket that never replies; full path register → ask → `updatedInput.answers`; launcher mode unchanged (existing cases untouched) |
| `engine/test/relay/daemon-main.test.js` | control socket: each register refusal; `ask` on the control socket refused; `register` on a lane socket refused (`only ask is accepted`); over-4-KiB first line; `socketPathProblem` registered worst case at 104 and 105 bytes; start with no lanes file |
| `engine/test/relay/relay.test.js` | `isIdle` true with no entry, false while an ask is open, true after settle |
| `engine/test/relay/relay-daemon.bin.test.js` | daemon with no `lanes` file and canned: register then ask → answer; an open ask on lane A survives registering lane B and the eviction of idle lane C (cap lowered via an injected constant in-process; bin case at default only checks survival) |
| `engine/test/relay/relay-sh.test.js` | `start` with no `lanes` → started, `_register.sock` present (replaces the "no lane table" refusal case at line 190); `start` with `lanes` still waits for every static socket; `session` unchanged |
| `engine/test/relay/adapters/slack-wire.test.js` | mention block and text prefix for `answerers` and `here`; one mention for a three-question ask; settled render and notices hold no `<@U`/`<!here>` except `answered by <@author>`; property lens: for random question, label, project and task text, no output string outside the relay-built mention holds `<@`, `<!` or `<#` |
| `engine/test/relay/adapters/slack.test.js` | settle on a lane absent from the start map uses `postRef.title`; `forget` then post opens a new root; `start` asserts static lanes only |
| `engine/test/relay/config.test.js` | allow-list with a non-member-id entry refused; `mention` `answerers`, `here` accepted, other value refused, absent accepted |
| `engine/test/relay/session-main.test.js` | import moved; behaviour cases untouched |
| `test/hooks.test.js:754` | inverted: exactly one `PreToolUse` binding matches `AskUserQuestion`, its command is the quoted plugin-root `relay-hook.js` path plus `--plugin`, `timeout` 86400 |

Live proof after merge (self-hosting boundary: worktree edits do not reach the running plugin
or daemon), by the owner: one background session in an opted-in throwaway repository, craft
enabled, records U1, U2, U6 and the notification preview.

## Out of scope

| Item | Why |
|---|---|
| A workspace id per project, several workspaces, one token per workspace | brief |
| Slack ids in any committed file | owner rule; the opt-in holds none by construction |
| Permission requests through the relay | R-745 |
| Zulip or another adapter | R-746 |
| Restart after reboot, the hook starting the daemon | R-747 |
| A spend cap for relayed sessions | brief |
| A journal so threads survive a restart | the relay keeps no record (existing limit) |
| Isolation between sessions of one OS user | not achievable by the relay; stated in § 5 |
| Linking control of bare URLs in the fallback `text` (`parse=none`) | unchanged behaviour, existing limit row |
