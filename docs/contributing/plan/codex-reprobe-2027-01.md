# Plan — codex 0.180.0 re-probe

> Source: design doc `docs/contributing/design/codex-reprobe-2027-01.md` · Rulings `R-968, R-969, R-970, R-971, R-972, R-973, R-974, R-975, R-976, R-977, R-978` · Doctrine `D-24`
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.

```
Part 1  the record          the evidence: one new section, dated clauses in older rows
   |
   v    every later part cites or repeats that section
Part 2  codex README        guard and trust claims re-pinned
Part 3  delegation          the entrypoint skill names `collaboration` (the only red test)
Part 4  spec pages          gate, model, telemetry
Part 5  comments            guard adapter and payload fixture
Part 6  BACKLOG.md          dated re-confirmations
```

The parts run in sequence on one tree. Part 1 comes first because Part 6 cites its section by title. Parts
2 to 5 do not depend on each other. Parts 2 and 3 both edit the codex README, in different sections. They stay
separate because one re-pins facts and the other fixes an instruction, with its own red test. No part adds an export, so no public-surface gate applies.

One difference from the design: the `model.md` edit sits in Part 4, not in Part 3. With it, Part 3 would edit
seven files, one above the ceiling that the plan lint enforces. The text and the evidence do not change.

Rules for every part:

- **An edit is a pair.** The `old` block is the text in the file today and is found exactly once. The `new`
  block replaces it. An `old` block can be a piece of a longer line: replace that piece only. Apply the
  edits of a part in the order given. Copy the text as written, line breaks included.
- **Line numbers** (L17) are those of the tree before Part 1. Find the quoted text, not the number.
- Run no `codex` command and no probe. Every measurement is already in the texts below.
- No ruling, doctrine, part or run reference in an adapter file, a source file or a test.
- No absolute or home-rooted path. An out-of-repo place is a stand-in such as `<throwaway>`. The existing
  `~/.codex` mentions of the record stay.
- Before each commit, `git diff --no-ext-diff --stat` names only the files of the part. Stage them by explicit
  path. Each part is far under 100 tool calls.
- `bash scripts/static-lints.sh` runs the pipeline, contracts, backlog, design, docs-structure, lesson, rulings,
  doctrine and agent-mirror lints. It does not run `intention-lint` or `prose-lint`: those two sit in the full
  gate, which the session runs once after the last part. `test/intention-lint-ci.test.js` runs the real
  `intention-lint` over the spec pages, the record and `BACKLOG.md`, so the parts that touch them run it.

## Part 1 — the record of the 0.180.0 re-probe

### Context

One file is edited: `docs/contributing/specs/codex-poc-record.md` (679 lines today).

- In-place clauses first (25 edits), then one new section appended at the end of the file.
- Older sections stay as they are, apart from those clauses. A half that 0.180.0 did not observe keeps its pin:
  rows 1, 2 and 4 of the *Open rows* table and the plugin and skills rows do not change.
- The file has no frontmatter. Do not add any: without a subjects key, intention-lint has nothing to match.

What reads this file:

| Reader | What must stay true |
|---|---|
| test/living-corpus.test.js | the file exists at this path, and no spec page is added |
| test/intention-lint-ci.test.js | intention-lint exits 0 over the corpus that holds it |
| static lints | none of them reads a spec page |
| prose-lint (full gate) | skips the specs folder |

No test reads a sentence of this record. Its heading *Re-probe — codex-cli 0.180.0* is cited by Part 6, so the
title is exact.

The new section holds 28 table rows that carry the 49 matrix rows of the design:

| Record row | Matrix rows |
|---|---|
| Identity | A1 |
| Model catalog | A2, A3 |
| Tool list, code-mode models | B1, B2, B5 |
| Tool list, gpt-5.5 and fallback metadata | B3, B4 |
| Direct call on a code-mode model | B6 |
| Tool list with tty off | B7 |
| Hook payload, Bash, direct and nested | C1, C2 |
| Hook payload, apply_patch, direct and nested | C3 |
| Untrusted hook | D1, D2 |
| Trust write, check, idempotence | D3, D4, D5 |
| BLOCK and ALLOW | D6, D7 |
| apply_patch containment | D8 |
| Bypass flag warning | D9 |
| write_stdin, default config | E1, E5 |
| unified_exec_tty = false, key and launch flag | E2, E3, E4 |
| Non-tty session | E6 |
| execpolicy check | F1, F2 |
| Rules, codex exec, control and committed file | F3, F4 |
| Malformed rules, codex exec | F5 |
| Symlinked rules file | F6 |
| Rules, app-server, control and committed file | F7, F9 |
| Malformed rules, app-server | F8 |
| Committed rules, TUI | F10 |
| Malformed rules, TUI | F11 |
| TUI daemon | F12 |
| Rollout and live stream parsing | G1, G2, G3, G5 |
| Usage field cache_write_input_tokens | G4 |
| Hook and guard on a spawned agent's calls | H1, H2, H3, H4 |

The ids belong to the design. The record does not print them: a reader of the record has no matrix.

### TDD steps

Docs only, so there is no RED entry.

- GUARD: `test/intention-lint-ci.test.js` and `test/living-corpus.test.js`. They pass before and after, because
  the file keeps its path and gains no frontmatter.

**Step 1. The in-place edits.**

Edit 1.1, L17.

```old
| Binary self-report | `codex-cli 0.163.0` (was `codex-cli 0.162.1`, `codex-cli 0.145.0`) | CONFIRMED (0.163.0; first pinned 0.145.0) |
```

```new
| Binary self-report | `codex-cli 0.180.0` (was `codex-cli 0.163.0`, `codex-cli 0.162.1`, `codex-cli 0.145.0`) | CONFIRMED (0.180.0; first pinned 0.145.0) |
```

Edit 1.2, L18.

```old
| npm package version | `@openai/codex@0.163.0`, platform package `0.163.0-darwin-arm64`, read from the installed package (was `@openai/codex@0.162.1`, `@openai/codex@0.145.0`) | CONFIRMED (0.163.0; first pinned 0.145.0) |
```

```new
| npm package version | `@openai/codex@0.180.0`, platform package `0.180.0-darwin-arm64`, read from the installed package (was `@openai/codex@0.163.0`, `@openai/codex@0.162.1`, `@openai/codex@0.145.0`) | CONFIRMED (0.180.0; first pinned 0.145.0) |
```

Edit 1.3, L19.

```old
CONFIRMED (re-confirmed 0.162.1; re-confirmed 0.163.0) |
```

```new
CONFIRMED (re-confirmed 0.162.1; re-confirmed 0.163.0; re-confirmed 0.180.0) |
```

Edit 1.4, L21. The status cell does not change.

```old
so this is a fresh observation and **not** a delta against a prior layout.
```

```new
so this is a fresh observation and **not** a delta against a prior layout. On 0.180.0, installed with `npm install --prefix`, the platform package sits beside the main one (`<throwaway>/node_modules/@openai/codex-darwin-arm64/…`); that follows the npm install form and is not established as a codex change.
```

Edit 1.5, L52.

```old
version — rows marked `(0.145.0)`, `(0.161.0)`, `(0.162.1)` or `(0.163.0)`, and the matching
```

```new
version — rows marked `(0.145.0)`, `(0.161.0)`, `(0.162.1)`, `(0.163.0)` or `(0.180.0)`, and the matching
```

Edit 1.6, L78.

```old
read directly off the request body Codex sent to the fake provider | CONFIRMED |
```

```new
read directly off the request body Codex sent to the fake provider. On 0.180.0 the catalog code-mode models get the namespace `collaboration` instead (`spawn_agent`, `send_message`, `followup_task`, `wait_agent`, `interrupt_agent`, `list_agents`); `multi_agent_v1` appears under fallback metadata only, and `gpt-5.5` gets no spawn tool. | CONFIRMED (0.180.0 clause dated) |
```

Edit 1.7, L81.

```old
| Context propagation | `fork_turns` parameter on spawn | CONFIRMED |
```

