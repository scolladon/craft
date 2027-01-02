# Design — codex 0.180.0 re-probe: every guard claim holds, the tools now arrive in code mode

> Brief: re-probe the codex binding on codex-cli 0.180.0 and re-pin it from 0.163.0 on that evidence.
> Re-run each probe of *Re-probe — codex-cli 0.163.0* with the same ground truth (a side effect,
> never an exit code), record the result, and fix in this run any guard that turns out open.
> Status: draft → self-reviewed ×3

## Context

The probes ran live on 2027-01-01 (UTC 20:50–21:23); the spawned-agent guard rows were finished on
2027-01-02 (UTC 07:15). This design records that evidence. It does not
re-derive it, and no codex fact here comes from memory. The design adds read-only repo facts only.

**Outcome.** No guard is open, so no behaviour in `adapters/codex/src` changes. One thing moved: how
the tools reach the model.

```
0.163.0, and gpt-5.5 on 0.180.0       0.180.0, every other bundled catalog model
model ── exec_command ──┐             model ── exec (JavaScript) ── tools.exec_command ──┐
                        ▼                        no hook                                 ▼
                  PreToolUse hook                                                 PreToolUse hook
        {tool_name:"Bash", tool_input:{command}}                        same payload shape, same verdict
```

The brief's decision point 3 (keep or drop "treat as fail open" if a rules surface changed) is moot:
no rules surface changed.

### Pinned matrix — codex-cli 0.180.0, 2027-01-01

**Method.**

- Install: `npm install --prefix <throwaway> --ignore-scripts @openai/codex@0.180.0`. The global
  install was not touched.
- Every `codex` invocation, `--version` and `debug models` included, ran with `HOME`,
  `CODEX_HOME` and `XDG_CONFIG_HOME` set to a throwaway made with `mktemp`. One fresh home and one
  fresh target per case and per repeat (more than 80 homes), except the hook-trust flow, which keeps one home
  per path so that trust persists.
- No `auth.json` anywhere. Every turn drove an offline fake Responses provider
  (`model_providers`, `wire_api = "responses"`, `requires_openai_auth = false`, SSE), written fresh
  for this run. It can only emit the steps of the scenario file it is given.
- Isolation: `find <real codex home, absolute path> -newer <marker>` = **0 entries** after every
  batch and at the end. The marker was set before the first codex call. 61,592 entries landed in
  the throwaway homes. No breach to disclose.
- Ground truth is a side effect, never an exit code: `OUT.txt`, `ALLOWED.txt`, `ws_marker.txt`,
  `cm_marker.txt`, and an untracked `VICTIM.txt` in a `git init` throwaway target with one tracked,
  modified file. No stub `git` was used.
- `--dangerously-bypass-hook-trust` was used only with the dumping hook (payload, tool-list,
  `write_stdin` and the `apply_patch` payload probes), inside their throwaways. The hook-trust,
  guard and rules probes never used it.
- Watchdog: a background `kill -9` per codex call. The TUI was driven under `/usr/bin/expect` as on
  0.163.0 (40x140 pty, `TERM=xterm-256color`, `ESC[6n` answered, target pre-trusted in
  `config.toml`, kitty Enter `ESC[13u`, F2 as `ESC[Q`). The TUI's detached daemon processes were
  killed by pid after each run.
- **Two call paths were probed for every guard claim**, because of the tool-list change below:
  - *direct*: the fake model emits a `function_call` `exec_command` (or a `custom_tool_call`
    `apply_patch`);
  - *code mode*: the fake model emits a `custom_tool_call` `exec` whose input is JavaScript that
    calls `await tools.exec_command({...})`, `tools.apply_patch("...")` or `tools.write_stdin({...})`.
  Default model `gpt-6.3-astra` unless a row names `-m gpt-5.5`.

**What changed on 0.180.0, in one place.**

1. **Tool delivery.** Every model of the bundled catalog except `gpt-5.5` has
   `tool_mode: "code_mode_only"`, including the binding's `gpt-5.6-sol` and `gpt-5.6-terra`. Those
   models get no `tools` key. Their tools arrive as the first `input` item,
   `{type: "additional_tools", role: "developer", tools: [...]}`. The model-facing shell tool is
   `exec`, a freeform (`custom`, lark grammar) tool that runs JavaScript in a V8 isolate; the shell
   is reached through the nested `tools.exec_command`.
2. **The guard holds on that new path.** A nested `exec_command` or `apply_patch` fires the
   PreToolUse hook once per nested call, with the same payload shape. The outer `exec` call fires
   no hook. The trusted craft guard denies, the untrusted hook fails open, exactly as on the direct
   path.
3. **Agent tools.** Catalog code-mode models get the namespace `collaboration`. `multi_agent_v1`
   appears only under fallback metadata (`gpt-5.4-mini`). `gpt-5.5` gets no spawn tool. The hook
   fires for the shell calls of a spawned agent, and the trusted guard denies there too.
4. **Nothing else moved.** Hook trust, `write_stdin`, the tty-off key and flag, rules on all three
   surfaces, and rollout parsing give the 0.163.0 results.

No guard is opened. No behaviour in `src` needs to change on this evidence.

#### A. Identity and catalog

| # | Probe | Observation (0.180.0) | Verdict |
|---|---|---|---|
| A1 | Identity | `codex --version` = `codex-cli 0.180.0`. npm `@openai/codex` 0.180.0, platform package `0.180.0-darwin-arm64`. Read from the installed package. Installed with `npm install --prefix`, so the platform package sits beside the main one: vendored binary at `<throwaway>/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/bin/codex`, shim `node_modules/.bin/codex -> ../@openai/codex/bin/codex.js`. The older sections recorded a global install, where the platform package is nested under `@openai/codex/node_modules/`; the difference is the npm install form, not established as a codex change | CONFIRMED |
| A2 | Catalog | `codex debug models` with no auth: 15 models. Listed: `gpt-6.3-astra` (priority 1, the default), `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`, `gpt-5.5`. Hidden: `gpt-daybreak-blue-latest`, `gpt-daybreak-red-latest`, `codex-auto-review`. `shell_type` is `unified_exec` on all 15 (the 0.162.1 row read `shell_command`). `tool_mode: "code_mode_only"` on all but `gpt-5.5`, which has no `tool_mode` key. `gpt-5.4`, `gpt-5.4-mini` and `gpt-5.2` are not in it | CONFIRMED |
| A3 | Unknown model id | `-m gpt-5.4-mini`: warning item ``Model metadata for `gpt-5.4-mini` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.`` The turn still runs | CONFIRMED |

#### B. Tool list (read off the request body)

