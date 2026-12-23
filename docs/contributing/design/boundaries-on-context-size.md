# Design — boundaries-on-context-size

> Brief: cut a `compact` run wherever its context is large, not only at its three fixed slots.
> Status: draft → self-reviewed ×3

## Context

One orchestrator call costs about 0.1 × its context. Today three fixed slots cut the session.
Nothing cuts it inside review or after validation, where the context is largest.

```
 today      spec | impl | review c1 c2 c3 ........ | validation docs lessons propose ...
                 ^      ^                          ^                         up to 465k and 561k

 after      spec | impl | review c1 | c2 ...|c4 .. | validation docs | lessons ... | propose ...
                 ^      ^           :       :      ^                 :             :
                 ^ slot, floor 120000      : size cut, only when the context is 250000 or more
```

The stop itself does not change. A size cut is an ordinary `compact` boundary at a new place.

**What exists.**

| Surface | Today | Where |
|---|---|---|
| Slots | first phase of blocks 2, 3 and 4 | `engine/src/boundaries.js` `boundaryCuts` |
| Ledger record | `BOUNDARIES: compact before=<s1>,<s2>,<s3>`, absent in `continue` | `applyBoundaries` |
| Stop, ack, compact, submit | `BOUNDARY(<next>): compact` → `BOUNDARY-ACK` → turn ends → mod compacts and submits → `cross` | `skills/run/SKILL.md` walk step 0; `hooks/progress/boundary.ts` |
| Ledger to state | `deriveRunState`, `pendingBoundary` = the last record only | `engine/src/run-state.js` |
| Ledger to mod | `projectProgress(lines, runId)` gives the `ProgressView` | `engine/src/run-progress.js` |
| Resume | the table of "Rebuild after compaction" | `skills/run/SKILL.md` |

**Rulings kept.** R-767, R-775, R-776 (modes and default), R-768 (`cross` is the one verb), R-769
(once-only mark: claim, ledger line, in-memory guard), R-770 (one line in the tool result, no file, only
when the session outlives its turn), R-771 (120000 floor, no knob), R-773 (`SESSION:`), R-380 (one ledger
script), R-381 (findings files). None is re-opened.

**Pinned facts.** P7, P11, P12 and P13 are those of [phase-boundary](phase-boundary.md).

| # | Fact | Proof |
|---|---|---|
| S1 | `$.session.usage()` can be called from the `classic.PostToolUse` handler. | The handler's `$` is the full `EngineInterface` in the host types written by 2.1.347. A prototype that calls it there type-checks with no new error, and passes in the test host of 2.1.357. |
| S2 | It returns `context.tokens`: "input tokens the last response was answered over". The key is absent "until the first response of the live window", so also right after a compaction. The plain call sends no request. | host types, `SessionContextUsage`; P7 saw the same shape live, at a turn end |
| S3 | `run-ledger.sh append` and `cross`, `BOUNDARY_RE` of run-state and the crossings directory accept `review-c2` as they are. | throwaway repository, section 5 |

**Not proven live:** the value of S2 inside `PostToolUse`. A live probe spends tokens, so it needs the
owner's word. When the number is missing the mod stays silent, so a wrong S1 costs the saving, not a run.
The first run after the merge shows it.

## Requirements

- **R1.** A size cut happens only when the context is at or above 250000 tokens at a candidate.
- **R2.** A candidate below that costs nothing: no orchestrator call, no ledger line, no turn end.
- **R3.** Candidates sit at phase entries and at the start of every review cycle after the first, with
  the exclusions of section 3.
- **R4.** The three slots, their floor and their text behave as today.
- **R5.** A cut inside review resumes at that cycle from the ledger, git and the findings files.
  No dimension that converged is reviewed again. No open dimension is lost.
- **R6.** A repeated, late or misnamed `cross` of a size cut exits 3 and writes nothing.
- **R7.** A `continue` run and a `split` run get no offer, no new line and no new call.
- **R8.** With no mod, with a non-`cli` entrypoint or with no readable size, the walk goes on as today.
- **R9.** No flag and no manifest key. The threshold is one constant.

## Design

### 1. The flow