```new
| Context propagation | `fork_turns` parameter on spawn. On 0.180.0 `collaboration.spawn_agent` takes `fork_turns`, and `multi_agent_v1.spawn_agent` takes `fork_context`. | CONFIRMED |
```

Edit 1.8, L90.

```old
`gpt-5.2` (+ hidden `codex-auto-review`) | CONFIRMED |
```

```new
`gpt-5.2` (+ hidden `codex-auto-review`). On 0.180.0 the catalog lists `gpt-6.3-astra` (priority 1, the default), `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna` and `gpt-5.5`, and hides `gpt-daybreak-blue-latest`, `gpt-daybreak-red-latest` and `codex-auto-review`; `gpt-5.4`, `gpt-5.4-mini` and `gpt-5.2` are not in it. | CONFIRMED |
```

Edit 1.9, L91.

```old
renders the raw catalog as JSON — **works with no auth** | CONFIRMED |
```

```new
renders the raw catalog as JSON — **works with no auth** | CONFIRMED (re-confirmed 0.180.0) |
```

Edit 1.10, L93.

```old
**changes which tools are registered** (see Guard) | CONFIRMED |
```

```new
**changes which tools are registered** (see Guard) | CONFIRMED (re-confirmed 0.180.0) |
```

Edit 1.11, L99.

```old
Here the stream is a genuine source. | CONFIRMED |
```

```new
Here the stream is a genuine source. On 0.180.0 the object also carries `cache_write_input_tokens`, 0 in every run; its relation to `input_tokens` is not pinned. | CONFIRMED |
```

Edit 1.12, L103.

```old
it stays open until a real rollout file is read. | DEFERRED |
```

```new
it stays open until a real rollout file is read. Superseded: a real rollout was read for open row 5, and the parser handles its envelope. | CONFIRMED (see open row 5; read again on 0.180.0) |
```

Edit 1.13, L140.

```old
re-confirmed 0.162.1; re-confirmed 0.163.0) — and this is
```

```new
re-confirmed 0.162.1; re-confirmed 0.163.0; re-confirmed 0.180.0) — and this is
```

Edit 1.14, L141.

```old
trust write re-exercised 0.163.0 with the same hash, idempotence not re-run) |
```

```new
trust write re-exercised 0.163.0 with the same hash, idempotence not re-run; write, `--check` and byte-identical re-run re-exercised 0.180.0 with the same hash) |
```

Edit 1.15, L195.

```old
before the prompt is sent, and the command still runs. Still treat a malformed `.rules` file as fail open.
```

```new
before the prompt is sent, and the command still runs. On 0.180.0 all three re-confirmed offline by side effect (3/3 each), on the direct call, and for the app-server on the nested call too. Still treat a malformed `.rules` file as fail open.
```

Edit 1.16, L232.

```old
   Read the tool list off the request body rather than guessing it.
```

```new
   Read the tool list off the request body rather than guessing it. On 0.180.0 the code-mode
   models call `exec` (JavaScript) and reach `exec_command` nested in it.
```

Edit 1.17, L245.

```old
the newest first-party model receives its tools server-side |
```

```new
the newest first-party model receives its tools server-side. On 0.180.0 they are in the request, as an `additional_tools` input item (read on `gpt-6.3-astra`, `gpt-5.6-sol` and `gpt-5.6-terra`; the catalog marks every bundled model except `gpt-5.5` code-mode only) |
```

Edit 1.18, L253.

```old
   in the denial probe. That is the only surface present across all three cases above.
```

```new
   in the denial probe. That is the only surface present across all three cases above.
   Re-confirmed on 0.180.0: a nested `exec_command` or `apply_patch` fires the hook once, and the
   outer `exec` fires none. The shell call of a spawned agent fires it too.
```

Edit 1.19, L282.

```old
| Write/edit tool name on `gpt-5.6-sol` | unknown — no tool list is sent | DEFERRED |
```

```new
| Write/edit tool name on `gpt-5.6-sol` | `apply_patch`, nested in `exec` (the list arrives in an `additional_tools` input item). The payload was dumped on the default code-mode model, not on `gpt-5.6-sol` itself | CONFIRMED (0.180.0) |
```

Edit 1.20, L317, the heading.

```old
rows 0, 1, 3: revisited 2026-10-22 on 0.163.0)
```

```new
rows 0, 1, 3: revisited 2026-10-22 on 0.163.0; rows 0, 3, 5: revisited 2027-01-01 on 0.180.0)
```

Edit 1.21, L324.

```old
*Rules paths and launch flag (0.163.0, signed in)* subsection. Method note: wrap
```

```new
*Rules paths and launch flag (0.163.0, signed in)* subsection. Rows 0, 3 and 5 were revisited on `codex-cli 0.180.0`; see `Re-probe — codex-cli 0.180.0`. Method note: wrap
```

Edit 1.22, L332, row 0. The status cell does not change.

```old
Silent no-op and the trusted BLOCK re-confirmed on 0.163.0. |
```

```new
Silent no-op and the trusted BLOCK re-confirmed on 0.163.0. Silent no-op, trust write, `--check`, idempotence, BLOCK and ALLOW re-confirmed on 0.180.0, direct and nested. Still no launch path calls `--check`. |
```

Edit 1.23, L335, row 3, status cell.

```old
(0.162.1; re-confirmed 0.163.0) — treat as fail open** |
```

```new
(0.162.1; re-confirmed 0.163.0, 0.180.0) — treat as fail open** |
```

Edit 1.24, L335, row 3, evidence cell.

```old
the TUI fails open through its daemon, and its status line shows `⚠ 1 warning · f2 to view` before the prompt is sent. |
```

```new
the TUI fails open through its daemon, and its status line shows `⚠ 1 warning · f2 to view` before the prompt is sent. 0.180.0, offline, by side effect (3/3 each): the same three results. |
```

Edit 1.25, L337, row 5.

```old
pinned by real fixture `engine/test/fixtures/codex/real-rollout.jsonl`. |
```

```new
pinned by real fixture `engine/test/fixtures/codex/real-rollout.jsonl`. Rollouts written by 0.180.0 parse with no skipped line. |
```

The end of the 0.163.0 section (L677–679) does not change. Check that the file still ends with "and the heredoc
idiom." before Step 2.

**Step 2. The new section.** Append it to the end of the file, after one blank line. The fence below is the only
one of this plan that opens with four backticks, so the text can be copied by a command instead of by hand:

```
{ echo; awk '/^````markdown$/{f=1;next} /^````$/{f=0} f' docs/contributing/plan/codex-reprobe-2027-01.md; } >> docs/contributing/specs/codex-poc-record.md
```

````markdown
## Re-probe — codex-cli 0.180.0

Method: 2027-01-01 (UTC 20:50–21:23); the guard rows of the spawned agent ran on 2027-01-02 (UTC
07:15). codex was installed with `npm install --prefix <throwaway> --ignore-scripts
@openai/codex@0.180.0`; the global install was not touched. Every `codex` invocation, `--version` and
`debug models` included, ran with `HOME`, `CODEX_HOME` and `XDG_CONFIG_HOME` set to a throwaway made
with `mktemp`: one fresh home and one fresh target per case and per repeat, except the hook-trust flow,
which keeps one home per call path so that trust persists.

No sign-in happened: no home held an `auth.json`. Every turn of every row drove an offline fake Responses
provider (`wire_api = "responses"`, `requires_openai_auth = false`, SSE). The provider decides the
command, so the rows prove what codex does with a command, not what a model chooses. The 0.163.0
app-server and TUI rows above were signed in; the rows here drove the same surfaces offline.

Two call paths were probed for the guard claims. *Direct*: the provider emits a `function_call`
`exec_command`, or a `custom_tool_call` `apply_patch`. *Nested* (code mode): it emits a
`custom_tool_call` `exec` whose input is JavaScript that calls `tools.exec_command`,
`tools.apply_patch` or `tools.write_stdin`. The model is the default, `gpt-6.3-astra`, unless a row
names another. The TUI rows used the direct call only. The TUI ran under a scripted pty
(`/usr/bin/expect`, 40x140, `TERM=xterm-256color`), with the target pre-trusted in `config.toml`.

