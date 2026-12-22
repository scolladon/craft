# Design — default-compact-boundaries

> Brief: make `compact` the default phase-boundary mode, now that one real run has passed in it.
> Status: draft → self-reviewed ×2

## Context

The boundary modes come from [phase-boundary](phase-boundary.md). That feature is unreleased: it
sits in `CHANGELOG.md` `[Unreleased]`, after 2.1.0.

R-767 keeps the default at `continue` until one real run passes in `compact`. D-20 is the rule
behind it. The run happened: tsgit `merge-conflict-over-ignored-directory`, 2026-12-19 to
2026-12-22, merged as tsgit PR #375 (`dd216dcf`). Its ledger, as quoted in the brief:

| Boundary before | Outcome |
|---|---|
| `implementation` | `compacted 216770->40588` |
| `review` | `compacted 673147->40342` |
| `validation` | `compacted 322437->42937` |

**Code today.** One constant does two jobs in `engine/src/boundaries.js`:

| Line | Use of `DEFAULT_BOUNDARY_MODE` | Meaning |
|---|---|---|
| 74 | `flagMode ?? manifestMode ?? DEFAULT_BOUNDARY_MODE` | the default |
| 85 | `if (mode === DEFAULT_BOUNDARY_MODE) return …` with no record line | the `continue` mode is silent |

`engine/src/pipeline-resolve-main.js` (lines 282 and 346) is the only production caller.
`manifest-pipeline-edits.js` imports only `BOUNDARY_MODES`.

**Rulings that stay as they are.** R-768 (`cross`), R-769 (once-only claim), R-770 (no ack, walk on
in the same turn), R-771 (120000 floor), R-772 (`YIELDED`), R-773 (one `SESSION:` line per session).
R-734 fixes how a reversed ruling is written.

## Requirements

- **R1.** No flag and no `pipeline.boundaries` resolves to `compact`, with the line
  `BOUNDARIES: compact before=<s1>,<s2>,<s3>` in `record[]`.
- **R2.** `--boundaries continue` and `pipeline.boundaries: continue` give today's `continue` run:
  no `BOUNDARIES:` line, no `SESSION:` line, no stop, no extra call.
- **R3.** The flag still beats the manifest, and a bad value in either still exits 2.
- **R4.** A headless run (`claude -p`, SDK) never ends its turn at a `compact` boundary. It crosses
  with `not compacted: no boundary mod answered` and walks on.
- **R5.** A driven or relayed background session needs nobody at a boundary on the normal path: the
  mod starts the next turn. The failure cases where it would wait are listed in Design, section 2.
- **R6.** Below 120000 tokens the run continues uncompacted, and the ledger says so.
- **R7.** A binding with no mod, or with no session id, walks on.
- **R8.** The guide gives one copyable line that keeps the old behaviour.

## Design

### 1. Split the two jobs of the constant

```js
const SILENT_BOUNDARY_MODE = 'continue';
export const DEFAULT_BOUNDARY_MODE = 'compact';
// resolveBoundaryMode: unchanged, falls back to DEFAULT_BOUNDARY_MODE
// applyBoundaries:
if (mode === SILENT_BOUNDARY_MODE) return { ...resolution, boundaries };
```

Changing only the constant inverts the record line. Measured on a throwaway copy:

| Change | Engine tests that turn red |
|---|---|
| constant only | 5: the two default pins, plus three on the record line, in both `compact` and `continue` |
| constant and split identity | 2: the two default pins |

With the constant alone, the adapter and scenario tests already stay green. No golden output or
eval fixture holds the default.

### 2. What each kind of session does under the new default

```
append BOUNDARY(<q>): compact
  ├─ BOUNDARY-ACK in the result → end the turn → mod compacts (or skips under 120000) → mod submits → cross
  └─ no ack                     → cross "not compacted: no boundary mod answered" → same turn
```

The mod acks only when `mayCompact` holds (`hooks/progress/boundary.ts`): a pending `compact`
boundary, the ledger's last `SESSION:` id equal to this session, and entrypoint exactly `cli`.