```
 walk: append … GATE(review): green            (a line the walk writes today)
 mod:  round closed → key review-c2 → 336112 ≥ 250000 → adds to that call's result
         BOUNDARY-DUE(review-c2): run demo — context 336112
 walk: one append, two lines
         CYCLE(review): c2 dims=security,tests since=865c3cd
         BOUNDARY(review-c2): compact
 mod:  BOUNDARY-ACK(review-c2): run demo …     from here on, today's protocol
 walk: ends the turn → mod compacts, submits → cross demo review-c2 → rebuild → fan out cycle 2

 below 250000: the mod adds nothing, and the walk does what it does today
```

### 2. Who decides, and at what price

The orchestrator cannot see its context size. The mod can. The two runs had 10 and 7 candidates, of
which 6 and 5 were below the threshold (section 7).

| | (a) the walk appends a candidate line everywhere, the mod answers | (b) the mod offers in the result of an append made anyway | (c) the candidate line rides in an append made anyway, the mod answers |
|---|---|---|---|
| Extra calls, candidate below | 1 | **0** | 0 |
| Extra lines, candidate below | 1 or 2 | **0** | 1 |
| Extra calls, on a cut | 0 | 1 (the `BOUNDARY` append) | 0 |
| Price per run | 0.26 M and 0.18 M for nothing (43k and 36k per append-only call) | about 0.03 M per cut | none |
| Where the places are written | in the walk's prose | in one tested function | in the walk's prose |
| No mod | a line and a `cross` at each place | nothing happens | a line at each place |
| Weak point | pays most where nothing is saved | the walk must react to a line it did not ask for | every place leaves a pending boundary: any turn end there, a question included, makes the mod submit |

**(b).** It is the only one with no trace below the threshold.

### 3. The candidate projection

New file `engine/src/cut-candidate.js`, pure. One function, read by the mod through the view, so the rule has one home.

```js
/** @returns {string | null} the position where the run could be cut now */
export function cutCandidate(ids, records, { inFlight, next, findings })
```

It returns a key, or `null`, in this order:

| # | Ledger state | Key |
|---|---|---|
| 1 | no `BOUNDARIES: compact before=…` record (`continue`, `split`) | `null` |
| 2 | no phase in flight | `next` |
| 3 | one phase in flight, and the last record is its `PHASE-START` | that phase |
| 4 | only `review` in flight, and the last record that opens with `FINDINGS(` or `GATE(review):` is `GATE(review): green` | `review-c<N>`, N = highest `FINDINGS` cycle + 1 |
| 5 | anything else, two phases in flight included | `null` |

Row 3 is needed: the walk often writes `PHASE-DONE(p)` and `PHASE-START(q)` in one append.
Row 4 looks at the last round record, not at the last record: in 2 of the 7 rounds that a new cycle
followed, a note came after the `GATE` line.
Row 5 keeps the rule that no boundary is crossed while a harness runs: its phase stays in flight.

A key is then dropped, so the result is `null`, when it is:

| Dropped key | Why |
|---|---|
| a phase up to the last of `workspace`, `requirements`, `design` | these phases take the brief from the conversation. No artifact holds it yet, and a stop must not rely on the summary. |
| one of the three slots | walk step 0 owns it |
| the phase just before a slot (`planning`, `refactoring`) | the slot compacts right after. Measured: `planning` at 307k had 16 calls left and lost 0.10 M, `refactoring` at 263k had 4 and lost 0.29 M. |
| a key with a `BOUNDARY-CROSSED(` or `BOUNDARY-PASSED(` record | crossed once |

`projectProgress` adds `candidate: cutCandidate(ids, records, state)` to its view. `run-state` does not
change: the rebuild has no use for a candidate.

Replayed on the appends of both real runs, the prototype finds:

| Run | Candidates and context |
|---|---|
| doctrine-learning | decisions 219k, review-c2 320k, review-c3 395k, review-c4 462k, review-c5 497k, architecture 270k, lessons 274k, impact-triage 303k, propose 491k, integrate 510k |
| doctrine-user-level | decisions 162k, review-c2 336k, review-c3 390k, review-c4 444k, lessons 277k, propose 299k, integrate 319k |

### 4. The mod

In the main-loop `Bash` path of `classic.PostToolUse`, after `onBash`. An ack comes first; an offer only
when there is no ack.