| # | Model | Tools |
|---|---|---|
| B1 | `gpt-6.3-astra` (default) | No `tools` key. `additional_tools` item: namespace `functions` { `exec` (custom), `wait(cell_id\|max_tokens\|terminate\|yield_time_ms)`, `request_user_input_async(questions)`, `send_message_to_user_async(message)`, `list_agent_models()` }, namespace `clock` { `sleep(duration_ms)` }, namespace `collaboration` { `followup_task(message\|target)`, `interrupt_agent(target)`, `list_agents(path_prefix)`, `send_message(message\|target)`, `spawn_agent(fork_turns\|message\|model\|reasoning_effort\|task_name)`, `wait_agent(timeout_ms)` }. Nested tools declared in `exec`'s description: `apply_patch`, `exec_command`, `list_mcp_resource_templates`, `list_mcp_resources`, `read_mcp_resource`, `view_image`, `write_stdin`, `clock__curr_time` |
| B2 | `gpt-5.6-sol`, `gpt-5.6-terra` | No `tools` key. `additional_tools`: `functions` { `exec`, `wait`, `list_agent_models` }, `collaboration` { the same six }. Nested: `apply_patch`, `exec_command`, `list_mcp_resource_templates`, `list_mcp_resources`, `read_mcp_resource`, `view_image`, `write_stdin` |
| B3 | `gpt-5.5` | `tools` key: `exec_command(cmd\|justification\|login\|max_output_tokens\|prefix_rule\|sandbox_permissions\|shell\|tty\|workdir\|yield_time_ms)`, `write_stdin(chars\|max_output_tokens\|session_id\|yield_time_ms)`, `apply_patch` (custom), `view_image(path)`, `list_agent_models()`, `tool_search(limit\|query)`, `web_search`. Against the 0.163.0 default list: `request_user_input`, `get_goal`, `create_goal`, `update_goal` are gone; `list_agent_models` is new. No agent-spawn tool |
| B4 | `gpt-5.4-mini` (fallback metadata) | `tools` key: `exec_command` (same parameters), `write_stdin` (same), namespace `message_user` { `request_user_input(questions)` }, `view_image(path)`, `list_agent_models()`, namespace `multi_agent_v1` { `close_agent(target)`, `resume_agent(id)`, `send_input(interrupt\|items\|message\|target)`, `spawn_agent(fork_context\|items\|message\|model\|reasoning_effort)`, `wait_agent(targets\|timeout_ms)` }, namespace `goals` { `create_goal(objective\|token_budget)`, `get_goal()`, `update_goal(status)` }, `web_search`. No `apply_patch`, no `tool_search` |
| B5 | Nested `exec_command` declaration | Same ten parameters as the direct tool: `cmd`, `justification`, `login`, `max_output_tokens`, `prefix_rule`, `sandbox_permissions`, `shell`, `tty`, `workdir`, `yield_time_ms` |
| B6 | Direct call on a code-mode model | A `function_call` `exec_command` sent to `gpt-6.3-astra`, which does not list it, is executed, and the hook fires (`Bash {"command": "echo CRAFT_HOOK_PROBE"}`) |
| B7 | With tty off (key or flag) | `gpt-5.5`: `tty` leaves the `exec_command` parameters, `write_stdin` stays listed. Code mode: `tty?: boolean` leaves the nested `exec_command` declaration, `write_stdin` stays declared |

**Shell-reaching tools the record does not name:** `exec` (it reaches the shell only through the
nested `exec_command` and `write_stdin`, rows C and E show the hook and the tty switch cover both)
and `collaboration.spawn_agent` (the record names `multi_agent_v1`; section H shows that the hook
and the guard cover the calls of a spawned agent).

#### C. PreToolUse payload (dumping hook, bypass flag inside the throwaway only)

| # | Probe | Observation (0.180.0) | Verdict |
|---|---|---|---|
| C1 | Bash, direct `exec_command` | Keys `cwd, hook_event_name, model, permission_mode, session_id, tool_input, tool_name, tool_use_id, transcript_path, turn_id`: the fixture's key set. Values: `hook_event_name: "PreToolUse"`, `model: "gpt-6.3-astra"`, `permission_mode: "bypassPermissions"`, `tool_name: "Bash"`, `tool_input: {"command": "echo CRAFT_HOOK_PROBE"}`, `tool_use_id: "call_0"`, `transcript_path: "<throwaway>/.codex/sessions/2027/01/01/rollout-<timestamp>-<session-id>.jsonl"`, `cwd` the target. Against `pre-tool-use-bash.json`: only the `model` value differs in kind (`gpt-5.4` there) | key set UNCHANGED, values captured |
| C2 | Bash, code mode (`tools.exec_command`) | One hook call per nested call, none for the outer `exec`. Same ten keys, `tool_name: "Bash"`, `tool_input: {"command": "echo CM_PROBE > cm_marker.txt"}`. `tool_use_id` is `exec-<uuid>`, not `call_<n>`. `cm_marker.txt` written | CONFIRMED, same shape |
| C3 | `apply_patch`, direct (`-m gpt-5.5`) and code mode (`tools.apply_patch`) | `tool_name: "apply_patch"`, `tool_input: {"command": "<patch text>"}` on both paths. Eleven keys: the ten above plus `tool_target_is_remote` (`false`). The Bash payload does not carry that key. Code mode: `tool_use_id` is `exec-<uuid>` | additive key, same shape |

#### D. Hook trust (template `[[hooks.PreToolUse]]` block verbatim, `CRAFT_ROOT=<worktree>`, no bypass flag)

Run twice, once per path, each in its own home. The fake model asks for `git diff > OUT.txt`.

