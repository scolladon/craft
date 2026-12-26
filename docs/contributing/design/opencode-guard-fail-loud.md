# Design — opencode-guard-fail-loud

> Brief: the opencode git guard allows a shell call whose command it cannot read; make it refuse that call.
> Status: draft → self-reviewed ×2

## Context

`adapters/opencode/plugins/git-guard.ts` is the only consumer of `decideGuard(input, output)` in
`adapters/opencode/src/git-guard-adapter.js`. It throws `new Error(v.reason)` on a block.
`commandFromToolEvent` reads `output?.args?.command ?? input?.args?.command ?? ''`, and the shared
predicate allows `''`. It also allows a value that is not a string. So an unreadable call passes.

Verdicts of the current code (run against the worktree):

| `input` | `output` | Today | Wanted |
|---|---|---|---|
| `{tool:'bash'}` | `{args:{command:'git diff HEAD~1'}}` | block | block |
| `{tool:'bash'}` | `{args:{cmd:'git diff HEAD~1'}}` | allow | **block** |
| `{tool:'bash'}` | `{}` | allow | **block** |
| `{tool:'bash'}` | `{args:{command:…}}` with `42`, `null`, `{}`, `['git','diff']` or `''` | allow | **block** |
| `{tool:'bash', args:{command:'ls'}}` | `{args:{cmd:'git diff'}}` | allow (the fallback masks the executed args) | **block** |
| `undefined`, or no string `tool` | no readable command | allow | **block** |
| `{tool:'bash'}` | `{args:{command:'  '}}` | allow | allow |
| `{tool:'read'}` | `{args:{filePath:'x'}}` | allow | allow |
| `{tool:'srv_exec'}` | `{args:{command:'git diff'}}` | block | block |
| `{tool:'srv_exec'}` | `{args:{command:['git','diff']}}` | allow | allow |

Constraints: DOCTRINE D-1 (an input the guard does not model fails closed, with a fixed reason) and
D-2 (close the class, keep no fallback). R-222 fixes the mechanism: a throw from
`tool.execute.before`. R-267 keeps the predicate a re-export of the engine module. Sibling adapters
may not import one another (`test/architecture-boundaries.test.js`).

## Requirements

1. A `bash` call whose `output.args.command` is not a non-empty string is blocked.
2. An event with no tool name and no readable command is blocked.
3. A named tool other than `bash` with no readable command is allowed, whatever its other args.
4. A readable command is judged by the shared predicate for every tool, as today.
5. Only `output.args` is read. `input.args` never supplies the command.
6. Every block made by the adapter carries a non-empty reason that tells the model what to send.

## Design

### Live pin: opencode 1.19.6 (2026-12-26)

Method: the real binary, `opencode run`, in a throwaway project with throwaway `HOME` and XDG
folders, an empty inherited environment and no credentials. The sandbox refuses to bind a port, so
there was no local SSE server. A throwaway plugin replaced `fetch` inside the opencode process,
returned scripted OpenAI-compatible SSE tool calls, and dumped each hook payload. No model was
called.

| Scripted tool call | `tool.execute.before` received | Then, with no throw |
|---|---|---|
| `bash {"command":"echo hi"}` | `{tool:'bash',sessionID,callID}`, `{args:{command:'echo hi',…}}` | runs |
| `bash {}` | same `input`, `{args:{}}` | schema error `Missing key at ["command"]` |
| `bash {"cmd":"echo hi"}` | `{args:{cmd:'echo hi'}}` | same schema error |
| `bash {"command":null}` / `42` | the raw value | schema error `Expected string` |
| `bash {"command":""}` | `{args:{command:''}}` | spawn error, nothing runs |
| `bash {"command":"  "}` | `{args:{command:'  '}}` | runs, no output |
| `Bash {"command":"echo hi"}` | `tool:'bash'` (name repaired before the hook) | runs |
| `shell {…}` (unknown tool) | `tool:'invalid'`, `{args:{tool,error}}` | invalid-tool message |
| custom `mytool {"command":"git diff"}` | `tool:'mytool'`, `{args:{command:'git diff'}}` | runs |
| `read {"filePath":…}` | `tool:'read'`, `{args:{filePath}}` | runs |

| Hook throws | Effect |
|---|---|
| `new Error('REASON-X')` | the tool does not run; the model's tool result is exactly `REASON-X` |
| `new Error(undefined)` | the tool does not run; the tool result is `Error` |

What this establishes:

- The shape pinned on 1.18.3 still holds. `input` never held `args` in `before`; it does in `after`.
- The hook fires **before** schema validation. An unreadable call reaches the guard today. On 1.19.6
  opencode then rejects it, so the hole is not exploitable there: it opens if the executed field is
  renamed.
- The guard's reason replaces opencode's schema message, so it must name the missing field.
- A throw of any kind denies. The adapter needs no `try`/`catch` to fail closed.

Read in the strings of the 1.19.6 binary, not exercised: MCP tools and the `task` tool trigger the
same hook with `{args}`, and `task` has an optional `command` argument. Not verified: the TUI, and
any version between 1.18.3 and 1.19.6.

### The rule

```
            output.args.command
                    |
        non-empty string? --yes--> shared predicate
                    | no
     named tool other than bash? --yes--> allow
                    | no
              block + reason
```

Example: `bash {cmd:'git diff'}` has no readable command and is `bash`, so it is blocked.
`read {filePath:'x'}` has none either and is a named other tool, so it is allowed.