```ts
async function dueFor($: Ctx & UsageHost): Promise<string | null> {
  const state = await read($, progress)
  const key = unjudgedCandidate(state)
  if (key === null || state.view === null) return null
  await commit($, { judged: crossingKey(state.view.run, key) })
  const tokens = await contextTokens($)
  if (!isCutWorthy(tokens) || !(await outlivesTurn($))) return null
  return dueLine(state.view.run, key, tokens)
}
```

`dueLine` = `BOUNDARY-DUE(<key>): run <run-id> — context <tokens>`.

- **Judged once.** The atom field `judged: string | null` holds the last key looked at, offered or not.
  Without it the same key would be offered again by a later `Bash` call, when the reviewers are already
  out. It is the in-memory guard of R-769, as `crossing` is. No file. It goes with the binding, because
  a later run may reuse the id of a closed one.
- **Order.** Ledger facts, then the size, then the entrypoint. A run that never gets large never spawns
  `printenv`.
- **Who holds the run.** `unjudgedCandidate` shares two conjuncts with `mayCompact`: the run is not closed,
  and the last `SESSION:` id is this session.
- **At the turn end nothing changes.** `crossBoundary` sees a pending `compact` boundary and applies the
  120000 floor, which 250000 always passes.

| Case | Mod |
|---|---|
| `continue` or `split` run | silent, and it does not read the size |
| context 249999 | silent; 250000 speaks |
| size absent or `usage` throws | silent. At a slot, an absent size still compacts, as today. |
| entrypoint not `cli`, or unreadable | silent |
| `Bash` call of a sub-agent | silent. The key stays unjudged for the main loop. |
| another session holds the run | silent |

### 5. The position key, end to end

The key of a cycle is `review-c<N>`: a string the phase grammar `[a-z][a-z0-9-]*` already accepts. So
no regex and no script line moves.

| Surface | With `review-c2` | Change |
|---|---|---|
| walk, `append <run-id> <q>` | `append demo review-c2` | none: no code reads the phase column |
| `BOUNDARY(<next>)`, `BOUNDARY-CROSSED(<next>)` | `BOUNDARY(review-c2): compact` | none |
| `cross <run-id> <next>`, `<run-id>.crossings/` | `cross demo review-c2`, one file `review-c2` | none |
| run-state | `pendingBoundary: { next: "review-c2" }`, `inFlight: [review]`, `next: "refactoring"` | none |
| mod `crossingKey`, continue prompt | `demo:review-c2`, `at the boundary before review-c2.` | none |
| status line | phase text still `review c1`; stall text `boundary before review-c2 — type to continue` | none |
| `/craft:run --join` after a dead session | takes `review-c2` from the last line | none |
| run skill, "walk from `<next>`" | means: the in-flight `review` phase, at the fan-out of cycle 2 | one sentence |

Probed in a throwaway repository, on the script as it is:

| Call | Exit |
|---|---|
| `cross demo review` while `review-c2` waits | 3 |
| `cross demo review-c2` | 0 |
| the same again | 3 |
| the same while `review-c3` waits | 3, and `review-c3` still waits |

An inserted phase could be named `review-c2`. Its entry would then find the key already crossed, and get
no offer. That run misses one saving; nothing stops.

### 6. A cut inside review: what the rebuild needs

The mod offers only after `GATE(review): green`. `skills/review/SKILL.md` step 3 runs that gate after the
round, when every actionable finding is fixed or `RULED-OUT`. So no finding is open at the cut. `FIX` is
not a defined token: one session wrote it out of habit, the other never did. The success check reads the
commits of `<sha>..HEAD` and the `RULED-OUT` lines instead.

| Cycle N needs | Where it is | Today |
|---|---|---|
| the findings of cycle N−1 | the files named by the `FINDINGS` lines, `findings[]` of run-state | yes |
| what became of them | fix commits, `RULED-OUT`, `DEFERRED` and `FOLDED` lines, the green gate | yes |
| N | the key on the `BOUNDARY-CROSSED` line | yes, with the key |
| stop rule, passes, `max_cycles` | the Resolution, re-derived | yes |
| **which dimensions relaunch** | nowhere | **missing** |
| **the fix delta they read** | nowhere | **missing** |

Two proofs that the last two rows are a real gap:

- The resume row says: "A dimension with no `FINDINGS` line for the cycle is re-spawned". At cycle 2 a
  dimension that converged has no `c2` line. It would be reviewed twice.