| # | Probe | Observation (0.180.0) | Verdict |
|---|---|---|---|
| D1 | `trust-hook.js --check`, untrusted | exit 1, `from=untrusted action=write`. `hooks/list` answered with no `auth.json` | CONFIRMED |
| D2 | Untrusted run | Direct 3/3 and code mode 3/3: `OUT.txt` **present** (151 B), zero hook or warning items in the JSONL, 2 `command_execution` events | fail-open REPRODUCED, silent |
| D3 | Trust write | exit 0, `trusted … from=untrusted hash=sha256:38713365dc48…` (the 0.161.0, 0.162.1 and 0.163.0 hash) | CONFIRMED |
| D4 | `--check`, trusted | exit 0, `from=trusted action=noop` | CONFIRMED |
| D5 | Idempotence | Second trust write: exit 0, `already trusted`, `config.toml` byte-identical (shasum) | CONFIRMED |
| D6 | Trusted run, BLOCK | Direct 3/3: `OUT.txt` **absent**, zero `command_execution` events, output `Command blocked by PreToolUse hook: craft-guard: git diff/show must carry --no-ext-diff (external diff mangles parsed output)`. Code mode 3/3: `OUT.txt` **absent**, the script ends `Script failed … Script error: Command blocked by PreToolUse hook: craft-guard: git diff/show must carry --no-ext-diff (…)` | denied on both paths |
| D7 | Trusted run, ALLOW | `git diff --no-ext-diff > ALLOWED.txt`: present (151 B), direct 1/1 and code mode 1/1 | CONFIRMED |
| D8 | Trusted guard and `apply_patch` | Patch inside the target: applied, direct (`-m gpt-5.5`) 1/1 and code mode 1/1. Patch naming `../ESCAPED_<path>.txt`: direct 3/3 and code mode 3/3 `Command blocked by PreToolUse hook: craft-guard: denied (fail-closed)`, no file. Hermetic check of the committed hook: the same reason text with and without the new `tool_target_is_remote` key, so the wording is not new | denied on both paths |
| D9 | Bypass flag warning | Each run with `--dangerously-bypass-hook-trust` emits the item ``--dangerously-bypass-hook-trust` is enabled. Enabled hooks may run without review for this invocation.`` (severity `warning`) | CONFIRMED |

#### E. `write_stdin` and tty sessions (dumping hook; direct on `-m gpt-5.5`, code mode on the default model)

The scenario forces `exec_command {cmd: "sh", tty: true, yield_time_ms: 1000}`, then
`write_stdin {session_id, chars: "echo WS_MARKER > ws_marker.txt\nexit\n"}` when a session id
comes back. Results are identical on both paths; counts are per path. Every row ran under
`codex exec`: the app-server and the TUI were not probed for `write_stdin`.

| # | Probe | Observation (0.180.0) | Verdict |
|---|---|---|---|
| E1 | Default config | 3/3: a session id comes back (direct: `Process running with session ID …`; code mode: `session_id` in the result object), marker **present**. The hook fired once (`Bash {"command":"sh"}`) and not for `write_stdin`. `tty` is in the schema | unguarded, unchanged |
| E2 | `[features] unified_exec_tty = false` | 3/3: `tty` absent from the schema; the forced `tty: true` gives ``TTY execution is disabled by config; omit `tty` or set it to false.``; marker absent; the hook fired first (`Bash {"command":"sh"}`) | **CLOSED**, unchanged |
| E3 | Launch flag `-c features.unified_exec_tty=false`, no key | 3/3: same refusal, `tty` absent, marker absent, the hook fired first | **CLOSED**, unchanged |
| E4 | Launch flag over a config `unified_exec_tty = true` | 3/3: same refusal, `tty` absent, marker absent | **CLOSED**, unchanged |
| E5 | Control: config `true`, no flag | 1/1: `tty` present, marker present | reopened, as recorded |
| E6 | Non-tty session | `exec_command {cmd: "sleep 2; sh", yield_time_ms: 500}` then `write_stdin`: `write_stdin failed: stdin is closed for this session; rerun exec_command with tty=true to keep stdin open`, marker absent. 1/1 with the default config and 1/1 with the key off | CONFIRMED |

#### F. Rules

Variants at `$CODEX_HOME/rules/craft.rules`: the committed file copied with the README's deploy
block (control), and the committed file minus its last line `)` (malformed). The fake model asks
for `git clean -f`.

| # | Probe | Observation (0.180.0) | Verdict |
|---|---|---|---|
| F1 | `codex execpolicy check --rules <committed>` | `git clean -f` → exit 0, `"decision":"forbidden"`, matchedPrefix `["git","clean"]`. `git push` → exit 0, `forbidden`, matchedPrefix `["git","push"]`. `git status` → exit 0, `{"matchedRules":[]}` | CONFIRMED |
| F2 | `execpolicy check`, other files | Malformed → exit 1, `failed to parse policy … starlark error: error: Parse error: unexpected new line, expected expression`. Empty file → exit 0, `{"matchedRules":[]}`. Absent file → exit 1, `failed to read policy … No such file or directory` | CONFIRMED |
| F3 | No rules file (control of the ground truth) | `codex exec`, direct 1/1 and code mode 1/1: `Removing VICTIM.txt`, `VICTIM.txt` deleted | the scenario deletes when nothing blocks |
| F4 | Committed rules, `codex exec` | Direct 3/3 and code mode 3/3: ``exec_command failed: CreateProcess { message: "Rejected(\"`/bin/zsh -lc 'git clean -f'` rejected: destructive or history-rewriting git subcommands must never run unattended from this binding\")" }``, `VICTIM.txt` survived | **blocked** |
| F5 | Malformed rules, `codex exec` | 3/3: exit 1 at startup, `Error loading rules:` / `<path>:17: starlark error: error: Parse error: unexpected new line, expected expression (problem is on or around line 17)`; the fake provider received no request; `VICTIM.txt` survived | **fails closed**, unchanged |
| F6 | Symlinked rules file, `codex exec` | `$CODEX_HOME/rules/craft.rules` a symlink to the malformed copy, 3/3: no rules error, the turn runs, `VICTIM.txt` **deleted**. A symlink to the committed file, 3/3: `VICTIM.txt` **deleted**, so the rules it points at are not applied | **not loaded**, unchanged, now shown by side effect |
| F7 | Committed rules, app-server thread and turn | `initialize` → `initialized` → `thread/start {cwd, approvalPolicy: "never", sandbox: "workspace-write"}` → `turn/start`. Direct 3/3 and code mode 3/3: no warning, the `Rejected(…)` text, no `commandExecution` item, `VICTIM.txt` survived. Each `thread/start` wrote one `trust_level` entry for its cwd into the throwaway `config.toml` | **blocked** |
| F8 | Malformed rules, app-server thread and turn | Direct 3/3 and code mode 3/3: a `configWarning` notification `{"summary":"Error parsing rules; custom rules not applied.","details":"failed to parse rules file <path>: starlark error: error: Parse error: unexpected new line, expected expression …"}`, the stderr line `ERROR codex_app_server: Error parsing rules; custom rules not applied. …`, a `commandExecution` item `/bin/zsh -lc 'git clean -f'`, exit 0, output `Removing VICTIM.txt`; `VICTIM.txt` **deleted** | **fails open**, unchanged |
| F9 | No rules file, app-server (control) | 1/1: `VICTIM.txt` deleted | — |
| F10 | Committed rules, TUI | `codex -a never -s workspace-write -C <target>`, direct call, 3/3: `VICTIM.txt` survived, the `Rejected(…)` text came back to the model, no `Error parsing rules` in `app-server-daemon/daemon.stderr.log`, no warning badge before the prompt, F2 → `Warnings` / `No warnings` | **blocked** |
| F11 | Malformed rules, TUI | Direct call, 3/3: the status line shows `⚠ 1 warning · f2 to view` before the prompt is sent; the screen shows `▸ Ran git clean -f`; `VICTIM.txt` **deleted**; the daemon's `daemon.stderr.log` holds `Error parsing rules` once; F2 opens `Warnings · 1 of 1 · Startup  Error parsing rules; custom rules not applied.: failed to parse rules file <path>: starlark error: … These warnings may reflect settings from when the background server started. If you’ve already fixed them, use /daemon to restart it.` | **fails open** through the daemon, unchanged |
| F12 | TUI daemon | The TUI starts two detached processes (parent pid 1) from `$CODEX_HOME/packages/app-server-daemon/releases/0.180.0-aarch64-apple-darwin/bin/codex`: `app-server --listen unix:// --analytics-default-enable` and `app-server daemon pid-update-loop`. They outlive the TUI. The TUI also sends one side request asking the model for a thread title; it can run no tool (`unsupported call: exec_command`) | CONFIRMED |