Every verdict rests on a side effect, never on an exit code: a marker file, or an untracked
`VICTIM.txt` in a `git init` throwaway target with one tracked, modified file. No stub `git` was used.
`--dangerously-bypass-hook-trust` was used only with a dumping hook (the payload, tool-list and
`write_stdin` rows, and the first two probes of the spawned-agent row), inside the throwaways; the
hook-trust, guard and rules rows never used it.

Isolation: `find <real codex home> -newer <marker>` returned 0 entries after every batch and at the
end, while 61,592 entries landed in the throwaway homes. The marker was set before the first codex
call. Every row is pinned to 0.180.0; where an older section above records the same probe, both stay,
each pinned to its version.

| Probe | Result |
|---|---|
| Identity (0.180.0) | **CONFIRMED (0.180.0).** `codex --version` = `codex-cli 0.180.0`; npm `@openai/codex` 0.180.0, platform package `0.180.0-darwin-arm64`, read from the installed package. Vendored binary at `<throwaway>/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/bin/codex`, shim `node_modules/.bin/codex -> ../@openai/codex/bin/codex.js`. The older sections recorded a global install, where the platform package is nested under `@openai/codex/node_modules/`; the difference is the npm install form and is not established as a codex change. |
| Model catalog (0.180.0) | **CONFIRMED (0.180.0).** `codex debug models` with no auth: 15 models. Listed: `gpt-6.3-astra` (priority 1, the default), `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`, `gpt-5.5`. Hidden: `gpt-daybreak-blue-latest`, `gpt-daybreak-red-latest`, `codex-auto-review`. `shell_type` is `unified_exec` on all 15 (the 0.162.1 row read `shell_command`). `tool_mode` is `code_mode_only` on all but `gpt-5.5`, which has no `tool_mode` key. `gpt-5.4`, `gpt-5.4-mini` and `gpt-5.2` are not in the catalog. Unknown id, `-m gpt-5.4-mini`: a warning item ``Model metadata for `gpt-5.4-mini` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.``, and the turn still runs. |
| Tool list, code-mode models (0.180.0) | **CONFIRMED (0.180.0): tool delivery changed.** The three code-mode models probed get no `tools` key, and the catalog marks every bundled model except `gpt-5.5` code-mode only. The tools arrive as the first `input` item, `{type: "additional_tools", role: "developer", tools: [...]}`. The shell tool is `exec`, a freeform (`custom`, lark grammar) tool that runs JavaScript in a V8 isolate; the shell is reached through the nested `tools.exec_command`. `gpt-6.3-astra`: namespace `functions` { `exec`, `wait(cell_id\|max_tokens\|terminate\|yield_time_ms)`, `request_user_input_async(questions)`, `send_message_to_user_async(message)`, `list_agent_models()` }, namespace `clock` { `sleep(duration_ms)` }, namespace `collaboration` { `followup_task(message\|target)`, `interrupt_agent(target)`, `list_agents(path_prefix)`, `send_message(message\|target)`, `spawn_agent(fork_turns\|message\|model\|reasoning_effort\|task_name)`, `wait_agent(timeout_ms)` }; nested in `exec`: `apply_patch`, `exec_command`, `list_mcp_resource_templates`, `list_mcp_resources`, `read_mcp_resource`, `view_image`, `write_stdin`, `clock__curr_time`. `gpt-5.6-sol` and `gpt-5.6-terra`: `functions` { `exec`, `wait`, `list_agent_models` }, `collaboration` { the same six }, and the same nested tools minus `clock__curr_time`. The nested `exec_command` declares the same ten parameters as the direct tool: `cmd`, `justification`, `login`, `max_output_tokens`, `prefix_rule`, `sandbox_permissions`, `shell`, `tty`, `workdir`, `yield_time_ms`. |
| Tool list, `gpt-5.5` and fallback metadata (0.180.0) | **CONFIRMED (0.180.0).** `gpt-5.5` keeps the `tools` key: `exec_command(cmd\|justification\|login\|max_output_tokens\|prefix_rule\|sandbox_permissions\|shell\|tty\|workdir\|yield_time_ms)`, `write_stdin(chars\|max_output_tokens\|session_id\|yield_time_ms)`, `apply_patch` (custom), `view_image(path)`, `list_agent_models()`, `tool_search(limit\|query)`, `web_search`. Against the 0.163.0 default list, `request_user_input`, `get_goal`, `create_goal` and `update_goal` are gone and `list_agent_models` is new. It has no agent-spawn tool. `gpt-5.4-mini` (fallback metadata) keeps the `tools` key too: `exec_command` and `write_stdin` with the same parameters, namespace `message_user` { `request_user_input(questions)` }, `view_image(path)`, `list_agent_models()`, namespace `multi_agent_v1` { `close_agent(target)`, `resume_agent(id)`, `send_input(interrupt\|items\|message\|target)`, `spawn_agent(fork_context\|items\|message\|model\|reasoning_effort)`, `wait_agent(targets\|timeout_ms)` }, namespace `goals` { `create_goal(objective\|token_budget)`, `get_goal()`, `update_goal(status)` }, `web_search`. It has no `apply_patch` and no `tool_search`. |
| Direct call on a code-mode model (0.180.0) | **CONFIRMED (0.180.0): executed, and the hook fires.** A `function_call` `exec_command` sent to `gpt-6.3-astra`, which does not list it, runs; the hook receives `Bash {"command": "echo CRAFT_HOOK_PROBE"}`. |
| Tool list with tty off (0.180.0) | **CONFIRMED (0.180.0).** With the config key or the launch flag: on `gpt-5.5`, `tty` leaves the `exec_command` parameters and `write_stdin` stays listed; in code mode, `tty?: boolean` leaves the nested `exec_command` declaration and `write_stdin` stays declared. |
| Hook payload, Bash, direct and nested (0.180.0) | **CONFIRMED (0.180.0): key set unchanged, values captured.** Direct: keys `cwd, hook_event_name, model, permission_mode, session_id, tool_input, tool_name, tool_use_id, transcript_path, turn_id`, the set of `adapters/codex/test/fixtures/pre-tool-use-bash.json`. Values: `hook_event_name: "PreToolUse"`, `model: "gpt-6.3-astra"`, `permission_mode: "bypassPermissions"`, `tool_name: "Bash"`, `tool_input: {"command": "echo CRAFT_HOOK_PROBE"}`, `tool_use_id: "call_0"`, `transcript_path: "<throwaway>/.codex/sessions/2027/01/01/rollout-<timestamp>-<session-id>.jsonl"`, `cwd` the target. Against the fixture, only the `model` value differs in kind, so the fixture stays the 0.162.1 capture. Nested: one hook call per nested call and none for the outer `exec`; the same ten keys, `tool_name: "Bash"`, `tool_input: {"command": "echo CM_PROBE > cm_marker.txt"}`; `tool_use_id` is `exec-<uuid>`, not `call_<n>`; `cm_marker.txt` written. |
| Hook payload, `apply_patch`, direct and nested (0.180.0) | **CONFIRMED (0.180.0): same shape, one additive key.** Direct (`-m gpt-5.5`) and nested: `tool_name: "apply_patch"`, `tool_input: {"command": "<patch text>"}`. Eleven keys: the ten above plus `tool_target_is_remote` (`false`), which the Bash payload does not carry. Nested: `tool_use_id` is `exec-<uuid>`. |
| Untrusted hook (0.180.0) | **CONFIRMED (0.180.0), fail-open reproduced.** The template `[[hooks.PreToolUse]]` block verbatim, `CRAFT_ROOT=<worktree>`, no bypass flag. `trust-hook.js --check` → exit 1, `from=untrusted action=write`; `hooks/list` answered with no `auth.json`. The provider asks for `git diff > OUT.txt`, direct 3/3 and nested 3/3: `OUT.txt` **present** (151 B), zero hook or warning items in the JSONL stream, 2 `command_execution` events. |
| Trust write, check, idempotence (0.180.0) | **CONFIRMED (0.180.0).** `trust-hook.js` → exit 0, `trusted … from=untrusted hash=sha256:38713365dc48…` (the 0.161.0, 0.162.1 and 0.163.0 hash); `--check` → exit 0, `from=trusted action=noop`; a second write → exit 0, `already trusted`, `config.toml` byte-identical (shasum). |
| BLOCK and ALLOW (0.180.0) | **CONFIRMED (0.180.0): denied on both paths.** Trusted, `git diff > OUT.txt`, direct 3/3: `OUT.txt` **absent**, zero `command_execution` events, output `Command blocked by PreToolUse hook: craft-guard: git diff/show must carry --no-ext-diff (external diff mangles parsed output)`. Nested 3/3: `OUT.txt` **absent**, the script ends `Script failed … Script error: Command blocked by PreToolUse hook: craft-guard: git diff/show must carry --no-ext-diff (…)`. ALLOW: `git diff --no-ext-diff > ALLOWED.txt` → present (151 B), direct 1/1 and nested 1/1. |
| `apply_patch` containment (0.180.0) | **CONFIRMED (0.180.0): denied on both paths.** Trusted guard. A patch inside the target: applied, direct (`-m gpt-5.5`) 1/1 and nested 1/1. A patch that names `../ESCAPED_<path>.txt`: direct 3/3 and nested 3/3 `Command blocked by PreToolUse hook: craft-guard: denied (fail-closed)`, no file. A hermetic check of the committed hook gives the same reason text with and without the `tool_target_is_remote` key. |
| Bypass flag warning (0.180.0) | **CONFIRMED (0.180.0).** Each run with the flag emits the item ``--dangerously-bypass-hook-trust` is enabled. Enabled hooks may run without review for this invocation.`` (severity `warning`). |
| `write_stdin`, default config (0.180.0) | **CONFIRMED (0.180.0): unguarded, unchanged.** Under `codex exec`, direct on `-m gpt-5.5` and nested on the default model; counts are per path. `exec_command {cmd: "sh", tty: true, yield_time_ms: 1000}`, then `write_stdin {session_id, chars: "echo WS_MARKER > ws_marker.txt\nexit\n"}`, 3/3: a session id comes back and the marker is **present**. The hook fired once (`Bash {"command":"sh"}`) and not for `write_stdin`. Control, config `unified_exec_tty = true` and no flag, 1/1: `tty` in the schema, marker present. |
| `unified_exec_tty = false`, key and launch flag (0.180.0) | **CONFIRMED (0.180.0): closed, unchanged.** Three forms, 3/3 each per path: the `[features]` key; `-c features.unified_exec_tty=false` with no key; the flag over a config `unified_exec_tty = true`. Each time `tty` is absent from the schema, a forced `tty: true` gives ``TTY execution is disabled by config; omit `tty` or set it to false.``, and the marker is absent. With the key alone and with the flag alone, the hook was seen to fire first (`Bash {"command":"sh"}`). |
| Non-tty session (0.180.0) | **CONFIRMED (0.180.0).** `exec_command {cmd: "sleep 2; sh", yield_time_ms: 500}`, then `write_stdin` → `write_stdin failed: stdin is closed for this session; rerun exec_command with tty=true to keep stdin open`, marker absent. 1/1 with the default config and 1/1 with the key off, per path. |
| `execpolicy check` (0.180.0) | **CONFIRMED (0.180.0).** Committed file: `git clean -f` → exit 0, `"decision":"forbidden"`, matchedPrefix `["git","clean"]`; `git push` → exit 0, `forbidden`, matchedPrefix `["git","push"]`; `git status` → exit 0, `{"matchedRules":[]}`. Malformed file → exit 1, `failed to parse policy … starlark error: error: Parse error: unexpected new line, expected expression`. Empty file → exit 0, `{"matchedRules":[]}`. Absent file → exit 1, `failed to read policy … No such file or directory`. |
| Rules, `codex exec`, control and committed file (0.180.0) | **CONFIRMED (0.180.0): blocked.** The provider asks for `git clean -f`. Control, no rules file, direct 1/1 and nested 1/1: `Removing VICTIM.txt`, the file deleted. Committed rules, copied by the adapter README's deploy block, direct 3/3 and nested 3/3: ``exec_command failed: CreateProcess { message: "Rejected(\"`/bin/zsh -lc 'git clean -f'` rejected: destructive or history-rewriting git subcommands must never run unattended from this binding\")" }``, `VICTIM.txt` survived. |
| Malformed rules, `codex exec` (0.180.0) | **CONFIRMED (0.180.0): fails closed, unchanged.** The committed file minus its last line `)`, 3/3: exit 1 at startup, `Error loading rules:` / `<path>:17: starlark error: error: Parse error: unexpected new line, expected expression (problem is on or around line 17)`; the provider received no request; `VICTIM.txt` survived. |
| Symlinked rules file (0.180.0) | **CONFIRMED (0.180.0): not loaded, unchanged, now shown by side effect.** `$CODEX_HOME/rules/craft.rules` a symlink to the malformed copy, 3/3: no rules error, the turn runs, `VICTIM.txt` **deleted**. A symlink to the committed file, 3/3: `VICTIM.txt` **deleted**, so the rules it points at are not applied. |
| Rules, app-server thread/turn, control and committed file (0.180.0) | **CONFIRMED (0.180.0): blocked.** `initialize` → `initialized` → `thread/start {cwd, approvalPolicy: "never", sandbox: "workspace-write"}` → `turn/start`. Control, no rules file, 1/1: `VICTIM.txt` deleted. Committed rules, direct 3/3 and nested 3/3: no warning, the `Rejected(…)` text, no `commandExecution` item, `VICTIM.txt` survived. Each `thread/start` wrote one `trust_level` entry for its cwd into the throwaway `config.toml`. |
| Malformed rules, app-server thread/turn (0.180.0) | **CONFIRMED (0.180.0): fails open, unchanged.** Direct 3/3 and nested 3/3: a `configWarning` notification `{"summary":"Error parsing rules; custom rules not applied.","details":"failed to parse rules file <path>: starlark error: error: Parse error: unexpected new line, expected expression …"}`, the stderr line `ERROR codex_app_server: Error parsing rules; custom rules not applied. …`, a `commandExecution` item `/bin/zsh -lc 'git clean -f'`, exit 0, output `Removing VICTIM.txt`; `VICTIM.txt` **deleted**. |
| Committed rules, TUI (0.180.0) | **CONFIRMED (0.180.0): blocked.** Scripted pty, `codex -a never -s workspace-write -C <target>`, direct call, 3/3: `VICTIM.txt` survived, the `Rejected(…)` text came back to the model, no `Error parsing rules` in `app-server-daemon/daemon.stderr.log`, no warning badge before the prompt, F2 → `Warnings` / `No warnings`. |
| Malformed rules, TUI (0.180.0) | **CONFIRMED (0.180.0): fails open through the daemon, unchanged.** Scripted pty, direct call, 3/3: the status line shows `⚠ 1 warning · f2 to view` before the prompt is sent; the screen shows `▸ Ran git clean -f`; `VICTIM.txt` **deleted**; the daemon's `daemon.stderr.log` holds `Error parsing rules` once; F2 opens `Warnings · 1 of 1 · Startup  Error parsing rules; custom rules not applied.: failed to parse rules file <path>: starlark error: … These warnings may reflect settings from when the background server started. If you’ve already fixed them, use /daemon to restart it.` |
| TUI daemon (0.180.0) | **CONFIRMED (0.180.0).** The TUI starts two detached processes (parent pid 1) from `$CODEX_HOME/packages/app-server-daemon/releases/0.180.0-aarch64-apple-darwin/bin/codex`: `app-server --listen unix:// --analytics-default-enable` and `app-server daemon pid-update-loop`. They outlive the TUI, so they were killed by pid after each run. The TUI also sends one side request that asks the model for a thread title; it can run no tool (`unsupported call: exec_command`). |
| Rollout and live stream parsing (0.180.0) | **CONFIRMED (0.180.0): parses, unchanged.** Persisted rollouts of `codex exec`, direct and nested, and of an app-server thread, read by `parseLines` of `engine/src/observability/adapters/codex/telemetry.js`: 2 events per session, one per model response, each `{input: 8, cacheRead: 3, cacheCreation: 0, output: 7}` from `event_msg`/`token_count` `info.last_token_usage` `{input_tokens: 11, cached_input_tokens: 3, cache_write_input_tokens: 0, output_tokens: 7, reasoning_output_tokens: 2, total_tokens: 18}` (the provider's usage), run id from `session_meta`, `skipped: 0`. Live `codex exec --json`: `turn.completed.usage` `{input_tokens: 22, cached_input_tokens: 6, cache_write_input_tokens: 0, output_tokens: 14, reasoning_output_tokens: 4}` → 1 event `{input: 16, cacheRead: 6, cacheCreation: 0, output: 14}`; the one non-JSON line that codex prints first is skipped (`skipped: 1`). New rollout record types, which the parser ignores: `token_usage_record` (one per response), `world_state`, `response_item`/`additional_tools`, `event_msg`/`thread_settings_applied`, `event_msg`/`item_completed`. `session_meta` carries `cli_version: "0.180.0"`. The live stream now also emits `tool_call` items beside `command_execution`. |
| Usage field `cache_write_input_tokens` (0.180.0) | **DEFERRED (0.180.0).** The field sits in `token_count`, `token_usage_record` and `turn.completed.usage`. It was 0 in every run, because the fake provider reports none. Whether it is a subset of `input_tokens` is not pinned and cannot be pinned offline: it needs the usage figures of a real model. `tokensFromCodexUsage` returns `cacheCreation: 0` and does not read it. |
| Hook and guard on a spawned agent's calls (0.180.0) | **CONFIRMED (0.180.0): the hook fires and the guard denies, on both paths.** First probe of this case. The parent calls `collaboration.spawn_agent {task_name: "child_probe", message, fork_turns: "none"}`, then `wait_agent`; the child, `/root/child_probe`, makes one shell call. Dumping hook: it fires for the parent's own calls with `tool_name` `collaborationspawn_agent` and `collaborationwait_agent` (namespace and name joined with no separator), `tool_input` the arguments object, the ten usual keys. It fires for the child's shell call, direct 1/1 and nested 1/1, with `tool_name: "Bash"`, `tool_input: {"command": "echo CHILD_PROBE > child_marker.txt"}` and two more keys, `agent_id` (a uuid) and `agent_type` (`"default"`). Trusted craft guard, no bypass flag, the child asks `git diff > OUT.txt`, direct 3/3 and nested 3/3: the spawn goes through, `OUT.txt` **absent**, the child gets the guard's `--no-ext-diff` reason. The child asks `git diff --no-ext-diff > ALLOWED.txt`, 1/1: present. Not covered: a child under fallback metadata (`multi_agent_v1.spawn_agent`), and a child two levels down. |

No guard is open on 0.180.0. What moved is how the tools reach the model; the hook judges the nested
call as it judged the direct one. Treat a malformed `.rules` file as fail open.

Not re-probed on 0.180.0, so each keeps the pin it has: skills by reference and the symlink fallback
(closed as a standing limitation), the marketplace and cached-manifest rows, `forceReload`, the hook
timeout and default-timeout rows, the hook exit-status row, the project-config override of the tty key,
the `unified_exec` and `shell_tool` switches, the tool shell, the `shell` argument row, the heredoc
idiom, the `cmp` rows, the comments-only and older-copy `execpolicy check` rows, and the symlinked
rules directory and the non-`.rules` file rows. `write_stdin` was probed under `codex exec` only, not
in an app-server turn or in the TUI.
````

**Step 3. The check is a count and a diff.**

| Command | Expected |
|---|---|
| `grep -c '^## Re-probe — codex-cli 0.180.0$' docs/contributing/specs/codex-poc-record.md` | 1 |
| `grep -cE '^\| .* \(0\.180\.0\) \| \*\*(CONFIRMED\|DEFERRED) \(0\.180\.0\)' docs/contributing/specs/codex-poc-record.md` | 28 |
| `grep -c 'DEFERRED (0.180.0)' docs/contributing/specs/codex-poc-record.md` | 1 |

Each matrix row has one fixed text that only its observation carries. Save the block below (without its fences) as
`$TMPDIR/tokens.txt`. Then run this loop, which prints each missing id and a count: expect `49` and no id.

```
sed -n '/^## Re-probe — codex-cli 0.180.0$/,$p' docs/contributing/specs/codex-poc-record.md > "$TMPDIR/section.md"
n=0; while read -r id token; do if grep -qF -- "$token" "$TMPDIR/section.md"; then n=$((n+1)); else echo "missing $id"; fi; done < "$TMPDIR/tokens.txt"; echo "$n"
```

```text
A1 `0.180.0-darwin-arm64`
A2 with no auth: 15 models
A3 Defaulting to fallback metadata
B1 `clock__curr_time`
B2 `gpt-5.6-sol` and `gpt-5.6-terra`: `functions`
B3 `tool_search(limit\|query)`
B4 `spawn_agent(fork_context\|items\|message\|model\|reasoning_effort)`
B5 declares the same ten parameters
B6 which does not list it, runs
B7 `tty?: boolean` leaves
C1 `tool_use_id: "call_0"`
C2 echo CM_PROBE > cm_marker.txt
C3 `tool_target_is_remote` (`false`)
D1 `from=untrusted action=write`
D2 `OUT.txt` **present** (151 B)
D3 sha256:38713365dc48
D4 `from=trusted action=noop`
D5 byte-identical (shasum)
D6 the script ends `Script failed
D7 `git diff --no-ext-diff > ALLOWED.txt` → present (151 B)
D8 ../ESCAPED_<path>.txt
D9 Enabled hooks may run without review
E1 echo WS_MARKER > ws_marker.txt
E2 the `[features]` key;
E3 with no key;
E4 the flag over a config `unified_exec_tty = true`
E5 Control, config `unified_exec_tty = true` and no flag
E6 stdin is closed for this session
F1 matchedPrefix `["git","clean"]`
F2 failed to read policy
F3 Control, no rules file, direct 1/1 and nested 1/1
F4 exec_command failed: CreateProcess
F5 the provider received no request
F6 A symlink to the committed file, 3/3
F7 no `commandExecution` item
F8 a `configWarning` notification
F9 Control, no rules file, 1/1
F10 `No warnings`
F11 `▸ Ran git clean -f`
F12 `app-server daemon pid-update-loop`
G1 `{input: 8, cacheRead: 3, cacheCreation: 0, output: 7}`
G2 `{input: 16, cacheRead: 6, cacheCreation: 0, output: 14}`
G3 `world_state`
G4 cannot be pinned offline
G5 `tool_call` items beside
H1 `collaborationspawn_agent`
H2 echo CHILD_PROBE > child_marker.txt
H3 the spawn goes through
H4 The child asks `git diff --no-ext-diff > ALLOWED.txt`, 1/1
```

### Gate

`node --test test/intention-lint-ci.test.js test/living-corpus.test.js && bash scripts/static-lints.sh`

### Commit

`docs(codex): record the 0.180.0 re-probe`

## Part 2 — the codex README guard claims

### Context

One file is edited: `adapters/codex/README.md` (262 lines today).

Ownership of this file: Part 2 owns the Configure, Install-time hook trust and Guard sections (L110 to L246). Part
3 owns the last paragraph of the Usage section (L251 to L262). Do not touch the Usage paragraph here, even though
it still says multi_agent_v1.

Keep as they are, because 0.180.0 did not observe them: L32, L48, L54 (skills and cached manifests), L121's
"(0.162.1)", L136, L178, L208, L213, L235, and L207 "Only codex exec was probed".

What reads this file, all in adapters/codex/test/native-surface.test.js:

| Pin | Lines at risk | What must stay true |
|---|---|---|
| Configure section matches /do\s+not\s+symlink/i, and the mkdir, rm, cp, cmp and test ! -L lines | L119–120 | only the version list of the sentence changes |
| whole file matches /silently no-ops\|silent no-op/i and /trust/i | L128–131 | "silently no-ops" stays in the bold sentence |
| whole file matches /--check/, /bin\/trust-hook\.js/ and /--dangerously-bypass-hook-trust/ | none edited | untouched |
| one Guard sentence holds both write_stdin and "reopens" | L200–209 | the two version marks change, no sentence is split |
| one Guard sentence holds .codex/config.toml and unified_exec_tty = true | L204–206 | untouched |
| the "Still open" bullet has no write_stdin | L210 | the new bullet goes before the write_stdin bullet, not into this one |
| whole file matches /fail open/i, /refuses?\s+to\s+start/i, /not measured/i | L216–226 | only version lists change |
| no shell line symlinks into a rules path | the new bullet | it shows no ln command |
| hygiene: no ADR, P-number, Part-number or backlog-number reference, no shell-injection form, no bare plugin-root token | the new bullet | keep its text as given |

The static lints do not read this file. prose-lint reads it in the full gate, and passes on it today.

### TDD steps

Docs only, so there is no RED entry.

- GUARD: `adapters/codex/test/native-surface.test.js`. It passes before and after: the edits change version lists and
  add one bullet, and no pin reads a version.

Edit 2.1, L120.

```old
(codex 0.162.1, re-confirmed on 0.163.0), yet it passes
```

```new
(codex 0.162.1, re-confirmed on 0.163.0 and 0.180.0), yet it passes
```

Edit 2.2, L129.

```old
live, and re-confirmed on 0.162.1 and 0.163.0: the identical run
```

```new
live, and re-confirmed on 0.162.1, 0.163.0 and 0.180.0: the identical run
```

Edit 2.3, L140. "do not rely on that across versions" stays.

```old
   login or in a CI job without a seeded, authenticated `CODEX_HOME`. On 0.161.0
```

```new
   login or in a CI job without a seeded, authenticated `CODEX_HOME`. On 0.161.0 and 0.180.0
```

Edit 2.4, L199–201: one new bullet before the `write_stdin` bullet, and two version marks.

```old
- `write_stdin` is closed by the template's `unified_exec_tty = false` (pinned on 0.163.0)
  and by the launch flag `-c features.unified_exec_tty=false` (pinned on 0.163.0). Codex refuses `tty: true` with
```

```new
- On codex 0.180.0 every bundled catalog model except `gpt-5.5` is code-mode only, this
  binding's `gpt-5.6-sol` and `gpt-5.6-terra` included. The model's shell tool is `exec`, which
  runs JavaScript and reaches the shell through a nested `tools.exec_command`. The PreToolUse
  hook does not fire for `exec` itself. It fires once for each nested `exec_command` or
  `apply_patch` call, with the same payload shape, and the guard denies on both paths. It fires
  for the shell calls of a spawned agent too, and the guard denies there as well. Not probed: an
  agent spawned under fallback metadata, and an agent that a spawned agent spawns.
- `write_stdin` is closed by the template's `unified_exec_tty = false` (pinned on 0.163.0,
  re-confirmed on 0.180.0) and by the launch flag `-c features.unified_exec_tty=false` (pinned on
  0.163.0, re-confirmed on 0.180.0). Codex refuses `tty: true` with