- The session of doctrine-user-level wrote the two facts by itself, three times, under a token no text
  defines: `CYCLE(review): c2 spawned for security and tests over the fix delta 865c3cd..836230b; …`.
  The session of doctrine-learning wrote them nowhere, over four relaunches.

**The line.** The append that stops inside review writes it first:

```
CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>
```

`dims` are the dimensions cycle N relaunches. `<sha>` is the `HEAD` that the reviewers of cycle N−1
read. The delta of cycle N is `<sha>..HEAD`. The `BOUNDARY` line comes last, because only a last record
waits. The line is written at a cut only, so a `continue` run writes nothing new. The reorient hook
already prints the last 30 ledger lines, so it comes back with the compaction. It is greppable only,
like `RULED-OUT`: run-state does not parse it.

**The resume row for `review`** becomes one rule. It does not depend on the order of the lines, so it
also holds when an automatic compaction lands in the middle of cycle N:

> The current cycle is the highest `c<N>` on a `CYCLE(review):` or `FINDINGS` line. Its dimensions are
> the `dims` of its `CYCLE` line, or all of them when it has none. Trust a `CYCLE` line only when `since`
> matches `^[0-9a-f]{7,40}$`, `git merge-base --is-ancestor <since> HEAD` exits 0, `<since>..HEAD` holds a
> commit, and `dims` names at least one dimension and only dimensions of `phase.harness`. Otherwise
> ignore the line: the dimensions of the cycle are all of them, and each one re-spawned reads the full
> scope of round 1. A dimension of that cycle with no
> `FINDINGS` line for it is re-spawned: the run was cut before the fan-out, or a compaction right after
> the fan-out returned dropped the reviewer output before it was persisted. With a trusted `since`, it reads
> `<since>..HEAD`, its last findings file and the `RULED-OUT` lines. For the others, reload `findings[]`,
> the fix commits of `git log` and the `RULED-OUT` lines.

A cycle with no `CYCLE` line keeps today's behaviour. The trust test exists because the session writes
the line from its memory, and a wrong `since` fails open: an empty range reads as zero findings, so the
fixes of the previous cycle would converge unread. The test catches an empty range, not a short one: the
sha of one of the round's own fix commits passes. The session writes the line while the previous
fan-out is still in its context, so this is accepted.

### 7. The threshold, and what it is worth

Inputs, measured on the six real slot cuts of the two runs. `S` is the context at the cut.

| Input | Value | Spread |
|---|---|---|
| Context at the walk's first call after a cut | 140k | 135k to 146k |
| From the compaction to the next `PHASE-START` | 226k equivalent tokens | 212k to 236k |
| `BOUNDARY` append and final message | 0.23 × S | 0.22 to 0.25 |
| Summary call: reads S, writes about 7100 tokens | 0.1 × S + 36k | estimate, from the summary's length |
| Orchestrator calls until the next cut, in the replay below | 50, the median | 26, 42, 48, 51, 54, 75 |

```
 cost    = 262k + 0.33 S          0.34 M at 250k, 0.36 M at 300k
 saving  = 0.1 × (S − 140k) × calls until the next cut
 50 calls → break-even 206k       26 calls → 275k       75 calls → 183k
```

**250000**: the break-even at the median, 206k, plus about 20%. R-771 took the same margin.

Replay of the rule of section 3 with these inputs, net saving on the orchestrator (20.9 M and 12.3 M):

| Threshold | doctrine-learning | doctrine-user-level |
|---|---|---|
| 200k | 2.97 M, 6 cuts | 0.98 M, 3 cuts |
| 225k | 3.17 M, 4 cuts | 0.98 M, 3 cuts |
| **250k** | **3.17 M (15%), 4 cuts** | **1.17 M (10%), 2 cuts** |
| 275k | 3.20 M, 4 cuts | 1.17 M, 2 cuts |
| 300k | 3.11 M, 4 cuts | 1.00 M, 2 cuts |
| 325k | 2.41 M, 2 cuts | 0.63 M, 1 cut |
| 250k, phase entries only | 1.93 M | 0.55 M |
| 250k, `planning` and `refactoring` allowed too | 3.07 M | 0.88 M |

The curve is flat from 225k to 300k, so a knob would buy nothing.

These figures are lower than the brief's 4.45 M and 1.79 M. The brief's simulation took 110k after a cut
and 0.22 M per cut. The measured values are 140k and 0.34 to 0.38 M.

