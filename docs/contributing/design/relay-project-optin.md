# Design — relay-project-optin

> Brief: a consumer repository opts in once, in a committed file. Then every background Claude
> Code session in it with craft enabled sends its `AskUserQuestion` questions to Slack through the
> running relay daemon, with no lane row and no restart. Tokens, Slack ids and answerers stay in
> the relay home.
> Status: draft → self-reviewed ×3 → decided (R-757..R-766) → revised against the rulings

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
| The manifest rejects any key outside `TOP_KEYS` | `engine/src/manifest-vocabulary.js:7-11`, `engine/src/manifest.js:565-566` |
| The manifest parser loads `js-yaml` at import | `engine/src/frontmatter.js:6`; `parseManifestContent` at `:56-59` |
| A relay module or a `relay-*.js` bin may import only relay modules and `node:` built-ins | `engine/test/relay/import-boundary.test.js:26-35` |

**Rulings that constrain this design.**

| Ruling | Constraint here |
|---|---|
| R-743 | Relay code under `engine/src/relay`, tests under `engine/test/relay`, in Stryker scope. |
| R-744 | Superseded by R-759: the plugin declares an `AskUserQuestion` hook beside the launcher's; the launcher still writes its own settings file. |
| R-745 | Permission requests are not relayed. Unchanged. |
| R-747 | The daemon is started by hand. Unchanged: the plugin hook never starts it. |
| R-748 | Superseded by R-758: registered lanes are added and evicted while the daemon runs; the static table stays fixed at start; `SIGHUP` reload stays refused; one daemon serves every session. |
| R-750 | The canned adapter runs only on `--adapter canned`. Unchanged. |
| R-751 | Relay home `CRAFT_RELAY_HOME`, default `<home>/.config/craft-relay`. Unchanged. |
| R-752..R-756 | `relay.sh session` surface and its driven settings files. Unchanged (R-759). |
| R-757..R-766 | This feature's rulings; see Decision candidates. |
| R-508 | A hook command quotes the whole plugin-root path. |

Doctrine that applies: D-1 (unmodelled input fails closed), D-2 (close the class), D-5 (fixed
bound), D-8 (ship on the confirmed contract), D-11 (one verdict, one home), D-14 (probe first),
D-16 (a discarded input is named on stderr), D-17 (consumer settings live in the craft
manifest), D-18 (the repository says yes, the machine owner says where and who).

**Pinned facts.** Measured or read; nothing from memory. Probes ran in `mktemp` dirs, git
2.56.1, node 22.22.3, js-yaml 4 as installed in `engine/node_modules`.

| # | Fact | Source | Status |
|---|---|---|---|
| P1 | A `PreToolUse` hook in a `claude --bg` session sees `CLAUDE_JOB_DIR` and `CLAUDE_PROJECT_DIR` in its environment | live, Claude Code 2.1.347; settings hook, matcher `Bash` | pinned for a settings hook |
| P2 | The payload carries `cwd`, `session_id`, `transcript_path`, `tool_name`, `tool_input`, `hook_event_name` | live 2.1.347; `AskUserQuestion` payload in the spike (2.1.337, commit f81e21a `spike/autonomy/evidence/Q1.1-pretooluse-askuserquestion-payload.json`) | pinned |
| P3 | A settings `PreToolUse` hook on `AskUserQuestion` fires in a `--bg` session and its `updatedInput.answers` reaches the model | spike Q1.1, 2.1.337 | pinned |
| P4 | A nested `claude -p` started inside a background session inherits `CLAUDE_JOB_DIR`; its `session_id` differs from the parent's | live 2.1.347 | pinned |
| P5 | In two background sessions the job dir basename equalled the first 8 characters of the session id | live, compared with the transcript file name, not inside a hook | pinned, n=2 |
| P6 | `CLAUDE_CODE_SESSION_ATTENDED` is set in both hooks; `0` in the nested print-mode session | live 2.1.347 | background value not recorded |
| P7 | From a worktree nested at `.claude/worktrees/wt/sub`, `git rev-parse --path-format=absolute --git-common-dir` prints the main checkout's `.git`, and `git --git-dir=<common> cat-file -p HEAD:.claude/workflow.md` prints the main checkout's committed blob while the worktree's file differs. A bare clone with a worktree gives `<name>.git`. Outside a repo: exit 128 | probe | pinned |
| P8 | `relay-hook.js` cold start with a non-ask payload: 70–90 ms; one `git rev-parse`: 10–20 ms | measured, node 22.22.3 | pinned |
| P9 | A background session's env is the background service's env, fixed when the service starts; a settings `env` entry reaches hooks | `docs/contributing/specs/driver.md:21-31` | pinned |
| P10 | Block Kit `mrkdwn` with `verbatim: true`: no automatic parsing (bare `@here`, channel names, URLs stay text) but "manual parsing strings" such as `<@U…>` and `<!here>` are still processed | Slack docs, `reference/block-kit/composition-objects/text-object` | doc only |
| P11 | Top-level `text`: with blocks it is the notification fallback (mobile always uses it). Without `link_names` automatic parsing is off; bare URLs are still linked; manual `<@U…>`/`<!here>` are processed | Slack docs, `messaging/formatting-message-text`, `chat.postMessage` | doc only |
| P12 | `plain_text` objects (button labels) parse no markup | Slack docs, `PlainTextObject` | doc only |
| P13 | An inherited `GIT_DIR` or `GIT_COMMON_DIR` makes `rev-parse --git-common-dir`, run from the main repository's worktree, print **another** repository's `.git`. `GIT_WORK_TREE` alone does not move it. An inherited `GIT_OBJECT_DIRECTORY` redirects `cat-file` even under an explicit `--git-dir` (the blob reads as `does not exist in 'HEAD'`). With every `GIT_*` name removed, the right common dir comes back | probe | pinned |
| P14 | A committed directory laid out as a bare repository (`git init --bare evil` inside a repository): default discovery from it, or from a subdir of it, returns `evil` itself with `--is-inside-git-dir` `true`. With `-c safe.bareRepository=explicit`: exit 128, `cannot use bare repository`. A bare clone's linked worktree still resolves under `explicit` (`<name>.git`, `--is-inside-git-dir` `false`); from inside the bare clone itself: exit 128 | probe | pinned |
| P15 | `git cat-file --batch-check` fed `HEAD:.claude/workflow.md` prints `<sha> blob <size>`; prints `HEAD:.claude/workflow.md missing` with exit 0 both for an absent path and for an unborn `HEAD`; prints `<sha> tree <size>` when the path is a directory. `cat-file -p` gives exit 128 in all three failure cases, so only `--batch-check` tells "absent" from "broken" | probe | pinned |
| P16 | `spawnSync` past `maxBuffer`: `error.code` `ENOBUFS`, the child killed with `SIGTERM` | probe | pinned |
| P17 | `parseManifestContent` on: fenced `relay: slack` → `{relay:'slack'}`; fence-less prose `# W\n\nWe use craft.` → the string `"We use craft."`; fence-less prose with `Note: …` lines → a mapping with no `relay`; empty fence → `null`; `relay:` → `{relay:null}`; `relay: Slack` / `relay: yes` → those strings; `relay: [slack]` → a list; a duplicated key, a `!!js/function` tag, broken indentation → `YAMLException`, whose first message line holds a reason and a position, and may quote a tag or an alias name from the file | probe | pinned |
| P18 | Importing `engine/src/frontmatter.js` (and so `js-yaml`): about 5 ms warm. With `js-yaml` absent, the dynamic `import()` rejects with `code` `ERR_MODULE_NOT_FOUND`, which a `catch` receives | probe, a copy of `frontmatter.js` in a dir with no `node_modules` | pinned |
| P19 | `@here` and `@channel` "won't notify people when their notifications are paused, or when they're used in threads"; `@here` reaches active members only | Slack help centre, "Notify a channel or workspace" | doc only |
| P20 | The craft repository's largest manifest is 6422 bytes (`examples/deliberation-review/workflow.md`) | `wc -c` | pinned |

