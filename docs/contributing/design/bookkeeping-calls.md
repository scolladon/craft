# Design — bookkeeping calls

> Brief: an orchestrator call that only records or prints re-reads the whole context. Merge those calls, phase entry and rebuild first.
> Status: draft → self-reviewed ×3

## Context

```
 one phase entry, today (reference run)              after
 call 1  append PHASE-DONE(design)                   call 1  append PHASE-DONE(design)
 call 2  print skill decisions                               && phase-enter demo decisions
 call 3  PHASE-START + contract + hints                      -> PHASE-START, contract, lessons, skill
 2.4 calls per phase on average                      1 call

 one compaction, today                               after
 call 1  print rebuild and load                      call 1  run-rebuild demo --cross implementation
 call 2  cross, resolve                                      -> crossing, state, resolution, rebuild text
 call 3  run-state, driver probe
 3.2 calls on average                                1 call
```

Each call removed saves one re-read of the context: 0.1 × its `cache_read`, about 13 k `equiv`.

### What was measured

Reference run: `review-fixer`, orchestrator only, 404 API calls, 12.06 M `equiv`, 5 compactions.
`equiv = input + 0.1 cache_read + 1.25 cache_creation + 5 output`. "Sure" is the re-read a merge
removes. "Ceiling" is the whole call.

| Group | Calls today | Stay | Saved | Saved equiv, sure to ceiling |
|---|---|---|---|---|
| Phase entry family | 31 | 13, one per phase entry | 18 | 0.24 M to 0.34 M |
| Rebuild after a compaction | 16 | 5, one per compaction | 11 | 0.15 M to 0.24 M |
| Ledger append alone, no phase token | 4 | 0 | 4 | 0.07 M to 0.09 M |
| First resolve (§0) | 5 | 2 | 3 | 0.03 M to 0.06 M |
| `BOUNDARY` append | 5 | 5 | 0 | 0 |
| Other: one print of the `done` section, two metrics calls | 3 | 3 | 0 | 0 |
| Total | 64 (2.01 M) | | 36 | 0.49 M to 0.72 M |

No figure below uses the last group.

Entry and rebuild carry 80 % of the gain. Building this costs about 16.7 M, so the payback is 23 to 34
runs. The owner said go on these figures.

How a call is counted: one API call is one assistant message id, its usage folded last-wins. A call is
bookkeeping when every Bash statement in it is an engine invocation, a passive statement (`cd`, an
assignment, `printf`) or an incidental read. A call that also edits, spawns, asks, gates or commits is
never counted.

What the 31 entry calls did:

| Calls | What | Cause |
|---|---|---|
| 11 | printed a phase skill, 3 of them with the previous close | walk step 2 says "in a Bash call of its own" |
| 5 | appended a `PHASE-DONE` and nothing else | walk step 7 gives the append no call to ride in |
| 11 | the entry proper, 3 of them with the previous close | needed |
| 3 | `contract-assemble` alone, for a later spawn of the phase | no line says to chain it |
| 1 | one hint alone | four separate commands to compose |

### Why "a call of its own"

`docs/contributing/design/skill-context-split.md` wrote that rule. Its reason is the size of a Bash
result: the longest inline output on record is 29,950 characters, and one of 36.6 KB was replaced by a
2 KB preview. So each printed moment stays under 28,000. No ruling holds "a call of its own": R-864 and
R-869 say that a script prints the text, through a Bash call. A merged call is allowed when something
else enforces the bound.

The entry of this very phase shows the risk. It printed 32.3 KB without the skill text, 27.9 KB of it
the rulings hint, and the harness cut it.

### Pinned facts

| Question | Probe | Result |
|---|---|---|
| How does the boundary mod recognise an append? | `hooks/progress/register.tsx`, `bind.ts`, `boundary.ts` | It never reads the command. After any Bash call of the main loop it reads the ledger file again. The acknowledgement needs `BOUNDARY(<q>): compact` as the run's last record. A script or a chain around the append is invisible to it |
| Is `BOUNDARY` still seen when a close goes first in the same call? | real ledger, then `projectProgress` | yes: `boundary {next: implementation, mode: compact}` |
| Where does the mod offer a size cut when close and start land in one call? | same | `candidate` is the phase that starts. The skill already says the offer can come after its `PHASE-START` |
| Does `append <<'EOF' && … EOF` then a second command run? | bash, `/bin/bash` 3.2, zsh | yes in all three |
| Largest entry output, manifest of this repo | `contract-assemble`, `skill-text`, `lessons-hint` per phase | `validation` 20,420 characters, `decisions` 19,890, `review` 17,019, all others under 10,000 |
| Rebuild output | same | `rebuild` and `load` 15,963, compact Resolution 6,395; the state of a run in `design` is 476 |

### What constrains the design

- R-380: `run-ledger.sh` is the one write surface. R-615: `append` stamps the start. R-372: flush per line.
- R-768: `cross` is one verb for both modes. R-770 and R-814: the mod answers in a tool result.
- R-806: one bin with no argument is the only code that opens the owner's file.
- R-868: the core holds at most 45,000 characters. It holds 44,863.
- D-1 (an unmodelled input fails closed), D-5 (a fixed bound), D-6 (run-local state outside the tree).