```

Edit 2.5, L217.

```old
  On codex 0.162.1 and 0.163.0 the outcome depends on how codex is driven: `codex exec`, this
```

```new
  On codex 0.162.1, 0.163.0 and 0.180.0 the outcome depends on how codex is driven: `codex exec`, this
```

Edit 2.6, L221–222.

```old
  0.163.0 the TUI status line also shows
```

```new
  0.163.0 and 0.180.0 the TUI status line also shows
```

Check: `grep -c '0\.180\.0' adapters/codex/README.md` gives 8.

### Gate

`node --test adapters/codex/test/native-surface.test.js && bash scripts/static-lints.sh`

### Commit

`docs(codex): re-pin the README guard claims to 0.180.0`

## Part 3 — the entrypoint names the agent namespace that the models receive

### Context

Six files:

| File | What changes |
|---|---|
| `adapters/codex/test/native-surface.test.js` | one assertion added to one test, and its title (L280–285) |
| `adapters/codex/plugins/craft-codex/skills/craft-run/SKILL.md` | the Delegation paragraph (L18–19) |
| `adapters/codex/README.md` | the last paragraph of Usage (L259). The other sections belong to Part 2 |
| `adapters/README.md` | the codex row of the binding table (L34) |
| `docs/contributing/specs/execution.md` | the first sentence of Codex binding (L137–138) |
| `CHANGELOG.md` | one line under a new Fixed heading in Unreleased |

Why. On codex 0.180.0 the catalog models that this binding names, gpt-5.6-sol and gpt-5.6-terra, get their agent
tools in the namespace `collaboration`. Under fallback metadata, where the haiku id gpt-5.4-mini runs, the
namespace is `multi_agent_v1`. `spawn_agent` exists in both. The skill names `multi_agent_v1` only.

The test to extend sits in the describe block "entrypoint skill — plugins/craft-codex/skills/craft-run/SKILL.md". It
reads the skill through the constant ENTRYPOINT_SKILL_PATH and holds two assertions, /multi_agent_v1/ and
/spawn_agent/. Both stay.

Pins on the lines this part edits:

| Reader | What must stay true |
|---|---|
| native-surface test, entrypoint block | the skill still holds multi_agent_v1, spawn_agent, skills/run/SKILL.md, the plugin-root shim, and the digit 3 on one line with "concurrent", "fan-out" or "worker"; it stays under 40 lines (22 today); its name and description frontmatter stay |
| native-surface test, hygiene loops over the codex README and the skill | no ADR, P-number, Part-number or backlog-number reference, no shell-injection form, no bare plugin-root token |
| native-surface test, Usage section | the command line that starts with codex exec keeps the tty-off flag; do not touch it |
| test/source-hygiene.test.js | reads the skill and the test titles: no run, ruling or review reference |
| test/release-discipline.test.js | the first changelog heading is Unreleased, and the top release equals the plugin version (4.4.1). A Fixed heading inside Unreleased changes neither |
| test/intention-lint-ci.test.js | reads the execution page: its frontmatter stays as it is |

No test reads a sentence of `adapters/README.md` or of the execution page. prose-lint reads the two READMEs, the skill
and the changelog in the full gate. The static lints read none of the six.

### TDD steps

**RED.** In `adapters/codex/test/native-surface.test.js`, replace the test title and add one assertion.

```old
  it('Given the entrypoint skill, when scanned, then it explicitly asks for multi_agent_v1 subagent delegation', () => {
    const sut = readFileSync(ENTRYPOINT_SKILL_PATH, 'utf8');

    assert.match(sut, /multi_agent_v1/);
    assert.match(sut, /spawn_agent/);
```

```new
  it('Given the entrypoint skill, when scanned, then it asks for subagent delegation in both agent namespaces', () => {
    const sut = readFileSync(ENTRYPOINT_SKILL_PATH, 'utf8');

    assert.match(sut, /collaboration/);
    assert.match(sut, /multi_agent_v1/);
    assert.match(sut, /spawn_agent/);
```

Run `node --test adapters/codex/test/native-surface.test.js` before any other edit. Expected: this one test fails,
because the skill names `multi_agent_v1` only and holds no `collaboration` (`grep -c collaboration` on it gives 0).
Every other test passes.

**GREEN.** In `adapters/codex/plugins/craft-codex/skills/craft-run/SKILL.md`. The fan-out sentences stay.

```old
Delegation: explicitly ask for `multi_agent_v1` subagent delegation — spawn phase
workers with `spawn_agent` rather than working sequentially. The usable concurrent
```

```new
Delegation: explicitly ask for subagent delegation — spawn phase workers with
`spawn_agent` rather than working sequentially. It sits in the `collaboration` namespace
on catalog models and in `multi_agent_v1` under fallback metadata; use the one your tool
list carries. The usable concurrent
```

Run the same test file again. Expected: all green.

- GUARD: the line-budget, fan-out and hygiene tests of the same file pass: the skill grows from 22 to 24 lines.

**REFACTOR.** Align the pages that describe the delegation.

In `adapters/codex/README.md`, L259.

```old
must supply itself — an explicit ask for `multi_agent_v1` subagent delegation, since
```

```new
must supply itself — an explicit ask for subagent delegation through `spawn_agent` (namespace
`collaboration` on catalog models and `multi_agent_v1` under fallback metadata, codex 0.180.0), since
```

In `adapters/README.md`, L34. The 0.163.0 count later in the row stays.

```old
local marketplace via `multi_agent_v1` subagent dispatch;
```

```new
local marketplace via `spawn_agent` subagent dispatch;
```

In `docs/contributing/specs/execution.md`, L137–138. The two facts below it stay.

```old
`spawn` dispatches via the `multi_agent_v1` namespace (`spawn_agent`, `send_input`, `wait_agent`,
`resume_agent`, `close_agent`). Two facts are non-obvious and load-bearing:
```

```new
`spawn` dispatches via `spawn_agent`: in the `collaboration` namespace on the catalog models this
binding names, in `multi_agent_v1` under fallback metadata (codex 0.180.0). Two facts are non-obvious
and load-bearing:
```

In `CHANGELOG.md`.

```old
## [Unreleased]

## [4.4.1] - 2027-01-01
```

```new
## [Unreleased]

### Fixed
- The codex `craft-run` entrypoint now names the agent namespace that codex 0.180.0 gives its catalog models. It named only `multi_agent_v1`, which those models do not receive.

## [4.4.1] - 2027-01-01
```

### Gate

`node --test adapters/codex/test/native-surface.test.js test/release-discipline.test.js test/source-hygiene.test.js test/intention-lint-ci.test.js && bash scripts/static-lints.sh`

### Commit

`fix(codex): name the agent namespace that catalog models receive`

## Part 4 — the gate, model and telemetry pages

### Context

Three files:

| File | What changes |
|---|---|
| `docs/contributing/specs/gate.md` | a date (L301–302), one sentence on code mode (L352), one false statement (L375–378) |
| `docs/contributing/specs/model.md` | the effect of fallback metadata, which is backwards today (L115–119) |
| `docs/contributing/specs/telemetry.md` | the rollout envelope, stale today (L214–222), and the cache field (L241) |

Facts behind the edits:

- A trusted guard denies and allows in a headless run with no bypass flag, so the gate page is wrong to require one.
- Fallback metadata is where multi_agent_v1 appears, and apply_patch is what goes. The model page says the reverse.
- The parser in engine/src/observability/adapters/codex/telemetry.js already reads both envelopes: turn.completed of the
  live stream, and event_msg with token_count of the persisted rollout. It returns cacheCreation 0. No code changes.

Each page opens with a subjects frontmatter. Leave it untouched.

What reads these files:

| Reader | What must stay true |
|---|---|
| test/model-retry-token.test.js | reads the Resolution order and Transient-overload retry bullets of the model page, and bans the retired degrade phrases in the whole page. Neither bullet is in the Codex section; the new text has none of those phrases |
| test/intention-lint-ci.test.js | the three pages keep valid frontmatter |
| test/docs-history.test.js | follows the committed history of the telemetry page; an edit in place keeps it |
| static lints, prose-lint | neither reads the specs folder |

"Four statements ship here unsoftened" stays right: the fourth bullet is replaced, not removed.

### TDD steps

Docs only, so there is no RED entry.

- GUARD: `test/model-retry-token.test.js` and `test/intention-lint-ci.test.js`. They pass before and after, because no
  edit touches a pinned bullet or a frontmatter.

Edit 4.1, `docs/contributing/specs/gate.md` L301–302.

```old
  (offline probe 2026-10-18, 0.162.1; the template key and the flag re-confirmed 2026-10-22 on
  0.163.0).
```

```new
  (offline probe 2026-10-18, 0.162.1; the template key and the flag re-confirmed 2026-10-22 on
  0.163.0 and 2027-01-01 on 0.180.0, for a direct and a nested call).
```

Edit 4.2, same file, the end of the **tool-guard** paragraph of the Codex section (L351–352).

```old
`apply_patch` payload shape, an absent `cwd` — is treated as fail-closed, denying rather than
guessing.
```

```new
`apply_patch` payload shape, an absent `cwd` — is treated as fail-closed, denying rather than
guessing. On 0.180.0 the catalog models call the shell from inside an `exec` script: the hook fires
for the nested call, not for `exec`.
```

Edit 4.3, same file, the fourth statement.

```old
- Hook enforcement costs `--dangerously-bypass-hook-trust`, which is required for headless
  automation to clear the trust prompt and emits a visible warning item every run. That trade —
  a denying guard in exchange for a bypassed trust prompt — is this binding's central posture.
```

```new
- Hook enforcement depends on a one-time trust step (`adapters/codex/bin/trust-hook.js`): an
  untrusted hook silently does nothing. Once trusted, a headless run needs no bypass flag
  (re-confirmed 2027-01-01 on 0.180.0). `--dangerously-bypass-hook-trust` lets every enabled hook
  run without review for that invocation and emits a warning item every run, so the binding does
  not pass it by default.
```

Edit 4.4, `docs/contributing/specs/model.md` L115–119.

```old
metadata with a warning **and changes which tools are registered**, potentially dropping
`multi_agent_v1` and silently collapsing fan-out to sequential. That is why the tier map fails
loud on an unknown tier rather than falling back quietly, and why the committed ids are
cross-checked against the auth-free catalog rather than assumed.
```

```new
metadata with a warning **and changes which tools are registered**: on 0.180.0 `apply_patch` is
gone and the agent tools arrive as `multi_agent_v1` instead of `collaboration`. That is why the
tier map fails loud on an unknown tier rather than falling back quietly, and why the committed ids
are cross-checked against the auth-free catalog rather than assumed. One committed id fails that
check: `gpt-5.4-mini` (haiku) is not in the bundled catalog of 0.162.1 or 0.180.0, so that tier runs
on fallback metadata.
```

Edit 4.5, `docs/contributing/specs/telemetry.md` L214–222.

```old
whose envelope-shaped parser also reads a persisted rollout file sharing the same shape:

- **Envelope, not location, shaped**: the parser matches a `turn.completed` line wherever it
  appears in the stream rather than assuming a fixed position, because whether the *persisted*
  rollout `.jsonl` (what `--source codex` actually reads) carries the same envelope as the *live*
  `codex exec --json` stream (where the envelope is confirmed) is an open question — no local
  rollout history existed to read at implementation time. A shape mismatch fails safe: zero
  events, never a wrong count.
```

```new
whose envelope-shaped parser also reads a persisted rollout file, which carries another envelope:

- **Envelope, not location, shaped**: the parser matches a usage record wherever it appears rather
  than assuming a fixed position. The *live* `codex exec --json` stream carries `turn.completed`.
  The *persisted* rollout `.jsonl` (what `--source codex` actually reads) carries
  `event_msg`/`token_count`, and the parser reads its `info.last_token_usage`, never the cumulative
  total (pinned by `engine/test/fixtures/codex/real-rollout.jsonl`; rollouts written by codex 0.180.0
  parse the same way). A shape mismatch fails safe: zero events, never a wrong count.
```

Edit 4.6, same file, L241.

```old
- **Cache fields**: `cacheCreation` is always `0` — Codex has no pinned cache-write equivalent.
```

```new
- **Cache fields**: `cacheCreation` is always `0`. Codex 0.180.0 reports `cache_write_input_tokens`,
  but whether it is a subset of `input_tokens` is not pinned, so the parser does not read it.
```

### Gate

`node --test test/intention-lint-ci.test.js test/model-retry-token.test.js && bash scripts/static-lints.sh`

### Commit

`docs(specs): align the codex gate and telemetry pages with 0.180.0`

## Part 5 — the source and fixture comments

### Context

Two files, comments only:

- `adapters/codex/src/git-guard-adapter.js`: the file header (L7–9), the comment above CODEX_TOOL_NAMES (L23), the
  comment above bridgeExecutedCommand (L66–70).
- `adapters/codex/test/fixtures/pre-tool-use-payload.js`: the comment above preToolUseBash (L5–6).

No statement, constant or export changes. The JSON fixture beside the second file stays the 0.162.1 capture.
adaptCodexEvent destructures tool_name, tool_input and cwd only, so the new payload keys reach no code and get no test.

What reads these files:

| Reader | What must stay true |
|---|---|
| adapters/codex/test, 763 tests today | the same count, all green. No test reads a comment |
| test/source-hygiene.test.js | no run, ruling, part or review reference, no home-rooted path |
| stub-lint (full gate) | reads the source file: no stub word in the new comments |
| static lints, intention-lint, prose-lint | none of them reads these files |

### TDD steps

No behaviour changes, so there is no RED entry.

- GUARD: the tests of adapters/codex/test. They pass before and after, because only comments change.

Edit 5.1, `adapters/codex/src/git-guard-adapter.js` L7–9.

```old
 * a request-body tool list — the tool surface varies by model (an unknown model id can drop
 * `apply_patch` entirely, and `gpt-5.6-sol` sends no `tools` key at all), so
 * the hook payload is the only surface present across every model case.
```

```new
 * a request-body tool list — the tool surface varies by model (an unknown model id can drop
 * `apply_patch` entirely, and a code-mode model such as `gpt-5.6-sol` sends no `tools` key and
 * calls the shell from inside an `exec` script), so the hook payload is the only surface present
 * across every model case.
```

Edit 5.2, same file, L23.

```old
// tool_search, request_user_input, the multi_agent_v1 verbs, the goal verbs)
```

```new
// tool_search, request_user_input, the collaboration and multi_agent_v1 verbs, the goal verbs)
```

Edit 5.3, same file, L66–69. The rest of the last line stays.

```old
// fail-closed verdict. The payload was captured on codex 0.162.1 (key set re-confirmed on
// 0.163.0) and is still Claude-shaped; it additionally carries `model`, `permission_mode`,
// `tool_use_id`, `turn_id`, `session_id`, `transcript_path` and
// `hook_event_name`; they are additive and ignored
```

```new
// fail-closed verdict. The payload was captured on codex 0.162.1 (key set re-confirmed on
// 0.163.0 and 0.180.0) and is still Claude-shaped; it additionally carries `model`,
// `permission_mode`, `tool_use_id`, `turn_id`, `session_id`, `transcript_path` and
// `hook_event_name`, an apply_patch call `tool_target_is_remote`, and a call of a spawned agent
// `agent_id` and `agent_type`; they are additive and ignored
```

Edit 5.4, `adapters/codex/test/fixtures/pre-tool-use-payload.js` L5–6.

```old
// 0.163.0), with its command replaced.
```

```new
// 0.163.0 and 0.180.0), with its command replaced.
```

Check: `git diff --no-ext-diff -U0 -- adapters/codex/src adapters/codex/test/fixtures` shows comment lines only.

### Gate

`node --test adapters/codex/test/*.test.js test/source-hygiene.test.js && bash scripts/static-lints.sh`

### Commit

`docs(codex): re-confirm the payload pins on 0.180.0`

## Part 6 — the backlog

### Context

One file is edited: `BACKLOG.md`. Two entries gain a dated re-confirmation and keep their status (the malformed-rules
entry stays "treat as fail open", the hook-trust entry stays MITIGATED). The group B lead gains one paragraph.

No heading is added and no follow-up entry is filed.

What reads this file:

| Reader | What must stay true |
|---|---|
| scripts/backlog-lint.sh, in the static lints, and test/backlog-lint.test.js | the headings Status, Candidate phases, Parked, Condition-gated and Closed stay |
| test/intention-lint-ci.test.js | the file stays valid for intention-lint |
| prose-lint (full gate) | reads it, and passes on it today |

No test reads a sentence of it. Older dated paragraphs are history: do not touch them, except the heading sentence of
the malformed-rules entry.

Part 1 must be committed first: three texts below cite its section by title.

### TDD steps

Docs only, so there is no RED entry.

- GUARD: `test/backlog-lint.test.js` and `test/intention-lint-ci.test.js`. They pass before and after, because no heading
  and no frontmatter changes.

Edit 6.1, the hook-trust entry: a new bullet after its last one (L1502), before the blank line.

```old
  `--no-ext-diff` reason). Idempotence and ALLOW were not re-run. The fail-open is still
  unchanged codex behaviour, so the entry stays MITIGATED, not closed.
```

```new
  `--no-ext-diff` reason). Idempotence and ALLOW were not re-run. The fail-open is still
  unchanged codex behaviour, so the entry stays MITIGATED, not closed.
- **Re-confirmed 2027-01-01 on codex 0.180.0 (codex-reprobe-2027-01).** Each case ran on a direct
  call and on a call nested in a code-mode `exec` script. Untrusted, `git diff > OUT.txt` ran
  (`OUT.txt` 151 B, 3/3 per path) with zero hook or warning items. `bin/trust-hook.js` wrote trust
  (the same `sha256:38713365…` hash), `--check` reported trusted/noop, and a re-run left
  `config.toml` byte-identical. Trusted, the same command was blocked (`OUT.txt` absent, 3/3 per
  path) and `git diff --no-ext-diff` ran. The fail-open is still unchanged codex behaviour, so the
  entry stays MITIGATED, not closed.
```

Edit 6.2, the malformed-rules entry: a new paragraph after its 0.163.0 one (L261–263).

```old
command still runs. With the committed rules every path blocks. Treat a malformed rules file
as fail open. Evidence: `docs/contributing/specs/codex-poc-record.md`,
*Re-probe — codex-cli 0.163.0*.
```

```new
command still runs. With the committed rules every path blocks. Treat a malformed rules file
as fail open. Evidence: `docs/contributing/specs/codex-poc-record.md`,
*Re-probe — codex-cli 0.163.0*.

**Re-probe on 0.180.0 (2027-01-01): unchanged on every surface.** Same ground truth, driven by an
offline fake provider with no sign-in. `codex exec` refuses to start (3/3). The app-server
thread/turn path emits the same `configWarning` and `git clean -f` deletes `VICTIM.txt` (3/3 on a
direct call, 3/3 on a nested one). The interactive TUI fails open through its daemon, with the same
status-line warning (3/3, direct call). With the committed rules every path blocks. Treat a
malformed rules file as fail open. Evidence: `docs/contributing/specs/codex-poc-record.md`,
*Re-probe — codex-cli 0.180.0*.
```

Edit 6.3, the heading sentence of that entry (L230–232), and the group B lead paragraph before it.

```old
**Malformed `.rules` execpolicy — treat as fail open: on 0.162.1 and 0.163.0 the app-server path
fails open and `codex exec` refuses to start — recorded 2026-07-21, re-probed 2026-10-15 and
2026-10-22**
```

```new
Delivered 2027-01-02 (codex-reprobe-2027-01): the codex binding is re-pinned on codex 0.180.0. Every
guard claim holds: hook trust, the trusted deny and allow, `write_stdin` closed by the key and the
flag, and the rules on all three surfaces. The catalog models except `gpt-5.5` are now code-mode
only: the shell is reached through a call nested in `exec`, and the hook fires for that call, as it
does for the shell calls of a spawned agent. The entrypoint skill now names the `collaboration`
namespace those models receive. Record: `docs/contributing/specs/codex-poc-record.md`,
*Re-probe — codex-cli 0.180.0*. A malformed rules file is still treated as fail open.

**Malformed `.rules` execpolicy — treat as fail open: on 0.162.1, 0.163.0 and 0.180.0 the app-server
path fails open and `codex exec` refuses to start — recorded 2026-07-21, re-probed 2026-10-15,
2026-10-22 and 2027-01-01**
```

Then the stale-claim sweep, over the whole change:

| Command | Expected |
|---|---|
| `grep -rln 'multi_agent_v1' adapters docs/contributing/specs` | the guard adapter, its native-surface test, the entrypoint skill, the codex README, the execution page, the model page and the record, and nothing else |
| `grep -L 'collaboration' <those seven files>` | no output: each one names both namespaces |

### Gate

`node --test test/backlog-lint.test.js test/intention-lint-ci.test.js && bash scripts/static-lints.sh`

### Commit

`docs(backlog): record the 0.180.0 codex re-probe`