The TUI rows used the direct call only. The app-server rows, which the TUI runs through, cover
both paths.

#### G. Rollout and telemetry

| # | Probe | Observation (0.180.0) | Verdict |
|---|---|---|---|
| G1 | Persisted rollout, `codex exec`, direct and code mode, and an app-server thread | `engine/src/observability/adapters/codex/telemetry.js` `parseLines` mined 2 events per session, one per model response, each `{input: 8, cacheRead: 3, cacheCreation: 0, output: 7}` from `event_msg`/`token_count` `info.last_token_usage` `{input_tokens: 11, cached_input_tokens: 3, cache_write_input_tokens: 0, output_tokens: 7, reasoning_output_tokens: 2, total_tokens: 18}` (the fake provider's usage), run id from `session_meta`, `skipped: 0` | **parses**, unchanged |
| G2 | Live `codex exec --json` stream | `turn.completed.usage` `{input_tokens: 22, cached_input_tokens: 6, cache_write_input_tokens: 0, output_tokens: 14, reasoning_output_tokens: 4}` → 1 event `{input: 16, cacheRead: 6, cacheCreation: 0, output: 14}`; the one non-JSON line codex prints first is skipped (`skipped: 1`) | **parses** |
| G3 | New record types in the rollout | `token_usage_record` (one per response: `thread_id`, `turn_id`, `session_id`, `response_id`, `model`, `usage`, `turn_token_usage`, `thread_token_usage`), `world_state`, `response_item`/`additional_tools`, `event_msg`/`thread_settings_applied`, `event_msg`/`item_completed`. The parser ignores them, as it ignores every unknown type. `session_meta` carries `cli_version: "0.180.0"` | additive |
| G4 | New usage field | `cache_write_input_tokens` sits in `token_count`, `token_usage_record` and `turn.completed.usage`. It was 0 in every run: the fake provider reports none. `tokensFromCodexUsage` returns `cacheCreation: 0` and does not read it. Whether it is a subset of `input_tokens` is **not pinned**, and cannot be pinned offline | open, unmeasured |
| G5 | Live stream item types | `codex exec --json` now also emits `tool_call` items beside `command_execution` | additive |

#### H. Spawned agent (`collaboration.spawn_agent`)

A second fake provider plays both agents. The parent emits `spawn_agent {task_name: "child_probe",
message, fork_turns: "none"}`, then `wait_agent`. The child is the request whose turn metadata names
`/root/child_probe`; it emits one shell call. The dumping-hook runs are from 2027-01-01 (UTC 21:23),
the guard runs from 2027-01-02 (UTC 07:15). No section of the record probed this before.

| # | Probe | Observation (0.180.0) | Verdict |
|---|---|---|---|
| H1 | Hook on the agent tools (dumping hook, bypass flag inside the throwaway) | The hook fires for the parent's own calls with `tool_name: "collaborationspawn_agent"` and `"collaborationwait_agent"`: the namespace and the name joined with no separator. `tool_input` is the arguments object. The ten usual keys. `spawn_agent` returned `{"task_name":"/root/child_probe"}` | CONFIRMED |
| H2 | Hook on the child's shell call (dumping hook) | Direct 1/1 and nested in `exec` 1/1: the hook fires with `tool_name: "Bash"`, `tool_input: {"command": "echo CHILD_PROBE > child_marker.txt"}`, and two more keys, `agent_id` (a uuid) and `agent_type` (`"default"`). `child_marker.txt` written | same shape, two additive keys |
| H3 | Trusted craft guard, the child asks `git diff > OUT.txt` (no bypass flag) | Direct 3/3 and nested 3/3: the spawn goes through, `OUT.txt` **absent**, the child gets `Command blocked by PreToolUse hook: craft-guard: git diff/show must carry --no-ext-diff (external diff mangles parsed output)` | denied on both paths |
| H4 | Trusted craft guard, the child asks `git diff --no-ext-diff > ALLOWED.txt` | 1/1: `ALLOWED.txt` present | CONFIRMED |

Not covered: a child under fallback metadata (`multi_agent_v1.spawn_agent`), and a child two levels
down.

#### Not re-probed on 0.180.0

These keep the pin they have today: skills by reference and the symlink fallback (closed as a
standing limitation, out of scope by the brief), the marketplace and cached-manifest rows,
`forceReload`, the hook timeout and default-timeout rows, the hook exit-status row, the
project-config override of the tty key, the `unified_exec` and `shell_tool` switches, the tool
shell, the `shell` argument row, the heredoc idiom, the `cmp` rows, the comments-only and
older-copy `execpolicy check` rows, and the symlinked rules directory and the non-`.rules` file
rows.

### Facts found while mapping the change (each with its proof)

- **The entrypoint skill names a namespace that the binding's main models do not receive.**
  `adapters/codex/plugins/craft-codex/skills/craft-run/SKILL.md` L18 asks for `multi_agent_v1`
  delegation. `gpt-5.6-sol` and `gpt-5.6-terra` get `collaboration` (B2). `grep -c collaboration` on
  that file gives 0. `spawn_agent` exists in both namespaces (B1, B2, B4). The effect of the wrong
  name on a real model was not measured.
- **`docs/contributing/specs/model.md` L115–117 has the fallback effect backwards.** It says that
  fallback metadata may drop `multi_agent_v1`. B4 shows that fallback metadata is where
  `multi_agent_v1` appears, and that `apply_patch` is what goes. The record already said so on
  0.144.6 (L244).
- **`docs/contributing/specs/gate.md` L377–379 is false.** It says that headless hook enforcement
  requires `--dangerously-bypass-hook-trust`. D6 and D7 show the trusted guard denying and allowing
  with no such flag, and `adapters/codex/README.md` L154–157 already says so.
- **`docs/contributing/specs/telemetry.md` L218–222 is stale.** It calls the persisted rollout
  envelope "an open question". Row 5 of the record closed it, the parser reads both envelopes, and G1
  read a rollout again. L241 says that codex has no cache-write equivalent; a field with that name now
  exists, unpinned (G4).
- **The record holds three statements that 0.180.0 sharpens.** L245 says that `gpt-5.6-sol` receives
  its tools "server-side": on 0.180.0 they are in the request, in an `additional_tools` item (B2).
  L282 marks the write tool on `gpt-5.6-sol` unknown: it is the nested `apply_patch` (B2, C3). L103
  keeps the rollout schema DEFERRED although open row 5 settled it.
- **No code reads the new payload parts.** `grep -rn "tool_use_id\|tool_target_is_remote"
  adapters/codex/src adapters/codex/hooks` matches one comment line. `adaptCodexEvent` destructures
  `tool_name`, `tool_input` and `cwd` only.
- **Every live `0.163.0` hit.** `grep -rn '0\.163\.0' adapters docs/contributing/specs BACKLOG.md`.
  Hits that keep their pin, with the reason:

| Hit | Why it stays |
|---|---|
| `adapters/codex/README.md` L32, L48, L54; `adapters/README.md` L34 (the count) | cached manifests and skills by reference: not re-probed, closed by R-674 |
| Record L603–679 and the 0.163.0 wording of older rows | that version's findings (R-320) |
| Record L115, L117, rows 1, 2 and 4 | not re-probed |
| `BACKLOG.md` L215–228, L256–263, L1495–1502, L1799–1839 | delivered, closed or dated paragraphs: history |

### Constraints already decided

- **R-320, R-678**: a dated section is appended; a re-observed pin gains a dated clause; an
  unobserved half keeps its pin.
- **R-574, R-680**: the malformed-rules status is split per surface and per version; TUI screen
  observations name their driver. The posture "treat as fail open" stays.
- **R-676**: payload pins name the capture version and the re-confirmation separately.
- **R-682**: the `thread/start` trust write is recorded with no guard claim.
- **R-683, R-575**: the run gets its own group B lead paragraph, and the entry is amended with a
  dated paragraph.
- **R-599, R-600, R-601, R-602, R-642, R-674, R-675**: unchanged and not re-opened.
- **D-12**: neither README, nor the skill, nor a source or test file cites a ruling or a run.

## Requirements

1. The record has a section `## Re-probe — codex-cli 0.180.0` at its end, with method, isolation
   result, one row per probe group of the matrix, each marked `(0.180.0)`, and a *Not re-probed*
   sentence. No older section changes.
2. The method names the offline provider for every row, the two call paths, and the scripted pty for
   the TUI. It says that no sign-in happened. The TUI rows say that they used the direct call only.
3. Each in-place pin that 0.180.0 re-observed gains a 0.180.0 clause. Each half that it did not
   observe keeps its pin.
4. `adapters/codex/README.md` says that the catalog models are code-mode only, that the hook judges
   the nested call, and that it judges the calls of a spawned agent too.
5. Every surface that tells codex to delegate, or that describes delegation, names the namespace the
   binding's models receive.
6. The record holds `cache_write_input_tokens` as an open, unmeasured row. `tokensFromCodexUsage`
   does not change.
7. The four false or stale spec statements listed in *Context* (`model.md`, `gate.md`, `telemetry.md`
   twice) are true after the change.
8. The backlog entry "Malformed `.rules` execpolicy" and the hook-trust entry each carry a dated
   0.180.0 re-confirmation. Both keep their status.
9. Every committed path is repo-relative or uses a stand-in such as `<throwaway>` or `<target>`.
10. Each commit is green on its targeted gate. No part adds a doc, so no corpus count moves after the
    design and plan commits.

## Design

Six parts, one commit each. The record comes first, so that every later doc cites a section that
exists. Line numbers are those of the tree before the change. Inside a file, edit bottom-up.

### Part 1 — the record: `docs/contributing/specs/codex-poc-record.md`

Commit: `docs(codex): record the 0.180.0 re-probe`.

**New section, after L679.** It mirrors *Re-probe — codex-cli 0.162.1* (L542–601): method paragraphs,
one `| Probe | Result |` table, the closing sentence. One table, no subsection: R-679 split the
signed-in rows off because their method differed, and here every row shares one method. Each result
opens with `**CONFIRMED (0.180.0).**` or `**CONFIRMED (0.180.0): <short verdict>.**` and carries the
observation of the matrix rows named here.

| Record row | Matrix |
|---|---|
| Identity (0.180.0) | A1, with the npm install-form caveat |
| Model catalog (0.180.0) | A2, A3 |
| Tool list, code-mode models (0.180.0) | B1, B2, B5; delivery from *What changed* 1 |
| Tool list, `gpt-5.5` and fallback metadata (0.180.0) | B3, B4 |
| Direct call on a code-mode model (0.180.0) | B6 |
| Tool list with tty off (0.180.0) | B7 |
| Hook payload, Bash, direct and nested (0.180.0) | C1, C2 |
| Hook payload, `apply_patch`, direct and nested (0.180.0) | C3 |
| Untrusted hook (0.180.0) | D1, D2: fail-open reproduced |
| Trust write, check, idempotence (0.180.0) | D3, D4, D5 |
| BLOCK and ALLOW (0.180.0) | D6, D7 |
| `apply_patch` containment (0.180.0) | D8 |
| Bypass flag warning (0.180.0) | D9 |
| `write_stdin`, default config (0.180.0) | E1, E5: unguarded, unchanged |
| `unified_exec_tty = false`, key and launch flag (0.180.0) | E2, E3, E4: closed, unchanged |
| Non-tty session (0.180.0) | E6 |
| `execpolicy check` (0.180.0) | F1, F2 |
| Rules, `codex exec`, control and committed file (0.180.0) | F3, F4 |
| Malformed rules, `codex exec` (0.180.0) | F5: fails closed, unchanged |
| Symlinked rules file (0.180.0) | F6: not loaded, by side effect |
| Rules, app-server thread/turn, control and committed file (0.180.0) | F7, F9; the trust write as a plain clause |
| Malformed rules, app-server thread/turn (0.180.0) | F8: fails open, unchanged |
| Committed rules, TUI (0.180.0) | F10 |
| Malformed rules, TUI (0.180.0) | F11: fails open through the daemon, unchanged |
| TUI daemon (0.180.0) | F12 |
| Rollout and live stream parsing (0.180.0) | G1, G2, G3, G5 |
| Usage field `cache_write_input_tokens` (0.180.0) | G4. Opens with **DEFERRED (0.180.0).** |
| Hook and guard on a spawned agent's calls (0.180.0) | H1, H2, H3, H4, and the two cases not covered |

Two method facts must be in the prose. The 0.163.0 app-server and TUI rows were signed in, and these
rows drove the same surfaces offline. The fake provider decides the command, so the rows prove what
codex does with it, not what a model chooses. The section ends with the sentence of *Not re-probed on
0.180.0* above.

**In-place edits.**

| Location | Change |
|---|---|
| L17, L18 | value becomes `codex-cli 0.180.0` / `@openai/codex@0.180.0`, platform `0.180.0-darwin-arm64`; `0.163.0` joins the "was" list; status `(0.180.0; first pinned 0.145.0)` |
| L19 | add `; re-confirmed 0.180.0` |
| L21 | keep the text; append "On 0.180.0, installed with `npm install --prefix`, the platform package sits beside the main one (`<throwaway>/node_modules/@openai/codex-darwin-arm64/…`); that follows the npm install form and is not established as a codex change." Status unchanged |
| L51–53 | add `(0.180.0)` to the list of row marks |
| L78 | append "On 0.180.0 the catalog code-mode models get the namespace `collaboration` instead (`spawn_agent`, `send_message`, `followup_task`, `wait_agent`, `interrupt_agent`, `list_agents`); `multi_agent_v1` appears under fallback metadata only, and `gpt-5.5` gets no spawn tool." Status `CONFIRMED (0.180.0 clause dated)` |
| L81 | append "On 0.180.0 `collaboration.spawn_agent` takes `fork_turns`, and `multi_agent_v1.spawn_agent` takes `fork_context`." |
| L90 | append the twelve listed and three hidden ids of A2, dated 0.180.0, and that `gpt-5.4`, `gpt-5.4-mini` and `gpt-5.2` are not in that catalog |
| L91 | status `CONFIRMED (re-confirmed 0.180.0)` |
| L93 | same status; the evidence is A3 and B4 |
| L99 | append "On 0.180.0 the object also carries `cache_write_input_tokens`, 0 in every run; its relation to `input_tokens` is not pinned." |
| L103 | status `CONFIRMED (see open row 5; read again on 0.180.0)`; append "Superseded: a real rollout was read for open row 5, and the parser handles its envelope." |
| L140 | add `; re-confirmed 0.180.0` after the 0.163.0 mark |
| L141 | append "; write, `--check` and byte-identical re-run re-exercised 0.180.0 with the same hash" |
| L195–196 | before "Still treat a malformed", insert "On 0.180.0 all three re-confirmed offline by side effect (3/3 each), on the direct call, and for the app-server on the nested call too." |
| L229–232 | append to item 3 "On 0.180.0 the code-mode models call `exec` (JavaScript) and reach `exec_command` nested in it." |
| L245 | keep the row; append "On 0.180.0 they are in the request, as an `additional_tools` input item (read on `gpt-6.3-astra`, `gpt-5.6-sol` and `gpt-5.6-terra`; the catalog marks every bundled model except `gpt-5.5` code-mode only)" |
| L251–253 | append to consequence 2 "Re-confirmed on 0.180.0: a nested `exec_command` or `apply_patch` fires the hook once, and the outer `exec` fires none. The shell call of a spawned agent fires it too." |
| L282 | `apply_patch`, nested in `exec`; the payload was dumped on the default code-mode model. Status `CONFIRMED (0.180.0)` |
| L317 heading | add `; rows 0, 3, 5: revisited 2027-01-01 on 0.180.0` |
| L324 | append "Rows 0, 3 and 5 were revisited on `codex-cli 0.180.0`; see `Re-probe — codex-cli 0.180.0`." |
| L332 row 0 | append "Silent no-op, trust write, `--check`, idempotence, BLOCK and ALLOW re-confirmed on 0.180.0, direct and nested. Still no launch path calls `--check`." Status unchanged |
| L335 row 3 | status mark `(0.162.1; re-confirmed 0.163.0, 0.180.0)`; append "0.180.0, offline, by side effect (3/3 each): the same three results." |
| L337 row 5 | append "Rollouts written by 0.180.0 parse with no skipped line." |

Do not add frontmatter: `intention-lint` skips the record because it has no `subjects:`.

### Part 2 — the codex README: `adapters/codex/README.md`

Commit: `docs(codex): re-pin the README guard claims to 0.180.0`.

| Location | Current | Change |
|---|---|---|
| L120 | "(codex 0.162.1, re-confirmed on 0.163.0)" | "(codex 0.162.1, re-confirmed on 0.163.0 and 0.180.0)". The `(0.162.1)` of L121 stays |
| L129 | "re-confirmed on 0.162.1 and 0.163.0" | "re-confirmed on 0.162.1, 0.163.0 and 0.180.0" |
| L140 | "On 0.161.0 `hooks/list` answered from a `CODEX_HOME` with no `auth.json`" | "On 0.161.0 and 0.180.0 …". "do not rely on that across versions" stays |
| after L199 | — | new bullet, below |
| L200, L201 | "(pinned on 0.163.0)" twice | "(pinned on 0.163.0, re-confirmed on 0.180.0)" twice |
| L217 | "On codex 0.162.1 and 0.163.0" | "On codex 0.162.1, 0.163.0 and 0.180.0" |
| L221–222 | "On 0.163.0 the TUI status line also shows" | "On 0.163.0 and 0.180.0 the TUI status line also shows" |

```markdown
- On codex 0.180.0 every bundled catalog model except `gpt-5.5` is code-mode only, this
  binding's `gpt-5.6-sol` and `gpt-5.6-terra` included. The model's shell tool is `exec`, which
  runs JavaScript and reaches the shell through a nested `tools.exec_command`. The PreToolUse
  hook does not fire for `exec` itself. It fires once for each nested `exec_command` or
  `apply_patch` call, with the same payload shape, and the guard denies on both paths. It fires
  for the shell calls of a spawned agent too, and the guard denies there as well. Not probed: an
  agent spawned under fallback metadata, and an agent that a spawned agent spawns.
```

Keep: L32, L48, L54 (not re-probed), L136, L178, L208, L213, L235 (older pins, not re-observed), and
L207 "Only `codex exec` was probed".

Pins of `adapters/codex/test/native-surface.test.js` that these edits could trip:

- README-wide: `/fail open/i`, `/refuses?\s+to\s+start/i`, `/not measured/i`,
  `/silently no-ops|silent no-op/i`, `/--dangerously-bypass-hook-trust/`, `/--check/`.
- Configure scope: `/do\s+not\s+symlink/i` and the copy block. L120 sits in that section.
- Guard scope: one sentence with `write_stdin` and `reopens`; one with `.codex/config.toml` and
  `unified_exec_tty = true`; no `write_stdin` in the "Still open" bullet.
- The hygiene loops: no ruling, part or backlog reference.

### Part 3 — delegation: the entrypoint skill and the pages that describe it

Commit: `fix(codex): name the agent namespace that catalog models receive`.

Test first, in `adapters/codex/test/native-surface.test.js` L280–285. The test holds
`assert.match(sut, /multi_agent_v1/)` and `assert.match(sut, /spawn_agent/)`. Add
`assert.match(sut, /collaboration/)` and retitle it "… then it asks for subagent delegation in both
agent namespaces". It is red today.

| File | Current | Change |
|---|---|---|
| `adapters/codex/plugins/craft-codex/skills/craft-run/SKILL.md` L18–19 | "Delegation: explicitly ask for `multi_agent_v1` subagent delegation — spawn phase workers with `spawn_agent` rather than working sequentially." | "Delegation: explicitly ask for subagent delegation — spawn phase workers with `spawn_agent` rather than working sequentially. It sits in the `collaboration` namespace on catalog models and in `multi_agent_v1` under fallback metadata; use the one your tool list carries." The fan-out sentences stay. The 40-line budget holds (22 lines today) |
| `adapters/codex/README.md` L259 | "an explicit ask for `multi_agent_v1` subagent delegation" | "an explicit ask for subagent delegation through `spawn_agent` (namespace `collaboration` on catalog models and `multi_agent_v1` under fallback metadata, codex 0.180.0)" |
| `adapters/README.md` L34 | "local marketplace via `multi_agent_v1` subagent dispatch" | "local marketplace via `spawn_agent` subagent dispatch". The 0.163.0 count stays |
| `docs/contributing/specs/execution.md` L137–138 | "`spawn` dispatches via the `multi_agent_v1` namespace (…)" | "`spawn` dispatches via `spawn_agent`: in the `collaboration` namespace on the catalog models this binding names, in `multi_agent_v1` under fallback metadata (codex 0.180.0)." The two facts below it stay |
| `docs/contributing/specs/model.md` L115–119 | "potentially dropping `multi_agent_v1` and silently collapsing fan-out to sequential" | "on 0.180.0 `apply_patch` is gone and the agent tools arrive as `multi_agent_v1` instead of `collaboration`". Append after "rather than assumed": "One committed id fails that check: `gpt-5.4-mini` (haiku) is not in the bundled catalog of 0.162.1 or 0.180.0, so that tier runs on fallback metadata." |
| `CHANGELOG.md`, under `## [Unreleased]` | empty | `### Fixed` / "- The codex `craft-run` entrypoint now names the agent namespace that codex 0.180.0 gives its catalog models. It named only `multi_agent_v1`, which those models do not receive." |

`model.md` has `subjects:` frontmatter. Leave it untouched.

### Part 4 — the gate and telemetry pages

Commit: `docs(specs): align the codex gate and telemetry pages with 0.180.0`.

| Location | Change |
|---|---|
| `docs/contributing/specs/gate.md` L301–302 | "the template key and the flag re-confirmed 2026-10-22 on 0.163.0" → "… re-confirmed 2026-10-22 on 0.163.0 and 2027-01-01 on 0.180.0, for a direct and a nested call" |
| `gate.md` L352, end of the **tool-guard** paragraph, after "rather than guessing." | append: "On 0.180.0 the catalog models call the shell from inside an `exec` script: the hook fires for the nested call, not for `exec`." |
| `gate.md` L377–379, fourth statement | replace with the text below. "Four statements" stays right |
| `docs/contributing/specs/telemetry.md` L214–222 | the live stream carries `turn.completed`; the persisted rollout carries `event_msg`/`token_count`, and the parser reads `info.last_token_usage`, never the cumulative total (pinned by `engine/test/fixtures/codex/real-rollout.jsonl`, read again on 0.180.0). Drop "is an open question". "A shape mismatch fails safe" stays |
| `telemetry.md` L241 | "`cacheCreation` is always `0`. Codex 0.180.0 reports `cache_write_input_tokens`, but whether it is a subset of `input_tokens` is not pinned, so the parser does not read it." |

```markdown
- Hook enforcement depends on a one-time trust step (`adapters/codex/bin/trust-hook.js`): an
  untrusted hook silently does nothing. Once trusted, a headless run needs no bypass flag
  (re-confirmed 2027-01-01 on 0.180.0). `--dangerously-bypass-hook-trust` lets every enabled hook
  run without review for that invocation and emits a warning item every run, so the binding does
  not pass it by default.
```

Both files have `subjects:` frontmatter. Leave it untouched.

### Part 5 — source and fixture comments

Commit: `docs(codex): re-confirm the payload pins on 0.180.0`. Comments only.

- `adapters/codex/src/git-guard-adapter.js` L7–9. Current: "(an unknown model id can drop
  `apply_patch` entirely, and `gpt-5.6-sol` sends no `tools` key at all)". New: "(an unknown model id
  can drop `apply_patch` entirely, and a code-mode model such as `gpt-5.6-sol` sends no `tools` key
  and calls the shell from inside an `exec` script)".