## Requirements

1. A phase entry is one Bash call: previous close, `PHASE-START`, contract block, hints, skill text.
2. A compaction is followed by one bookkeeping call, the crossing included.
3. No merged call prints more than 28,000 characters on stdout. What does not fit is saved, and a
   line at the top says how to read it.
4. A failed entry appends nothing for the new phase and prints nothing on stdout.
5. A resumed phase keeps its first `PHASE-START`.
6. A late or misplaced entry is refused: the run waits at a boundary, the phase is closed, or another
   session holds the run.
7. No ledger token changes meaning. Every line is still written through `run-ledger.sh`.
8. The boundary mod sees every `BOUNDARY` append and every size cut candidate, as before.
9. `skills/run/SKILL.md` stays at or under 45,000 characters.
10. `bash scripts/ci.sh` is green.

## Design

### 1. What merges, group by group

| Group | Mechanism | Calls removed | Sure to ceiling |
|---|---|---|---|
| Phase entry | new bin `phase-enter.js`; the close is chained before it | 18 | 0.24 M to 0.34 M |
| Rebuild | new bin `run-rebuild.js`, crossing included | 11 | 0.15 M to 0.24 M |
| Append alone | one sentence beside the flush rule | 4 | 0.07 M to 0.09 M |
| First resolve | one paragraph in `resolve.md` | 3 | 0.03 M to 0.06 M |
| `BOUNDARY` append | none | 0 | 0 |

**Why `BOUNDARY` keeps its call.** The run must read the answer of the mod before it chooses its next
act: end the turn, or cross. Nothing can be chained after it, and the record must stay the last one.
What changes is what comes before: the previous close rides in that call.

**Why the two small groups get text only.** A script cannot stop a session from sending an append
alone. The first resolve happens once, at a small context.

### 2. `engine/bin/phase-enter.js`

```
phase-enter.js <run-id> <phase-id> [--skill <id>] [--manifest <path>] [--inline]
               [--descriptor-json <path>] [--path <repo-path>]...
```

It composes the commands that exist. Each one stays the only home of its verdict.

```
 1 run-ledger.sh locate --run        no open run        -> exit 1
 2 judge the entry on the ledger     wrong state        -> exit 3
 3 contract-assemble.js              non-zero           -> exit 1
 4 skill-text.sh <id>                non-zero           -> exit 1     only with --skill
 5 git diff --name-only <base>...HEAD, plus each --path = the touched set
 6 lessons-hint.js, rulings-hint.js, owner-hint.js      advisory: stderr is relayed, never a stop
 7 compose the output, save files     a file that cannot be saved -> exit 1
 8 run-ledger.sh append PHASE-START  skipped when the phase is in flight; non-zero -> exit 1
 9 print
```

Nothing is written to the ledger before step 8, and nothing is printed before step 9.

| Exit | Meaning | On the ledger |
|---|---|---|
| 0 | entered, or resumed | `PHASE-START`, or nothing new when resumed |
| 1 | a piece is missing or failed; stderr names it | nothing new for this phase |
| 2 | bad arguments, an id outside its pattern, a phase that is not in `EFFECTIVE:`, `--descriptor-json -` | nothing |
| 3 | the run waits at a boundary, the phase is already closed, or another session holds the run | nothing |

If step 8 wrote the line and the output was lost, the same call again resumes the phase.

**The judgment** is a pure function over `projectProgress(lines, runId)`, the view the mod already uses:

| View | Verdict |
|---|---|
| `boundary` is not null | refused: `the run waits at the boundary before <next>` |
| `lastSession` is not null and is not `CLAUDE_CODE_SESSION_ID` | refused: `another session holds the run` |
| the phase is completed or auto-skipped | refused: `<phase> is already closed` |
| the phase is in flight | resume, no `PHASE-START` |
| `EFFECTIVE:` exists and does not name the phase | usage error |
| otherwise | start |

It does not compare the phase with `next`: the order of the walk belongs to the Resolution. A review
that a scope expansion adds after `review` closed is no phase entry. It uses `contract-assemble.js`, as
today.

**Which hints.** Every phase gets lessons. `requirements`, `design`, `decisions` and `planning` get
rulings. `requirements` and `design` get the owner's public lines. The table is one constant in the
module. `lessons.max_injected`, `paths.lessons` and `paths.rulings` come from the manifest, with the
defaults the walk states today: 3, `docs/lessons`, `docs/RULINGS.md`.

`owner-hint.js` runs as a child process with no argument, so R-806 holds.

**The output**, for `decisions`:

```
craft-enter: demo decisions started
craft-enter: rulings saved, read it whole: /tmp/craft-enter.Ab12Cd/rulings.txt (27894 characters)
craft-enter: printed below: contract, lessons, skill
===== contract =====
...
===== lessons =====
...
===== skill decisions =====
...
```