**Limits.** A simulation over two runs. It assumes the same calls happen after a cut.

**The brief's success numbers.** The replay improves each one and reaches none:

| Measure (doctrine-learning, doctrine-user-level) | Real runs | Replay at 250k | Brief's target |
|---|---|---|---|
| Peak context | 561k, 465k | 360k, 336k | under 300k |
| Per call after cycle 1 of review | 68k, 54k | 39k, 34k | under 30k |
| From the entry of `propose` to the last call | 2.82 M, 2.04 M | 1.14 M, 1.31 M | under 0.7 M |

The windows are this replay's own, so its real figures differ from the brief's 55k, 48k, 2.14 M and
1.87 M.

The peaks come from stretches with no candidate: review cycle 1 alone goes from 149k to 320k and 336k,
and the impact triage of doctrine-learning ran its own review rounds. A fixer sub-agent, the third run of
the sequence, is what shortens cycle 1. The first run after the merge should be read against the middle
column.

### 8. No candidate before an implementation part

`sim2.py` was copied to `sim3.py`, with a candidate before each part spawn. Net saving, and the change
that parts bring:

| Threshold | Run | Brief's inputs: without → with parts | Measured inputs: without → with parts |
|---|---|---|---|
| 200k | doctrine-learning | 4.75 → 4.87 M | 2.97 → 2.76 M |
| 200k | doctrine-user-level | 1.64 → 1.58 M | 0.98 → 0.76 M |
| 250k | doctrine-learning | 4.45 → 4.64 M | 3.17 → 3.15 M |
| 250k | doctrine-user-level | 1.79 → 1.79 M | 1.17 → 1.17 M |
| 300k | doctrine-learning | 3.79 → 3.73 M | 3.11 → 2.88 M |
| 300k | doctrine-user-level | 1.69 → 1.69 M | 1.00 → 1.00 M |

A part costs the orchestrator four or five calls, and the `review` slot follows. The gain is zero or
less with the measured inputs. A simulation over two runs, again. Parts stay out.

### 9. Races and stale reads

| Case | What happens |
|---|---|
| The mod reads the size at the append, the walk acts one call later | The context only grew, by a few thousand tokens. The turn end applies the floor of 120000. No second check of 250000. |
| The offer is taken late, after the fan-out | The text says the very next call. If it still happens, the resume rule of section 6 spawns only the dimensions with no `FINDINGS` line. |
| The offer is ignored or missed | Nothing is pending. The next candidate is judged on its own. |
| Parallel calls in one batch: append and another `Bash` | The hooks may run at the same time. Both can add the same line (seen in the test host). Same key, one `BOUNDARY` append. |
| Parallel calls: append and the reviewers' spawn | The offer arrives with agents out. The walk ignores it. |
| Review has converged when `GATE(review): green` lands | The offer names a cycle that does not follow. The walk ignores it. |
| An automatic compaction between the offer and the append | The offer is gone, the context is small, and `judged` stays. The walk rebuilds. |
| The person interrupts before the append | Nothing is pending, so nothing stalls. |
| No ack after `BOUNDARY(review-c2)` | `cross … no boundary mod answered`, and on. The key is settled. |
| The compaction is refused or skipped | The crossing line says so. The next candidate is judged. |
| The mod reloads | Same shape: `judged` stays. New shape: the key can be offered once more; the walk's own conditions hold. |
| A second submit, a late prompt, a second session | `cross` names the boundary and exits 3 (section 5, lesson 023). |
| Any text can print an offer-shaped line | The walk takes a key only when it is a phase id of the run or `review-c<N>`. The worst case is one compaction at that place. |

### 10. Other modes and other harnesses

- **`continue`.** No `BOUNDARIES:` record, so row 1 of section 3 gives `null`. No line, no call.
- **`split`.** Same row: the record says `split`. A split needs a new session, so it does not multiply.
- **No mod** (other bindings, mods off, `claude -p`). No offer. The rule in the walk has nothing to react to.
- **`autoCompactWindow: 233000`.** The guide recommends it, and it fires at 200000. Such a session never
  reaches 250000, so it gets no size cut. Nothing breaks.

### 11. Text to change

Run skill, walk step 0, after the `split` protocol:

> **Size cut, `compact` only.** Away from the slots you check nothing and you write nothing. When the
> context is large, the mod adds one line to a tool result, normally that of a ledger append:
> `BOUNDARY-DUE(<key>): run <run-id> — context <n>`. `<key>` is a phase id of this run, also when its
> `PHASE-START` line is already written, or `review-c<N>`, the start of review cycle N. Take the offer when
> the line names this run, `<key>` is the work you start next, and no agent you spawned is still out: in
> the very next call, run the stop protocol of `compact` with `<key>` as `<q>`. Otherwise ignore the line.
> For `review-c<N>`, the same append first writes `CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>`: the
> dimensions cycle N relaunches, and the `HEAD` the reviewers of the previous cycle read. With no
> acknowledgement, cross as above, then go on with the work of `<key>`: for `review-c<N>`, the fan-out of
> cycle N.

| File | Change |
|---|---|
| `skills/run/SKILL.md` | the paragraph above; token table: `CYCLE(review):` row, `BOUNDARY-DUE(` beside the `BOUNDARY-ACK(` sentence; "Boundary crossing": `<next>` can be `review-c<N>`; the `review` resume row |
| `skills/review/SKILL.md` | step 2: the re-spawn bullet takes the cycle's dimensions from its `CYCLE` line; step 3: the round's `GATE(review):` line lands in the gate's own call or the next one; step 4: an offer is taken before the fan-out of cycle N, and ignored when no cycle follows |
| `docs/contributing/specs/run-record.md` | `BOUNDARY` rows: `<next>` is a phase id or `review-c<N>`; `CYCLE(review):` in the greppable-only list; `BOUNDARY-DUE(` lives only in a tool result; write cadence 5: a boundary is a slot or a size cut |
| `docs/guides/customizing.md` | "A run has three boundaries" becomes three fixed ones plus the size cuts; one bullet: from 250000 tokens, where, and that nothing shows below; the 120000 bullet names the fixed ones; the `autoCompactWindow` sentence; the sentence "It acts on the session only at a `compact` boundary" also names the added line |
| `CHANGELOG.md` | `[Unreleased]`, `### Changed` |

Left as they are: `CHANGELOG.md` 3.0.0 (released), `docs/contributing/specs/driver.md` (its text says
"each boundary" and stays true), the comments of `engine/src/boundaries.js` (it still owns three slots),
and the designs `phase-boundary.md` and `default-compact-boundaries.md` (dated records).

**Adapters.** No copy to update. `adapters/opencode/commands/craft-review.md` and
`adapters/pi/prompts/craft-review.md` point at the skill and restate nothing. The agent copies
follow `agents/*.md`, which do not change.

### 12. `rule-vs-fact-stated`: why standing rules, not one missing fact

The fact considered: "the context holds 336112 tokens". The mod can print it. It would not change the
outcome: the model has no break-even, does not know that a stop here restarts by itself, and does not
know what the rebuild will miss.

| New standing rule | Why a fact does not suffice |
|---|---|
| Take a `BOUNDARY-DUE` offer in the next call, only when its work is next and no agent is out (`skills/run/SKILL.md`) | The size does not say how to stop. A stop with reviewers out loses their output. |
| A cut inside review writes `CYCLE(review):` before its `BOUNDARY` line (`skills/run/SKILL.md`) | The facts exist only in the session that is about to lose them. Someone must write them at that moment. |
| The resumed cycle takes its dimensions from the `CYCLE` line (`skills/run/SKILL.md`, `skills/review/SKILL.md`) | Today's row orders a re-spawn of each dimension with no `FINDINGS` line. A fact beside that order does not lift it. |

### 13. Parts and their context