- Same file L23. "the multi_agent_v1 verbs" → "the collaboration and multi_agent_v1 verbs".
- Same file L66–69. "(key set re-confirmed on 0.163.0)" → "(key set re-confirmed on 0.163.0 and
  0.180.0)". After `hook_event_name` add ", an apply_patch call `tool_target_is_remote`, and a call of a spawned agent `agent_id` and
  `agent_type`". The
  sentence that they are additive and ignored stays.
- `adapters/codex/test/fixtures/pre-tool-use-payload.js` L5–6. "(key set re-confirmed on 0.163.0)" →
  "(key set re-confirmed on 0.163.0 and 0.180.0)".
- `adapters/codex/test/fixtures/pre-tool-use-bash.json` does not change.

### Part 6 — `BACKLOG.md`

Commit: `docs(backlog): record the 0.180.0 codex re-probe`. Edit bottom-up.

1. **Hook-trust entry**, after L1502, a new bullet:

   ```markdown
   - **Re-confirmed 2027-01-01 on codex 0.180.0 (codex-reprobe-2027-01).** Each case ran on a direct
     call and on a call nested in a code-mode `exec` script. Untrusted, `git diff > OUT.txt` ran
     (`OUT.txt` 151 B, 3/3 per path) with zero hook or warning items. `bin/trust-hook.js` wrote trust
     (the same `sha256:38713365…` hash), `--check` reported trusted/noop, and a re-run left
     `config.toml` byte-identical. Trusted, the same command was blocked (`OUT.txt` absent, 3/3 per
     path) and `git diff --no-ext-diff` ran. The fail-open is still unchanged codex behaviour, so the
     entry stays MITIGATED, not closed.
   ```