- The header comes first, so even a cut result shows it in its preview.
- Line 1 ends with `started` or `resumed`. An empty hint has no block and no line.
- **The rulings hint is always saved**, never printed. Runs already pass it to a spawn by path. The
  file sits in a fresh `mkdtemp` folder under the system temp folder, as the findings files of `review` do.
- **The bound.** Blocks are taken in the order contract, lessons, owner, skill. A block that would take
  the whole output past 28,000 characters is left out. A left-out skill names its print call,
  `skill-text.sh <id>`. Any other block is saved and named with its path. The 2,000 characters up to
  the limit on record are room for the notes on stderr, which land in the same result.

A contract block can pass the bound alone, when a manifest injects a large `context:`. It is then saved,
and the session reads the file. Today the harness cuts it.

### 3. `engine/bin/run-rebuild.js`

```
run-rebuild.js <run-id>                               after a compaction
run-rebuild.js <run-id> --cross <next> <<<'<outcome>'  on the plugin's continue prompt
```

```
 1 --cross: run-ledger.sh cross       its exit 1, 2 or 3 is this exit; nothing on stdout
           then a SESSION: line, when the last one names another session
 2 run-ledger.sh locate               nothing -> say so, print the rebuild text, exit 0
 3 holder check on the ledger         another session -> exit 3, nothing on stdout
 4 last RESOLVE: line of phase        config-resolve.js, manifest-lint.sh, pipeline-resolve.js
   resolve -> flags
 5 run-state.js, driver-state.sh active
 6 print                              less after a crossing that did not compact
```

| Exit | Meaning | What the session does |
|---|---|---|
| 0 | rebuilt, or the run has no open ledger (line 1 says which) | follow what it prints |
| 1 | the crossing failed; nothing was crossed | surface stderr, end the turn |
| 2 | bad arguments, or the outcome was refused; nothing was crossed | call again with `not compacted: no report from the mod` |
| 3 | the boundary is already crossed, or another session holds the run | one line, end the turn, write nothing |
| 4 | the ledger is there and the rebuild is blocked: flags, manifest, resolution or run-state | blocker `{ rebuild, reason, ≤3 options }`. The header says whether the crossing was made |

Exits 1, 2 and 3 keep the meaning they have for `cross`. Exit 4 still prints the `rebuild` and `load`
text, so the session can do the steps by hand, unless the crossing kept the context (below). After an
exit 4 with a crossing made, the next call has no `--cross`.

**The flags.** The `RESOLVE:` line is text a session wrote. Only one under the `resolve` phase is read:
text another phase appends can open a line with the same word. The module splits it on blanks and accepts
`none`, or pairs of `--config`, `--profile`, `--skip`, `--harness`, `--policy`, `--boundaries` with one
value. Anything else is exit 4 and stderr quotes it (D-1). The flags reach the bins as an argument list,
never through a shell. `--config` goes to `config-resolve.js`. Without it the manifest is
`.claude/workflow.md`, when that file exists.

**The output:**

```
craft-rebuild: demo crossed implementation: compacted 251000->61000
demo@2026-12-25T15:18:02Z <ledger path>
craft-rebuild: not driven
craft-rebuild: flags none, manifest .claude/workflow.md
craft-rebuild: printed below: state, rebuild, resolution
===== state =====        the JSON of run-state, compact
===== rebuild =====      the text of `skill-text.sh run rebuild load`
===== resolution =====   the JSON of pipeline-resolve, compact
```

A crossing whose outcome is `not compacted` with a reason took nothing out of the context.
`not compacted: no report from the mod` proves nothing and gets the three blocks. A kept context gets
the header and the `state` block, the text named by its print call and no `resolution`:

```
craft-rebuild: rebuild left out, print it in a call of its own: skill-text.sh run rebuild load
craft-rebuild: printed below: state
```

On exit 0 the session walks on from `<next>`. The `rebuild` text is not read on this path. A session
that a compaction did reach, before the crossing or after it, makes the call with no `--cross`.

A blocked rebuild on a kept context prints no block. Its header holds a blocked line of its own and the
print call:

```
craft-rebuild: blocked, the reason is on stderr. When you do not hold the rebuild section, print it with the call below, then follow its exit table
craft-rebuild: rebuild left out, print it in a call of its own: skill-text.sh run rebuild load
craft-rebuild: printed below: nothing
```

Line 2 is the line `cross` prints, never silenced. The bound is the same module as in section 2.
`resolution` is last, so it is the block that goes to a file first. Expected size here: 16,500 for the
text with its edits, 6,400, 2,000 for a state with 15 findings lines, 300 of header: 25,200.

A null `lastSession` with sessions on the ledger is judged as the rebuild text says today: it matches
only a session that has no id. When a boundary still waits and no `--cross` was given, the call prints
the state and settles nothing. The section says how to.

The memory store and the intention view stay with the session: they are files it reads, once, in one
message.

### 4. Modules