| Session | Acks | Stops or waits |
|---|---|---|
| Interactive, mods on | yes | ends a turn, then resumes by itself |
| Interactive, mods off | no | no |
| `claude -p`, SDK | no: entrypoint is not `cli` | no |
| Driven or relayed, `claude --bg` | yes: entrypoint is `cli` | ends a turn, then resumes by itself |
| Driven through `claude -p` | no | no |
| Codex, Copilot, Cursor, OpenCode, Antigravity, following `skills/run/SKILL.md` | no mod | no |
| `adapters/pi` `run.js` | does not read `boundaries` | no |

Under 120000 tokens an acked session still ends its turn. The mod then submits
`not compacted: context <n> below 120000` and the run goes on. The compaction is skipped, not the
turn end.

**Pinned: a nested headless session is not mistaken for `cli`.** Interactive sessions export
`CLAUDE_CODE_ENTRYPOINT=cli` to their children. If a child `claude -p` kept it, the mod would ack,
the process would end with the turn, and the run would stop in silence. It does not keep it.
Claude Code 2.1.355, throwaway config dir, a `SessionStart` hook printing the variable, two runs each:

| Launch | Inherited value | Value seen by the hook |
|---|---|---|
| `claude -p` | `cli` | `sdk-cli` |
| `claude -p` | unset | `sdk-cli` |
| `claude --input-format stream-json --output-format stream-json` | `cli` | `sdk-cli` |
| same | `sdk-ts` | `sdk-ts` |
| same | unset | `sdk-cli` |

**Where an acked session would wait.** Each case needs a failure or a person.

| Case | What shows | What continues the run |
|---|---|---|
| `$.prompt.submit` is refused 40 times, 250 ms apart | stall text on the status line | any message |
| A person interrupts the stop turn | stall text on the status line | any message |
| The mod is replaced by one with a new `SHAPE` between the ack and the turn end | the stop turn's final message | any message |
| The process dies between the turn end and the submit | nothing; the ledger ends on `BOUNDARY(<next>): compact` | `/craft:run --join <run-id>` in a new session |

`docs/contributing/specs/driver.md` already tells a driver to wait for `status`, and to send any
message to a session stalled on that last record. A `continue` run has no boundary stop, so the
default does add these cases to driven `--bg` runs. That is decision candidate 2.

`/loop /craft:run` was not probed. A boundary now ends a turn inside a pass. To check it: one
self-paced loop on a stub run with one boundary, then see whether the loop still starts its next pass.

### 3. No session id

Other bindings may have no `$CLAUDE_CODE_SESSION_ID`. Run in a throwaway repository with it unset:

| Step | Result |
|---|---|
| `append` of `SESSION: ` | exit 0, an empty line is written |
| `append` of `BOUNDARY(…)`, then `cross … no boundary mod answered` | exit 0 both |
| `run-state` | `sessions: []`, `lastSession: null`, warning `malformed SESSION record: SESSION: ` |

Nothing stops. Done sees an empty `sessions[]` and makes its single metrics call. The warning is
false: the rebuild step already treats "a session that has no id" as a normal case. Until now it
needed an opt-in; the default makes it appear at each rebuild in such a binding. That is candidate 3.

The empty line must stay in the Join call. Without it, `lastSession` would remain the old session's
id, and a joiner with no id would read its own run as held by another session.

### 4. Text to change

| File | Change |
|---|---|
| `docs/guides/customizing.md` 463-484 | "This is the default." moves to the `compact` row. The two examples show `continue`, since pinning `compact` is now redundant. Add the line below. Say an interactive or background session continues by itself. |
| `CHANGELOG.md` line 18 | default sentence, per candidate 4 |
| `docs/contributing/design/phase-boundary.md` 76-77, 141, 651 | bindings without the mod now resolve to `compact` and walk on; the default is `compact`. DC-1 stays: it records the choice made then. |
| `skills/run/SKILL.md` | No default is stated. Line 950, "every `continue` run", also covers a session with no id. |
| `docs/contributing/RULINGS.md`, `DOCTRINE.md`, `README.md` rulings count | per candidate 1, one commit |

