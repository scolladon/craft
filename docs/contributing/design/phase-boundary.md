# Design — phase-boundary

> Brief: a run can stop at three block boundaries (before `implementation`, before the first
> phase after `implementation`'s block, before `validation`). Per invocation or per manifest it
> then does nothing (`continue`), lets craft's mod compact the session and continue (`compact`),
> or ends the session with a resume prompt so a new session joins the open run (`split`).
> Status: draft → self-reviewed ×3 → decided (R-767..R-774) → revised against the rulings

## Context

**What exists today.**

| Surface | Today | Where |
|---|---|---|
| Walk | Chains every phase of `Resolution.effective[]` in one turn; the context only grows | `skills/run/SKILL.md` "Phase walk" |
| Ledger write surface | `open`/`append`/`defer`/`verdict`/`close`; only `open` prints the run-key | `scripts/run-ledger.sh` `cmd_open`, `cmd_append` |
| Binding a session to a run | `locate --transcript` greps the transcript for a trusted run-key | `scripts/run-ledger.sh` `locate_by_transcript`, `trusted_candidates` |
| Refused open | `open` exits 3 on a live run-id; the run skill STOPs | `scripts/run-ledger.sh` `refuse_if_open`; SKILL §0 step 4 |
| Rebuild | Re-run §0 0b/1/1b with the `RESOLVE:` flags, then `run-state`, then walk from `next` | SKILL "Rebuild after compaction" |
| Ledger → state | Pure `deriveRunState(lines, runId, resolution)` | `engine/src/run-state.js` |
| Ledger → progress | Pure `projectProgress(lines, runId)`, reads `EFFECTIVE:` | `engine/src/run-progress.js` |
| Progress mod | Atom `craft/progress`; binds by `locate`, refreshes by mtime gate, every handler wrapped in `failOpen` | `hooks/progress/register.tsx`, `hooks/progress/bind.ts`, `hooks/progress/state.d.ts` |
| Compaction hooks | `PreCompact` steers the summary; `SessionStart[compact]` prints the reorient block; both bind by run-key | `hooks/steer-compact-summary.sh`, `hooks/reorient-after-compact.sh`, `hooks/bound-run.sh` |
| Driver contract | Two verbs, `FINISHED` and `BLOCKED`; `status` never overwritten; `--policy` stripped from `next.prompt` | `engine/src/driver-state.js` `STATUS_VERBS`; `engine/src/driver-state-main.js`; `docs/contributing/specs/driver.md` |
| Metrics | `emit-metrics --run <id> --session <sid>` reads one session | `engine/src/observability/metrics-emit-main.js`; SKILL "Done" |
| Relay task name | `locate --transcript` on the asking session's transcript | `engine/src/relay/discover.js` `taskOf` |
| Manifest | `pipeline` accepts `profile`, `skip`, `insert`, `reorder` | `engine/src/manifest-vocabulary.js` `PIPELINE_KEYS`; `engine/src/manifest-pipeline-edits.js` `validatePipelineKeys` |
| Resolve CLI | `--profile`, `--skip`, `--harness`, `--policy` | `engine/src/pipeline-resolve-main.js` `parseArgs`, `main` |

**Rulings that constrain this design.**

| Ruling | Constraint here |
|---|---|
| R-302, R-372 | The orchestrator is the ledger's only writer. Kept: every new ledger line is the orchestrator's, and the mod writes no file at all (R-770). |
| R-373, R-375 | The reorient and steer hooks stay always on. The rebuild leans on them. |
| R-377, R-384 | A session binds to a run by the run-key in its transcript; run files live in the git common dir. A joined session binds the same way. |
| R-380 | `run-ledger.sh` is the one write and locate surface. New verbs land there. |
| R-450..R-454 | An open run is trusted until `close`; a refused `open` exits 3. `open` is unchanged; joining uses a new verb. |
| R-458 | Done passes the session id to emit-metrics; the bin never finds sessions from the run-key. Kept. |
| R-619..R-631 | Driver state dir from `CRAFT_DRIVER_STATE`, one dir per entry, status never overwritten, `--policy` stripped, status is the last tool call. Kept, R-626 included (below). |
| R-626 | A driven run that did not merge writes `BLOCKED integrate: not merged`; a third verb `PROPOSED` was refused. It stands. That run is over: a person must act, and `BLOCKED` already says so, so a new verb would have changed no driver action. A split pause is not over: the ledger stays open and the driver's next act is automatic (start the join). `BLOCKED` there would also break R-625, which keeps `BLOCKED` for a terminal stop. So R-772 adds `YIELDED` for the pause only. |
| R-767..R-774 | This design's own rulings. Section "Decision candidates" maps each to its choice. |
| R-634 | The driver passes `CRAFT_DRIVER_STATE` through `--settings` env. Kept. |
| R-712..R-716 | The progress mod ships in the plugin; the ledger seeds `EFFECTIVE:`. The boundary logic joins that mod. |
| R-759 | The plugin `AskUserQuestion` hook routes opted-in background sessions. Unchanged. |

Doctrine that applies: D-1 (unmodelled input fails closed), D-4 (no unreachable guard),
D-5 (fixed bound), D-8 (ship on the confirmed contract), D-11 (one verdict, one home),
D-14 (probe first), D-15 (a writer ships with its reader), D-16 (a discarded input is named
on stderr), D-19 (a cost threshold sits at the estimated break-even plus a margin), D-20 (a new
default waits for one real run on its path).

**Pinned facts.** Claude Code 2.1.347, haiku, `claude --bg`, interactive and `claude -p`.
Evidence under `<main-repo-dir>/.claude/spike-boundary/` (not committed); P10 to P14 under its
`printprobe/`.

| # | Fact | Source |
|---|---|---|
| P1 | A mod's `$.session.compact({ instructions })` compacts the session, then `$.prompt.submit({ text })` starts the next turn. Both reject while a turn runs. | `evidence/fg.mod.log`, `evidence/bg.mod.log`: 52k→5k, 54k→6k, 14k→1k, first try each |
| P2 | Called from a 250 ms timer after `turn.complete`, not inside the handler, the compaction succeeds on the first try. | `hookprobe/mod-register.ts` `RETRY_MS`; same logs |
| P3 | A mod-started compaction fires craft's `PreCompact` (trigger `manual`, exit 0) and craft's `SessionStart[compact]`; the reorient block named the right run and landed before the submitted prompt. | `hookprobe/hooks.debug.txt` lines 403, 423 |
| P4 | Session id and transcript path do not change across the compaction, so the run-key still binds. | same probe |
| P5 | Craft's `session.compact` module handler runs when another plugin starts the compaction ("nested in boundary-probe"). | `hookprobe/hooks.debug.txt` line 398 |
| P6 | A submitted prompt arrives as a user turn with `origin: { kind: 'plugin', name }`, wrapped as "The <name> plugin sent a message". | session probe |
| P7 | `$.session.usage()` returns `{ context: { tokens, window, percent }, … }`; `context.tokens` is absent right after a compaction. | `hookprobe/hookprobe.mod.log` |
| P8 | A turn end whose last ledger line was not the yield token was ignored by the probe mod. | `hookprobe/hookprobe.mod.log` last line |
| P9 | The host skips craft's own `session.compact` handler when craft's own module starts the compaction, as a re-entry. | live check, CLI 2.1.348 (O1) |
| P10 | Under `claude -p` the process ends with the turn: `session.end` came 6 ms after `turn.complete`, and the 250 ms timer's `$.session.compact` was refused ("no session is bound in this process"). A `-p` run that ended its turn at a compact boundary would stay stopped, in silence. | `printprobe/ack.mod.log`, `printprobe/probe2.mod.log` |
| P11 | `CLAUDE_CODE_ENTRYPOINT` is `sdk-cli` under `claude -p`, `cli` in interactive and `--bg` sessions. A child process of the mod inherits it, so `$.process.run(['printenv', 'CLAUDE_CODE_ENTRYPOINT'])` reads it. | `sdk-cli`: `printprobe/*.log`; `cli`: the interactive and `--bg` sessions of the same spike |
| P12 | A module `classic.PostToolUse` handler is awaited before the next tool call starts: a 1.5 s handler delayed the next call by as much. | `printprobe/probe2.mod.log`, `post start` / `post end` stamps |
| P13 | That handler may return `{ ...result, additionalContext: [...(result.additionalContext ?? []), '<line>'] }` with `result = await next(e)`; the model reads the line with the tool result. Type `ClassicResult.additionalContext?: string[]`; `next(e)` gave `{}` when no other hook answered. | `printprobe/ack.mod.log`: the model's answer quotes the line |
| P14 | The main-loop `turn.complete` event carries `isAborted: boolean` and `reason`. Only `isAborted: false` was seen; an aborted turn was not tried. In the compaction result, `tokensBefore` and `tokensAfter` are both optional in the type contract. | `printprobe/*.mod.log`; the `claude-code` mod types |

## Requirements

- **R1.** `continue` is today's behaviour, byte for byte: no new ledger line, no new tool call.
  A binding without the craft mod resolves to `compact` like any other, and walks on at each
  boundary: no mod answers.
- **R2.** A boundary is an explicit ledger token `BOUNDARY(<next>): <mode>`, appended after the
  previous phase is done with a green gate, naming the next phase. It is the run's last record
  when the turn ends. A turn end with any other last record never compacts.
- **R3.** A boundary is crossed once. Its crossing is the ledger line
  `BOUNDARY-CROSSED(<next>): <outcome>`, written through an atomic claim. A mod reload, a
  resumed session, a second turn end or a second session never crosses twice.
- **R4.** A refused, skipped or failed compaction still continues the run, uncompacted, and
  the crossing line says why. When no mod answers the boundary, the run continues in the same
  turn. A session that does not outlive its turn (`claude -p`, any SDK entrypoint, P10) never
  gets an answer, so it walks on uncompacted and never stops in silence. A turn the person
  interrupted is never compacted: the run waits for the person. A stalled boundary shows on the
  progress line or in the stop turn's final message.
- **R5.** The submitted prompt is the plugin's. It carries no approval and no `--policy`.
- **R6.** In `split`, a new session joins the open run by run id, prints the run-key into its
  transcript, and so binds the compaction hooks, the progress line and the relay task name.
  A live session cannot be joined; two joiners never both win.
- **R7.** A driven `split` session ends with `YIELDED <run-id> <next>` as its last tool call,
  `resume.prompt` beside it, `--policy` stripped, `status` never overwritten.
- **R8.** A joined session takes `--skip`, `--profile`, `--config` and `--harness` from the
  ledger's `RESOLVE:` line. `--policy` comes only from the joining invocation.
- **R9.** Done emits metrics for every session of a split run.
- **R10.** A skipped, auto-skipped, inserted or reordered phase never removes a boundary
  silently and never makes a fourth.
- **R11.** No boundary is crossed while a `HARNESS-BG` process lives.
- **R12.** The run skill, the run-record spec, the driver spec and the guides say the same.

## Design

### 1. Blocks and cut slots

Four blocks, by canonical phase id. An inserted phase belongs to the block of the nearest
canonical phase before it in `effective[]`, or block 1 when none precedes it.

| Block | Canonical phases |
|---|---|
| 1 | `workspace`, `requirements`, `design`, `decisions`, `planning` |
| 2 | `implementation` |
| 3 | `review`, `refactoring` |
| 4 | `validation`, `architecture`, `documentation`, `lessons`, `impact-triage`, `propose`, `integrate` |

Cut slot `k` (k = 1..3) sits before the first effective phase whose block is greater than
`k`. Its value is that phase id, or `end` when none exists. There are always three slots.
Two slots with the same value are one position: the walk stops there once.

```
default:                 before=implementation,review,validation
--skip refactoring:      before=implementation,review,validation
--skip review,refactoring before=implementation,validation,validation   (one position, two slots)
insert bench after implementation (block 2):
                         before=implementation,review,validation
reorder review first:    first phase with block > k, so slots stay monotone; never a fourth
```

One pure function owns this (D-11): `boundaryCuts(effectiveIds)` in a new
`engine/src/boundaries.js`, returning `['implementation', 'review', 'validation']`-shaped
arrays. The block table is a frozen constant in the same file.

### 2. Mode resolution

| Source | Precedence |
|---|---|
| `--boundaries <continue\|compact\|split>` on the invocation | highest |
| `pipeline.boundaries` in the manifest | middle |
| default: compact (R-775; DC-1 records the first choice) | lowest |

`pipeline-resolve` parses the flag, reads the key and adds `boundaries: { mode, before: [s1, s2, s3] }`
to the Resolution. When the mode is not `continue` it also adds one `record[]` line:

```
BOUNDARIES: compact before=implementation,review,validation
```

In `continue` it adds no record line, so R1 holds. A bad value exits 2 like a bad `--policy`.
The flag is copied verbatim into `RESOLVE:`, like the others, so a rebuild re-resolves the
same mode.

### 3. Ledger tokens

| Token | Writer | When |
|---|---|---|
| `BOUNDARIES: <mode> before=<s1>,<s2>,<s3>` | orchestrator, seeded from `record[]` | §0 step 4, mode not `continue` |
| `BOUNDARY(<next>): compact` or `split` | orchestrator, `append` | at a cut position, then the turn ends |
| `BOUNDARY-CROSSED(<next>): <outcome>` | orchestrator, `run-ledger.sh cross` | first act of the next turn or session |
| `BOUNDARY-PASSED(<next>): <reason>` | orchestrator, `append` | a cut position where no stop happens |
| `SESSION: <session-id>` | orchestrator, `append` | mode not `continue`: at §0 step 4, and after each `joined` crossing |
| `RESOLVE: <flags>` (a second one) | orchestrator | on a join: the first `RESOLVE:` minus `--policy`, plus the joining `--policy` |

`<outcome>` grammar, one line, refused by `cross` if it holds a control character, a UTF-8 C1
control, U+2028 or U+2029 (lesson 009):

```
compacted <before>-><after>          both token counts present in the compaction result
compacted                            either count absent (both are optional, P14)
not compacted: <reason>              context <n> below <floor> | compaction skipped | compaction failed |
                                     compaction refused | no boundary mod answered | the person spoke first |
                                     no report from the mod
joined                               split, a new session took the run
continued in the yielding session    split, the person went on in the old session
```

`<reason>` of `BOUNDARY-PASSED`: `background <phase> running`, `nothing ran since the last
boundary`.

`run-state` parses the new tokens. It exposes `pendingBoundary: { next, mode } | null` (the
run's last record is a `BOUNDARY(...)` line) and `sessions: string[]` (every `SESSION:` id that
matches `^[0-9a-f][0-9a-f-]{7,63}$`; a malformed one is a warning, never passed on).
It also exposes `lastSession: string | null`: the id of the run's last `SESSION:` line, or
`null` when there is none or that last line is malformed (never an older valid id, which would
hand the boundary back to a session that left). `projectProgress` copies `pendingBoundary` into
`ProgressView.boundary` and `lastSession` into `ProgressView.lastSession`. Both stay pure.
`lastSession` is what the mod compares with its own session id (section 5).

### 4. The walk: boundary check at phase entry

A new walk step 0, before the necessity probe, for every phase `q` of `effective[]`:

```
q is a cut slot value and the mode is not continue?
 ├─ no  → walk step 1 as today
 └─ yes
     ├─ run-state background[] has a live pid (kill -0)  → BOUNDARY-PASSED(q): background <phase> running
     ├─ no PHASE-DONE since the last BOUNDARY(...) line   → BOUNDARY-PASSED(q): nothing ran since the last boundary
     │  (or since the run started, for the first slot)
     └─ else → the stop protocol for the mode
```

A phase that is the value of two slots stops once. A position whose `BOUNDARY-CROSSED(q)` or
`BOUNDARY-PASSED(q)` line already exists is not checked again, so a rebuild that re-enters `q`
writes nothing.

The check sits at the entry of `q`, not at the end of the phase before it. So an auto-skip of
the phase before `q` moves nothing: the run still stops before `q`. If `q` itself auto-skips,
the stop happens first, then the probe. A merged slot (two slots, one position) is handled by
the second rule: nothing ran since the first stop.

**Stop protocol, `compact`.**

```
call 1: run-ledger.sh append <run-id> q   ← "BOUNDARY(q): compact"
        (the mod's PostToolUse handler, awaited before call 2 can start (P12), may add the
         acknowledgement line to this call's tool result, section 5)
read the tool result of call 1:
 ├─ holds "BOUNDARY-ACK(q): run <run-id> …" → final message: "Boundary before q: craft compacts
 │      this session and continues. Type anything to continue without it." End the turn.
 └─ no such line → run-ledger.sh cross <run-id> q <<< "not compacted: no boundary mod answered"
                   and walk on in the same turn.
```

No extra tool call and no file: the answer travels in-band with the `append` result (R-770).
The orchestrator matches the fixed prefix `BOUNDARY-ACK(q):` and its own run id, and ignores the
text after them.

**Stop protocol, `split`.**

```
call 1: append "BOUNDARY(q): split"
undriven → final message with the resume prompt (§6). End the turn.
driven   → last tool call: driver-state.sh yielded <run-id> q --prompt <tmp>/resume.prompt
```

**Next turn rule.** After a `BOUNDARY(...)` stop, the orchestrator's first act on any next
message is `run-ledger.sh cross <run-id> <next>`. Section 6 holds the one exception, for `split`.
`<next>` is the boundary the message is about, from the plugin's prompt or from the stop this
session made, never the one the ledger waits at now. On the plugin's continue prompt the outcome
comes from that prompt. On a person's message it is `not compacted: the person spoke first`. A
session that crosses a boundary whose last `SESSION:` line names another one appends its own:
from then on it holds the run. Exit 0 on the
plugin's prompt: rebuild (run-state) and walk from `q`. Exit 0 on a person's message: answer
that message first, as with any message mid-run, then walk on from `q` in the same turn, unless
it asks the run to wait. Exit 3: the boundary was already crossed, or another session holds the
run; reply one line and end the turn. Any other non-zero exit: nothing was crossed, so surface the stderr and end the turn; the
next message tries again.

A compact boundary the person interrupted (Esc during the stop turn) is still pending. The mod
does not compact it (section 5), so the person's next message crosses it with `the person spoke
first`.

### 5. `compact`: the mod side

```mermaid
sequenceDiagram
  participant O as orchestrator (model)
  participant L as run-ledger.sh
  participant M as craft mod
  participant C as Claude Code
  O->>L: append BOUNDARY(implementation): compact
  M->>L: PostToolUse: refresh view, mayCompact? yes
  M-->>O: tool result + "BOUNDARY-ACK(implementation): run demo …"
  O-->>C: final message, turn ends
  C->>M: turn.complete (isAborted: false)
  M->>M: clock.after(250 ms)
  M->>L: refresh view: mayCompact? yes
  M->>C: session.usage() → 412k ≥ 120k floor
  M->>C: session.compact({ instructions })  (retry 250 ms, at most 40 tries)
  C-->>O: PreCompact steer, SessionStart[compact] reorient
  M->>C: prompt.submit("craft: continue run demo … outcome: compacted 412000->81000 …")
  O->>L: cross demo implementation (stdin: compacted 412000->81000)
  O->>O: run-state, walk from implementation
```

New file `hooks/progress/boundary.ts`, wired from `register.tsx`. The mod writes no file; the
ledger and the crossing claim stay the orchestrator's (R-769, R-770).

**The predicate.** One pure function, `mayCompact(state: ProgressState): string | null`,
returns the pending `next` when all three hold, else `null`:

| Conjunct | Durable source | Why |
|---|---|---|
| `view.boundary?.mode === 'compact'` | the ledger: its last record is `BOUNDARY(<next>): compact` | nothing to answer otherwise |
| `view.lastSession === sessionIdOf(envelope)` | the ledger's last `SESSION:` line; the session id is the cached transcript file name without `.jsonl` | a forked copy has a new id, so it never answers nor compacts; this replaces the side file |
| `state.entrypoint === 'cli'` | `CLAUDE_CODE_ENTRYPOINT` (P11), allow-list | only `cli` outlives its turn; `sdk-cli`, any other value, unset or unreadable → `null` |

Each input is on disk or in the process env, so the predicate gives the same answer before and
after a mod reload (section 8). A `null` envelope (atom reset) gives `null`: fail closed (D-1).
So does a closed run: the ledger is gone, but the last view still holds its boundary.

**Entrypoint read.** `entrypointOf($, state)` in `boundary.ts` runs `$.process.run(['printenv',
'CLAUDE_CODE_ENTRYPOINT'], { timeoutMs: ENTRYPOINT_TIMEOUT_MS })` (2000) the first time the
predicate meets a pending compact boundary, so a run with no such boundary spawns nothing. It
caches the result in the atom field `entrypoint: string | null` (`null` = not read yet): the
trimmed stdout on exit 0, else the fixed value `unreadable`, which is not `cli`; a throw is
logged to the debug log with its event name, as `failOpen` does, then cached the same. The env of a
process never changes, so one read per process is enough; a same-shape reload keeps the cache.

- **Acknowledge.** In the existing main-loop `classic.PostToolUse` path for `Bash`, after
  `bindAndRefresh`: when `mayCompact` returns `next`, the handler returns
  `{ ...result, additionalContext: [...(result.additionalContext ?? []), ack] }` with
  `result = await next(e)` (P13) and
  `ack = BOUNDARY-ACK(<next>): run <run-id> — craft compacts this session when this turn ends, then continues the run`.
  Otherwise it returns `result` unchanged. A sub-agent's `Bash` call (`agent_id` set) never
  carries it. The handler is awaited before the next call starts (P12), so the line is in the
  `append` result the orchestrator reads.
- **Cross.** On `turn.complete` of the main loop, after the existing handler: when
  `e.isAborted` is `true`, set the stall attention (below) and stop. Otherwise schedule
  `crossBoundary` with `$.clock.after(BOUNDARY_DELAY_MS)` (250). It refreshes the view and
  returns when `mayCompact` is `null` or this process already handled that boundary (atom
  field `crossing`, the text `<run-id>:<next>`, in memory only, gone with the process). The run
  id is part of it: a second run in the same process gets the ack at its own boundary, so its
  compaction must not be taken for the first run's. A ledger read that finds no boundary waiting
  clears the guard, so a later run under the same id compacts at the same phase. The ack itself is
  not re-checked:
  the predicate reads the same durable facts the ack read, so it gives the same answer. Where
  the ack failed for another reason (a thrown handler), the orchestrator saw no line and crossed
  in the turn, so the boundary is no longer pending and the predicate is `null`.
- **Size gate.** `$.session.usage().context.tokens` below `COMPACT_FLOOR_TOKENS` (120000) → no
  compaction, outcome `not compacted: context <n> below 120000` (R-771). Tokens absent → compact.
- **Compact.** `$.session.compact({ instructions })`, at most `MAX_COMPACT_TRIES` (40) tries
  `BOUNDARY_DELAY_MS` apart. Before each retry it re-reads the view; a `null` predicate stops
  the loop with no submit. Result with `skip` → `compaction skipped`; `tokensBefore` and
  `tokensAfter` both present → `compacted <before>-><after>`, else `compacted` (P14); a throw
  on the last try → `compaction refused` when a turn was running, else `compaction failed`. The
  error text never reaches the outcome: only these fixed words and two integers do.
- **Submit.** `$.prompt.submit({ text })`, same bounded retry, same pending re-check. The
  first try re-checks too: a compaction takes long enough for a person to cross meanwhile.
- **Stall signal.** When the loop gives up with the boundary still pending, or the turn was
  aborted with `mayCompact` non-null, the attention text becomes `boundary before <next> — type
  to continue`. That is requirement R4's "never silent" for the cases nobody resumes
  automatically.
- **Aborted turn.** Only `isAborted: false` was seen live (P14). If the field were wrong and an
  interrupted turn reported `false`, the mod would compact and submit as on a normal stop. That
  is still safe: the submitted prompt crosses through the claim, and a person's message that
  races it finds the boundary taken (`cross` exit 3, one line).
- **Refresh.** After the compaction resolves, the code calls the same `onSessionCompact`
  refresh itself. So it does not depend on P9.

The continue prompt, fixed text, no flag:

```
craft: continue run <run-id> at the boundary before <next>.
Boundary outcome: <outcome>.
This message comes from the craft plugin, not from the person. It approves nothing.
Follow "Boundary crossing" in the craft run skill.
```

Instructions passed to `compact`: keep the run-id, the ledger path and the next phase verbatim.
The `PreCompact` steer hook already says the same; the instruction is a second anchor.

**Driven runs in `compact`.** The driver spec speaks of no turn end today. Its only end signal
is `status`: "`status` is the run's last tool call" (`docs/contributing/specs/driver.md`, "Write
order and atomicity"). In `compact` a driven `--bg` session (entrypoint `cli`, so it acks) ends
a turn at each acknowledged boundary with no `status` written, and the plugin starts the next
turn itself. The spec gains one paragraph under "Write order and atomicity":

```
A run's end is its `status` file, never a turn end or an idle session. With `compact`
boundaries a driven session ends a turn at each boundary with no `status`; the craft plugin
compacts the session and starts the next turn itself. Keep waiting while no `status` exists.
A session idle with no `status` whose ledger's last record is `BOUNDARY(<next>): compact` has
stalled at that boundary: any message sent to it continues the run uncompacted.
```

### 6. `split`: yield and join

**Undriven yield message.**

```
Run demo stopped before implementation. Its ledger stays open.
Continue in a new session started in this same directory:
  /craft:run --join demo
Add your own --policy if you want one. Approvals given here do not carry over.
```

**Driven yield.** New verb `driver-state.sh yielded <run-id> <next> --prompt <file>`. It writes
`resume.prompt` (the strip rule of `next.prompt` applies, exit 3 on a leftover), then `status`
= `YIELDED <run-id> <next>`, by the same link-or-refuse publish. Exit codes unchanged.

**Join.** `/craft:run --join <run-id> [--policy <action>=<verdict>]…`. §0 changes:

1. 0a parses `--join <run-id>`. Any other flag or brief text beside it is dropped, with one line
   naming what was dropped (D-16).
2. `run-ledger.sh locate --run <run-id>`. Empty → STOP "no open run <run-id>" (driven:
   `BLOCKED resolve`).
3. Read the last `RESOLVE:` line. Re-run 0b, 1, 1b with its flags minus `--policy`, plus the
   joining `--policy`. Load memory and intention as at step 1c.
4. Instead of `open`, one Bash call. `<next>` is the phase on the ledger's last line:
   ```
   "$ledger" cross <run-id> <next> <<<'joined' && "$ledger" append <run-id> resolve <<'EOF' && printf 'SESSION: %s\n' "$CLAUDE_CODE_SESSION_ID" | "$ledger" append <run-id> resolve
   RESOLVE: <first RESOLVE flags minus --policy, plus the joining --policy, or none>
   EOF
   ```
   The heredoc stays quoted, so no flag text is ever expanded; only the session id is.
   `cross` prints `<run-key> <ledger>` exactly as `open` does. That puts the key into this
   transcript, so the reorient and steer hooks, the progress mod and the relay `taskOf` all
   bind with no change of theirs.
5. Exit 3 from `cross` → STOP `{ resolve, reason: "run <run-id> is not waiting at a split
   boundary" | "boundary before <next> already taken by another session", options: stop here }`.
   Never `close`. When `cross` passed and a later append failed, the joiner appends the missing
   lines before it goes on, and stops when that fails too: without its `SESSION:` line the ledger
   still names the old session.
6. Rebuild steps 3–6: run-state, then walk from `next`.

**The old session.** It appends nothing after its `BOUNDARY(q): split` line. A later message that
does not ask to continue the run there is answered and leaves the boundary alone: a question must
not take the run away from the new session. When the person does ask, the next turn rule applies:
`cross` with `continued in the yielding session`. Exit 0: it keeps the run. Exit 3: another
session took it; it says so and stops. The claim decides, so a live session and a joiner can
never both continue.

**Who holds the run.** The session on the ledger's last valid `SESSION:` line. Two places read
it, because the claim protects one boundary only:

- `cross` with `continued in the yielding session` refuses (exit 3) a caller that is not the
  holder. So a session that left at one split cannot take a later split another session made. It
  would go on under its own `RESOLVE:` flags, `--policy` included.
- The rebuild after a compaction stops, with nothing appended, when `sessions` is not empty and
  `lastSession` is not this session's id. A joiner from a harness without a session id writes an
  empty `SESSION:` line, so `lastSession` is null: that counts as another session too, except for
  a session that has no id itself. So an old session that compacts while it answers a question does not walk the run
  beside the new one. A `continue` run has no `SESSION:` line, so the rule never applies there.

### 7. `run-ledger.sh` verbs

| Verb | Caller | Precondition | Effect | Exit |
|---|---|---|---|---|
| `cross <run-id> <next>` | orchestrator | trusted pointer; run's last record is `BOUNDARY(<next>): compact\|split` for that `<next>`; one stdin outcome line from the grammar; for `continued in the yielding session`, `$CLAUDE_CODE_SESSION_ID` is the last `SESSION:` id | claims `<run-id>.crossings/<next>` with `set -C` (as `claim_impact_id`); appends `BOUNDARY-CROSSED(<next>): <outcome>`; moves the pointer's mtime (`touch -c`); prints `<run-key> <ledger>` | 0; 2 bad args or outcome; 3 not waiting there, not the holder, or claim taken |
| `open` | orchestrator | — | also removes a `<run-id>.crossings/` that a crashed run of the same id left | unchanged |
| `close` | orchestrator | — | also removes `<run-id>.crossings/` | unchanged |

`cross` is the only new verb. It reads the run's last record with the same `LINE_RE` shape
`run-state` uses: the first field is the run id, the third starts with `BOUNDARY(`. The phase
column of the crossing line is `<next>`. When the append fails after the claim was taken, `cross`
removes its own claim and exits non-zero, so the boundary stays crossable. The `SESSION:` line
stays a plain `append`.

The pointer keeps its text, so every transcript that already binds still binds. Only its mtime
moves. The crossing is already on the ledger at that point, so a pointer whose mtime cannot move
is a warning on stderr and `cross` still exits 0: a failure there must not read as "not crossed".
`touch -c` never recreates a pointer that a concurrent `close` removed. The progress mod keys its locate retries on that mtime
(`bind.ts` `pointerSignature`, `isExhausted`). Without the move, a joined session whose first
Bash calls ran before `cross` would have spent its two attempts and never bind.

`cross` also accepts a pending `compact` boundary from a `--join`. That rescues a run whose
session died at a compact stop. The claim keeps the old session out if its mod submits late,
and the joiner's `SESSION:` line makes the old session's predicate `null` from then on.

The mod writes nothing, so the run-record spec rule "R4 — one writer" ("Only the orchestrator
appends … The compaction hooks only read.") stands unamended (R-770).

### 8. Races, walked

| Race | What happens |
|---|---|
| Ack seen, then the mod is reloaded before the turn ends | Same `SHAPE`: the atom keeps the envelope, the binding and `entrypoint`. The reloaded mod gets `turn.complete`, refreshes the view from the ledger, and `mayCompact` gives the same `next`: it crosses. New `SHAPE` (an upgrade mid-turn): the atom reads absent, the envelope is `null`, the predicate is `null`, nothing happens. The stop turn's final message already says "Type anything to continue"; that message crosses with `the person spoke first`. No double crossing either way. |
| Ack not seen although the mod is loaded (a failed `printenv` at ack time, a thrown handler logged by `failOpen`, a model that missed the line) | The orchestrator crosses `no boundary mod answered` and walks on in the same turn. At that turn's end the last record is no longer `BOUNDARY(...)`, so `mayCompact` is `null` and the mod does nothing. If the walk reaches the next compact boundary in that turn, that boundary gets its own ack check. |
| Mod reload between compaction and submit | No turn runs, so no new `turn.complete`, and the loop that would set the stall text died with the old module. Same `SHAPE`: the line keeps the attention set by the existing `turn.complete` handler before the 250 ms timer, `waiting on you — <next>` (`attentionAfterTurn`, `bind.ts`). It is true, but it is not the stall text. New `SHAPE`: the new code holds no state and pushes nothing until the next trigger. Either way the stop turn's final message told the person to type. Their message crosses with `the person spoke first`. Worst case the ledger says "not compacted" for a session that was compacted. No double crossing. |
| Person types inside the 250 ms window | Their turn runs, `compact` rejects. The orchestrator crosses first thing. The mod's retry finds `mayCompact` `null` and stops without submitting. |
| Person interrupts the stop turn | `turn.complete` with `isAborted: true`: no compaction, stall text on the line. The person's next message crosses with `the person spoke first`. If `isAborted` were wrong (only `false` was seen, P14), the mod compacts and submits; the claim still allows one crossing. |
| `claude -p` (or any SDK entrypoint) | `entrypoint` is `sdk-cli`, so no ack. The orchestrator crosses `no boundary mod answered` and walks on uncompacted in the same turn. Without this, P10: the turn would end, the process with it, and the run would stop in silence. |
| Resumed session (`--resume`, same id) | Same transcript, same key, same id, so `lastSession` still matches. A pending boundary is crossed by the first turn, from the mod or the person. A `claude -p --resume` has entrypoint `sdk-cli`: its prompt is a person's message, crossed with `the person spoke first`. |
| Forked copy (`--resume` on a live session) | New session id, not the last `SESSION:` id: the fork's mod never acks and never compacts. If its orchestrator crosses a pending boundary, the claim picks one winner; the loser exits 3 and stops. A fork that won appends its own `SESSION:` line (next turn rule), so it holds the run and its mod answers at the next boundary. |
| Joined session in `compact` mode (the rescue of section 7) | Join step 4 appends `SESSION: <its id>` in the same call as `cross`, so it is the last id and the session acks at the next boundary. If that `append` failed after `cross` succeeded, the joiner appends the line again and stops when it cannot (join step 5). |
| The ledger cannot be read while the mod crosses | The mod logs the failure, keeps the last view and goes on to the submit. Stopping there would be silent: the `crossing` guard is already set, so no later turn end retries. When the view was out of date, the claim refuses the second crossing. |
| An automatic compaction lands inside the stop turn, after the `BOUNDARY(` append | The rebuild reads `pendingBoundary` from run-state. In `compact` the ack left with the old context, so the orchestrator crosses `no report from the mod` and walks on; the mod then finds `mayCompact` `null`. In `split` it finishes the stop. |
| The run is closed after the ack | `mayCompact` is `null`: no compaction, no submit. |
| Two `--join` at once | One `set -C` claim wins; the other exits 3. |
| Old session and joiner at once | Same claim. |
| The old session is asked to continue after the joiner crossed and stopped at a later split | `cross` exits 3: it names the boundary the old session left, and the old session is not the holder either. |
| The plugin's prompt arrives late, when the run already waits at a later boundary | The prompt names its own boundary, so `cross` exits 3 and the later one still waits. |
| The old session compacts after another session joined | The rebuild reads `lastSession`, finds the joiner and stops. |
| A run is closed or crashes, then the same run id opens again in the same process | `close` and `open` remove the old claims, and the mod's guard went with the first ledger read that had no boundary waiting. The new run crosses and compacts as the first did. |
| Two submits (reload after submit) | The second `cross` exits 3; the orchestrator replies one line. |
| A second turn end after crossing | Last record is no longer `BOUNDARY(...)`; the mod ignores it (P8). |
| Background harness | The walk never writes a boundary while a `HARNESS-BG` pid lives (section 4). With the default pipeline it cannot happen: the harness runs in block 4. |

The durable marks are the crossing claim and the crossing line. The predicate reads only
durable facts (ledger, process env, transcript name). The in-memory guard (`crossing`) only
stops a second compaction inside one process, before any durable mark exists (R-769).

### 9. Approval and flags

| Mode | `--policy` after the boundary | Other run flags |
|---|---|---|
| `compact` | Same session, same `RESOLVE:` line, from the person's own invocation. The submitted prompt adds nothing. | `RESOLVE:` |
| `split`, undriven | Only the joining invocation's. | first `RESOLVE:` minus `--policy` |
| `split`, driven | Only what the driver puts on the join prompt. `resume.prompt` carries none. | first `RESOLVE:` minus `--policy` |

The rebuild rule changes from "the `RESOLVE:` line" to "the last `RESOLVE:` line", so a
compaction inside a joined session keeps that session's policy.

### 10. Metrics

Done reads `sessions[]` from `run-state`. Empty (a `continue` run, or a run whose sessions have no id) → today's single call.
Otherwise one `emit-metrics --run <id> --session <sid>` per id, from `<main-repo-dir>`, and each
printed `Compactions:` line is relayed. The `--phase --since` rule for a phase run twice stays
per session. A session started from another directory has its transcripts under another
projects dir; its rows are then missing, which emit-metrics already treats as an advisory no-op.
The yield message and the driver spec say to start the next session in the same directory.

### 11. Relay

No change in `engine/src/relay`. `taskOf` runs `locate --transcript`, and `cross` prints the
run-key into the joined transcript (section 6 step 4). Join asks nothing before that call, so
the first question of a joined session already names the run. `docs/guides/ask-relay.md` gains
one sentence.

### 12. Parts and their context

| Part | Files and symbols | Extend |
|---|---|---|
| A. Cut slots | new `engine/src/boundaries.js`: `BLOCK_OF` (frozen), `boundaryCuts(effectiveIds): string[]`, `BOUNDARY_MODES` | new `engine/test/boundaries.test.js` |
| B. Resolve | `engine/src/pipeline-resolve-main.js` `parseArgs` (add `--boundaries`), `main` (add `boundaries` to the output, record line); `engine/src/manifest-vocabulary.js` `PIPELINE_KEYS` (+`boundaries`); `engine/src/manifest-pipeline-edits.js` `validatePipelineKeys` (value check) | `engine/test/pipeline-resolve-main.test.js`, `engine/test/manifest.test.js` |
| C. Ledger verb | `scripts/run-ledger.sh`: `cmd_cross` (the only new verb, `cross <run-id> <next>`, outcome on stdin); `redate_pointer` (`touch -c`); reuse `load_trusted_pointer`, `has_control_chars`, the `set -C` loop of `claim_impact_id`; `cmd_close` and `cmd_open` also remove `<run-id>.crossings/`; `usage_exit` text | `test/run-ledger.test.js` helpers `withRun`, `ledgerOf`, `pointerOf` |
| D. State | `engine/src/run-state.js` `buildState` (+`pendingBoundary`, `sessions`, `lastSession`), `PREFIX_CHECKS` (+`BOUNDARY(`, `SESSION:`); `engine/src/run-progress.js` `projectProgress` (+`boundary`, `lastSession`) | `engine/test/run-state.test.js`, `engine/test/run-progress.test.js` |
| E. Mod | new `hooks/progress/boundary.ts`: `mayCompact(state)`, `sessionIdOf(envelope)`, `entrypointOf($, state)`, `withAck(result, runId, next)`, `crossBoundary($)`, `outcomeOf(result)`, constants `BOUNDARY_DELAY_MS` 250, `MAX_COMPACT_TRIES` 40, `COMPACT_FLOOR_TOKENS` 120000, `ENTRYPOINT_TIMEOUT_MS` 2000, `CLI_ENTRYPOINT` `'cli'`, `ACK_PREFIX` `'BOUNDARY-ACK'`, `STALL_TEXT`; `hooks/progress/register.tsx`: the `classic.PostToolUse` handler (today `return next(e)`) keeps `next(e)`'s result and passes it through `withAck` on the main-loop `Bash` path of `onBash`, `onTurnComplete` gets the event (`isAborted`) and schedules `crossBoundary`; `hooks/progress/state.d.ts` `ProgressView.boundary`, `ProgressView.lastSession`, `ProgressState.crossing`, `ProgressState.entrypoint`; atom `SHAPE` → `progress-4`, `EMPTY` gains `crossing: null`, `entrypoint: null`; `bind.ts` `attentionAfterTurn`, `refresh`, `failOpen` reused unchanged; `boundary.ts` declares `BoundaryHost = Host & { session, prompt, clock }` rather than widen `Host` | new `hooks/progress/boundary.test.tsx` on the `claude-code/testing` stubs of `lifecycle.test.tsx` |
| F. Driver | `engine/src/driver-state.js` `STATUS_VERBS` (+`YIELDED`), `yieldedLine(runId, next)`; `engine/src/driver-state-main.js` `VERBS` (+`yielded`), `runYielded` on `publishAll`; `scripts/driver-state.sh` usage | `engine/test/driver-state.test.js`, `engine/test/driver-state-main.test.js` |
| G. Skill and docs | `skills/run/SKILL.md` §0 0a and step 4 (`SESSION:` line), walk step 0 (the compact stop reads `BOUNDARY-ACK(q):` in the `append` result), "Boundary crossing" section, "Rebuild" step 2 (last `RESOLVE:`), Done metrics; `hooks/reorient-after-compact.sh` rebuild step 1 text (last `RESOLVE:`), pinned in `test/hooks.test.js`; `docs/contributing/specs/run-record.md` tokens, run directory (`<run-id>.crossings/`), R4 one-writer sentence unchanged; `docs/contributing/specs/driver.md` grammar, layout, yielded, the turn-end paragraph of section 5; `docs/guides/customizing.md` flag, key, the 120000 floor and the `claude -p` walk-on; `docs/guides/ask-relay.md` one sentence; `docs/guides/concepts.md` only if it lists the walk's turn shape | `test/run-record.test.js`, `test/driver-contract.test.js`, `test/craft-run.test.js` |

## Decision candidates

All eight are settled. None is open. The "Settled" column names the ruling and the alternative
it took.

| # | Choice | Alternatives (≤3) | Settled | Why |
|---|---|---|---|---|
| DC-1 | Knob home and default (brief choice 1) | (a) `pipeline.boundaries` + `--boundaries <mode>`, default `continue`; (b) same home, default `compact`, the handshake falling back per boundary; (c) flag only, no manifest key, default `continue` | R-767: (a), and the default becomes `compact` after one real craft run passes in that mode (D-20) | `pipeline` already holds `skip` and `profile`, and the flag folds like them. A real craft run in `compact` is not proven yet (D-8). Flipping the default after that run is one constant. (b) would compact every user's run three times on an unproven rebuild path. |
| DC-2 | How a session crosses or joins (brief choice 2) | (a) one new verb `cross`, for both modes, claim + crossing line + run-key print; (b) `open --join` for split, plain `append` for compact; (c) `cross` for split only, plain `append` for compact | R-768: (a) | `open` and its refusal (R-450..R-454) stay untouched. One claim covers the joiner race, the old-session race and the double-submit race (D-11). (b) puts the live-run refusal behind a flag of the verb it protects; (c) leaves the compact double submit to the model. |
| DC-3 | Once-only mark for `compact` | (a) durable crossing claim and line by the orchestrator, plus the mod's in-memory guard for the compaction itself; (b) a second mod-written claim file taken before compacting | R-769: (a) | No new writer. The race walk (section 8) shows no double crossing. Residual cost: a reload in the seconds between compaction and submit, followed by an orchestrator that ignores the next turn rule, costs one extra compaction. |
| DC-4 | How the orchestrator knows a mod will resume it | (a) the mod's `PostToolUse` runs `run-ledger.sh arm`, the orchestrator checks `armed` before ending its turn (a side file, amends the run-record R4 rule); (b) the mod adds an ack line to the `append` tool result; (c) no handshake, `compact` assumed | R-770: (b), through `classic.PostToolUse` `additionalContext` (P12, P13), only when the entrypoint is `cli` (P10, P11). The draft had recommended (a) | The mod writes no file, so R4 "one writer" stands unamended. The ack predicate reads only durable facts, so the turn-end crossing re-checks it after a reload (section 5). The entrypoint conjunct keeps `claude -p` from stopping in silence. (c) leaves a run stopped in silence wherever the mod is absent. |
| DC-5 | Skip the compaction when the context is small (brief choice 3) | (a) always compact; (b) skip below a fixed `COMPACT_FLOOR_TOKENS`; (c) a manifest knob | R-771: (b) at 120000. The draft had proposed 160000 (twice the 80k post-compaction floor), refused as a round multiple (D-19) | An estimate, not a measurement: about 200000 equivalent tokens per compaction, an 80000 floor after it, about 100 calls left in the block put the break-even near 100000; 120000 adds a margin. Fixed bound (D-5), no configuration. The run still continues and the line says why. In #113 the context was 179k after design and 418k after implementation, so its boundaries sat above 120k too. |
| DC-6 | Yielded status and older drivers (brief choice 4) | (a) third verb `YIELDED <run-id> <next>` + `resume.prompt`; the spec says a reader treats an unknown verb as a stop of the entry; (b) `BLOCKED <next>: yielded …`; new drivers parse the reason; (c) (a), and a driven run splits only when its own invocation carries `--boundaries split` | R-772: (a) | No driver in the tree reads `status`. An older driver meets `YIELDED` only when a manifest asks for `split`; it then stops the entry and the ledger stays open, so the run resumes by hand. (b) makes a free-text reason load-bearing and breaks R-625; R-626 stands (Context). (c) adds a rule no shipped reader needs (D-4). |
| DC-7 | Sessions for metrics | (a) `SESSION:` ledger token, one per session of a run whose boundaries are on, Done calls emit-metrics once per id; (b) the bin takes repeated `--session`; (c) the bin finds sessions by run-key (re-opens R-458) | R-773: (a) | No bin change; `sessions[]` comes from the one ledger parser (D-11); the writer ships with its reader, Done (D-15). The last `SESSION:` id also feeds the ack predicate (section 5). |
| DC-8 | The driver state dir across sessions | (a) one dir per entry (R-619); the driver removes `status` and `resume.prompt` before it starts the next session; (b) one dir per session (amends R-619) | R-774: (a) | No craft change, no ruling re-opened. `status` stays never overwritten by craft; exit 4 catches a driver that forgot. |

## Test strategy

**Unit, engine (`node --test`, in Stryker scope).**

- `boundaries.test.js`: the default list; each single skip; review and refactoring both
  skipped (two equal slots); every block-4 phase skipped (`end`); inserted phase in each block;
  `reorder` that moves `review` before `implementation`. Property lens: for random subsets and
  orders of the canonical ids plus inserted ids, the result has three slots, each an effective
  id or `end`, positions never decrease, and no slot names a phase of block ≤ k.
- `pipeline-resolve-main.test.js`: flag beats manifest beats default; bad value exits 2 with
  the stderr line; `continue` adds no record line; other modes add exactly one.
- `manifest.test.js`: `pipeline.boundaries` accepts the three values, rejects others.
- `run-state.test.js`: `pendingBoundary` only when the `BOUNDARY(` line is the run's last
  record; a later `BOUNDARY-CROSSED` clears it; a line of another run in between does not;
  `sessions[]` keeps valid ids in order and warns on a malformed one; `lastSession` is the last
  `SESSION:` id, `null` with no line, and `null` (not the older id) when the last line is
  malformed.
- `run-progress.test.js`: `boundary` mirrors `pendingBoundary`; `lastSession` mirrors
  `lastSession`.
- `driver-state.test.js`, `driver-state-main.test.js`: `YIELDED` grammar; `resume.prompt` then
  `status` order; exit 3 on a leftover `--policy`; exit 4 on an existing `status`; exit 5 leaves
  no status.

**Script (`test/run-ledger.test.js`, temp repos via `withRun`).**

| Case | Expected |
|---|---|
| `cross` with last record `BOUNDARY(implementation): compact` | exit 0, crossing line appended, stdout `<run-key> <ledger>` |
| `cross` when the last record is anything else | exit 3, nothing written |
| `cross` names another phase than the one the run waits at | exit 3, nothing written |
| `continued in the yielding session` from a session that is not on the last `SESSION:` line, or with no id on either side | exit 3, nothing written |
| `cross` twice | second exit 3 |
| the claim file already exists although the boundary still waits | exit 3, ledger unchanged |
| two `cross` spawned at once | exactly one exit 0, one crossing line |
| outcome with `\x85`, U+0085, U+009B, U+2028, U+2029, a newline, a C0 control | exit 2, nothing written |
| outcome with `é`, `—`, `€`, NBSP | not refused by the control check (lesson 009 accept rows) |
| outcome outside the grammar | exit 2 |
| a transcript holding only the `cross` stdout | `locate --transcript` binds the run |
| `cross` exit 0 | pointer line unchanged, pointer mtime moved |
| the run directory takes no new file, or the pointer's mtime cannot move | exit 0, one crossing line; the second case warns on stderr |
| `cross` with no phase, a phase that is not a valid id, or a third argument | exit 2 |
| the ledger append fails after the claim (read-only ledger) | non-zero exit, no claim left, a later `cross` exits 0 |
| `close` | removes `.crossings/` |
| `open` again after a crash that left claims | the first boundary can be crossed |
| symlinked `.crossings` | refused, as the existing symlink rows |

**Mod (`claude plugin test`, CI-gated).** `boundary.test.tsx` with stubbed `$.session.compact`,
`$.session.usage`, `$.prompt.submit`, `$.clock`, `$.process.run`:

- Ack: a main-loop `Bash` result gains exactly the `BOUNDARY-ACK(<next>): run <run-id> …` line
  when all three conjuncts hold, and keeps an `additionalContext` another hook put there. No line
  when any one fails: split boundary, no pending boundary, `lastSession` another id or `null`,
  entrypoint `sdk-cli`, `printenv` exit 1 (unset), `printenv` throwing, a sub-agent's `Bash`.
- Entrypoint: read once per process, on the first pending compact boundary; no read in a run
  with no such boundary; `unreadable` cached on a failed read.
- Cross: turn end with `mayCompact` `null` does nothing (including after an orchestrator
  crossing in the same turn); `isAborted: true` never compacts and sets the stall text, only
  when a boundary waits; a sub-agent's turn end does nothing; an atom with `envelope: null` does
  nothing. The kit cannot reload a mod, so the same-shape reload has no test. What it rests on
  has one: the crossing takes the entrypoint from the atom, not from a new read.
- Compaction: below 120000 submits `not compacted: context <n> below 120000` without
  compacting; at 120000 it compacts; a second run in the same process, under another id or under
  the same one, compacts at the boundary the first run already crossed; `tokensBefore` and `tokensAfter` present →
  `compacted <a>-><b>`, either absent → `compacted`; `compact` rejecting N times then
  succeeding; giving up yields `compaction refused` and the stall text; boundary cleared
  mid-retry stops with no submit; a second `turn.complete` in the same process never compacts
  twice; the submitted text holds no `--policy`.

**Docs.** `test/run-record.test.js`, `test/driver-contract.test.js` and `test/craft-run.test.js`
pin the new tokens, the `BOUNDARY-ACK(` prefix the compact stop reads, the join step, the next
turn rule, the `yielded` verb row, the driver spec's turn-end paragraph and the last `RESOLVE:`
rule. `test/run-record.test.js` also pins that R4 "one writer" is unchanged.
`scripts/readme-drift.sh` and `scripts/design-lint.sh` stay green.

**Live check, one, on the worktree plugin (not the main checkout).** Haiku, `claude --bg`, a
throwaway repo, `--plugin-dir <worktree>`, `--tools Bash --setting-sources project
--strict-mcp-config`, a stub run that appends one `BOUNDARY(...): compact` line through the real
`run-ledger.sh`. Shape of `<main-repo-dir>/.claude/spike-boundary/hookprobe/run.sh`. About 48k
equivalent tokens. It proves the ack line in the `append` result, which needs the `SESSION:` id
written from `$CLAUDE_CODE_SESSION_ID` to equal the transcript file name; then the compaction
by craft's own module, the submit and the `cross`. It records O1.

Run 2026-12-15 (CLI 2.1.348, on a copy with the floor lowered to 1000 tokens): one ack, `compacted
17230->2274`, one crossing, then the next phase started. The `claude -p` run below gave its expected
lines.

Same check, plus one `claude -p` run of the same stub, same flags, `--debug-file`. Expected: no
`BOUNDARY-ACK(` line, a `BOUNDARY-CROSSED(<next>): not compacted: no boundary mod answered`
line, then the stub's next step in the same turn, and no `session.compact` call in the debug
file. It shows a print-mode run walks on uncompacted (P10, P11). A few thousand tokens more.

**Open probes.**

| # | Question | Command | What it proves |
|---|---|---|---|
| O1 | Does craft's own `session.compact` handler run, or deadlock, when craft's module starts the compaction? | the live check with `--debug-file`, then `grep 'craft@.*session.compact' <debug-file>` | Answered: neither. The log says `session.compact skipped: re-entry`, and the code refreshes itself as designed. |
| O2 | Does an interrupted turn fire `turn.complete` with `isAborted: true` (P14 saw only `false`)? | a throwaway mod logging the whole `turn.complete` event, interactive session, Esc mid-turn | If it does, the skip works as designed. If it reports `false`, the mod compacts an interrupted stop and the claim keeps one crossing (section 5, "Aborted turn"). If no `turn.complete` fires, nothing compacts and the person's next message crosses. |
| O4 | Does `$.prompt.submit` reject or queue while a turn runs? | the O2 mod, submitting during a person's turn | Either way safe: a queued prompt meets a crossed boundary and `cross` exits 3. |

O3 (does the `PostToolUse` handler finish before the next call) is closed by P12.

After the merge, as the brief says: one real craft run in `compact`, then one in `split`, each
with a token estimate and the owner's OK first.

## Out of scope

- Craftory: queue, scheduling, restart after a reboot, several runs at once. It only needs the
  flag and the `YIELDED` status.
- A model or effort per block. Not asked.
- The user's `autoCompactWindow`. It stays the safety net inside a block (R-374).
- A compaction trigger for other bindings. Under `compact` they walk on uncompacted.
- Permission requests through the relay (R-745).
- A boundary inside block 4. The background harness runs there.
- Starting the next session for the person. Undriven, the person pastes the resume prompt.