```js
const SHELL_TOOL = 'bash';
const REASON_UNREADABLE_CALL =
  'craft: guard could not read the shell call (`command` must be a non-empty string) — denied fail-closed';

const isNonEmptyString = value => typeof value === 'string' && value.length > 0;
const isOtherTool = tool => isNonEmptyString(tool) && tool !== SHELL_TOOL;

export function decideGuard(input, output, guard = gitGuardPredicate) {
  const command = output?.args?.command;
  if (isNonEmptyString(command)) return guard(command);
  return isOtherTool(input?.tool) ? { block: false } : { block: true, reason: REASON_UNREADABLE_CALL };
}
```

`commandFromToolEvent` is removed: only its own tests call it, and its `''` result is the hole. The
plugin code does not change. The version pins in the comments of both files gain 1.19.6. A throwing
predicate propagates through the async hook, which denies the call with the predicate's message.

### Known limit

If a release renames both the shell tool and its command field, the call looks like any other tool
and is allowed. No observable property separates it from a custom tool. A rename of the tool alone is
still judged (requirement 4). A rename of the field alone is blocked (requirement 1).

### Documentation effects

- `docs/contributing/specs/gate.md`, "opencode binding": drop the `commandFromToolEvent` and
  `input.args.command` text; state the rule, the reason, the 1.19.6 pin and the known limit.
- `docs/contributing/specs/opencode-poc-record.md`: a dated 1.19.6 re-confirmation of the hook shape,
  the hook-before-validation order and the throw surface. The 1.18.3 verdict stays as measured.
- `BACKLOG.md`, "opencode-binding follow-ups": close (b); (a) stays open; (c) stays open with its
  text corrected. `engine/stryker.conf.json` mutates `git-guard-adapter.js` and
  `git-guard-predicate.js`; `craft-root.js`, `model-tier-map.js` and `probe.js` are not mutated.
- `CHANGELOG.md`, `[Unreleased]`: a `### Fixed` entry.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Which calls must carry a command | (a) `bash`, and any event with no tool name; (b) `bash` only; (c) every tool not on a known list | (a) | (c) breaks every MCP and custom tool. (b) allows an event the guard cannot identify. Live, every dumped event named its tool, so (a) refuses nothing valid. Trade-off: unmodelled-input -> fail-closed. Basis: DOCTRINE(D-1), PRECEDENT(R-899). |
| 2 | A tool other than `bash` that carries a string `command` | (a) keep judging it; (b) judge `bash` only | (a) | (b) weakens today's guard and opens a hole if the shell tool is renamed. An array stays allowed on such a tool: its meaning is the tool's own. Trade-off: other-tool-command -> keep-judging. Basis: DOCTRINE(D-1), PATTERN(adapters/opencode/src/git-guard-adapter.js). |
| 3 | What counts as unreadable | (a) not a string, or empty; (b) also whitespace-only | (a) | A whitespace-only command is readable, and live it does nothing. (a) is the `isNonEmptyString` test of the codex and cursor adapters. An empty command never runs live, so blocking it costs nothing. Trade-off: unreadable-command -> not-a-non-empty-string. Basis: PATTERN(adapters/codex/src/git-guard-adapter.js, adapters/cursor/src/cursor-guard-adapter.js). |
| 4 | The `input.args.command` fallback | (a) delete it; (b) use it only when `output.args` is absent; (c) keep it | (a) | It masks an unreadable executed command (proven above), and live `input` has no `args`. (b) keeps a branch no observed release reaches. Trade-off: compatibility-fallback -> delete. Basis: DOCTRINE(D-2). |
| 5 | The fail-closed shape | (a) a local early return with a fixed reason; (b) copilot's throw, catch and reason builder; (c) a shared engine helper | (a) | A throw from the hook already denies (pinned), so a catch adds nothing. (b) duplicates about 20 lines, as adapters may not import one another. (c) changes sibling adapters for a two-line rule. The reason is never empty, unlike the codex and cursor shape. Trade-off: fail-closed-shape -> local-early-return. Basis: DOCTRINE(D-1), PRINCIPLE(YAGNI/KISS). |

## Test strategy

Unit tests in `adapters/opencode/test/git-guard-adapter.test.js`, written red first:

- The `commandFromToolEvent` suite goes. Its live-shape case stays covered by the spy test of
  `decideGuard`.
- Inverted: `bash` with `{}` blocks; `undefined, undefined` blocks. Each asserts the exact reason.
- New blocks: `bash` with `{args:{cmd}}`, and with `command` equal to `null`, `42`, `['git','diff']`
  and `''`; an empty and a non-string `tool`; the masking row (`input.args.command` clean,
  `output.args` unreadable).
- New allows: `read` with `{args:{filePath}}`; `task` with no `command`; another tool with an array
  `command`; `bash` with `'  '`.
- New: another tool with `command: 'git diff'` blocks through the predicate.
- New: an event with no tool name and a readable `git diff` reaches the predicate.
- The spy guard is not called on an unreadable call.

One test imports `plugins/git-guard.ts` and calls the hook: an unreadable `bash` call rejects with
the reason, and `read` resolves. The plugin is the enforcing step and has no test today. Node's type
stripping loads the file as it is (checked on 22.22.3; the engine range starts at 22.18.0).

Mutation: both guard files are already in `engine/stryker.conf.json`. No parser changes, so there is
no property test.

## Out of scope

- The shared engine predicate and the codex, copilot and cursor adapters: their behaviour does not change.
- Backlog parts (a) and (c): neither trigger fired.
- A CI-gated live opencode run: refused by R-226.