| File | Holds |
|---|---|
| `engine/bin/phase-enter.js`, `engine/bin/run-rebuild.js` | shims, with `isEntryPoint` |
| `engine/src/phase-enter-main.js`, `engine/src/run-rebuild-main.js` | arguments, order of the steps, exit codes. All I/O injected |
| `engine/src/phase-entry.js` | pure: the judgment of section 2 and the table of hints |
| `engine/src/resolve-flags.js` | pure: `RESOLVE:` text to flags, or a refusal |
| `engine/src/bounded-output.js` | pure: `layOut(blocks, limit)` to printed blocks and left-out blocks |
| `engine/src/run-command.js` | the one port: `run(file, args, input)` to `{ code, stdout, stderr }` |
| `engine/src/base-revision.js` | `resolveBase`, moved out of `lessons-hint-main.js`, which imports it |

Reused as they are: `projectProgress`, `recordsForRun`, `parseManifestContent`, `isRegularFile`,
`safeLabel`. No existing bin changes its interface.

### 5. `skills/run/SKILL.md`, the core

The edits were applied to a copy and counted.

| Place | Characters |
|---|---|
| Run ledger, flush rule | +198 |
| Walk step 0, the close goes first | +140 |
| Walk step 2, the skill comes with the entry | −51 |
| Walk step 4, the entry call | +516 |
| Memory hint | −11 |
| Rulings hint | −270 |
| Owner hint, its print call | −90 |
| Lessons hint and its format example | −738 |
| Phase-start marker, now in the entry call | −462 |
| Walk step 7 | −5 |
| Boundary crossing and Rebuild stubs | +688 |
| **Total** | **44,863 → 44,778, bound 45,000** |

**Flush rule**, after "never held longer than that.":

````markdown
A line rides in a call the work needs anyway: chain its append to that Bash call, or send the append
in the same message as a call that is not Bash. Only a `BOUNDARY(` append has a call of its own.
````

**Walk step 0**, before the append of the `compact` protocol:

````markdown
   **Stop protocol, `compact`.** Append the boundary line, with `$ledger` expanded as in
   **Run ledger**, and read that call's result. The lines that close the phase before go first in
   that call, through their own append: the boundary line stays the ledger's last record.
````

**Walk step 2**, first bullet. Further down, "where `skill-text.sh` exits 1" becomes "where the entry
call exits 1 and names the file", and "`contract-assemble` via `--descriptor-json`" becomes
"`phase-enter` via `--descriptor-json`":

````markdown
   - `craft:<id>`: the entry call of step 4 prints the skill (`--skill <id>`). Follow the whole
     text. Never load it through the Skill tool: the harness attaches a skill loaded that
     way again after every compaction.
     An id that does not match `^[a-z][a-z0-9-]*$` never reaches a Bash call: it is the STOP below.
````

**Walk step 4**, up to the memory hint. The **Phase-start marker** paragraph goes: its rules are here.

````markdown
4. **Assemble the injected block** — at phase entry make one Bash call. The lines that close the
   phase before (step 7) go first, when the ledger does not hold them yet:
   ```
   "$ledger" append <run-id> <closed phase> <<'EOF' &&
   <closing lines>
   EOF
   node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/phase-enter.js" <run-id> <phase.id> \
     [--skill <id>] [--manifest <manifest-path>] [--inline] [--descriptor-json <path>] [--path <repo-path>]…
   ```
   - `--skill`: the `<id>` of a `craft:<id>` procedure (step 2).
   - `--inline`: when `phase.execution` is `inline`, or the phase has no role.
   - `--descriptor-json`: for an inserted or registered phase (an `id` that is not among the engine
     defaults), a temp file the walk writes the resolved descriptor to, one object or an array.
   - `--path`, repeated: the phase's input artifact and the repo paths it names. That is the brief
     for `requirements` and `design`, the design doc for `decisions` and `planning`, the plan parts'
     `### Context` paths for `implementation`.

   The call builds everything, then appends `PHASE-START(<phase.id>):`, then prints. `append` stamps
   that line with its own UTC clock. A phase already in flight keeps its first `PHASE-START`, so a
   later `--since` derivation stays right. On a non-zero exit nothing is appended for this phase:
   STOP; surface stderr; refuse to proceed.

   The output opens with header lines, then holds one block per name: `contract`, `lessons`, `owner`,
   `skill`. The rulings hint is saved to a file, and so is a block that would take the output past
   28,000 characters: its header line says how to read it.

   The `contract` block is the **injected contract block**. On **agent** execution it is PREPENDED
   to the Task spawn prompt. On **inline** execution it is loaded into the session, which follows it.
   A phase with no `role` is assembled with `--inline` too, and its block is loaded into the session,
   whatever `phase.execution` says.
````

In the memory hint, "Before assembling the block" becomes "Before the spawn". The intention hint stays.

**Rulings hint** and **Lessons hint**, whole:

````markdown
   **Rulings hint (advisory).** For the `requirements`, `design`, `decisions` and `planning` phases
   only, the entry call saves this hint and prints its path. Name that path in the SAME slot-1 prepend,
   to be read whole before any choice; a phase with no role reads it itself. The hint reads the working
   tree, so `planning` sees the lines this run's `decisions` phase committed. A second section lists
   the precedents by trade-off; it is there even when no path matches. A proposal that re-opens a
   listed ruling escalates.

   **Lessons hint (advisory).** At **every** phase entry, the entry call prints the `lessons` block.
   Prepend it verbatim into the SAME slot-1 prepend, after the memory and intention hints; no block
   adds nothing. The bin reads lessons only from the committed base revision, so only lessons merged
   into the default branch are injected: drafts on the run's branch wait for ratification. The
   orchestrator never reads lesson files itself, and the hint never gates. The frontmatter is never
   injected.
````

The format example of the lessons hint goes: the session no longer builds or parses that block, and the
tests of the bin pin its form.

**Owner hint**: the print call goes. "`CRAFT_USER_DOCTRINE` names: the `owner` block holds them. Prepend
this…" replaces it. "The lines the bin prints on stdout" becomes "The lines of the `owner` block", and
"With empty stdout" becomes "With no `owner` block". Every other sentence stays.

**Walk step 7**: "in one `run-ledger.sh append` call" loses the word "call".

**The two stubs at the end:**

````markdown
## Boundary crossing

This section applies after a `BOUNDARY(<next>):` stop of walk step 0. The plugin's continue prompt
opens `craft: continue run <run-id> at the boundary before <next>.` The first act on it is one Bash
call, which crosses and rebuilds:

```
node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/run-rebuild.js" <run-id> --cross <next> <<<'<outcome>'
```

`<next>` is the phase that prompt names, never the boundary the ledger waits at now. `<outcome>` is
its `Boundary outcome:` line without the trailing full stop. When that line is missing, or the call
exits 2 on it, the outcome is `not compacted: no report from the mod`. Exit 1 or 3, here or at the
rebuild call, prints no section: reply one line with the stderr's reason, write nothing, end the turn.

Follow the `rebuild` section it prints. On exit 0 with none printed, walk on from `<next>`.
If a compaction dropped that section, make the rebuild call of **Rebuild after compaction**.

On a person's message, print the section when it is not in the context, before the crossing
call it gives:

```
"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" run rebuild
```

## Rebuild after compaction

After a compaction, do not load this skill again: the harness attaches it whole. When this
session drives a run and the message is not the plugin's continue prompt, make this call before any
other act, then follow the section it prints:

```
node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/run-rebuild.js" <run-id>
```
````

The stub of §0 does not change: `resolve load` and `done` keep a call of their own.

### 6. The other texts

| File | Edit |
|---|---|
| `skills/run/rebuild.md`, **Boundary crossing** | After "before anything else.", add: "On the plugin's continue prompt, the `run-rebuild.js --cross` call of the run skill made the crossing, added the `SESSION:` line when it was needed, and rebuilt. The call below is for a person's message, and for a `compact` stop with no acknowledgement." |
| same, **Rebuild after compaction** | Before step 1, add the exit table of section 3, then: "The `run-rebuild.js` call did steps 1 to 3 up to the printed state. Take the `state` and `resolution` blocks, then load the memory store and the intention view in one message. Do steps 1 to 3 by hand after a join, or after exit 4 once its cause is settled." Steps 1 to 6 keep their text |
| same, step 5 | "step 4 skips a second `PHASE-START`" becomes "the entry call keeps the first `PHASE-START`" |
| `skills/run/resolve.md`, after step 0a | "**One call.** Run 0-driver, 0b, 1 and 1b in one Bash call, and print the exit code of each. Stop at the first that must pass and does not: exit 1 of the driver probe is not a failure." |
| `skills/review/SKILL.md` step 3, at the `contract-assemble.js` call | "Chain it to the call that appends the last `FINDINGS` line of the cycle. One print serves every fixer of the phase." |
| `skills/decisions/SKILL.md` step 4.3 | "Chain the `contract-assemble.js` call to an append or a read that the step needs." |
| `hooks/reorient-after-compact.sh` | The print call becomes `node <root>/engine/bin/run-rebuild.js <run-id>`, both paths in `shell_word` form. One line is added: "When the message opens with `craft: continue run`, make the call of Boundary crossing in the run skill instead: it crosses and rebuilds in one." Items 1 to 3 become: "It re-ran §0 steps 0b, 1 and 1b with the flags on the last resolve RESOLVE: line, and run-state. load() the memory store; consult() the intention view." Item 4 and the first paragraph stay |
| `docs/contributing/specs/run-record.md` | Cadence item 2 names `phase-enter.js` as the caller of `append` for `PHASE-START`, and says that a close rides in the next call. **Compaction survival** names `run-rebuild.js` |
| `docs/guides/customizing.md` | "prints the run ledger's path and the rebuild procedure" becomes "prints the run ledger's path and the one call that rebuilds the run" |
| `CHANGELOG.md` | one line under Unreleased, Changed |

