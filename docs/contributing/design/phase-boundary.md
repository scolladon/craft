# Design — phase-boundary

> Brief: a run can stop at three block boundaries (before `implementation`, before the first
> phase after `implementation`'s block, before `validation`). Per invocation or per manifest it
> then does nothing (`continue`), lets craft's mod compact the session and continue (`compact`),
> or ends the session with a resume prompt so a new session joins the open run (`split`).
> Status: draft → self-reviewed ×3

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
| R-302, R-372 | The orchestrator is the ledger's only writer. Kept: every new ledger line is the orchestrator's. |
| R-373, R-375 | The reorient and steer hooks stay always on. The rebuild leans on them. |
| R-377, R-384 | A session binds to a run by the run-key in its transcript; run files live in the git common dir. A joined session binds the same way. |
| R-380 | `run-ledger.sh` is the one write and locate surface. New verbs land there. |
| R-450..R-454 | An open run is trusted until `close`; a refused `open` exits 3. `open` is unchanged; joining uses a new verb. |
| R-458 | Done passes the session id to emit-metrics; the bin never finds sessions from the run-key. Kept. |
| R-619..R-631 | Driver state dir from `CRAFT_DRIVER_STATE`, one dir per entry, status never overwritten, `--policy` stripped, status is the last tool call. Kept. |
| R-634 | The driver passes `CRAFT_DRIVER_STATE` through `--settings` env. Kept. |
| R-712..R-716 | The progress mod ships in the plugin; the ledger seeds `EFFECTIVE:`. The boundary logic joins that mod. |
| R-759 | The plugin `AskUserQuestion` hook routes opted-in background sessions. Unchanged. |

Doctrine that applies: D-1 (unmodelled input fails closed), D-4 (no unreachable guard),
D-5 (fixed bound), D-8 (ship on the confirmed contract), D-11 (one verdict, one home),
D-14 (probe first), D-15 (a writer ships with its reader), D-16 (a discarded input is named
on stderr).

**Pinned facts.** Claude Code 2.1.347, haiku, `claude --bg` and interactive. Evidence under
`<main-repo-dir>/.claude/spike-boundary/` (not committed).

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
| P9 | Not known: whether craft's own `session.compact` handler runs when craft's own module starts the compaction. | open probe O1 |

## Requirements

- **R1.** `continue` is today's behaviour, byte for byte: no new ledger line, no new tool call.
  Every binding without the craft mod gets it unless it asks for `split`.
- **R2.** A boundary is an explicit ledger token `BOUNDARY(<next>): <mode>`, appended after the
  previous phase is done with a green gate, naming the next phase. It is the run's last record
  when the turn ends. A turn end with any other last record never compacts.
- **R3.** A boundary is crossed once. Its crossing is the ledger line
  `BOUNDARY-CROSSED(<next>): <outcome>`, written through an atomic claim. A mod reload, a
  resumed session, a second turn end or a second session never crosses twice.
- **R4.** A refused, skipped or failed compaction still continues the run, uncompacted, and
  the crossing line says why. When no mod answers the boundary, the run continues in the same
  turn. A stalled boundary shows on the progress line.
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
| default (see DC-1) | lowest |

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
compacted <before>-><after>          tokens from the compaction result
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
`projectProgress` copies `pendingBoundary` into `ProgressView.boundary`. Both stay pure.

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
        (the mod's PostToolUse handler sees it and runs run-ledger.sh arm <run-id> q <its session>)
call 2: run-ledger.sh armed <run-id> q "$CLAUDE_CODE_SESSION_ID"
         ├─ exit 0 → final message: "Boundary before q: craft compacts this session and continues.
         │           Type anything to continue without it." End the turn.
         └─ exit 1 → run-ledger.sh cross <run-id> "$CLAUDE_CODE_SESSION_ID" <<< "not compacted: no boundary mod answered"
                     and walk on in the same turn.
```

**Stop protocol, `split`.**

```
call 1: append "BOUNDARY(q): split"
undriven → final message with the resume prompt (§6). End the turn.
driven   → last tool call: driver-state.sh yielded <run-id> q --prompt <tmp>/resume.prompt
```

**Next turn rule.** After a `BOUNDARY(...)` stop, the orchestrator's first act on any next
message is `run-ledger.sh cross`. On the plugin's continue prompt the outcome comes from that
prompt. On a person's message it is `not compacted: the person spoke first`. Exit 0 on the
plugin's prompt: rebuild (run-state) and walk from `q`. Exit 0 on a person's message: answer
that message first, as with any message mid-run. Exit 3: the boundary was already crossed;
reply one line and end the turn.

### 5. `compact`: the mod side

```mermaid
sequenceDiagram
  participant O as orchestrator (model)
  participant L as run-ledger.sh
  participant M as craft mod
  participant C as Claude Code
  O->>L: append BOUNDARY(implementation): compact
  M->>L: PostToolUse → arm demo implementation <sid>
  O->>L: armed demo implementation <sid> → exit 0
  O-->>C: final message, turn ends
  C->>M: turn.complete
  M->>M: clock.after(250 ms)
  M->>L: refresh view: boundary pending? armed for my session?
  M->>C: session.usage() → 412k ≥ floor
  M->>C: session.compact({ instructions })  (retry 250 ms, at most 40 tries)
  C-->>O: PreCompact steer, SessionStart[compact] reorient
  M->>C: prompt.submit("craft: continue run demo … outcome: compacted 412000->81000 …")
  O->>L: cross demo <sid> (stdin: compacted 412000->81000)
  O->>O: run-state, walk from implementation
```

New file `hooks/progress/boundary.ts`, wired from `register.tsx`:

- **Arm.** In the existing main-loop `classic.PostToolUse` path, after `bindAndRefresh`: when
  `view.boundary?.mode === 'compact'`, run `run-ledger.sh arm <run-id> <next> <session-id>`.
  The session id is the transcript file name without `.jsonl`.
- **Cross.** On `turn.complete` of the main loop, after the existing handler, schedule
  `crossBoundary` with `$.clock.after(BOUNDARY_DELAY_MS)` (250). It re-reads the view and
  returns when no boundary is pending, the mode is not `compact`, `armed` does not name this
  session, or this module life already handled that `next` (atom field `crossing`).
- **Size gate.** `$.session.usage().context.tokens` below `COMPACT_FLOOR_TOKENS` → no
  compaction, outcome `not compacted: context <n> below <floor>` (DC-5). Tokens absent → compact.
- **Compact.** `$.session.compact({ instructions })`, at most `MAX_COMPACT_TRIES` (40) tries
  `BOUNDARY_DELAY_MS` apart. Before each retry it re-reads the view; a boundary no longer
  pending stops the loop with no submit. Result with `skip` → `compaction skipped`; a throw on
  the last try → `compaction refused` when a turn was running, else `compaction failed`. The
  error text never reaches the outcome: only these fixed words and two integers do.
- **Submit.** `$.prompt.submit({ text })`, same bounded retry, same pending re-check.
- **Stall signal.** When the loop gives up with the boundary still pending, the attention text
  becomes `boundary before <next> — type to continue`. That is R4's "never silent" for the one
  case nobody can resume automatically.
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
4. Instead of `open`, one Bash call:
   ```
   "$ledger" cross <run-id> "$CLAUDE_CODE_SESSION_ID" <<<'joined' && "$ledger" append <run-id> resolve <<'EOF'
   SESSION: <session-id>
   RESOLVE: <first RESOLVE flags minus --policy, plus the joining --policy, or none>
   EOF
   ```
   `cross` prints `<run-key> <ledger>` exactly as `open` does. That puts the key into this
   transcript, so the reorient and steer hooks, the progress mod and the relay `taskOf` all
   bind with no change of theirs.
5. Exit 3 from `cross` → STOP `{ resolve, reason: "run <run-id> is not waiting at a split
   boundary" | "boundary before <next> already taken by another session", options: stop here }`.
   Never `close`.
6. Rebuild steps 3–6: run-state, then walk from `next`.

**The old session.** It appends nothing after its `BOUNDARY(q): split` line. If the person
writes in it later, the next turn rule applies: `cross` with `continued in the yielding
session`. Exit 0: it keeps the run. Exit 3: another session took it; it says so and stops. The
claim decides, so a live session and a joiner can never both continue.

### 7. `run-ledger.sh` verbs

| Verb | Caller | Precondition | Effect | Exit |
|---|---|---|---|---|
| `cross <run-id> <session-id>` | orchestrator | trusted pointer; run's last record is `BOUNDARY(<next>): compact\|split`; one stdin outcome line from the grammar | claims `<run-id>.crossings/<next>` with `set -C` (as `claim_impact_id`); appends `BOUNDARY-CROSSED(<next>): <outcome>`; rewrites the pointer with the same line; prints `<run-key> <ledger>` | 0; 2 bad args or outcome; 3 not waiting, or claim taken |
| `arm <run-id> <next> <session-id>` | mod | trusted pointer; last record is `BOUNDARY(<next>): compact` | writes `<run-id>.boundary` = `<next> <session-id>` with `write_atomically` | 0; 2 bad args; 3 not waiting; 4 already armed for `<next>` |
| `armed <run-id> <next> <session-id>` | orchestrator, mod | — | reads `<run-id>.boundary` | 0 names this pair; 1 otherwise |
| `close` | orchestrator | — | also removes `<run-id>.boundary` and `<run-id>.crossings/` | unchanged |

`cross` reads the run's last record with the same `LINE_RE` shape `run-state` uses: the first
field is the run id, the third starts with `BOUNDARY(`. The session id is checked against the
same grammar as `SESSION:`. The phase column of the crossing line is `<next>`.

The pointer rewrite keeps the run-key, so every transcript that already binds still binds. It
moves the pointer's mtime. The progress mod keys its locate retries on that mtime
(`bind.ts` `pointerSignature`, `isExhausted`). Without the move, a joined session whose first
Bash calls ran before `cross` would have spent its two attempts and never bind.

`cross` also accepts a pending `compact` boundary from a `--join`. That rescues a run whose
session died at a compact stop. The claim keeps the old session out if its mod submits late.

`arm` makes the mod a writer of one sidecar file. It never writes the ledger. That changes the
run-record spec sentence "the compaction hooks only read": escalated as DC-4.

### 8. Races, walked

| Race | What happens |
|---|---|
| Mod reload between `arm` and `turn.complete` | The reloaded mod reads `armed` from disk and crosses. |
| Mod reload between compaction and submit | No turn runs, so no new `turn.complete`. The stall shows on the progress line. The person types; the orchestrator crosses with `the person spoke first`. Worst case the ledger says "not compacted" for a session that was compacted. No double crossing. |
| Person types inside the 250 ms window | Their turn runs, `compact` rejects. The orchestrator crosses first thing. The mod's retry sees no pending boundary and stops without submitting. |
| Person interrupts the stop turn | The mod may still compact and submit (open probe O2). The submitted prompt crosses once; a later person message finds no pending boundary. |
| Resumed session (`--resume`, same id) | Same transcript, same key. A pending boundary is crossed by the first turn, from the mod or the person. |
| Forked copy (`--resume` on a live session) | New session id. `armed` names the original session, so the fork's mod never compacts. Its orchestrator's `cross` loses the claim and stops. |
| Two `--join` at once | One `set -C` claim wins; the other exits 3. |
| Old session and joiner at once | Same claim. |
| Two submits (reload after submit) | The second `cross` exits 3; the orchestrator replies one line. |
| A second turn end after crossing | Last record is no longer `BOUNDARY(...)`; the mod ignores it (P8). |
| Background harness | The walk never writes a boundary while a `HARNESS-BG` pid lives (section 4). With the default pipeline it cannot happen: the harness runs in block 4. |

The durable marks are the crossing claim and the crossing line. Module memory only stops a
second compaction inside one module life, where no durable mark exists yet.

### 9. Approval and flags

| Mode | `--policy` after the boundary | Other run flags |
|---|---|---|
| `compact` | Same session, same `RESOLVE:` line, from the person's own invocation. The submitted prompt adds nothing. | `RESOLVE:` |
| `split`, undriven | Only the joining invocation's. | first `RESOLVE:` minus `--policy` |
| `split`, driven | Only what the driver puts on the join prompt. `resume.prompt` carries none. | first `RESOLVE:` minus `--policy` |

The rebuild rule changes from "the `RESOLVE:` line" to "the last `RESOLVE:` line", so a
compaction inside a joined session keeps that session's policy.

### 10. Metrics

Done reads `sessions[]` from `run-state`. Empty (every `continue` run) → today's single call.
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
| C. Ledger verbs | `scripts/run-ledger.sh`: `cmd_cross`, `cmd_arm`, `cmd_armed`; reuse `load_trusted_pointer`, `write_atomically`, `has_control_chars`, the `set -C` loop of `claim_impact_id`; `cmd_close` removes the new files; `usage_exit` text | `test/run-ledger.test.js` helpers `withRun`, `ledgerOf`, `pointerOf` |
| D. State | `engine/src/run-state.js` `buildState` (+`pendingBoundary`, `sessions`), `PREFIX_CHECKS` (+`BOUNDARY(`, `SESSION:`); `engine/src/run-progress.js` `projectProgress` (+`boundary`) | `engine/test/run-state.test.js`, `engine/test/run-progress.test.js` |
| E. Mod | new `hooks/progress/boundary.ts`; `hooks/progress/register.tsx` `onBash`, `turn.complete`; `hooks/progress/state.d.ts` `ProgressView.boundary`, `ProgressState.crossing`; atom `SHAPE` → `progress-4`; `bind.ts` `ledgerArgv` reused | new `hooks/progress/boundary.test.tsx` on the `claude-code/testing` stubs of `lifecycle.test.tsx` |
| F. Driver | `engine/src/driver-state.js` `STATUS_VERBS` (+`YIELDED`), `yieldedLine(runId, next)`; `engine/src/driver-state-main.js` `VERBS` (+`yielded`), `runYielded` on `publishAll`; `scripts/driver-state.sh` usage | `engine/test/driver-state.test.js`, `engine/test/driver-state-main.test.js` |
| G. Skill and docs | `skills/run/SKILL.md` §0 0a and step 4, walk step 0, "Boundary crossing" section, "Rebuild" step 2 (last `RESOLVE:`), Done metrics; `hooks/reorient-after-compact.sh` rebuild step 1 text (last `RESOLVE:`), pinned in `test/hooks.test.js`; `docs/contributing/specs/run-record.md` tokens, run directory, single-writer; `docs/contributing/specs/driver.md` grammar, layout, yielded; `docs/guides/customizing.md` flag and key; `docs/guides/ask-relay.md` one sentence; `docs/guides/concepts.md` only if it lists the walk's turn shape | `test/run-record.test.js`, `test/driver-contract.test.js`, `test/craft-run.test.js` |

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| DC-1 | Knob home and default (brief choice 1) | (a) `pipeline.boundaries` + `--boundaries <mode>`, default `continue`; (b) same home, default `compact`, the handshake falling back per boundary; (c) flag only, no manifest key, default `continue` | (a) | `pipeline` already holds `skip` and `profile`, and the flag folds like them. A real craft run in `compact` is not proven yet (D-8). Flipping the default after that run is one constant. Cost if wrong: (a) the owner types a flag until the flip; (b) every user's run compacts three times on an unproven rebuild path; with a broken rebuild, runs stop mid-way. |
| DC-2 | How a session crosses or joins (brief choice 2) | (a) one new verb `cross`, for both modes, claim + crossing line + run-key print; (b) `open --join` for split, plain `append` for compact; (c) `cross` for split only, plain `append` for compact | (a) | `open` and its refusal (R-450..R-454) stay untouched. One claim covers the joiner race, the old-session race and the double-submit race (D-11). Cost if wrong: (b) puts the live-run refusal behind a flag of the verb it protects; (c) leaves the compact double submit to the model. |
| DC-3 | Once-only mark for `compact` | (a) durable crossing claim and line by the orchestrator, plus the mod's in-memory guard for the compaction itself; (b) a second mod-written claim file taken before compacting | (a) | No new writer beyond DC-4. The race walk (section 8) shows no double crossing. Cost if wrong: a reload in the seconds between compaction and submit, followed by an orchestrator that ignores the next turn rule, costs one extra compaction. (b) makes a reload after the claim a silent stall unless the claim also records stages. |
| DC-4 | How the orchestrator knows a mod will resume it (amends "the compaction hooks only read" in the run-record spec, R-302 spirit) | (a) the mod's `PostToolUse` runs `run-ledger.sh arm`, the orchestrator checks `armed` before ending its turn; (b) the mod appends an ack to the Bash tool result through `tool.call` (unproven API); (c) no handshake, `compact` assumed | (a) | It proves at the exact moment that the mod is loaded, bound, new enough and in this session. Only proven APIs (`$.process.run`, `PostToolUse`). The ledger keeps one writer; the mod writes one sidecar through R-380's surface. Cost if wrong: (c) leaves a run stopped in silence wherever the mod is absent. |
| DC-5 | Skip the compaction when the context is small (brief choice 3) | (a) always compact; (b) skip below a fixed `COMPACT_FLOOR_TOKENS` = 160 000 (twice the 80k floor of the cost model); (c) a manifest knob | (b) | Below twice the floor, at most half the context can go, and the summary call reads all of it. Fixed bound (D-5), no configuration. The run still continues and the line says why. Cost if wrong: a few avoidable compactions, or one boundary that should have compacted and did not. In #113 the context was 179k after design and 418k after implementation, so all three of its boundaries sat above 160k. |
| DC-6 | Yielded status and older drivers (brief choice 4) | (a) third verb `YIELDED <run-id> <next>` + `resume.prompt`; the spec says a reader treats an unknown verb as a stop of the entry; (b) `BLOCKED <next>: yielded …`; new drivers parse the reason; (c) (a), and a driven run splits only when its own invocation carries `--boundaries split` | (a) | No driver in the tree reads `status`. An older driver meets `YIELDED` only when a manifest asks for `split`; it then stops the entry and the ledger stays open, so the run resumes by hand. (b) makes a free-text reason load-bearing. (c) adds a rule no shipped reader needs (D-4). Cost if wrong: one external driver parks a run it could have resumed. |
| DC-7 | Sessions for metrics | (a) `SESSION:` ledger token in split runs, Done calls emit-metrics once per id; (b) the bin takes repeated `--session`; (c) the bin finds sessions by run-key (re-opens R-458) | (a) | No bin change; `sessions[]` comes from the one ledger parser (D-11); the writer ships with its reader, Done (D-15). Cost if wrong: (b) is a later refactor of the same data; (c) re-opens a ruling. |
| DC-8 | The driver state dir across sessions | (a) one dir per entry (R-619); the driver removes `status` and `resume.prompt` after reading `YIELDED`, then launches the join; (b) one dir per session (amends R-619) | (a) | No craft change, no ruling re-opened. `status` stays never overwritten by craft; exit 4 catches a driver that forgot. Cost if wrong: the driver keeps its own history of statuses. |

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
  `sessions[]` keeps valid ids in order and warns on a malformed one.
- `run-progress.test.js`: `boundary` mirrors `pendingBoundary`.
- `driver-state.test.js`, `driver-state-main.test.js`: `YIELDED` grammar; `resume.prompt` then
  `status` order; exit 3 on a leftover `--policy`; exit 4 on an existing `status`; exit 5 leaves
  no status.

**Script (`test/run-ledger.test.js`, temp repos via `withRun`).**

| Case | Expected |
|---|---|
| `cross` with last record `BOUNDARY(implementation): compact` | exit 0, crossing line appended, stdout `<run-key> <ledger>` |
| `cross` when the last record is anything else | exit 3, nothing written |
| `cross` twice | second exit 3 |
| two `cross` spawned at once | exactly one exit 0, one crossing line |
| outcome with `\x85`, U+0085, U+009B, U+2028, U+2029, a newline, a C0 control | exit 2, nothing written |
| outcome with `é`, `—`, `€`, NBSP | not refused by the control check (lesson 009 accept rows) |
| outcome outside the grammar | exit 2 |
| a transcript holding only the `cross` stdout | `locate --transcript` binds the run |
| `cross` exit 0 | pointer line unchanged, pointer mtime moved |
| `arm` then `armed` same pair / other session / other next | 0 / 1 / 1 |
| `arm` on a `split` boundary | exit 3 |
| `close` | removes `.boundary` and `.crossings/` |
| symlinked `.boundary` or `.crossings` | refused, as the existing symlink rows |

**Mod (`claude plugin test`, CI-gated).** `boundary.test.tsx` with stubbed `$.session.compact`,
`$.session.usage`, `$.prompt.submit`, `$.clock`, `$.process.run`: arm on a compact boundary
only; no arm on split; turn end with no pending boundary does nothing; armed for another
session does nothing; below the floor submits `not compacted: context …` without compacting;
`compact` rejecting N times then succeeding; giving up yields `compaction refused` and the
stall attention; boundary cleared mid-retry stops with no submit; a second `turn.complete` in
the same module life never compacts twice; the submitted text holds no `--policy`.

**Docs.** `test/run-record.test.js`, `test/driver-contract.test.js` and `test/craft-run.test.js`
pin the new tokens, the join step, the next turn rule, the `yielded` verb row and the last
`RESOLVE:` rule. `scripts/readme-drift.sh` and `scripts/design-lint.sh` stay green.

**Live check, one, on the worktree plugin (not the main checkout).** Haiku, `claude --bg`, a
throwaway repo, `--plugin-dir <worktree>`, `--tools Bash --setting-sources project
--strict-mcp-config`, a stub run that appends one `BOUNDARY(...): compact` line through the real
`run-ledger.sh`. Shape of `<main-repo-dir>/.claude/spike-boundary/hookprobe/run.sh`. About 48k
equivalent tokens. It proves the arm, the compaction by craft's own module, the submit and the
`cross`, and records O1 and O3.

**Open probes.**

| # | Question | Command | What it proves |
|---|---|---|---|
| O1 | Does craft's own `session.compact` handler run, or deadlock, when craft's module starts the compaction? | the live check with `--debug-file`, then `grep 'craft@.*session.compact' <debug-file>` | Nothing in the design depends on it: the code refreshes itself. A deadlock would show as no `settled` line and a `compaction failed` crossing. |
| O2 | Does `turn.complete` say that the person interrupted the turn? | a throwaway mod logging the whole `turn.complete` event, interactive session, Esc mid-turn | If it does, the mod skips an interrupted stop turn. |
| O3 | Does the `PostToolUse` mod handler finish before the model's next call sees the tool result? | the live check: `arm` stamp in the debug log before the `armed` call | The handshake ordering. If it does not, `armed` gains a bounded wait. |
| O4 | Does `$.prompt.submit` reject or queue while a turn runs? | the O2 mod, submitting during a person's turn | Either way safe: a queued prompt meets a crossed boundary and `cross` exits 3. |

After the merge, as the brief says: one real craft run in `compact`, then one in `split`, each
with a token estimate and the owner's OK first.

## Out of scope

- Craftory: queue, scheduling, restart after a reboot, several runs at once. It only needs the
  flag and the `YIELDED` status.
- A model or effort per block. Not asked.
- The user's `autoCompactWindow`. It stays the safety net inside a block (R-374).
- A compaction trigger for other bindings. They get `continue` and `split`.
- Permission requests through the relay (R-745).
- A boundary inside block 4. The background harness runs there.
- Starting the next session for the person. Undriven, the person pastes the resume prompt.