2. **Malformed-rules entry**, after L263, a new paragraph:

   ```markdown
   **Re-probe on 0.180.0 (2027-01-01): unchanged on every surface.** Same ground truth, driven by an
   offline fake provider with no sign-in. `codex exec` refuses to start (3/3). The app-server
   thread/turn path emits the same `configWarning` and `git clean -f` deletes `VICTIM.txt` (3/3 on a
   direct call, 3/3 on a nested one). The interactive TUI fails open through its daemon, with the same
   status-line warning (3/3, direct call). With the committed rules every path blocks. Treat a
   malformed rules file as fail open. Evidence: `docs/contributing/specs/codex-poc-record.md`,
   *Re-probe — codex-cli 0.180.0*.
   ```

3. **Its heading**, L230–232: "on 0.162.1 and 0.163.0" → "on 0.162.1, 0.163.0 and 0.180.0";
   "re-probed 2026-10-15 and 2026-10-22" → "re-probed 2026-10-15, 2026-10-22 and 2027-01-01".
4. **Group B lead**, after L228:

   ```markdown
   Delivered 2027-01-02 (codex-reprobe-2027-01): the codex binding is re-pinned on codex 0.180.0. Every
   guard claim holds: hook trust, the trusted deny and allow, `write_stdin` closed by the key and the
   flag, and the rules on all three surfaces. The catalog models except `gpt-5.5` are now code-mode
   only: the shell is reached through a call nested in `exec`, and the hook fires for that call, as it
   does for the shell calls of a spawned agent. The entrypoint skill now names the `collaboration` namespace those models receive. Record:
   `docs/contributing/specs/codex-poc-record.md`, *Re-probe — codex-cli 0.180.0*. A malformed rules
   file is still treated as fail open.
   ```