`run-record.md` is touched, so it needs no intention waiver. `driver.md` governs files this change only
calls. The adapters run the same skill through `CRAFT_ROOT`: no adapter file changes. How much output
the other harnesses accept from one command was not measured. The largest text they already print in
one call is `decisions`, 17,217 characters; the largest merged one is 20,420.

### 7. What the merge does to a size cut

Today the mod can offer a cut on the append of `PHASE-DONE`, before the next skill is printed. After the
merge, the offer often comes with the entry call. When the session takes it, the text just printed is
compacted away and printed again: about 20,000 characters, 8 k tokens, near 10 k `equiv`. A cut needs a
context of 250,000 tokens, where one call costs 25 k in re-read alone. The merge still wins. When a
close rides in an earlier call, such as a necessity probe, the offer comes as early as today.

### 8. Standing rules this change adds

The fact considered: "a call re-reads the whole context, about 13 k `equiv`". It is true today, and
the reference run still made the calls: the text itself asked for a call of its own.

| Rule | Why a fact does not suffice |
|---|---|
| Enter a phase with one `phase-enter.js` call | The old text gives five commands and orders one of them apart. Only another procedure replaces it |
| After a compaction, call `run-rebuild.js` first | The summary does not hold the procedure, and the hook must name one call |
| An append rides in a call the work needs | The flush rule allows "the very next call", which reads as a call for the append |

### 9. The success bar

Measured on the first run after the merge, started in a new process. This run executes the plugin as it
was before its own merge, so it proves nothing. Everything comes from the session transcript and the
ledger. The hand-off of that run holds this table.

| Symbol | Meaning | Reference |
|---|---|---|
| P | phase entries: `PHASE-START` lines, plus re-entries of a phase in flight | 13 |
| E | calls of the entry family, counted as in **What was measured** | 31, so 2.4 per entry |
| C | compactions | 5 |
| R | bookkeeping calls from a compaction to the next phase entry, that entry excluded | 16, so 3.2 per compaction |
| a, b | mean of 0.1 × `cache_read` over the calls of E, and over those of R | about 13.3 k and 13.6 k |
| X | whole `equiv` of the calls the change causes: reading a left-out block, a retry after a refusal | 0 |

A call that belongs to X is counted in E or R as well, so a detour hurts the count too.

**Pass, all of these:**

1. E ≤ 1.3 × P.
2. R ≤ 1.5 × C. With C = 0 this line is not measured, and stays owed.
3. Net saving = (2.4 P − E) × a + (3.2 C − R) × b − X is above 0. The hand-off prints it.

```
the reference shape at the bar:  P = 13, E = 17, C = 5, R = 7.5, X = 0
(31 - 17) x 13.3 k + (16 - 7.5) x 13.6 k = 0.19 M + 0.12 M = 0.30 M
expected, one call each:         0.24 M + 0.15 M = 0.39 M
```

The equiv bar is not a fixed 0.3 M: a run with two compactions cannot reach it. The counts carry the
bar, and they compare across runs. The appends alone (4) and the first resolve (5) are reported beside
their reference and gate nothing.

**Guards.** One failure is a miss, whatever the saving:

- no merged call returned a cut output;
- every phase that ran has one `PHASE-START` and one `PHASE-DONE`;
- no phase ran without its skill text;
- every `BOUNDARY(<q>): compact` of a session that outlives its turn got its acknowledgement;
- the run resumed at the right phase after each compaction.

**A miss.**

| What missed | What follows |
|---|---|
| a guard | ask the owner, then revert the part at fault |
| 1 or 2, with a net saving above 0 | keep it. The hand-off names each extra call and its cause |
| the net saving | ask the owner, then revert the part whose term is not above 0 |

The two parts revert apart: the entry (`phase-enter.js`, steps 2 and 4, the hints) and the rebuild
(`run-rebuild.js`, the two stubs, the reorient block). Both missed: `git revert` of the squash commit. No
stored format changes, so no data needs a migration. No release is cut before that run has passed.