`docs/contributing/specs/*` states no default. `docs/contributing/plan/phase-boundary.md` is a dated
record and stays.

The copyable line for the guide, for the frontmatter of `.claude/workflow.md`:

```yaml
pipeline: { boundaries: continue }
```

Checked on the changed copy: `manifest-lint` exits 0, the mode is `continue`, there is no
`BOUNDARIES:` line, and `--boundaries split` still wins. The guide also says that a manifest with a
`pipeline:` key already takes `boundaries: continue` under it. For one run: `--boundaries continue`.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | How the register records the flip | (a) a new ruling for the default, R-767 marked `Superseded by R-775: the default mode…`, and D-20's evidence moved to R-775 in the same commit; (b) a new ruling only, R-767 unmarked | (a) | R-767 says "default to `continue`", which stops being true. With (b) two live lines disagree. Both pass `rulings-lint`. With (a), `doctrine-lint` fails until D-20 cites R-775, and `skills/decisions/SKILL.md` "Reversal" asks for that move. The scope names only the default, so the flag and the key stay settled. |
| 2 | Default for a driven run (`CRAFT_DRIVER_STATE` set) | (a) `compact`, like any run; (b) `continue` when driven and neither flag nor manifest names a mode, chosen by the run skill | (a) | The brief asks for `compact` with no flag, and also that a driven run never waits. On the normal path (a) meets both: the 2026-12-15 `--bg` check compacted and resumed alone. (a) keeps the failure cases of section 2. (b) removes them, but adds a second default and gives up the saving in unattended runs. |
| 3 | The empty `SESSION:` line | (a) `SESSION_RE` in `engine/src/run-state.js:32` accepts an empty id, read as `null` with no warning; (b) the run skill skips the line at §0 step 4 when the id is empty; (c) leave the warning | (a) | One regex covers step 4 and Join. (b) cannot apply to Join, so the two calls would differ. (c) shows a false warning at each rebuild. |
| 4 | Changelog form | (a) edit the unreleased bullet: `compact` is the default, `continue` keeps the 2.1.0 behaviour; (b) (a) plus a `### Changed` line saying that runs now compact at boundaries by default | (b) | The mode is new, but the change of behaviour reaches every 2.1.0 user who sets nothing. They look for it under Changed. |

## Test strategy

| File | Change |
|---|---|
| `engine/test/boundaries.test.js:132` | neither flag nor manifest gives `compact` |
| `engine/test/boundaries.test.js:171,183` | keep unchanged: they pin the record line for `compact` and its absence for `continue` |
| `engine/test/boundaries.test.js`, near 125 | add: manifest `continue`, no flag, gives `continue`; flag `continue` beats manifest `compact` |
| `engine/test/pipeline-resolve-main.test.js:1318` | no flag, no manifest: mode `compact`, exactly one `BOUNDARIES:` line |
| same file, after 1318 | add: `--boundaries continue`, then manifest `continue`: mode `continue`, no `BOUNDARIES:` line |
| `test/boundary-prose.test.js:362` | add: the `compact` row holds "This is the default", the `continue` row does not, and the section holds the copyable line. No test pins the guide's default today. |
| `engine/test/run-state.test.js:618` | candidate 3 (a): an empty id gives `sessions: []`, `lastSession: null`, no warning; after a valid id, `lastSession` is `null`. The malformed cases stay. |

Already covered, and unchanged: no ack for `sdk-cli`, for a failed `printenv` or for a ledger with no
session (`hooks/progress/boundary.test.tsx:95-119`); 119999 against 120000 tokens and the stall text
(`hooks/progress/boundary-cross.test.tsx:146-159, 271, 280`).

`test/hermetic-suite.test.js` runs `pipeline-resolve-main.test.js` as a child, so it goes red with it.
No new live run is planned: the real run already exercised the `compact` path.

## Out of scope

- Compaction inside a phase. It has its own design.
- The 120000 floor. R-771 sets it.
- The `split` proof run. It is still owed, and the default does not touch `split`.
- `autoCompactWindow` and any user setting. craft never writes them.
- A compaction trigger for other bindings. They walk on.