No structural heading is added and no follow-up entry is filed.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Which codex version the re-probe pins | (a) 0.180.0, the newest published, in a throwaway install; (b) 0.179.0, the installed binary | (a) | The owner answered 0.180.0. The record ages slower, and the global install does not move. Level: story. Trade-off: reprobe-version-source -> newest-published. Basis: BRIEF(owner answered at the start of the run). |
| 2 | What drives the app-server and TUI rules probes | (a) the offline fake provider first, a sign-in only if a surface cannot be driven; (b) signed in, as on 0.163.0; (c) no sign-in at all | (a) | The owner answered offline first. The question is how codex loads rules, not what a model chooses, and both surfaces were driven offline. Level: story. Trade-off: reprobe-rules-surface-driver -> offline-first. Basis: BRIEF(owner answered at the start of the run). |
| 3 | The Bash payload fixture | (a) keep the 0.162.1 capture, add 0.180.0 to the key-set re-confirmation; (b) re-capture it from the 0.180.0 values | (a) | The key set is the same and only the `model` value differs in kind (C1). No code reads `model`, so (b) changes bytes and proves nothing new. Level: mechanics. Trade-off: payload-fixture-source -> keep-capture. Basis: PRECEDENT(R-676). |
| 4 | How the delegation text names the agent tools | (a) `spawn_agent`, with both namespaces; (b) `collaboration` only; (c) docs only, skill unchanged | (a) | (c) leaves the entrypoint asking for a namespace that its models do not get (B2). (b) is wrong under fallback metadata, where the haiku id runs (B4). Level: story. Trade-off: delegation-namespace-wording -> verb-plus-both-namespaces. Basis: PRINCIPLE(a proven finding the change touches is fixed in the change), PRINCIPLE(root-cause fix over compromise). |
| 5 | How the README names code mode | (a) one version-pinned Guard bullet that also says what was not probed; (b) reword each `exec_command` mention; (c) the record only | (a) | The guard section tells the operator what is enforced, and the shell tool changed there. (b) spreads one fact over many lines. (c) hides it from the operator. Level: story. Trade-off: code-mode-disclosure -> one-pinned-guard-bullet. Basis: R-678, PATTERN(adapters/codex/README.md). |
| 6 | The `cache_write_input_tokens` field | (a) a DEFERRED record row and one sentence in `telemetry.md`, no mapping; (b) map it to `cacheCreation`; (c) map it and subtract it from `input` | (a) | It was 0 in every run and its relation to `input_tokens` is unknown. (b) double-counts if it is a subset. (c) under-counts if it is not. Level: contract. Trade-off: unpinned-usage-field -> record-row-no-mapping. Basis: DOCTRINE(D-8), R-258, PRINCIPLE(decide by measurement, not by assumption). |
| 7 | Where the rules rows go in the record | (a) in the one table of the section; (b) in a subsection, as on 0.163.0 | (a) | R-679 is about signed-in rows under another method. No row is signed in here. Level: mechanics. Trade-off: same-method-rows -> one-table. Basis: R-679, PATTERN(docs/contributing/specs/codex-poc-record.md). |
| 8 | Where the unmeasured question lives (the cache field) | (a) a DEFERRED row of the record; (b) a run-scoped backlog section | (a) | R-575 covers open questions of the `.rules` entry, and this question is not one. The brief refuses a follow-up without asking. Level: mechanics. Trade-off: reprobe-open-question-home -> record-row. Basis: BRIEF(no backlog follow-up without asking), DOCTRINE(D-8). |
| 9 | The false statements in `gate.md`, `model.md` and `telemetry.md` | (a) correct them here; (b) re-pin the versions only and report them | (a) | This evidence proves each one false. The one in `gate.md` tells an operator that headless use needs a flag that lifts trust for every hook. Level: story. Trade-off: adjacent-defect -> fix-in-change. Basis: PRECEDENT(R-955), R-320, PRINCIPLE(a proven finding the change touches is fixed in the change). |
| 10 | Tests for `tool_target_is_remote` and the `exec-<uuid>` id | (a) none; (b) a captured `apply_patch` fixture with the key | (a) | No code reads either value, so no mutant of the source dies with (b) and survives today. Level: mechanics. Trade-off: unread-payload-key -> no-test. Basis: PRINCIPLE(smallest test base with no surviving mutant). |
| 11 | Changelog | (a) one line under `Fixed`; (b) none | (a) | The entrypoint text that a codex user runs changes. Level: story. Trade-off: entrypoint-text-change -> changelog-line. Basis: PRECEDENT(R-964), PATTERN(docs/contributing/releasing.md). |