| Part | Files and symbols | Extend |
|---|---|---|
| A. Projection | new `engine/src/cut-candidate.js` `cutCandidate(ids, records, state)`; imports `PHASE_ID`, `PHASE_START_RE` from `engine/src/run-state.js`; `engine/src/run-progress.js` `projectProgress` and its `ProgressView` typedef gain `candidate` | new `engine/test/cut-candidate.test.js`; `engine/test/run-progress.test.js` (`readFixture`, `impacts-and-cycles.md`) |
| B. Mod | `hooks/progress/boundary.ts`: `CUT_THRESHOLD_TOKENS` 250000, `DUE_PREFIX`, `unjudgedCandidate(state)`, `isCutWorthy(tokens)`, `dueLine(runId, key, tokens)`; `pendingCompactNext` splits into `heldView` and its boundary test; `withAck(result, runId, next)` becomes `withLine(result, line)`; `contextTokens` is exported and takes a `UsageHost`. `hooks/progress/register.tsx`: `acked` becomes `answered` = ack or offer; `outlivesTurn` reads the entrypoint once; `EMPTY` gains `judged: null`; `SHAPE` becomes `progress-5`. `hooks/progress/state.d.ts`: `ProgressView.candidate`, `ProgressState.judged` | new `hooks/progress/due.test.tsx`, on the `rig` of `boundary.test.tsx` plus a `session.usage` stub |
| C. Skills and pins | `skills/run/SKILL.md`, `skills/review/SKILL.md` per section 11. No change in `scripts/run-ledger.sh` nor `engine/src/run-state.js` | `test/boundary-prose.test.js` (`sliceProse`, `assertIncludesAll`); `test/run-record.test.js` token list (lines 25 to 37) and the review test; `test/run-ledger-cross.test.js` (`withRun`, `ledgerOf`, `crossingsOf`); `engine/test/run-state.test.js` near line 560 |
| D. Docs | `docs/contributing/specs/run-record.md`, `docs/guides/customizing.md`, `CHANGELOG.md` | `test/boundary-prose.test.js` guide and spec tests |

A comes before B. C and D follow in any order.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Who raises a candidate | (a) the walk appends a line at each place and the mod answers; (b) the mod offers in the result of an append made anyway; (c) the candidate line rides in such an append | **(b)** | (a) costs 0.26 M and 0.18 M a run for candidates that do nothing. (c) leaves a pending boundary at every place. Trade-off: size-cut-trigger -> mod-offers. Basis: R-770, PRINCIPLE(cost claims come from measurement), BRIEF(a candidate that finds a small context costs nothing). |
| 2 | Where the candidates sit | (a) phase entries and review cycles after the first; (b) also before each implementation part; (c) phase entries only | **(a)** | At 250k, (b) changes the saving by −0.02 M and 0.00 M. (c) loses 1.24 M and 0.62 M. Trade-off: size-cut-places -> entries-and-cycles. Basis: PRINCIPLE(cost claims come from measurement), BRIEF(extend the simulation before adding a part candidate). |
| 3 | Which phase entries are left out | (a) phases up to `design`, and the phase just before a slot; (b) none | **(a)** | Before the design doc, the brief lives only in the conversation. Just before a slot, a cut pays twice: 0.10 M and 0.29 M lost. Trade-off: cut-without-payback -> leave-out. Basis: PRINCIPLE(cost claims come from measurement), BRIEF(never rely on what the summary keeps). |
| 4 | The threshold | (a) 250000, fixed; (b) 200000, fixed; (c) a manifest knob | **(a)** | Break-even 206k at the median of 50 calls, plus about 20%. The saving is flat from 225k to 300k, so a knob buys nothing. Trade-off: size-cut-threshold -> break-even-plus-margin. Basis: DOCTRINE(D-19), R-771. |
| 5 | The floor of the three slots | (a) keep 120000; (b) 250000 everywhere | **(a)** | (b) would have dropped the two cuts of doctrine-user-level at 239k and 235k. They saved about 0.38 M and 1.04 M for 0.34 M each. No real slot has met a context under 200k. Trade-off: slot-floor -> keep. Basis: R-771. |
| 6 | The key of a cut inside review | (a) `review-c<N>`, inside the phase grammar; (b) `review:c<N>`, a new grammar; (c) a token and a verb of its own | **(a)** | (a) moves no regex and no script line, and `cross` refuses a late call as it is. Trade-off: cycle-position-key -> phase-shaped. Basis: R-768, PRINCIPLE(DRY). |
| 7 | `split` runs | (a) no size cut; (b) the same candidates | **(a)** | Each split needs a new session, started by a person or a driver. Trade-off: size-cut-in-split -> compact-only. Basis: BRIEF(a split is a new session and should not multiply). |
| 8 | How the resumed cycle knows its dimensions and its delta | (a) a `CYCLE(review):` line in the append of the cut; (b) the same line at every cycle of every run; (c) derived from the findings files and git | **(a)** | (b) adds a line to a `continue` run. (c) cannot find the delta: git does not say which round a fix commit belongs to. Trade-off: cycle-facts -> line-at-the-cut. Basis: DOCTRINE(D-15), BRIEF(the ledger outranks the summary), BRIEF(a continue run writes no new line). |
| 9 | What stops a second offer of one key | (a) an in-memory key in the mod; (b) a ledger line; (c) nothing, the walk judges each time | **(a)** | (b) writes a line for a candidate that does nothing. (c) offers a cut while the reviewers are out. Trade-off: once-only-offer -> in-memory-guard. Basis: R-769. |
| 10 | Whether the size cut is on from the merge | (a) on in every `compact` run; (b) behind an opt-in until one run passes | **(a)** | The stop path has run in real sessions. The resume at a review cycle has not. (b) needs a flag, a second change, and that flag on the proof run. ASK(a): D-20 says to ship opt-in and flip after one real run. The brief wants a fixed default with no configuration and takes the first run after the merge as the proof. The owner ruled (a), with no release before that run passes. |