The next run may also be the first with a different review cost. Neither E nor R holds a review call, so
the two measures do not mix.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | How an entry becomes one call | A. a bin that composes the existing commands · B. text only: the walk tells the session to chain them | A | B costs no code, but the session composes five commands and their flags at each entry, nothing bounds the output, and the core has 137 characters left. A frees text. Trade-off: repeated-procedure -> one-command. Basis: PATTERN(engine/bin/contract-assemble.js), DOCTRINE(D-5). |
| 2 | May the entry call print the phase skill | A. yes, under a bound the bin enforces · B. no, it keeps its own call | A | The only reason for its own call was the size of a result. B leaves 11 of the 18 calls. Trade-off: print-call-grouping -> merged-under-bound. Basis: PATTERN(scripts/skill-text.sh), DOCTRINE(D-5), BRIEF(whether the entry call may print the skill is open). |
| 3 | What happens to a block that does not fit | A. left out, with a line at the top that says how to read it · B. refuse the entry · C. print and let the harness cut | A | C loses the text without a word in the place where it matters. B stops a run for a size. Trade-off: oversized-output -> save-and-name. Basis: DOCTRINE(D-5), PRINCIPLE(no swallowed errors). |
| 4 | The rulings hint | A. always saved, named by path · B. printed when it is small, saved otherwise · C. always printed | A | C passes the bound alone in this repo. B gives the prompt two forms. Three of the four phases hand it to a spawn, which reads it. Trade-off: large-hint-carrier -> file-path. Basis: DOCTRINE(D-6), PRINCIPLE(KISS), PATTERN(skills/review/SKILL.md). |
| 5 | Who writes the previous close | A. `run-ledger.sh append`, chained before the entry · B. `phase-enter` reads the lines on stdin | A | B gives the bin a second job and a second write path for any ledger line. A works the same before a `BOUNDARY` append or a probe. Trade-off: ledger-write-path -> one-surface. Basis: R-380, PRINCIPLE(composition over inheritance). |
| 6 | An entry in the wrong state | A. refused when a boundary waits, the phase is closed or another session holds the run · B. append, as today | A | A late call would open a closed phase again, and the rebuild would then resume it. The lesson on late commands asks for this check. Trade-off: late-command -> refuse-on-state. Basis: PATTERN(scripts/run-ledger.sh), DOCTRINE(D-1). |
| 7 | How a rebuild becomes one call | A. a bin that crosses, resolves, derives the state and prints the section · B. the same without the crossing · C. text only | A | B leaves two calls per compaction, since the crossing must come first. C is the same composition as in row 1, from a summary. Trade-off: repeated-procedure -> one-command. Basis: PATTERN(scripts/run-ledger.sh), DOCTRINE(D-5). |
| 8 | A `RESOLVE:` line the parser does not know | A. exit 4, text quoted, steps by hand · B. ignore the unknown words | A | B can resolve another pipeline than the run's. Trade-off: unmodelled-input -> fail-closed. Basis: DOCTRINE(D-1). |
| 9 | The appends alone and the first resolve | A. one sentence each · B. nothing · C. a bin for the resolve too | A | 0.10 M to 0.15 M for two short texts. C serves one moment per run, at a small context. Trade-off: small-gain -> text-only. Basis: PRINCIPLE(YAGNI and KISS), BRIEF(phase entry and rebuild first). |
| 10 | The `BOUNDARY` append | A. keeps its call, with the previous close in it · B. one call that also crosses when no answer came | A | The answer of the mod reaches the session only when the call has ended. B cannot see it. Trade-off: handshake-call -> alone. Basis: R-770, PATTERN(hooks/progress/register.tsx). |
| 11 | The bar | A. calls per entry and per compaction, and a net saving above 0 · B. a fixed 0.3 M per run | A | B fails a short run that merged every call. Trade-off: success-measure -> per-event-rate. Basis: PRINCIPLE(a measured net gain is kept even when the target is missed), PRINCIPLE(no claim without a measurement). |
| 12 | On at the merge, or behind a switch | A. on, no release before the measured run · B. a manifest key | A | B keeps both procedures in the core, which has no room. Trade-off: unproven-default -> on-before-release. Basis: DOCTRINE(D-22), PRECEDENT(R-823), PRECEDENT(R-889). |
| 13 | Proof that a session follows the text | A. one eval case, written and not run · B. none, the next run measures it | A | The next run counts every call, and the case stays for later changes. Trade-off: prompt-behaviour-proof -> unrun-eval-case. Basis: PRECEDENT(R-872), PRECEDENT(R-890). |

No row fires the escalation test: none conflicts with a source, a commit undoes each one, and the sources
rank the values.

## Test strategy

Tests come first in each part. The mains take their I/O as arguments, so a fake `run` is enough. One bin
test per command uses a real temporary repository and the real scripts.

### New suites

`engine/test/phase-entry.test.js`, `engine/test/phase-enter-main.test.js`, `engine/test/phase-enter.bin.test.js`:

| Given | Then |
|---|---|
| a phase that has not started | one append of `PHASE-START(<phase>):`, line 1 says `started` |
| the phase in flight | no append, line 1 says `resumed`, the same blocks |
| the same call twice, real ledger | one `PHASE-START`, its first time kept |
| a last record `BOUNDARY(<q>): compact` or `split` | exit 3, no append, empty stdout |
| a closed phase, an auto-skipped phase | exit 3 |
| a `SESSION:` line of another session; the caller's own; none | exit 3; entered; entered |
| no open run | exit 1 |
| a phase outside `EFFECTIVE:`; a ledger with no `EFFECTIVE:` | exit 2; entered |
| `contract-assemble` or `skill-text` fails | exit 1, its stderr relayed, no append, empty stdout |
| the append fails | exit 1, empty stdout |
| a hint bin exits non-zero, or prints a note | exit 0, the note on stderr, no block |
| no base revision | exit 0, a note, the touched set is the `--path` list |
| each phase of the default pipeline | the hints it gets are those of the table |
| no manifest; a manifest with `paths` and `lessons.max_injected` | the defaults; the values |
| a phase id or skill id such as `a;b`, `../x`; an unknown flag; a flag with no value; `--descriptor-json -` | exit 2, nothing runs |
| `--inline`, `--descriptor-json <path>` | passed on unchanged |