**Not pinned** (each is a row of the guide's open list after the change):

| # | Unknown | What breaks if it goes the wrong way |
|---|---|---|
| U1 | `CLAUDE_JOB_DIR` reaches a **plugin** hook (P1 is a settings hook) | Nothing routes. The hook exits at its first check, silently; every question shows the session prompt as today. Not unsafe; the feature is inert. The post-merge live proof catches it. |
| U2 | A plugin hook on `AskUserQuestion` with `timeout: 86400` waits that long in a background session | A shorter cap kills the wait; the session raises the permission request for the ask (as in v1's 86400 s case) and the post expires after 120 s. |
| U3 | How Claude Code merges two `PreToolUse` hooks that both return `updatedInput` | Avoided: the design never lets both answer (§ 6). |
| U4 | Whether the session id changes under an unchanged job dir after `/clear` or a resume | Nothing: R-762 does not depend on the session id. |
| U5 | Whether `AskUserQuestion` is offered in print mode | If it is not, the nested case never arises. |
| U6 | Whether an app-posted `<!here>` notifies anyone (Slack's pages do not say), and given P19 whether it does in a thread reply; whether a member mention in a thread reply notifies; whether a mention in blocks, in `text` or both triggers the notification; whether `chat.update` notifies again | The default may notify nobody (§ 9 known limit). The design puts the mention in both blocks and `text` on the post and in neither on the update. |
| U7 | Where a hook's stderr shows when it exits 0 | Only the stated stderr lines depend on it; stdout silence is the contract. |

## Requirements

1. A repository opts in with the top-level key `relay: slack` in its committed
   `.claude/workflow.md` (R-757). The key names no channel, no token and no Slack id (R-761,
   D-18). Ids, tokens, the allow-list, the project-to-channel map and the mention mode stay in
   `<relay-home>/config.json`.
2. `manifest-lint` accepts `relay` only with the string value `slack`, and the plugin hook
   accepts exactly the values the lint accepts: one verdict, one home (D-11). `relay` changes
   no pipeline resolution.
3. The plugin hook routes a question only when all hold: the payload is `PreToolUse` on
   `AskUserQuestion`; `RELAY_SOCKET` is unset; `CLAUDE_JOB_DIR` is set (R-762); the manifest at
   the main checkout's `HEAD` (R-765) parses and holds a valid `relay`; the daemon answers on its
   control socket. In any other case stdout stays empty and the session prompt appears.
4. Stderr is empty in every non-routed case until `--batch-check` reports something other than
   `missing` for the manifest at the main `HEAD` (§ 7 rows 1–6), and stays empty when that
   manifest parses and holds no `relay` key. Every
   other fallback writes exactly one line `relay-hook: <reason>; falling back to the session
   prompt`. The one earlier line is today's `unparseable stdin`.
5. An interactive session, a launcher session and a session outside a repository never load
   `js-yaml`. A plugin install with no `engine/node_modules` ends in the session prompt with one
   stderr line, never in a crash of the hook.
6. The hook's git calls ignore every inherited `GIT_*` variable and refuse to discover a
   repository laid out as a bare one; the manifest blob it reads is bounded in size.
7. A lane is registered at run time, without a restart and without a `lanes` row (R-758). The
   project comes from the repository, the task from the craft run bound to the transcript, else
   from the job. Registration never closes, rebinds or touches a lane with an open ask or a
   connected waiter.
8. The ask still travels on a lane socket, and its lane comes from that socket. No field of an
   ask request names a lane. Two honest sessions never get the same lane.
9. A session launched with `relay.sh session` is served by its launcher hook only: zero
   connections from the plugin hook, so one question makes one post (R-759).
10. A routed session is an ordinary `claude --bg`: the repository's own settings apply.
11. Every question post mentions `<!here>` by default; `"mention":"answerers"` in the relay
    home config mentions the allow-listed members instead (R-760). Question text, labels,
    project and task can form no mention, no channel link and no special mention in any text
    object or in the fallback `text`. The thread root and the settled update carry no mention.
    This holds for every post, static lane or registered.
12. `relay.sh start` works with no `lanes` file and waits for the control socket.
13. `relay.sh session` keeps its surface and behaviour.
14. Guide, relay spec, driver spec and customizing guide agree; the limit rows "lanes are fixed
    at daemon start", "a relayed session loads user settings only" and "posts carry no mention"
    are removed or reworded; the guide states the `<!here>`-in-a-thread limit (§ 9).

## Design

### 1. Shape

```
consumer repo (committed)                  relay home (private, 0700)
  .claude/workflow.md                        config.json  tokens, allowList, projects?, mention?
    ---                                      lanes        static rows (optional now)
    relay: slack                             sock/_register.sock   control socket   (new)
    ---                                      sock/<static-id>.sock static lanes     (as today)
                                             sock/p_<16hex>.sock   registered lanes (new)

claude --bg (craft enabled, user or project scope)
  AskUserQuestion ─► PreToolUse ─► engine/bin/ask-hook.js          (composition root, new)
                                     └─ runPluginHook (engine/src/relay/hook-main.js)
     1 env/payload checks (no I/O, no js-yaml)
     2 git common dir ─► HEAD:.claude/workflow.md  (blob ≤ 64 KiB)
     3 readOptIn(blob): lazy import frontmatter.js ─► relayOptInOf(manifest)
     4 project, task, repo key, owner
     5 connect _register.sock ─► {"op":"register",…} ─► {"ok":true,"lane":"p_3f…"}
     6 connect sock/p_3f….sock ─► {"op":"ask",…}  (unchanged wire) ─► answers
     7 stdout: updatedInput.answers
```

Example: `tsgit`, background job `1f2e3d4c`, craft run `relay-mention`.
Register `{"op":"register","repo":"9c1e…(16)","project":"tsgit","task":"relay-mention","owner":"1f2e3d4c"}`
→ lane `p_` + first 16 hex of sha256 of `9c1e…\ntsgit\nrelay-mention\n1f2e3d4c` → thread
`tsgit · relay-mention` in `#tsgit`.

### 2. The opt-in

**The key (R-757, D-17).** `.claude/workflow.md` gains one top-level key, `relay`. Its only
accepted value is the string `slack`. The value names the relay, not the adapter: the daemon
serves the question with whatever adapter it runs (canned only on the person's own
`--adapter canned`, R-750). It names no channel (R-761): a mapping such as
`relay: { adapter: slack, channel: x }` is refused like any other non-string.

**One verdict (D-11).** `engine/src/relay-opt-in.js` (new, outside `engine/src/relay`, no
imports) holds it:

```js
export const RELAY_KEY = 'relay';
export const RELAY_VALUE = 'slack';
relayProblem(value) → null | 'relay must be the string slack' | 'unknown relay: <value> (expected slack)'
relayOptInOf(manifest) → { optedIn: false } | { optedIn: true } | { problem }
```

`relayOptInOf` reads only `relay`: a manifest that is not a plain mapping (`null`, a string, a
list) or has no own `relay` key gives `{optedIn:false}`; otherwise `relayProblem` decides.
`manifest.js` calls `relayProblem` from its `switch` (`case 'relay'`); the composition root
calls `relayOptInOf`. Both are outside the relay, so the import boundary is untouched (R-766):
the relay never sees the manifest grammar, only the injected `readOptIn` port of § 7.

| `relay` value (P17) | lint | hook |
|---|---|---|
| `slack` | ok | opted in |
| absent; manifest `null`, a string, a list | ok (absent) / refused by other rules | silent, not opted in |
| `Slack`, `yes`, `zulip`, `""` | `unknown relay: <v> (expected slack)` | `relay refused: unknown relay: <v> (expected slack)` |
| `null` (bare `relay:`), `true`, `1`, `[slack]`, a mapping | `relay must be the string slack` | `relay refused: relay must be the string slack` |

The hook does not run the whole validator: a manifest with `relay: slack` and an unrelated
bad key routes, while `manifest-lint` fails it on the other key. The two agree on `relay`,
which is the verdict they share. Running `validateManifest` in the hook would load
`manifest.js`, its file checks and its imports for a question that needs one key.

**Pipeline resolution.** `relay` is read by nothing in `resolve.js`,
`pipeline-resolve-main.js`, `contract-assemble-main.js`, `tune-plan.js` or `promote-plan.js`;
it is one more `TOP_KEYS` entry and one `case` in `validateManifest`. A named manifest
(`.claude/craft-<name>.md`) may carry it and lint clean, but only `.claude/workflow.md` is
read by the hook; the customizing guide says so. `craft:init` does not ask about it and
`init-emit` does not emit it: opting in is a deliberate edit, not an interview default.

**Which revision (R-765).** The hook reads the blob at the main checkout's `HEAD`:

```
common = git -c safe.bareRepository=explicit -C "$CLAUDE_PROJECT_DIR" \
           rev-parse --path-format=absolute --git-common-dir --is-inside-git-dir
entry  = printf 'HEAD:.claude/workflow.md\n' | git --git-dir="$common" cat-file --batch-check
blob   = git --git-dir="$common" cat-file blob <sha>          (maxBuffer 65537)
```

`HEAD` inside the common dir is the main worktree's `HEAD` (P7). A session's own worktree, its
branch and its uncommitted edits do not count. Three spawns, about 30–45 ms (P8), paid only in
a background session asking a question.

**Git hardening.** Every spawn from the hook (the three git calls and `run-ledger.sh` in § 4)
gets the hook's environment with every name starting `GIT_` removed and `GIT_NO_LAZY_FETCH=1`
added (`gitEnvOf(env)` in `discover.js`), and is stopped after 30 s (`SPAWN_TIMEOUT_MS`). Without
the flag, a repository whose `.git/config` names a promisor remote has its `uploadpack` command
run when the manifest blob is missing. A child with no exit status is reported by its error code
or signal: `<cause>` is `exit <n>`, `ENOENT`, `ETIMEDOUT`, `SIGKILL`… P13 shows `GIT_DIR` and `GIT_COMMON_DIR` redirect discovery and
`GIT_OBJECT_DIRECTORY` redirects the blob read even under `--git-dir`; removing the whole
prefix closes the class (D-2) rather than naming three of git's many repository variables.
`rev-parse` runs with `-c safe.bareRepository=explicit`, as `scripts/run-ledger.sh:67-76`
does: a committed directory laid out as a bare repository is refused (exit 128) instead of
being read as the repository (P14). The hook also requires `--is-inside-git-dir` to print
`false`, as `run-ledger.sh:75` does. A refusal there is "not in a repository": silent. A bare
clone's worktree still resolves (P14), so § 3's bare row stands; a session started inside the
bare clone itself does not route.

**Manifest lookup.** `--batch-check` tells absent from broken (P15):

| `--batch-check` output | Outcome |
|---|---|
| `… missing` (absent path, unborn `HEAD`) | not opted in, silent |
| `<sha> blob <n>`, `n ≤ 65536` | read the blob |
| `<sha> blob <n>`, `n > 65536` | `manifest refused: over 65536 bytes` |
| `<sha> tree <n>`, `<sha> submodule` (no size) or any other type | `manifest refused: not a file` |
| exit ≠ 0, or a line matching none of these | `manifest lookup failed (<cause>)` |

`MAX_MANIFEST_BYTES = 65536` (D-5): ten times the largest manifest in this repository (P20).
The blob read passes `maxBuffer: MAX_MANIFEST_BYTES + 1`, so a blob that grows between the two
calls ends as `ENOBUFS` (P16) → `manifest refused: over 65536 bytes`, never an unbounded read.
The `sha` passed to the second call is taken only from a line matching
`^[0-9a-f]{40,64} blob [0-9]+$`.

**Parse outcomes.** `readOptIn(blob)` is the injected port; its outcomes:

| Case (P17, P18) | Outcome | Why |
|---|---|---|
| parses; no `relay` key, or not a mapping (fence-less prose included) | silent, not opted in | The file positively says nothing about the relay. A fence-less prose file parses to a string or to a mapping of its `Word:` lines; neither holds `relay`. Most craft repositories have a manifest and no opt-in: a line there would be noise in every background question. |
| `relay` present and refused | one line, `relay refused: <problem>` | The repository wrote the key; dropping it silently would hide a typo (D-1, D-16). |
| `YAMLException` | one line, `manifest unparseable: <first message line>` | The file may hold a `relay: slack` the person meant; the hook cannot tell. The first message line holds a reason and a position; it may quote a tag or an alias name (P17). |
| parser import fails | one line, `manifest parser unavailable (<code>)` | An installed plugin with no `engine/node_modules`. The hook cannot know whether the repository opted in, so it says why it gave up (D-16). Any repository with a manifest gets this line then; craft's own linters fail there too. |

**Lazy `js-yaml`.** The composition root imports, statically, only `./relay/hook-main.js`
(relay, `node:` only) and `./relay-opt-in.js` (no imports). `frontmatter.js` is reached
through `import('./frontmatter.js')` inside `readOptIn`, which `runPluginHook` calls only after
rows 1–7 of § 7 pass. A rejected import is caught: its `code` (`ERR_MODULE_NOT_FOUND`, P18)
goes into the stderr line, `exit 0`, stdout empty. An interactive session, a launcher session,
a session outside a repository and a repository with no manifest never load the parser.
The cost when it loads is about 5 ms (P18).

**What an untrusted clone can cause by opting in.** Once a person runs a background session in
it with craft enabled and the daemon up:

- each question of that session is posted in the workspace, in a public channel named after
  the clone's directory (§ 3), created on first use and joined by the allow-list;
- the channel may be an existing one the bot is already in (created for another project, or
  invited to): `adopt` refuses only a channel the bot cannot see, an archived one or one it is
  not a member of (`slack-channels.js:37-43`);
- each post mentions `<!here>` in that channel by default (§ 9);
- one registered lane, out of the cap (§ 5);
- the answers of the allow-listed people reach that session, as for any relayed session.

What bounds it: the repository can only say yes (D-18); the channel, the workspace, the
answerers and the mention mode are the machine owner's. The daemon must be running with this
machine's `config.json` (the person's own consent, R-747); only background sessions; only
questions the session asks; only allow-listed members answer (`core.js:22-27`); the lane cap.
What passes unchecked: the question text itself (posted escaped, verbatim), the choice of
channel by directory name, and the repository's own settings, which Claude Code already applies
to the session. Those settings can add any hook, including one that answers `AskUserQuestion`
itself or sets `env.RELAY_SOCKET` or `env.CRAFT_RELAY_HOME`. The relay adds no reach a trusted
repository's settings do not already have. All sessions and the relay share one OS user: a
session can write the main checkout and commit an opt-in. The opt-in is the person's consent
signal, not a boundary against a hostile session.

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
| `…/tsgit.git` bare + worktree `…/bw` | `tsgit` (P14) |
| `…/日本` | empty after slug → refused: `relay-hook: project name cannot name a Slack channel` |
| `…/a/tsgit` and `…/b/tsgit` | `tsgit` both; distinct `repo` keys (R-764) |

The slug output always matches the channel-name pattern `^[a-z0-9][a-z0-9_-]{0,79}$`, which
moves from `slack-channels.js:4` to `engine/src/relay/project.js` (D-11). Two repositories with
one basename share the channel and get distinct lanes and threads (the `repo` key enters the
lane id), but their thread titles look alike (R-764, limit row). The relay home's `projects`
map maps a project name to a channel id (R-761); it cannot split two same-named repositories.
The project comes from `CLAUDE_PROJECT_DIR` (P1), not the payload `cwd`: a session that `cd`s
into another repository still asks under the project it was started in. `CLAUDE_PROJECT_DIR`
unset or outside a repository: not routed, silent (row 5 of § 7 fails before the manifest is
read).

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
locate answers the same from a worktree. The script is spawned through the injected `run`
(`node:child_process` in the bin), with the `GIT_*`-free env of § 2. A locate exit other than 0
is a fallback with its reason (`task lookup failed (<cause>)`), never a silent `job-` task.

### 5. Lanes: registration, identity, lifetime

**Registration (R-758).** The daemon listens on one more socket, `sock/_register.sock`. It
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
they never share a lane, a thread, or a typed-reply refusal. A nested session (R-762) shares
its parent's `owner`; it shares the parent's lane when both resolve the same `task` (§ 8).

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

**Lifetime (R-763).** A registered lane lives until the daemon stops, or until it is evicted.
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
launcher's settings hook (`relay-hook.js`, unchanged) and the plugin hook (`ask-hook.js`,
R-759). The plugin hook's first check after the payload is `RELAY_SOCKET`: set and non-empty →
exit 0, nothing on stdout or stderr, no connection, no spawn. Only the launcher hook asks.

Proof it must carry (hook-main test): plugin mode, `RELAY_SOCKET` set, a listening control
socket and lane socket → the injected `connect` is called zero times and stdout is empty. Why
the yield is needed and not optional: two hooks sending one ask to one lane race in
`relay.js:180-187` `entryFor`: the second request arrives while the first awaits
`adapter.post`, finds no entry, and posts again. The yield removes the second request.

A repository whose settings set `env.RELAY_SOCKET` therefore turns the plugin hook off for
itself; with no launcher hook, its questions show the session prompt. That is a self-inflicted
fallback, not a reach into another lane.

### 7. Hook decision order and output

Cheapest first. Rows 1–4 read only stdin and the environment; row 5 is the first spawn; row 8
is the first and only load of `js-yaml`.

| # | Check | Fails → stdout | stderr |
|---|---|---|---|
| 1 | stdin parses | empty | `unparseable stdin` (as today) |
| 2 | `PreToolUse` and `AskUserQuestion` | empty | none (as today) |
| 3 | `RELAY_SOCKET` unset or empty | empty | none (launcher hook owns it) |
| 4 | `CLAUDE_JOB_DIR` set, non-empty | empty | none (interactive session) |
| 5 | `CLAUDE_PROJECT_DIR` set; `rev-parse` under § 2's hardening exits 0 with `--is-inside-git-dir` `false` | empty | none; `repository lookup failed (<cause>)` when git has no exit status |
| 6 | `--batch-check` finds a blob at `HEAD:.claude/workflow.md` | empty | none when `missing`; `manifest refused: not a file`, `manifest refused: over 65536 bytes`, `manifest lookup failed (<cause>)` |
| 7 | blob read within `maxBuffer` | empty | `manifest refused: over 65536 bytes`, `manifest lookup failed (<cause>)` |
| 8 | `readOptIn(blob)` → opted in | empty | none when no `relay`; `manifest parser unavailable (<code>)`, `manifest unparseable: <line>`, `relay refused: <problem>` |
| 9 | project, owner, task derived | empty | `project name cannot name a Slack channel`, `unreadable job id`, `task lookup failed (<cause>)` |
| 10 | control socket answers within 5 s | empty | `relay not running (<code>)`, `register timed out`, `daemon refused: <reason>`, `unparseable reply` |
| 11 | ask on the lane socket | empty | today's reasons (`daemon unreachable`, `daemon closed without a reply`, …) |
| — | answer | `updatedInput.answers` | none |

Every stderr line has the form `relay-hook: <reason>; falling back to the session prompt`, exit
0. The reason is made one plain line (`one-line.js`: control and format characters become spaces)
and cut to 300 characters, since it may quote the manifest or a daemon reply. The launcher hook (`relay-hook.js` → `runHook`) keeps today's order and messages, including
`RELAY_SOCKET unset` on stderr. Cost in an interactive session: one node start, 70–90 ms (P8),
on each `AskUserQuestion`, and no parser load.

**Composition root (R-766).** `engine/bin/ask-hook.js` is a thin bin; its logic is
`engine/src/ask-hook-main.js`, so Stryker sees it in-process. Neither name starts with
`relay-`, and neither sits under `engine/src/relay`, so `import-boundary.test.js` does not
cover them and may stay as it is; the launcher's `engine/bin/relay-hook.js` stays as it is.

```js
// engine/src/ask-hook-main.js
export const runAskHook = ({ stdin, env, stdout, stderr, connect, run, home,
                             loadParser = () => import('./frontmatter.js') }) =>
  runPluginHook({ stdin, env, stdout, stderr, connect, run, home,
                  readOptIn: readOptInWith(loadParser) });
// readOptInWith(loadParser)(text) → Promise<{optedIn:false}|{optedIn:true}|{problem}>
//   import rejected → {problem:`manifest parser unavailable (${code})`}
//   YAMLException   → {problem:`manifest unparseable: ${firstLine}`}
//   else            → relayOptInOf(parseManifestContent(text)), problem prefixed `relay refused: `
```

`runPluginHook` lives in `engine/src/relay/hook-main.js` beside `runHook`, sharing `exchange`
and `answerWith`. Each bin chooses its entry; no flag selects the mode.

**Relay home** for the plugin hook: `relayHomeOf(env, home)` (moved from `session-main.js:23`
to `engine/src/relay/home.js`, D-11): `CRAFT_RELAY_HOME` if set, else
`<home>/.config/craft-relay` (R-751). The session's env is the background service's (P9), so a
person whose daemon uses another home sets `env.CRAFT_RELAY_HOME` in their user settings; an
export in a shell reaches the hook only if that shell started the service. A wrong home gives
row 10's `relay not running (ENOENT)`, only in opted-in repositories.

### 8. Nested sessions

`CLAUDE_JOB_DIR` is inherited by a `claude -p` run inside a background session (P4). Under
R-762, "background" means "`CLAUDE_JOB_DIR` set": the nested session is unattended like its
parent, so its question is routed too. Its transcript binds no run, so its task is
`job-<owner>` with the parent's `owner`. A parent that binds a craft run asks on another lane;
a parent with no run asks on the same lane, so while both have a question open, typed replies
in that thread are refused and buttons still work. Wrong outcome if it were not routed: in
print mode nobody can answer the prompt. Whether print mode offers `AskUserQuestion` at all is
U5.

### 9. Mentions

Config gains one optional key (R-760): `"mention": "here" | "answerers"`, default `here`. The
allow-list schema tightens for the Slack adapter to member ids, `^[UW][A-Z0-9]{2,}$`; any other
entry refuses the config (`missing or invalid key allowList`), so a relay-built mention can
never carry markup from the config. The canned adapter reads no config (unchanged). No
committed file can set the mode (D-18).

| Message | Block text objects | Fallback `text` |
|---|---|---|
| thread root (`renderSlackRoot`) | none | `escape(project · task)`, no mention |
| question post (`renderSlackAsk`), a thread reply | first block: section, `mrkdwn` `verbatim:true`, text `<!here>` or `<@U1> <@U2>`; then one section per question `escape(question)`; buttons `plain_text` labels; checkbox labels `mrkdwn` `verbatim:true` `escape(label)` | `<!here> ` or `<@U1> <@U2> `, then `escape(project · task): escape(first question)` |
| several questions in one ask | one mention block for the post, not one per question | one mention prefix |
| settled update (`chat.update`, `renderSlackSettled`) | no mention block; `answered by <@author>: escape(label)` lines as today | `escape(project · task): …`, no mention |
| notices (`already answered by …`, expired, grammar) | none | relay text only, no mention |

**Known limit (guide row).** Slack states that `@here` does not notify people whose
notifications are paused, does not notify when used in a thread, and reaches active members
only (P19). Every question post is a thread reply, so under the default `<!here>` may notify
nobody: the question is visible in the thread, but no one is pinged. `"mention":"answerers"`
is the way to ping a person. R-760 keeps `<!here>` as the default with this limit known; the
refused alternatives (a mention on the root, questions outside the thread) are not built. The
guide states the limit and the switch; the post-merge live proof records what each mode
actually notifies (U6).

Why user text is inert, per text object: `escape` maps `&`, `<`, `>` to entities, so no
manual parsing string `<@…>`, `<!…>`, `<#…>` can form (P10, P11). `verbatim:true` stops
automatic parsing of a bare `@here`, `#channel` or URL in block text (P10). What passes
unchecked: mrkdwn formatting (`*bold*`, `_italic_`, `~strike~`, backticks) still renders in
block text, as today. The fallback `text` is sent without `link_names`, so a bare `@here` or
`#general` there stays text (P11); a bare URL there is still linked, as today (limit row kept).
Button labels are `plain_text`, which parses no markup (P12). The project and task are already
slugs; they are escaped anyway, since a static `lanes` row may hold any non-space text (D-2:
close the class).

### 10. `relay.sh`

- `start`: no longer refuses a missing `lanes`. `DAEMON_ARGV` keeps `--lanes "$LANES"` so
  `is_relay_pid` (`relay.sh:32-37`) matches as before; the daemon reads the file only when it
  exists. `sockets_ready` waits for `sock/_register.sock` and, when `lanes` exists, every static
  socket. An empty but present `lanes` stays refused (`lane table refused: no rows`).
- `session`: unchanged (R-759). It still refuses a lane not in `lanes`; a registered lane is not
  launchable by id.
- `status`, `stop`: unchanged. `rm -f "$SOCK_DIR"/*.sock` at start already clears the control
  socket.

### 11. Module map

| File | Change | Symbols / signatures | Tests |
|---|---|---|---|
| `engine/src/manifest-vocabulary.js` | vocabulary | `TOP_KEYS` gains `'relay'` | `engine/test/manifest.test.js` |
| `engine/src/relay-opt-in.js` (new) | the one `relay` verdict | `RELAY_KEY`, `RELAY_VALUE`, `relayProblem(value)`, `relayOptInOf(manifest)` | `engine/test/relay-opt-in.test.js` (new) |
| `engine/src/manifest.js` | validator | `case 'relay'`: `relayProblem(value)` pushed to `errors` when non-null | `engine/test/manifest.test.js`, `test/manifest-lint.test.js` |
| `test/fixtures/manifest/` | fixtures | `valid-relay.workflow.md` (`relay: slack`), `invalid-relay-value.workflow.md` (`relay: zulip`), `invalid-relay-channel.workflow.md` (`relay: { adapter: slack, channel: x }`) | `test/manifest-lint.test.js` |
| `engine/src/ask-hook-main.js` (new) | composition root | `runAskHook({ stdin, env, stdout, stderr, connect, run, home, loadParser })`, `readOptInWith(loadParser)` | `engine/test/ask-hook-main.test.js` (new) |
| `engine/bin/ask-hook.js` (new, executable) | thin bin | reads stdin; passes `process.env`, `connect`, a `spawnSync` wrapper (`cwd`, `env`, `input`, `maxBuffer`), `homedir()` | `engine/test/ask-hook.bin.test.js` (new) |
| `engine/src/relay/home.js` (new) | relay home and socket names | `relayHomeOf(env, home)` moved from `session-main.js`; `CONTROL_SOCKET = '_register.sock'`; `REGISTERED_LANE = /^p_[0-9a-f]{16}$/` | `engine/test/relay/home.test.js` (new) |
| `engine/src/relay/project.js` (new) | channel-name verdict, slug, keys | `CHANNEL_NAME` (moved from `adapters/slack-channels.js:4`), `slug(text)`, `projectOf(commonDir)`, `repoKeyOf(realCommonDir)` | `engine/test/relay/project.test.js` (new) |
| `engine/src/relay/discover.js` (new) | rows 5–9 of § 7 | `MANIFEST_PATH = '.claude/workflow.md'`, `MAX_MANIFEST_BYTES = 65536`, `gitEnvOf(env)`, `manifestEntryOf(batchCheckLine)`, `discoverRegistration({ env, payload, run, readOptIn }) → Promise<{silent:true} \| {reason} \| {request}>`; `RUN_LEDGER` resolved from `import.meta.url` to `scripts/run-ledger.sh` | `engine/test/relay/discover.test.js` (new) |
| `engine/src/relay/hook-main.js` | plugin entry | `runHook` unchanged; new `runPluginHook({ stdin, env, stdout, stderr, connect, run, home, readOptIn })`; `exchange` reused for both sockets; deadline on register | `engine/test/relay/hook-main.test.js` |
| `engine/bin/relay-hook.js` | none | unchanged (R-766) | unchanged |
| `engine/src/relay/lanes.js` | registry | `parseLaneTable(text)` unchanged; new `laneIdOf({repo,project,task,owner})`, `registerProblem(request)`, `MAX_REGISTERED_LANES = 64`, `createLaneRegistry({ staticLanes, cap, isBusy })` with `register(fields) → {lane, evicted?} \| {refused}` | `engine/test/relay/lanes.test.js` |
| `engine/src/relay/daemon-main.js` | optional table, control socket | `readStartInputs` reads `--lanes` only if the file exists; `socketPathProblem(sockDir, lanes)` adds the registered worst case; new `handleRegister(context)`; `serveLanes` listens on `_register.sock` and adds or closes lane servers at run time; the shared `sockets` set becomes one set per lane, so eviction can see a lane's open connections; log `registered lane=<id> project=<p> task=<t>` and `evicted lane=<id>` | `engine/test/relay/daemon-main.test.js`, `relay-daemon.bin.test.js` |
| `engine/src/relay/relay.js` | idle query | `createRelay(...)` returns `{ ask, startHeartbeat, close, isIdle(laneId) }` | `engine/test/relay/relay.test.js` |
| `engine/src/relay/adapters/slack.js` | dynamic lanes | `post` puts `title` on the postRef; `settle` reads `postRef.title` instead of `lanes.get`; `start` asserts static lanes only; new `forget(laneId)` | `engine/test/relay/adapters/slack.test.js` |
| `engine/src/relay/adapters/slack-wire.js` | mentions, escaping | `renderSlackRoot(lane)` escapes; `renderSlackAsk(lane, ask, mention)`; `mentionOf({allowList, mention})` (`here` → `<!here>`); `renderSlackSettled(title, ask, outcome)` escapes title | `engine/test/relay/adapters/slack-wire.test.js` |
| `engine/src/relay/adapters/slack-channels.js` | import `CHANNEL_NAME`; `createOnce` gains `forget(key)` for `slack.js` `forget` | no other behaviour change | `engine/test/relay/adapters/slack-channels.test.js` |
| `engine/src/relay/adapters/canned.js` | none (`forget?.`) | none | unchanged |
| `engine/src/relay/config.js` | schema | Slack `allowList`: non-empty list of member ids; optional `mention` in `here`, `answerers`, default `here` | `engine/test/relay/config.test.js` |
| `engine/src/relay/session-main.js` | import `relayHomeOf` from `home.js` | none | `engine/test/relay/session-main.test.js` |
| `hooks/hooks.json` | one binding | `PreToolUse` `{ "matcher": "AskUserQuestion", "hooks": [{ "type": "command", "command": "\"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/ask-hook.js\"", "timeout": 86400 }] }` | `test/hooks.test.js:754` |
| `scripts/relay.sh` | `cmd_start`, `sockets_ready`, `lane_ids` | as § 10 | `engine/test/relay/relay-sh.test.js` |
| `engine/src/init-emit.js`, `engine/test/init-emit.test.js` | none | `init-emit` never emits `relay`; the test's own `TOP_KEYS` copy (`:12`) only bounds what it emits | unchanged |
| `engine/src/resolve.js`, `pipeline-resolve-main.js`, `contract-assemble-main.js`, `tune-plan.js`, `promote-plan.js`, `hygiene-gate-main.js` | none | none read `relay` | one pipeline-resolve case (test strategy) |
| `docs/guides/customizing.md` | Ports table | one `relay` *(Tier 0)* row: what it buys, that only `.claude/workflow.md` at the main `HEAD` counts, that the key holds no channel, link to the ask-relay guide | `readme-drift`/prose lint as today |
| `docs/guides/ask-relay.md` | opt-in section (`relay: slack`), plugin route, `mention` key and the `<!here>`-in-thread limit, start without lanes, security model (D-18), stderr reasons, edge and limit rows | | |
| `docs/contributing/specs/relay.md` | control socket wire, register refusals, hook reasons, git hardening, manifest bound, relay-home rows, mentions | subjects add `home.js`, `project.js`, `discover.js`, `ask-hook-main.js`, `relay-opt-in.js` | |
| `docs/contributing/specs/driver.md:33-37` | a driven session in an opted-in repository is routed by the plugin hook with no launcher; `relay.sh session --driver-state` stays for static lanes | | |

## Decision candidates

None open. Every choice was put to the owner and settled; "ratified" marks a choice the owner
ruled on, "adopted" a recommendation taken as written.

| # | Choice | Ruling | Status | Settled outcome |
|---|---|---|---|---|
| 1 | Where the opt-in lives | R-757 | ratified | `relay: slack` in the committed `.claude/workflow.md`. Refused: a dedicated `.claude/craft-relay.json`; that file plus a machine-side list of accepted repositories. |
| 2 | How a lane is registered | R-758 | ratified | One control socket accepting `register` only; supersedes R-748's "fixed at start" for registered lanes. Refused: add-only `SIGHUP` reload of a directory the hook writes; the daemon watching that directory. |
| 3 | Fate of `relay.sh session` and the plugin hook | R-759 | ratified | `hooks/hooks.json` declares an `AskUserQuestion` hook that routes only an opted-in background session; `relay.sh session` unchanged; the plugin hook steps aside when `RELAY_SOCKET` is set; supersedes R-744. Refused: the launcher thinned to variables; the launcher retired. |
| 4 | Mention default and override | R-760 | ratified | `<!here>` on each question by default; `"mention":"answerers"` in the relay home config mentions the allow-list. Refused: the allow-list by default; `<!here>` on the thread opener then members on each question; questions outside the thread. Known limit § 9. |
| 5 | May the manifest name a channel | R-761 | ratified | No: the channel is named after the repository; the relay home config maps a project to another. Refused: an optional channel name in the manifest. |
| 6 | What "background session" means | R-762 | adopted | `CLAUDE_JOB_DIR` set, a nested `claude -p` included. Refused: also require the job dir name to open the session id; require `CLAUDE_CODE_SESSION_ATTENDED=0`. |
| 7 | Registered lane lifetime | R-763 | adopted | Cap 64; past it the least recently registered idle lane is evicted; refused when every lane is busy. Refused: cap 64 with every later registration refused until a restart. |
| 8 | Two repositories with one directory name | R-764 | adopted | One shared channel, separate lanes and threads. Refused: a channel name ending in part of the repository key; the second repository refused. |
| 9 | Opt-in revision | R-765 | adopted | The main checkout's `HEAD`, found through the git common dir. Refused: the session checkout's `HEAD`; the session's working-tree file. |
| 10 | Parser and import boundary | R-766 | adopted | Relay modules import only each other and `node:`; the plugin hook gets `parseManifestContent` from a composition root outside `engine/src/relay`. Refused: a relay module importing the engine's parser; a second hand-written frontmatter parser in the relay. |

Details this revision settles inside those rulings, with no new choice:

- Composition root `engine/src/ask-hook-main.js` + `engine/bin/ask-hook.js`, outside the
  boundary test's reach by location and name (R-766, § 7).
- One `relay` verdict in `engine/src/relay-opt-in.js`, called by the lint and the root (D-11,
  § 2).
- Silence for no `relay` key; one stderr line for a refused value, an unparseable manifest or a
  missing parser (D-1, D-16, § 2).
- `GIT_*` stripped and `safe.bareRepository=explicit` on every hook git call (D-2, § 2, P13,
  P14).
- `MAX_MANIFEST_BYTES = 65536` (D-5, § 2, P20).

## Test strategy

No token, no network, no Claude session. Canned adapter, fake Slack on 127.0.0.1, a stub
`claude`, throwaway relay homes from `mkdtempSync('/tmp/r-')` (socket path bound), git repos
built in `mkdtemp` dirs with `GIT_CONFIG_GLOBAL=/dev/null` and signing off. Given/When/Then
titles, AAA, `sut`. Every verdict has an in-process test on its pure or `*-main.js` module,
since bin tests run in a child process Stryker does not see.

| Suite | Cases |
|---|---|
| `engine/test/relay-opt-in.test.js` (new) | `relayProblem`: `slack` → null; each row of § 2's table → its exact message; `relayOptInOf`: `null`, a string, a list, a mapping without `relay` → `{optedIn:false}`; an inherited `relay` (prototype) → `{optedIn:false}`; property lens: for any value other than the string `slack`, `relayProblem` is non-null, and `relayOptInOf({relay:v})` is opted in iff `relayProblem(v)` is null |
| `engine/test/manifest.test.js` | `relay: slack` lints clean; `relay` other string, `null`, list, mapping each give the `relayProblem` message; no `unknown top-level key: relay` |
| `test/manifest-lint.test.js` | the three new fixtures through the bin: exit 0, then two refusals with their messages |
| `engine/test/pipeline-resolve-main.test.js` | one case: the same pipeline resolved with and without `relay: slack` in the manifest gives the same output |
| `engine/test/ask-hook-main.test.js` (new) | interactive payload (`CLAUDE_JOB_DIR` unset), launcher payload (`RELAY_SOCKET` set), no repo, no manifest blob → `loadParser` called 0 times; `loadParser` rejecting with `ERR_MODULE_NOT_FOUND` → stdout empty, stderr exactly `relay-hook: manifest parser unavailable (ERR_MODULE_NOT_FOUND); falling back to the session prompt`; real parser on a `YAMLException` blob → `manifest unparseable: <first line>`, no blob text in stderr; fence-less prose blob → silent; static-import lens: the specifiers of `ask-hook-main.js` read with the boundary test's extractor hold `frontmatter.js` only in a dynamic `import()` |
| `engine/test/ask-hook.bin.test.js` (new) | the bin with a non-ask payload exits 0, stdout empty; an opted-in `mkdtemp` repo with a canned daemon → `updatedInput.answers` |
| `engine/test/relay/home.test.js` (new) | `relayHomeOf` cases moved from session-main; `REGISTERED_LANE` accepts `p_` + 16 hex only |
| `engine/test/relay/project.test.js` (new) | slug table of § 3; slug output always matches `CHANNEL_NAME` (property lens over random strings: either empty or matching); `projectOf` for `/x/tsgit/.git`, `/x/tsgit.git`; `repoKeyOf` 16 hex, distinct for two paths |
| `engine/test/relay/discover.test.js` (new) | with a stub `run`: `gitEnvOf` drops every `GIT_*` name and keeps the rest; `rev-parse` argv carries `-c safe.bareRepository=explicit`; `rev-parse` exit 128 → silent; `--is-inside-git-dir` `true` → silent; `manifestEntryOf` over each row of § 2's lookup table (`missing`, blob ≤ cap, blob over cap, tree, garbage line); blob read `ENOBUFS` → `over 65536 bytes`; `readOptIn` stub `{optedIn:false}` → silent, `{problem}` → reason; locate prints a run → task = run id; locate empty → `job-<owner>`; locate exit 2 → reason; owner invalid → reason. Integration on real `mkdtemp` repos (P7, P13, P14 replayed): a worktree with a differing working-tree file reads the main `HEAD` blob; an inherited `GIT_DIR` and `GIT_OBJECT_DIRECTORY` pointing at another repository change nothing; a committed bare-layout dir as `CLAUDE_PROJECT_DIR` → silent; a bare clone's worktree resolves |
| `engine/test/relay/lanes.test.js` | `laneIdOf` deterministic, `p_` + 16 hex, changes with each field; `registerProblem` refusal table; registry: idempotent register; cap refuses when all busy; eviction picks the oldest idle; a busy lane (open ask) and a lane with a connection are never evicted; static lanes neither count nor evict |
| `engine/test/relay/hook-main.test.js` | `runPluginHook` rows 1–11 of § 7, each asserting stdout empty and the exact stderr (or none); `RELAY_SOCKET` set → `connect` and `run` called 0 times (§ 6 proof); `CLAUDE_JOB_DIR` unset → 0 `run` calls; register reply lane `../x` or `p_ZZ` → refused before connect; register deadline with a socket that never replies; full path register → ask → `updatedInput.answers`; `runHook` (launcher) existing cases untouched |
| `engine/test/relay/import-boundary.test.js` | unchanged; still green with `ask-hook-main.js` and `ask-hook.js` outside its reach |
| `engine/test/relay/daemon-main.test.js` | control socket: each register refusal; `ask` on the control socket refused; `register` on a lane socket refused (`only ask is accepted`); over-4-KiB first line; `socketPathProblem` registered worst case at 104 and 105 bytes; start with no lanes file |
| `engine/test/relay/relay.test.js` | `isIdle` true with no entry, false while an ask is open, true after settle |
| `engine/test/relay/relay-daemon.bin.test.js` | daemon with no `lanes` file and canned: register then ask → answer; an open ask on lane A survives registering lane B and the eviction of idle lane C (cap lowered via an injected constant in-process; bin case at default only checks survival) |
| `engine/test/relay/relay-sh.test.js` | `start` with no `lanes` → started, `_register.sock` present (replaces the "no lane table" refusal case at line 190); `start` with `lanes` still waits for every static socket; `session` unchanged |
| `engine/test/relay/adapters/slack-wire.test.js` | mention block and text prefix: `<!here>` with no `mention` key and with `here`, member ids with `answerers`; one mention for a three-question ask; root, settled render and notices hold no `<@U`/`<!here>` except `answered by <@author>`; property lens: for random question, label, project and task text, no output string outside the relay-built mention holds `<@`, `<!` or `<#` |
| `engine/test/relay/adapters/slack.test.js` | settle on a lane absent from the start map uses `postRef.title`; `forget` then post opens a new root; `start` asserts static lanes only |
| `engine/test/relay/config.test.js` | allow-list with a non-member-id entry refused; `mention` `here`, `answerers` accepted, other value refused, absent → `here` |
| `engine/test/relay/session-main.test.js` | import moved; behaviour cases untouched |
| `test/hooks.test.js:754` | inverted: exactly one `PreToolUse` binding matches `AskUserQuestion`, its command is the quoted plugin-root `engine/bin/ask-hook.js` path, `timeout` 86400; the file is executable |

Live proof after merge (self-hosting boundary: worktree edits do not reach the running plugin
or daemon), by the owner: one background session in a throwaway repository whose
`.claude/workflow.md` holds `relay: slack`, craft enabled. It records U1, U2, U6 (what
`<!here>` in a thread reply notifies, then what `answerers` notifies) and the notification
preview.

## Out of scope

| Item | Why |
|---|---|
| A workspace id per project, several workspaces, one token per workspace | brief |
| Slack ids or a channel name in any committed file | R-761, D-18 |
| A machine-side list of accepted repositories | refused by R-757 |
| Permission requests through the relay | R-745 |
| Zulip or another adapter | R-746 |
| Restart after reboot, the hook starting the daemon | R-747 |
| A spend cap for relayed sessions | brief |
| A journal so threads survive a restart | the relay keeps no record (existing limit) |
| Isolation between sessions of one OS user | not achievable by the relay; stated in § 5 |
| Linking control of bare URLs in the fallback `text` (`parse=none`) | unchanged behaviour, existing limit row |
| Working around `<!here>` not notifying in threads | R-760 refused the alternatives; `answerers` is the switch |