## Test strategy

**Existing tests.** In a throwaway copy with the prototype of parts A and B, the 103 mod tests and the
93 tests of `run-state` and `run-progress` stay green with no edit. The prose pins of
`test/boundary-prose.test.js` and `test/run-record.test.js` stay true with the text of section 11: it
keeps the sentences they quote (`BOUNDARY-ACK(<next>):` "is never a ledger line", `stops once`, `120000`,
`re-spawned`). These tests gain phrases; none is reworded.

**Engine, `engine/test/cut-candidate.test.js`** (`node --test`, mutation scope).

- One row per line of the two tables of section 3: `continue`, `split`, between phases, `auto-skip:` last,
  `PHASE-DONE` and `PHASE-START` in one append, a started phase with a later record, two phases in flight.
- Review: green after findings; a note after the green; red after a green; findings after a green; green
  with no findings; `review-c10` after nine cycles.
- Dropped keys: each slot, `planning` and `refactoring`, `design` and an inserted phase before it, a
  crossed key, a passed key. A crossed `review-c2` and a new round give `review-c3`.
- Property lens: for random phase lists, ledgers and cycle counts, the result is `null`, an effective id
  that is no slot, or `review-c<N>` with N above every recorded cycle; and it always matches the phase grammar.
- `run-progress.test.js`: the view mirrors the function.

**Mod, `hooks/progress/due.test.tsx`** (`claude plugin test .`).

- Each row of the table of section 4. The `continue` row also asserts that the size was not read, and the
  249999 row that `printenv` was not spawned.
- The exact line at 250000. A second `Bash` call adds nothing. A new round is offered.
- A pending `BOUNDARY(review-c2)` gets the ack and no offer. Text from another hook is kept.
- Two calls at once never give two different keys.
- `boundary-cross.test.tsx` gains one crossing at `review-c2`: compacts once, and the prompt names it.

**Script, `test/run-ledger-cross.test.js`.** The four rows of section 5. No source change: they pin that
the key stays inside the grammar, and that a late call is refused (lesson 023).

**State, `engine/test/run-state.test.js`.** `BOUNDARY(review-c2): compact` last gives that
`pendingBoundary`, with `review` in flight and no warning. A `CYCLE(review):` line raises no warning.

**Prose.** The run skill's step 0 holds the offer, its three conditions and the `CYCLE` line before the
`BOUNDARY` line. The resume row names `CYCLE(review):`, `dims`, `since` and `<since>..HEAD`. The review
skill names the offer in step 4 and the `CYCLE` line in the re-spawn bullet. The spec lists `CYCLE(review):`
and keeps `BOUNDARY-DUE(` out of the ledger. The guide names 250000 beside 120000.

**Live.** The first run after the merge. Read the ledger for each cut and its sizes, then the measures of
section 7. Check that each converged dimension has one `FINDINGS` line per cycle it ran, and no more.

## Out of scope

- The 120000 floor and the three slots. R-771 stands.
- A candidate inside a review round, inside a part or inside impact triage. No append marks a safe place.
- Who applies review fixes, and what the security reviewer does in cycle 1. Runs 3 and 2 of the sequence.
- A `CYCLE` line in runs that are not cut. An automatic compaction inside a later cycle of a `continue` run
  keeps today's behaviour.
- An orchestrator row in the metrics file, and fewer bookkeeping appends. The brief leaves both out.
- The relay and the driver.