`engine/test/bounded-output.test.js`: nothing left out; a total of exactly the limit; one character over;
a first block over the limit alone; the header is counted. One property test on seeded block sizes: the
output never passes the limit, and every block is either printed or named.

`engine/test/resolve-flags.test.js`: `none`; each flag; repeated `--harness` and `--policy`; a flag with
no value; an unknown flag; a trailing word; a value that opens with `--`; empty text. One property test:
a list of valid pairs, joined and parsed, comes back equal.

`engine/test/run-rebuild-main.test.js`, `engine/test/run-rebuild.bin.test.js`:

| Given | Then |
|---|---|
| `--cross` on a waiting boundary | crossed once, the line of `cross` on stdout, then state and resolution |
| the same call twice | exit 3 the second time, one `BOUNDARY-CROSSED` line |
| `cross` exits 1, 2, 3 | same exit, empty stdout, nothing else runs |
| a crossing by a copy of the session | one `SESSION:` line added. The same session, or a run with none: no line |
| no `--cross`, another session on the ledger | exit 3, no write |
| no `--cross`, a boundary that waits | exit 0, `pendingBoundary` in the state, no write |
| no open ledger, with no `--cross` | exit 0, line 1 says so, the section is printed |
| two `RESOLVE:` lines | the last one is used |
| a `RESOLVE:` line that is missing or not modelled, a manifest that does not lint, an `AWAITING` mismatch | exit 4, the reason on stderr, the section on stdout, or its print call when the crossing kept the context; the header names a crossing already made |
| `CRAFT_DRIVER_STATE` set, unset, unusable | `driven`, `not driven`, `not driven` with the stderr relayed |
| a Resolution too large for the bound | saved, and named in the header |

`engine/test/lessons-hint-main.test.js` stays as it is and proves the move of `resolveBase`.

### Over the real tree

- `test/skill-text.test.js`, beside its check of each default phase: the entry output of every phase of
  `pipeline/default.yml`, with this repository's manifest, holds its skill block and is under 28,000.
- `test/run-ledger.test.js`: a close and a `BOUNDARY` append chained in one shell call leave the boundary
  as the last record.
- `engine/test/run-progress.test.js`: close and start in one write give that phase as `candidate`.

### Pins that follow the text

| Test | Change |
|---|---|
| `test/run-skill-split.test.js` | step 2 names `--skill <id>` and the entry call. The printed moments of the core become `resolve load`, `rebuild`, `done`; `load` is printed by `run-rebuild.js`, so the check that every section file is printed also reads that module. The stub pins name `run-rebuild.js`. The bound stays |
| `test/lessons-prose.test.js`, `test/run-record.test.js`, `test/resolve-from-sources-prose.test.js` | step 4 pins move to the new sentences. The region of the lessons hint ends at step 5. The pins on "stamps", on `PHASE-START(<phase.id>):` and on the absence of `date -u` hold |
| `test/owner-hint-one-reader.test.js` | the callers of the bin are the decisions skill and `phase-enter-main.js`, which passes it nothing |
| `test/craft-root-shim.test.js` | the core counts 9 shimmed calls, 13 today |
| `test/hooks.test.js`, `test/reorient-print-call.test.js` | the block gives the `run-rebuild.js` call. The hostile roots run on that call |
| `test/boundary-prose.test.js` | the close-first sentence of step 0; the two calls of the crossing stub |
| `test/run-skill-split.test.js`, new pin | the flush rule names the one append that has a call of its own |

### The eval case

`evals/run-enters-phase-once`: the session enters its first phase with a Bash call that runs
`phase-enter.js`, and makes no separate contract, hint or `PHASE-START` call. Written, not run, listed in
`docs/contributing/maintainer-smokes.md`.

**What no test proves:** that a session merges the calls through a whole run. Section 9 does.

### Parts

1. `bounded-output`, `run-command`, `base-revision`, `phase-entry`, `phase-enter`.
2. `resolve-flags`, `run-rebuild`.
3. Entry text: the core up to walk step 7, `run-record.md`, the pins, the eval case.
4. Rebuild text: the two stubs, `rebuild.md`, the reorient block, `customizing.md`, the pins.
5. The small texts: `resolve.md`, `review`, `decisions`, the changelog.

## Out of scope

- The fixer's measure: it is owed at the hand-off of this run, with the method of section 8 of
  `docs/contributing/design/review-fixer.md`.
- The contract block passed to a spawn by path: 20 spawn prompts, 168 KB, about 0.21 M `equiv` as output.
  It changes the spawn contract.
- A lower compaction threshold: ruled out by a measure.
- The join after a `split` stop: it is in no measured group.
- The calls of `done`: they do real work or run once.
- Any BACKLOG entry, any release.
- A script that computes the bar: it is needed once, and section 9 defines it.