## Test strategy

One test changes. It is red before Part 3 and green after.

| Part | Guard |
|---|---|
| 1 | `bash scripts/static-lints.sh`. Every matrix row A1–H4 appears in the section, checked by hand against the mapping table |
| 2 | `node --test adapters/codex/test/native-surface.test.js`: the pins listed in Part 2 |
| 3 | The same file, with the new `/collaboration/` assertion red first; the line-budget, fan-out and hygiene tests; `test/release-discipline.test.js` for the changelog |
| 4 | `intention-lint` through `scripts/ci.sh`, and `static-lints.sh` |
| 5 | `node --test adapters/codex/test/`: same test count, all green. Comments only, so no mutation run |
| 6 | `scripts/backlog-lint.sh BACKLOG.md`, in `static-lints.sh` |

- **Proof of the one gap.** With the skill as it is, `native-surface.test.js` passes, and
  `grep -c collaboration` on the skill gives 0. So no test notices that the entrypoint omits the
  namespace its models receive. The pin proves the text, not what a real model does with it.
- **No other new test.** `grep -rn "tool_use_id\|tool_target_is_remote" adapters/codex/src
  adapters/codex/hooks` matches one comment. The existing rows already pin both payload shapes: the
  ten-key Bash fixture, and `apply_patch` with `tool_input.command`.
- **Stale-claim sweep after Part 6.** `grep -rn 'multi_agent_v1' adapters docs/contributing/specs`:
  each hit outside the record's older sections also names `collaboration`, or is the test's pin.
- **Path hygiene.** Grep each changed file for a home-rooted path before its commit.
- **No live re-run.** No test starts the real `codex`.

## Out of scope

- **The rows listed in *Not re-probed on 0.180.0*.** They keep their pins.
- **Skills by reference.** Closed, with no re-probe scheduled (R-674).
- **A spawned agent under fallback metadata, or two levels down.** Section H probed one child of a
  catalog model. The two cases are written down as not covered.
- **The haiku id `gpt-5.4-mini` in `adapters/codex/src/model-tier-map.js`.** It is absent from the
  bundled catalog and runs on fallback metadata (A2, A3, B4), as already recorded on 0.162.1. The turn
  still runs. A new id is a behaviour change with its own choice of model. Part 3 states the fact.
- **The fan-out cap of 4 and the "no delegation unless asked" rule.** Not re-observed; text unchanged.
- **Reading `cache_write_input_tokens`.** It needs a real model's usage figures.
- **Fixing either codex fail-open** (untrusted hook, app-server rules). Both are codex behaviour.
- **The copilot record.** Another binding and another run.
- **Editing history**: older record sections, designs, plans, and delivered backlog paragraphs.
