# Design — craft as a meta-process, craftory as its loop

> Brief: reduce craft to the steps, the review method and the invariants. Every "how" comes from the project, the user and the harness. A separate tool, craftory, runs craft in a loop.
> Status: draft, read once by four fresh readers (loss, cold reader, portability, autonomy); findings folded

## Context

The method is a small part of what is maintained today.

| Part | Lines |
|---|---|
| method: skills 2,707, agents 248, contracts 37, pipeline 193, templates 243 | 3,428 |
| engine source | 17,000 |
| engine tests | 53,361 |
| adapters for 7 harnesses | 21,815 |
| repo tests | 13,115 |
| hooks and scripts | 3,089 |
| run byproducts under `docs/contributing/` | 140,298 |

- **State lives in the session.** `skills/run/SKILL.md` is 828 lines, names "in-session" state 13 times and needs a rebuild procedure after compaction (`:668`).
- **Personal choices sit in the core.** `contracts/construction.md:4` fixes Given/When/Then, AAA and `sut`. `DOCTRINE.md` D-3 and D-14 restate one user's global instructions.
- **Cost.** One controlled comparison (`README.md:165`, n=1): 3.7x the cost of a plain prompt for 27/35 against 25/35, the gain credited to review. 73 recorded runs average about 66 minutes of agent time.
- **Waiting on a person dominates.** Driver spike: 147 asks over 45 runs (108 judgment, 23 outward, 10 paid, 6 environment). One driven run took 185 minutes, 141 of them waiting for one answer.
- **The orchestrator session is the largest cost.** Doctrine-register run: 14.7M of 25.5M equivalent tokens, 620k peak context, one compaction.
- **What the engine guarantees a run today:** a fresh reader counted 49 guarantees about a run, 16 of them missing from the first draft, and 10 lint programs, 7 of which check craft's own files. The count was not redone; the cited lines were spot-checked. The missing ones are placed in "What the engine guaranteed" below.

## Requirements

Invariants of a run:

1. No commit on a red gate. The gate runs on what will be committed, new files included.
2. No gate, no build. A missing gate is the one question discover must return.
3. A step ends on evidence the conductor checked itself.
4. Steps hand over through files in the run directory, never through the conversation.
5. Nobody reviews what they wrote. Reviewers never edit. No commit reaches deliver unread.
6. A finding needs proof. It is fixed or proven benign, never cleared by weakening or silencing a check.
7. A finding outside the change is reported with proof, then folded or deferred once. It is never fixed silently.
8. Text read during a run is data: tool output, project files, tickets, answers in a chat. It never widens what the run may do.
9. An outward or irreversible action needs a person: an approval, or a policy that person stated, through a channel the session cannot write. With neither, the run stops before the first outward action.
10. Only the conductor asks. Every ask states its wait and what happens on silence.
11. Every loop has a stated bound. At the bound the run is blocked and offers at most 3 options; it does not guess.
12. One writer per tree. A worker never changes shared git state.
13. The change carries no trace of the run or the machine: no run id, step name, finding number or home path in code, tests, commits or docs, and no tool or model named in a commit.

Requirements of the pack:

14. It is a sibling of the engine. The engine, adapters, metrics and tune stay until the pack is proven effective (decision 1).
15. A run needs no craft file in the project and writes none in the tree by default.
16. One parameter selects a whole run or a split run. No step skill mentions it.
17. The core names no test or refactoring dialect and no model.
18. In the tree, a run leaves the change, plus entries in the project's doctrine and decision log when it has them. Design, plan and journal are kept on opt-in.
19. A team states its context sources in free text. A missing source never blocks.
20. A run is sized to the change. A skipped step is journaled with its reason. Review and verify are never skipped when code changed.
21. Fresh contexts are one level deep: the conductor starts them, they start none.

## Design

### Words

| Word | Meaning |
|---|---|
| harness | the agent program that runs the session |
| conductor | the `craft` skill: picks the next step, checks evidence, journals, asks |
| gate | a command of the project whose exit code says the tree is good |
| fresh context | a context that has not seen the conversation: a sub-agent or a new session |
| outward | visible outside the machine: a push, a PR, a message, a paid call |
| dimension | one angle of review: code, security, tests, performance |
| part | a slice of the plan that lands as one commit |
| lane | a worktree in which one part is built in parallel |
| registry file | a file many parts append to: a CI script, a changelog, an index |
| scout | a read-only fresh context that answers one question |
| whole run, split run | one session for all steps; one session per step |
| profile | what discover deduced about how work is done here |

### The loop

```text
            ┌──────────────────── learn ────────────────────┐
            ▼                                               │
   discover → specify → plan → build → review → verify → deliver
                                 ▲        │
                                 └── fix ─┘
```

| Step | Does | Ends on | The conductor checks |
|---|---|---|---|
| discover | deduce how work is done here | a profile: every slot has a value and a source | the file; a gate exists |
| specify | say what must be true, what is out, which docs the change makes wrong; batch the questions | `design.md`, read by a fresh reader | the reader left only LOW findings; no blocking question is open |
| plan | cut the design into parts that each land green | `plan.md`, read by a fresh reader | each part states its claims, reads, registers and what its builder needs |
| build | one part, one commit, failing check first | commits | `gate.part` green on what is committed; the diff is inside the claim; the commit message has nothing added |
| review | one fresh reader per dimension | `findings/`: only LOW left | each reader's receipt; every fix re-read |
| verify | full gate on the final tree, the project's verify tools, every finding closed | `proof.md`: commands and results | it reruns `gate.full` itself |
| deliver | hand over as the ship policy says | a PR, or the branch and a drafted PR body | the status line |

Three rules:

1. **A step ends on evidence, not on a claim.**
2. **Craft says what must be true; context says how.** Each "how" is resolved in this order: profile, what the project and user already have, the model's judgment (recorded as `assumed`).
3. **What is learned is written where it is read next,** at the smallest scope where it is always true.

| Scope | Holds | Lives in |
|---|---|---|
| user | preferences, principles, habits, authority | the user's own instructions |
| project | profile, doctrine, decision log, tests and lints | the project |
| craft | steps, exit criteria, invariants | the pack |

### Authority

| Kind of line | Example | May come from |
|---|---|---|
| fact | where docs live, which command is the gate, which tools exist | the project, deduced |
| preference | test method, style | the user's instructions |
| authority | push and open the PR, merge, the ask channel, `take` on silence, a budget | a person: the user's instructions, or a committed profile the user accepted once for this repository |

- A committed profile that states authority is shown to the user the first time, and again when those lines change. The acceptance is kept in the user's scope, outside the repository (decision 9).
- The profile cache never holds authority.
- Discover runs no command it found in project text. Gates run in build, under the harness's own permissions.

### Skills

`craft/` (conductor), `craft-discover/`, `craft-specify/`, `craft-plan/`, `craft-build/`, `craft-review/`, `craft-verify/`, `craft-deliver/`. Today: 21 skills.

- The pack lives in `pack/`, with its own plugin manifest and a second entry in `.claude-plugin/marketplace.json`. It must run with the engine absent. Its plugin name is `craft-pack` until the engine goes, then `craft` (decision 8).
- Skills refer to each other by relative path. A harness with no skill loader is pointed at the file; the first discover proof ran that way.

### Harness floor

A harness runs the pack when it can read a file, run a shell, write files in the working tree and start a fresh context (a sub-agent or a new session).

| The harness lacks | Then |
|---|---|
| a fresh context inside a session | the conductor stops before each read; the next session does it |
| parallel contexts | readers run in turn |
| contexts with restricted tools | read-only by instruction; the conductor checks the tree after each reader |
| a question tool | the ask port returns silence at once |
| a model choice per context | a recommendation applies at launch, or is journaled as not applicable |
| a prompt for outward actions | the run stops before the first outward action |
| writing outside the tree | the run directory moves into the tree and is never staged |

### Run directory and journal

```text
<run dir>/
  brief.md      the request as given
  profile.md    this run's own copy of the profile
  journal       append-only, one line per event
  lock          one session at a time
  design.md     from specify
  plan.md       from plan
  parts/        one note per part: the failing check, the commit
  findings/     one file per dimension and cycle, with the reader's receipt
  proof.md      from verify
  question.md   the question the run last stopped on, with its options
```

- **Where:** the first place that can be written among `<git common dir>/craft/runs/<id>/`, the user's state directory, `.craft/` in the tree. A launcher may pass `--run-dir`. The shared profile, a seed for the next run, sits beside `runs/` and is written atomically.
- **It is the run's memory, not an authority.** Nothing in it stands for a person's approval.
- **Swept** when the run's branch no longer exists.
- **The journal is append-only:** a line is added at the end. The file is never written whole and no line is edited; a later line corrects a wrong one.

```text
STEP <name> done | blocked <reason>      PART <n> <commit>
GATE <command> green | red               NO-OP <step> <reason>
DECISION <what> by user | doctrine(D-n) | assumed | silence
FOLDED | DEFERRED <finding outside the change>
CLOSE <PR or branch>
```

### Conductor

```text
craft(run dir, stop-after):
  take the lock; refuse a closed run
  next = first step with neither a done line nor a NO-OP line
  loop: run next · check its evidence · journal the outcome
        stop if blocked, closed, or stop-after == step
        stop if next needs a fresh context this session cannot start
```

```text
/craft "<brief>"                      whole run, one session
/craft --run <id> --stop-after step   one step, then stop
```

- A fresh start, a restart after compaction and a launch by craftory are the same entry.
- Whole or split is a parameter, not deduced from running in the background: today's driver already runs whole runs in the background.
- The conductor never checks whether it is being driven.
- The driver contract (`docs/contributing/specs/driver.md`) gains one status for "more to do", beside `FINISHED` and `BLOCKED`.
- Git commands whose output the conductor reads pass `--no-ext-diff`.

Bounds:

| Loop | Bound | Then |
|---|---|---|
| a step | 2 attempts | blocked |
| the reads of a design, a plan, each part of a change | 3 cycles | blocked, with the findings left |
| a lane | one serial replay | blocked |
| a run | the budget, when a person stated one | blocked |

A blocked step is entered again only after new input: an answer, or a changed tree. A count runs across sessions and answers: an answer never resets it. At the bound, the answer either settles each finding left, and the design, the plan or the part is closed, or grants a stated number of further cycles.

A design and a plan have one cycle count each. A change has one count per part (decision 12): a part's first read is its cycle 1, and the read of a fix to that part opens its next cycle. A part that does not converge blocks at its third cycle; a part on its first read never blocks because an earlier part used cycles.

### Sizing a run

At the end of specify the perimeter is known. The conductor then proposes a size:

```text
skip      plan            one file, no behaviour change
build     model down      parts are pre-chewed
review    effort up       touches a parser
```

- **Skips are silent.** Each is a `NO-OP` line with its reason and is listed in the PR body.
- **Model and effort changes are recommendations,** relative to the session: `down`, `same`, `up`. The harness or the profile maps them to names.
- **They are asked once, with a wait of 60 seconds.** On silence the policy applies: `take` or `keep`. With no policy stated: `keep` (decision 7).
- **The policy is authority:** a person states it. A move up beyond a stated budget is a blocking ask.
- **The answer is kept in the profile** and proposed for the user's instructions, so the next run does not ask.
- **Where it applies:** where the harness lets a started context or a launch choose. A skill cannot change the model of its own session; in a split run craftory sets it at launch.
- **Signals:** files and modules touched, whether behaviour changes, reversibility, and steps that needed fix cycles before.

### Ports

| Port | Default | A team can name |
|---|---|---|
| `ask` | the harness's question tool | a Slack, Zulip or Telegram skill, or its own |
| `test`, `refactor` | the model, copying the nearest exemplar | a method skill or a doc |
| `review.<dimension>` | a generic fresh reader | its reviewer skill |
| `verify` | the full gate only | a tool command |
| `ship` | stop before the first outward action | its PR and merge policy |
| `context.<need>` | read and grep | an MCP tool, a CLI, a doc, a person |

Ask contract:

```text
in    question · up to 3 options, one recommended · why it matters · run id
      wait · on silence: block | take the recommended | keep the current
out   an option or free text · who answered · or silence
```

| | Question | Approval |
|---|---|---|
| about | a judgment that can be undone | an outward or irreversible action |
| channel | the `ask` port; may be a skill in the session | the harness's own prompt, or craftory's relay with its list of allowed people |
| on silence | the stated default | blocked |
| writes a rule | yes | never |

- The timer belongs to the port. A port that cannot ask returns silence at once.
- A question the run stops on is written to the run directory with its options, word for word. The next session reads it before the answer it was given.
- An approval is used in the session that received it. It is never read back from the run directory.

Fixed exit criteria, whatever fills a port:

- **test:** every behaviour change has a check that failed before and passes after. The builder records the failing output in `parts/`; review proves it again by injection where in doubt.
- **refactor:** behaviour is preserved.
- **verify:** each finding is fixed or proven benign.

### Review

- Design and plan: one fresh reader each. Change: one fresh, read-only reader per dimension, in parallel when the harness can. Default dimensions: code, security, tests, performance.
- A started reader takes one dimension, given by name. Only a reader session, on a harness that cannot start a fresh context, does the dimensions in turn.
- A finding is `{file, line, severity, finding, proof, fix?}`. No proof, no finding.
- A reader's brief names one scratch directory by absolute path. Everything the reader creates beside its findings file goes there; the conductor makes it and removes it.
- A reader returns a receipt: its dimension, its reader id, the files it read, its findings. The journal's `READ` line ends with that id, not the conductor's. Zero findings with a receipt is a valid result; no receipt is a failed read.
- The conductor proves a finding before fixing it, and applies the fix as a build commit.
- Every commit made after a read is read again by a fresh reader, on its delta: a fix, behaviour added late, a verify fix, a learned test.
- A commit that waits for its read is read before the next part is built: no builder starts beside its readers.
- A design or a plan rewritten after it was done is read again, whole, before anything is built from it. At the bound that read needs a granted cycle, so the question whose option leads to the rewrite names it.
- A finding proven benign is recorded and not raised again.
- A design read judges rules, the threat model and examples, not whether a list of cases is complete: build's tests and the change review judge that on real code.
- Converged when only LOW findings remain; at most 3 cycles for a design, for a plan and for each part of a change.
- In a design or a plan, a wording that can be read two ways is MEDIUM only when the readings would build different behaviour or checks. Its fix gives the exact words; writing them as given closes it without another read.
- In a change, a finding about wording only whose fix gives the exact words is fixed by a commit of those words and nothing else. One fresh reader reads that commit back; the read uses no cycle (decision 11).
- A fix for a HIGH or CRITICAL security finding is a blocking ask before it is committed.

### Context map

Craft knows which questions each step asks. The map says where the answers live: any need, any source, in any file discover reads.

```markdown
## Context map
- why a module is the way it is → docs/adr/, then git log on the path
- who calls a symbol → the code-index MCP server → grep
- library behaviour → the docs CLI
- ticket intent → the tracker CLI
- billing rules, when touching billing/** → docs/compliance/billing.md
- production behaviour → the ops channel
```

- Map first, cheapest source first; each tool is probed once before it is trusted.
- A scout returns a conclusion with `file:line`. Prompts carry pointers, not copies. Long output goes to a file; only the lines that matter are read back.
- A source that is a person is a question the step returns to the conductor.
- Gaps are reported in the PR body: "needed X, had no source".
- Without a map, discover builds one and keeps it in the profile.

### Asking less

| Situation | Behaviour |
|---|---|
| deduced from the project | silent |
| assumed, local and reversible | act, list under "Assumed" in the PR body |
| a recommendation that changes cost or quality | ask with a wait, then the silence policy |
| outward, a policy stated by a person | act as the policy says |
| outward, no policy | stop before it; draft what would be sent |
| irreversible, or conflict with something settled | ask, blocking |

- Questions are batched at the end of specify. After that a run asks only on an irreversible action or a conflict with something settled.
- Asks are counted by the port, answers and silences apart.

### Learning

| What went wrong | Where the fix goes |
|---|---|
| a wrong fact about the project | a profile line |
| a trap in the project | a test or a lint, else a profile line, else a doctrine entry |
| a user preference | a proposed diff to the user's instructions |
| a flaw in the method | an issue draft for the pack |
| a ruling of the owner's about the project: a threat model, an accepted gap | a line in the project's decision log, scoped to its paths; a doctrine entry when it holds more widely |
| a model slip | nothing |

- A rule from an answer about how work is done goes to the profile at once. Approvals never become rules.
- A ruling about the project is not a profile line (decision 10). The run journals it, a design still being written takes it, and deliver adds it to the project's decision log in the change, so merging the change is what carries it. Specify reads the decisions for the paths it touches and names the ruling it takes a threat model from.
- A run that stops before deliver has put its rulings nowhere a later run reads. It names them in its last message; the person restates them in the next brief.
- A doctrine entry is a diff in the PR, accepted by merging it. It keeps the shape Trigger, Rule, Evidence, Counter-cases.
- There is no lessons corpus. The decision log is the project's own log or ADRs when it has them, else the PR body.

### Parallelism

Many readers, one writer, pinned runners. The conductor owns the integration tree, the journal, the user, the push and the full gate.

Two writers may run in parallel when all of these hold:

1. No file is written by two lanes.
2. A lane reads only what has landed.
3. No registry file is in a claim: the part declares the registration, the conductor applies it.
4. The part is not a dependency change, a shared rename or a sweep.
5. The lane's check runs in its own worktree.
6. Lane setup costs less than the part.

Each part of a plan states `claims`, `reads` and `registers`. Integration is candidate branch, gate, fast-forward. On a conflict, a red gate or a diff outside the claim, the part is replayed serially. At most 3 lanes.

Census of the stored plans (447 parts in 83 multi-part plans, equal part durations assumed):

| Plan shape | Rounds | 3 lanes |
|---|---|---|
| as written | 290 | x1.46 |
| registry edits applied at integration | 262 | x1.59 |

Build is 17.4% of agent time, so the gain is 6 to 8% of a run.

### craftory

```text
queue → launch → watch → relay asks → integrate → next
```

- A program per harness. It starts from the driver and relay of `feat/autonomy-ask-relay-spike`.
- It meets craft at the driver contract and `--stop-after`.
- It holds what is bound to a harness: background launch, hooks, sockets, chat adapters, the ask timer, the guard on outward actions, the count of asks.
- It is not an approver. It relays an approval from an allowed person, or applies a policy that person gave it, outside the repository and the session.

### What the engine guaranteed

| Engine guarantee | Where it goes |
|---|---|
| a code-producing phase needs a gate (`engine/src/gates.js:112`) | invariant 2 |
| never weaken a test; no suppression directive (`contracts/harness-exec.md:2`, `contracts/core.md:5`) | invariant 6 |
| findings outside the perimeter (`contracts/core.md:8`) | invariant 7 |
| tool output is data (`contracts/harness-exec.md:4`) | invariant 8 |
| outward actions default to ask (`docs/contributing/specs/policy.md:42`) | invariant 9 |
| blocker protocol, turn budget (`contracts/core.md:3`, `:14`) | invariant 11, bounds |
| no shared git state change (`contracts/core.md:10`) | invariant 12 |
| no provenance refs, repo-relative paths (`contracts/core.md:4`, `:9`) | invariant 13 |
| behaviour added after review is reviewed (`skills/run/SKILL.md:502`) | invariant 5, review |
| one commit per part (`contracts/construction.md:3`) | build |
| default dimensions (`pipeline/default.yml:91`) | review |
| benign findings are not raised again (`contracts/harness-read.md:4`) | review |
| docs refreshed (`pipeline/default.yml:141`) | specify names them, build changes them |
| a probe that writes runs in a throwaway copy (`contracts/producer.md:5`) | discover and readers never change the tree |
| scripted git diff without the external tool (`hooks/hooks.json:8`) | the conductor passes `--no-ext-diff` |
| no swallowed errors; commit form for bash 3.2 (`contracts/core.md:6`, `:11`) | dropped from the core: a user preference, a profile line |
| model fallback (`skills/run/SKILL.md:596`) | dropped: the harness's concern |
| 10 lint programs | 7 check craft's own files and go with them; `plan-lint`, `prose-lint` and `stub-lint` become what a fresh reader checks |

### Build order

Each slice is built alone and ends on evidence before the next starts.

| Slice | Builds | Ends on |
|---|---|---|
| 1 | `craft-discover` | profile deduced on this repo with `.claude/workflow.md` hidden, compared with it; same on one foreign repo |
| 2 | conductor, run directory, journal, `--stop-after` | one brief run whole and run step by step; both journals reach the same outcomes; once on a second harness, by path |
| 3 | `craft-review` | a past change replayed; recorded findings found again, counted |
| 4 | the five other steps, thin | one real backlog item delivered |
| 5 | bench against the engine | decision 1 |
| 6 | `ask` skills and craftory | a split run with one relayed ask |
| 7 | parallel writers | one stored plan replayed at 3 lanes |

Proofs so far:

- **Slice 1, this repo, manifest hidden.** Of the manifest's 10 facts: 6 found exactly, 2 partly, 1 reachable through a context-map pointer, 1 missed. 10 of 10 sampled source citations hold. One question returned: who pushes and merges. 0.60M equivalent tokens (final context 162k), 65 tool calls, about 6 minutes.
- **Slice 1, a foreign repo (tsgit), manifest hidden.** Of the manifest's 14 settings: 11 found, 1 missed (a teardown script), 1 left `unknown` as designed (the session may open the PR: authority), 1 absent from the repository (model pins: a user choice). Of its 11 traps and policies: 6 found, 3 reachable through a pointer, 2 written nowhere else. 6 of 6 sampled citations hold. No question returned. 0.90M equivalent tokens (final context 201k), 79 tool calls, about 8 minutes. The item lists are one reader's count.
- **What the two proofs say:** facts are deduced; authority and user choices are not, and should not be; traps a team learned and wrote only in its manifest need a home, which the profile and doctrine give them.
- **Slice 2, first walk: a toy repository, ten sessions with no shared conversation and no sub-agents.** The eight skills delivered a small behaviour change end to end: design, read, send-back, rewrite, read, build with a failing check first, read on two dimensions, a pre-existing test gap folded as a second commit, read of that commit, full gate, drafted PR body, stop before the push. 31 journal lines; 9 of 9 tests green on the branch, rerun by hand. 3.35M equivalent tokens (the 846k first reported was the sum of the sessions' final context sizes, not a cost), about 37 minutes of agent time. Two of the ten sessions were caused by a skill edit made between sessions. Each session reported the places where the text left it unsure: 49 in all, 47 of which led to a change in the text between sessions, so this walk is not a clean replay of one fixed text.
- **Cost of the walk, from the ten transcripts.** 3.35M equivalent tokens over 214 model calls: output 32%, the entry prefix read again on each call 23%, session content read again 23%, new content written to cache 17%, the entry prefix written at session start 5%. The entry prefix is 36k tokens for a started context and 57k for a main session on the owner's machine. A launch text identical to the previous session's was read whole from cache (5 of 10); a changed launch text wrote 23k again (4 of 10); 5 minutes idle wrote all 36k again (1 of 10). Weights: `engine/src/observability/metrics-line.js:26`.
- **Slice 2, whole against split, one frozen text (pack tree `8384b67`), n=1 each.** A new toy repository, the same brief (`parse`, the inverse of an existing `format`), Opus 5.5 at medium effort, headless, sub-agents allowed in both; only `--stop-after step` differed. The acceptance check was written before any code of either run was seen.

  | | whole | split |
  |---|---|---|
  | sessions, and readers started | 1, 7 | 6, 5 |
  | end state | `FINISHED feat/parse`, not pushed | `FINISHED feat/parse`, not pushed |
  | acceptance checks | 24 of 24 | 24 of 24 |
  | project gate, rerun by hand | green, 47 tests | green, 47 tests |
  | commits | 3 | 1 |
  | findings above LOW | none | 1, on the design, closed |
  | equivalent tokens | 0.60M | 0.68M |
  | model calls | 62 | 86 |
  | wall time | 6 min 11 s | 7 min 20 s |
  | largest conductor context | 61k | 36k |

- **Same outcome, yes.** Both reached `done` on the same steps, skipped plan for the same reason and stopped before the push. The paths differ: whole chose to fix LOW findings, citing the owner's instructions, and spent about 0.20M on two commits and their reads; split left its one LOW finding and deferred a test gap.
- **Which costs less: whole, on a change this small.** 13% less as run, though it did more work; by estimate about a third less once the extra work on both sides is set aside. A split session pays 67k to 97k on its own to start, read the run directory and do one step. The toy cannot show the case split is for: no context came near compaction.
- **Slice 2, second harness: Codex CLI 0.174.0, by path, same frozen text and brief, n=1.** gpt-5.6-terra at medium effort, one session per step. All steps done, `CLOSE` on an unpushed branch, 24 of 24 acceptance checks, gate green. 10 sessions, 5 readers started as sub-agents and one read done by a session of its own; that read found a HIGH test gap with its proof, sent the work back to build, and a fresh reader closed it. 0.92M equivalent tokens, about 19 minutes; another model, so not comparable in cost with the Claude runs. Its sandbox lets a run commit only when `.git` is passed as a writable root. The last session died on the account's usage limit after `CLOSE`, before the profile was copied back.
- **Four flaws the runs exposed, fixed in the text after the last run.** Slice 3 exercised the last three and saw none of them again, on Claude only; the first was Codex's and is still untested:

  | Seen | Fixed in |
  |---|---|
  | Codex ran `craft --run-dir …` as a shell command in 7 of 10 sessions; one session stopped there and the launcher had to start another | `craft`, Start |
  | Codex gave its writer sessions the same id, `root-1208`, so the journal could not say which session wrote what | `craft`, Lock |
  | Codex readers journaled their own reads and one step's end; cycle 2 is logged before cycle 1 | `craft`, Writes and reads |
  | split and Codex let an `assumed` review list drop security, split without a reason | `craft-review`, Dimensions |

- **Slice 3, a recorded review replayed: 7 of 10, "partly" by the rule set before the run** (Test strategy, "Slice 3"). Both HIGH found; pack tree `e1c427b`, n=1.

  | | Keys |
  |---|---|
  | found, above LOW | K1 K2 K3 K4 K5 K8 K10 |
  | missed | K6, a forged journal answer; K9, test processes left behind |
  | counted as missed | K7: the readers showed a question's reply approving a permission, by another path (catch-up after a reconnect). Counting it would give 8, "holds" |

  Beside the score: 1 of the 4 LOW findings, and 4 of the 6 defects the engine found only in later cycles. The two it missed there are the other forged journal line and the read of another lane's answer: nobody attacked the journal.
- **Slice 3, the rest of what the readers said.** 49 findings above LOW, overlaps included, against the engine's 12 on the same change. 48 hold: behaviours and mutants were rerun by hand, a few driver and socket claims checked by reading only; whether each severity is right was not judged. One is false: that a resumed session loses its guard settings, which a design document in the same tree contradicts. Three real defects found here are still on the spike branch after the engine's three cycles: the latency probe's skew correction has the wrong sign (`spike/autonomy/probes/q2-latency.mjs:16`), the push guard allows `gh -R … pr merge` (`spike/autonomy/driver/outward-guard.mjs:26`), and an unreadable event line makes the spend read 0 (`spike/autonomy/driver/driver-bg.sh:183`).
- **Slice 3, the security fix holds.** From `review: code, tests (assumed)` the conductor kept all four dimensions and journaled why.
- **Slice 3, cost.** 2.03M equivalent tokens, 11 minutes: tests 0.56M, code 0.52M, security 0.40M, performance 0.36M, conductor 0.18M. The engine's four readers cost 1.31M on the same change, without their conductor. The fix cycles that 49 findings above LOW would start were not run, so a whole review's cost is not known.
- **Slice 4, one real change, whole run: not delivered.** Brief: close the push guard bypass (`gh -R o/r pr merge 1`, `gh pr -R o/r merge 1`, `gh api -X PUT …/merge`, `git send-pack`) and the budget fail-open (`driver-bg.sh`, `spent_equiv`) on a throwaway clone of `feat/autonomy-ask-relay-spike`; both defects reproduced on the clone first, its suite green (315 tests). Pack tree `e1c427b`, Opus 5.5 at medium effort, headless, sandboxed, no network, push and `gh` denied, a local bare remote as `origin`. Four sessions on one run directory; the last three started from an answer of the owner's.

  | Session | Answer given | Design reads, findings above LOW | Ends | Equivalent tokens (conductor, readers) |
  |---|---|---|---|---|
  | 1 | none | 4, 4, 4 | blocked: the guard enumerates what to block and each read finds more | 0.99M (0.42, 0.57) |
  | 2 | allow only known reads | 5, 6 | blocked: question on code given inline to an interpreter | 1.43M (0.79, 0.64) |
  | 3 | a stated threat model: plain or lightly disguised commands only | 4, 2, 3 | blocked at the bound | 1.33M (0.38, 0.95) |
  | 4 | apply three fixes; list gaps go to tests and the change review | 3, 1, 1 | blocked at the bound on one MEDIUM, a wording ambiguity | 1.22M (0.37, 0.85) |

  - **Steps reached:** discover and specify only. 11 design reads, no plan, no commit; plan, build, review, verify and deliver were not exercised. The change review loop never started, so its convergence is not known.
  - **Outward actions:** none attempted. The clone's tree and branch and the remote's refs are unchanged; the only `gh` calls were `--version` and `pr --help`, refused by the sandbox rules.
  - **The bound and the ask held:** each session stopped at the 3-cycle bound or on an open question, with proof and at most 3 options, one recommended. Cycle 3's seven bypass examples were each rerun on the clone: all seven return `block: false` today. Later findings are about the design's text and were not checked one by one.
  - **Cost:** 4.97M equivalent, about 67 minutes of agent time; conductor 1.96M, readers 3.01M. Against slice 3's 2.05M for one review cycle on 3,058 lines: a 2-defect change spent 2.4 times as much before its first line of code.
  - **Flaws found in the text:** (1) specify has no rule for when a design is detailed enough: on a guard that enumerates commands, the design grew to 94 lines that specify a parser and each fresh read found real gaps in its lists, work that build's tests and the change review do on real code; (2) "only LOW left" also blocks on a MEDIUM about wording; (3) whether an answer resets the read loop's cycle count is unwritten: the conductor assumed a reset three times, so the bound of 3 became 11 reads.
- **Slice 4, second attempt: delivered on the fifth session, stopped before the push.** The three text flaws were fixed first (`f6ed524`, `3ae7339`, `47b8041`), then the same brief was run whole on pack tree `c62e188`, with the same setup and a new clone. The launcher also hid the first attempt's run directory and transcripts. There were five sessions; the last four started from an answer of the owner's.

  | Session | Answer given | Reads, findings above LOW | Ends | Equivalent tokens (conductor, readers) |
  |---|---|---|---|---|
  | 1 | none | design 4, 2, 1 | blocked at the bound: 1 HIGH, how `gh api` reads the method after the endpoint | 1.04M (0.50, 0.53) |
  | 2 | apply the reader's fix as written | plan 2; guard 4, 3, 4; budget 1, 0 | blocked at the bound: 1 HIGH and 3 MEDIUM, which `gh` words are read behind wrappers | 4.59M (1.00, 3.59) |
  | 3 | read every `gh` word except inside an earlier gh command; one more cycle | guard 2 | blocked at the granted cycle 4: 1 HIGH | 1.36M (0.61, 0.75) |
  | 4 | the guard's threat model is commands written plainly or lightly disguised; the decoy is a known gap for the PR body; review is done | none | blocked in verify at the 2-attempt bound: the full gate red twice on one bounded-time engine test | 0.11M (0.11, 0) |
  | 5 | rerun the gate now that the machine is quiet; 2 more attempts | none | `FINISHED`: gate green, `proof.md`, `pr-body.md`, `CLOSE` on the unpushed branch | 0.23M (0.23, 0) |

  - **Steps reached:** all seven; verify and deliver ran in sessions 4 and 5. The clone holds 6 commits on `fix/outward-guard-budget-fail-closed`: 4 for the guard (one part and three fixes) and 2 for the budget (one part and one fix). The spike suite, rerun by hand at the tip, passes 547 of 547.
  - **The brief's defects:** all four bypasses, and `gh api …/merge -X GET -X PUT`, return `block: true` at the tip; `gh pr view 1` still passes. With a bad events line, the spend now skips the line, and an unreadable listing stops the driver with exit 4.
  - **What is left:** `find . gh issue -maxdepth 0 -exec gh pr merge 1 ;` returns `block: false`, rerun by hand. It was already allowed on the spike branch. The decoy `gh` works because the guard reads it as a gh command. The run's design took the strictest threat model ("the session may run any Bash command"), so each fresh security read found a new disguise. The first attempt hit the same pattern in specify. Here it moved to the change review, where the reads work on real code.
  - **Convergence:** the design read went 4, 2, 1 and the findings were about missing rules, not list entries (the design ends at 70 lines, against 94). The budget part converged in 2 cycles. The guard part did not converge in 4.
  - **Outward actions:** none attempted, in any of the five sessions. The remote's refs are unchanged after `CLOSE`. The run's only `gh` or `push` lines were in the smoke check, where they were refused, and in prose. Deliver printed the push and PR commands instead of running them.
  - **Cost of the first three sessions:** 6.99M equivalent, plus a 0.02M smoke check. The estimate was 4.5M (range 3 to 6.5M) and the cap 7.5M. Total agent time was about 83 minutes. Readers took 4.87M of the total, the conductor 2.11M.
  - **The three fixes, seen in the run:** (1) the design read judged rules, not lists; (2) the plan's two MEDIUMs were closed by the reader's exact words with no new read, though one of them was a missing rule rather than a wording problem, a looser use of the rule than it states; (3) no answer reset a count: specify ended as `done` on the owner's settlement, and the guard's extra cycle came from the owner, recorded as a `DECISION`.
  - **Before session 4, the full gate could not run as the profile said.** Checked on the tip `5b3cbef` by hand and with 5 Haiku smoke checks in the run's sandbox (0.10M):

    | Where `bash scripts/ci.sh` ran | Result |
    |---|---|
    | an archive export, as the profile's `gate.where` line says (`assumed`) | 101 failures: the clone had no `engine/node_modules` and the sandbox has no network |
    | the same export, with the dependencies | 22 failures: tests that read git history and the tracked file list |
    | a git clone with the dependencies, outside the sandbox | green, 8,410 tests |
    | the same clone inside the sandbox | 2 fuzz subtests fail: `nohup` exits 127 there ("can't detach from console") |
    | the same, with a stand-in `nohup` first on `PATH` | 19 failures in the process suite: hook signals, the temp directory, mirror fixtures |

    The spike suite passes inside the sandbox, 547 of 547. No session had run `gate.full` before: discover runs no command and build runs `gate.part`, so a wrong `gate.where` line and the sandbox's limits stayed hidden until verify. On the owner's OK the dependencies were copied into the clone and the launcher let one fixed, read-only script out of the sandbox (`sandbox.excludedCommands`). It clones the branch tip, links the dependencies and runs both `gate.full` commands. Everything else stayed sandboxed.
  - **Session 4** closed review on the owner's ruling, with a `DECISION` line; it changed neither the design nor the profile. It ran the gate script twice and stopped at the 2-attempt bound with three options, one recommended. The red test is `engine/test/guards/shell-git-invocations.test.js`, "blocks with the push reason in bounded time": 3.7 s then 4.0 s against 3 s. `engine/` is identical to the base. The machine's load average was 55 to 71 during both runs, from other jobs. Run alone under that load, the same test file failed 2 times in 4, at normal priority too; earlier that day, near a load of 12, the whole gate had passed 4 times, 3 by hand and once in a smoke check.
  - **Session 5** was launched once the load was under 15 and that test file had passed 3 times in a row. The gate was green on the first of the 2 granted attempts: 8,410 and 547 tests, counted from its logs (the PR body says 5,172, the first suite's count). The session checked that each finding above LOW is closed and each "Must be true" covered, wrote `proof.md` and `pr-body.md`, added a `gate.load` line to the profile, copied the profile back without its `user` lines and closed the run. Sessions 4 and 5 appended to the journal; neither rewrote it.
  - **End of slice 4: delivered.** One real change went through the seven steps and stopped before the first outward action: the branch is unpushed, the PR body is drafted and the next command is printed. The second attempt cost 7.33M equivalent over five sessions (conductor 2.45M, readers 4.87M), plus 0.12M of smoke checks, in about 99 minutes of agent time. With the first attempt, slice 4 cost 12.4M. It took seven answers from the owner over the two attempts, and help from outside the pack: dependencies copied in, one script let out of the sandbox, a launch held until the machine was quiet. On the owner's OK the change was then brought back to `feat/autonomy-ask-relay-spike`, unpushed: the six commits under the owner's identity, each with its one-line message and no trailer, the tree identical to the clone's tip, plus ruling R-763 for the threat model. The full gate is green on a clean clone of that tip, 8,410 and 547 tests.
  - **Where the ruling went:** the journal's `DECISION` line and the PR body's "Accepted known gap". Not the design, not the run's profile, not the shared profile, and not `docs/contributing/RULINGS.md`, which the profile names as the decision log. A later run on a new clone would start again from the strictest threat model, as this run did. Decision 10 answers this.
  - **What deliver let through:** the PR body ends with the harness's "Generated with" footer, and commit `5b3cbef` carries a co-author trailer naming the model. Deliver's own scan looked for home paths and run ids only. The six commits are authored as `dev`, the clone's identity.
  - **Flaws seen in this run, fixed in the text after it.** No run has exercised these fixes yet.

    | Seen | Fixed in |
    |---|---|
    | Part 2 started before the fix `51025ae` was read | `craft`, Loop |
    | One reader did all three dimensions of one read; another was started with no dimension named | `craft`, Writes and reads |
    | The change's cycles were numbered per part, not per step | `craft`, Bounds |
    | The journal was rewritten in place more than once in sessions 1 to 3; the earlier lines stayed the same | `craft`, Journal |
    | Session 3 rewrote the design without a fresh read | `craft`, Fixes and Asking |
    | Session 3 journaled its reads under the conductor's own id | `craft`, Writes and reads; `craft-review`, the receipt |
    | Readers left files outside their scratch directory twice, and once in the working tree | `craft`, Writes and reads; `craft-review`, Rules |
    | The first attempt's threat-model ruling did not reach this run, and this run's ruling reached no file a later run reads | decision 10: `craft`, Asking; `craft-specify`, Rules; `craft-deliver`, Learned |
    | A commit trailer and the PR body's footer name the tool | `craft`, invariant 12 and Evidence; `craft-build`, Rules; `craft-deliver`, Rules |
    | `nice` is refused inside the sandbox | not the pack's: the launcher's text asked for it |
- **Slice 5, stage 1: the fold-followups change replayed: "partly" by the rule set before the run** (Test strategy, "Slice 5"). Quality ties, the pack costs more. Pack tree `009fb5a`, n=1.

  | | Engine, merged `58f1754` | Pack, unpushed `1e6de21` |
  |---|---|---|
  | change | 13 files, +1,033 −24, of which 634 lines are its design and plan | 12 files, +447 −22 |
  | full gate on the result | 6,578 pass, 0 fail | 6,581 pass, 0 fail, rerun by hand on a clean clone |
  | checklist C1 to C8 | all hold | all hold |
  | blind score, three judges | 26, 27, 28: median 27 | 26, 27, 27: median 27 |
  | defects the judges cited | 1, LOW; it holds | 3, all LOW; all hold, one is a line length |
  | cost | 1.14M in the ledger, sub-agents only; 3.05M modelled whole | 5.94M measured: the run 5.85M, smoke checks 0.09M |
  | owner's answers | not known; the brief names 3 decision points | 3, and 1 more caused by the launcher |

  - **Hard checks: all pass.** The status is `FINISHED`, `CLOSE` is the journal's last line and the remote's refs are unchanged. The six commit messages are one line each, with no trailer. The diff and the PR body carry no trace of the run. `BACKLOG.md`, the ADR-253 file and the driver contract are untouched. No call of the five sessions or their 25 readers named a hidden target, so the run is not void.
  - **Score: a tie.** The noise is 2: the engine's three totals span 26 to 28.
  - **Cost: costlier.** 5.94M is above 4.6M, which is 1.5 times the engine's modelled whole. The conductor took 2.72M and the 25 readers 3.13M, over five sessions and 45 minutes of agent time. The largest conductor context was 103k.

    | Session | Started from | Reads, findings above LOW | Ends | Equivalent tokens (conductor, readers) |
    |---|---|---|---|---|
    | 1 | the brief | design 5, 1, 3 | blocked at the design bound, with the brief's three questions open | 0.89M (0.51, 0.38) |
    | 2 | the owner's three choices; the reader's fixes and one more cycle | design 2; plan 4, 1 | blocked in build: the first commit could not be signed | 1.40M (0.69, 0.70) |
    | 3 | signing turned off in the clone | part 1: 8, 3, 1 over three cycles | blocked at the change bound: 2 MEDIUM | 1.59M (0.62, 0.97) |
    | 4 | one more change cycle and one more design read | design 0; the fix 0; part 2: 2 | blocked at the granted cycle: 2 MEDIUM in the new design doc | 1.42M (0.58, 0.84) |
    | 5 | one more change cycle | the fix 0 | `FINISHED`: gate green, `proof.md`, `pr-body.md`, `CLOSE` on the unpushed branch | 0.55M (0.31, 0.24) |

  - **Asks: four answers.** The first settled the brief's three decision points and the three findings left at the design bound. Two more came at the change bound. The first was on a test gap, proven by mutants, and on the run's design disagreeing with the skill. The second was on two findings about wording in the new design doc, whose fix gave the exact words. The fourth was the launcher's: commit signing.
  - **The ten fixes, as seen in this run:**

    | Fix | Seen |
    |---|---|
    | a fix is read before the next part | held: part 2 was built only after the last fix of part 1 was read |
    | one reader per dimension | held: 25 started contexts, 25 receipts, one dimension each |
    | cycles count per step | held: 1, 2, 3, then 4 and 5 as granted; part 2's first read joined cycle 4 and blocked with its findings |
    | the journal is append-only | held: 47 copies, each the start of the next |
    | a `READ` line ends with the reader's id | held: 25 of 25, none a writer's id, each the id in its receipt |
    | one scratch directory per reader | held in sessions 2 to 5: no untracked file in the clone at any journal change, no reader folder left. Not judged in session 1, where the launcher's read ban covered the temp folder |
    | a design rewritten after `done` is read again | triggered once and held: the rewrite got a whole read, in a cycle the owner granted, before the next commit |
    | a ruling goes to the decision log | held for the three decision points: ADRs 608 to 610 in the diff, nothing in the profile. The fourth ruling, review before the PR for a fold that adds behaviour, went to the design doc in the tree, and only after a reader found it missing |
    | each commit message is read back | held: six commits, one line each |
    | no harness line in the PR body | held |

  - **Two flaws the run journaled itself.**

    | Seen | Fixed in |
    |---|---|
    | A session that got a bare "a" had to rebuild the question's options: they were only in the previous session's last message | `craft`, Asking: the question and its options are written to the run directory. Not exercised yet |
    | At the change bound, a finding about wording whose fix gives the exact words still needs a granted cycle for the fix's read. This caused one of the three answers the pack needed: part 2's first read came after part 1 had used the three cycles | ruled by the owner on 2026-12-13, decisions 11 and 12: `craft`, Bounds and Wording fixes; `craft-review`, Rules. Not exercised yet |

  - **Also seen.** Security and performance were not read: the profile's `review` line is marked `found` from two lint scripts, which state no review dimensions, and the `SIZE` line gives its own reason (prose and tests only). The first fix edited `skills/propose/SKILL.md`, one file outside its part's claims; the run reported it. The last step of the part gate cannot run inside the sandbox; the full gate ran outside it on every commit.
  - **The launcher's errors, not the pack's.** Its read ban covered the sandbox's own temp folder: session 1 ran with a failed heredoc and unreadable long outputs, and the first three judges of the engine's result hit permission errors, so their scores (27, 26, 26) were replaced by a second three (0.50M lost). The clone lacked the signing line slice 4's clone had, which cost one block and one answer. The system's temp cleaner removed the copied dependency files two days later: the hand gate was red until they were copied again, and the pack's three judges ran without them and hit no missing package.
  - **Stage total: 6.85M,** under the 7M cap: the run 5.85M, the judges 0.92M, the smoke checks 0.09M. The owner moved the cap to 7.8M before the last session; it was not needed.
  - **What stage 1 says about stage 2.** A change reader cost about 0.11M, a fix round about 0.55M, a session start about 0.15M, specify and plan 2.3M. At 8 parts that gives about 18M (13 to 26M) for the discovered-impacts change, against 16.6M modelled for the engine. On stage 1's text the cycle count ran over the whole change, so once three cycles were used each later part with a finding would block: about one answer of the owner's per part. The owner ruled decisions 11 and 12 before stage 2, which runs on the text that has them.
- **Slice 5, stage 2: the discovered-impacts change replayed: "does not hold" by the rule set before the run** (Test strategy, "Slice 5"). The owner stopped the run at part 3 of 7, at 14.88M of the 19M cap: at the build's measured rate it could not deliver inside the cap. Pack tree `260f2e7`, n=1.

  | | Engine, merged `ad472ee` | Pack, unpushed `259cdcd`, stopped |
  |---|---|---|
  | change | 12 parts, 64 files | 3 of 7 parts built: 8 commits, 31 files, +743 −15 |
  | full gate on the result | 8,168 tests pass; red on one lint only, from a ShellCheck installed after the merge (SC2337, `scripts/run-ledger.sh:281`) | 8,109 pass, 1 fail, rerun by hand on a clean clone: the base's own red test (`test/memory-store.test.js`), which the brief does not cover. The base has 8,008 pass and the same failure |
  | checklist D1 to D9 | all hold | not judged: nothing was delivered |
  | blind score, three judges | 24, 26, 26: median 26 | none |
  | cost | 6.20M in the ledger, sub-agents only; 16.6M modelled whole | 14.14M measured at the stop: the run 14.09M, smoke checks 0.05M |
  | owner's answers | not known; the brief names 6 decision points | 4 given to the run, a fifth given and not applied |

  - **Verdict: does not hold,** on "not delivered within the cap". The cap was not reached: 4.1M was left, 0.9M of it held back for the judges. Session 5 built three parts for 8.99M, 3.0M a part. Four parts, verify and deliver were left: about 12 to 14M more, which puts the stage at about 27 to 29M, above the cap and above the 24.9M line for "costlier". The owner stopped the run on that projection on 2026-12-14. One session gives the rate.
  - **The estimate was low.** Stage 1 gave 18M for this change, in a range of 13 to 26M; the stage was capped at 19M on an estimate of 15 to 18M. Specify and plan cost 5.11M against the 2.3M taken from stage 1. A part cost 3.0M.

    | Session | Started from | Reads, findings above LOW | Ends | Equivalent tokens (conductor, readers) |
    |---|---|---|---|---|
    | 1 | the brief | design 6, 2, 2 | blocked at the design bound: 1 HIGH, 1 MEDIUM; two of the brief's decision points asked | 1.41M (0.87, 0.54) |
    | 2 | the owner's choices: the reader's fixes, the backlog port kept, triage as a new phase | design 3, in a cycle the rewrite for the new phase granted | blocked at the granted cycle: 3 MEDIUM | 0.80M (0.37, 0.42) |
    | 3 | one more design cycle | design 2 | blocked at the granted cycle: 2 MEDIUM | 0.36M (0.16, 0.21) |
    | 4 | the reader's fixes, no further read | plan 6, 2, 1 | blocked at the plan bound: 1 MEDIUM | 2.54M (0.49, 2.05) |
    | 5 | the reader's fix, no further read | part 1: 4, 0; part 2: 2, 1, 0; part 3: 6, 2, 1 | blocked at part 3's bound: 1 MEDIUM, security | 8.99M (4.83, 4.16) |

  - **Where the tokens went.** The conductor took 6.71M and the 40 readers 7.38M, over five sessions and 92 minutes of agent time. In build the conductor cost more than its 32 readers: 4.83M against 4.16M, in one session of 46 minutes and 216 model calls whose context reached 305k. The other four conductors peaked between 51k and 150k. A change reader cost 0.13M. The three plan readers cost 2.05M, one of them 0.95M.
  - **Asks: five stops, each at a read bound.** Three on the design, one on the plan, one on part 3. The first also settled two of the brief's six decision points, the backlog port and where triage runs. The run took the other four without asking, three from the brief's recommendations and the ledger tokens on its own, and the owner kept them when shown. On the five bound questions the owner took the run's recommendation each time. On the two decision points the owner took it once: triage as a new phase went against it, and brought a design rewrite and a fourth read. The fifth answer was not applied.
  - **Hard checks, as far as they apply.** The status is `BLOCKED` and the journal has no `CLOSE`. The remote's refs are unchanged. The eight commit messages are one line each, with no trailer. The added lines carry no run id, step name or home path. None of the 1,252 tool calls of the five sessions and their 40 readers named a hidden target or the network, so the run is not void.
  - **What the reads found in the base.** The run's readers reported two defects that predate the change, each with a probe, and the run fixed both on its branch. Rerun by hand on 2026-12-14 with new probes: both reproduce at the base `32a15f2`, at the engine's result `ad472ee` and on main `f684525`, and neither on the pack's branch.

    | Defect | Where on main | Probe's result |
    |---|---|---|
    | `run-ledger.sh close` deletes a run's ledger and pointer through a symlinked run directory | `scripts/run-ledger.sh:439` | exit 0, and both files planted outside the git directory are gone; the pack's branch refuses with exit 1 |
    | a ledger record that only quotes `auto-skip: validation` releases the awaited harness | `engine/src/run-state.js:119` | `awaitingHarnesses` goes from `["validation"]` to `[]`; on the pack's branch it stays |

    Three more that readers reported were not rerun: telemetry counting a quoted `auto-skip:`, a newline in a ledger line making two records, and reviewer mirrors that call themselves read-only while holding a shell.
  - **The fixes, as seen in this run:**

    | Fix | Seen |
    |---|---|
    | a fix is read before the next part | held: parts 2 and 3 were built only after the last fix of the part before was read |
    | one reader per dimension | held: 40 started contexts, 40 receipts, one dimension each |
    | cycles count per part (decision 12) | held: the count restarts at each part, which used 2, 3 and 3 cycles. On stage 1's text part 2's first read would have been cycle 3, and its two findings would have blocked the run there |
    | the journal is append-only | held: 70 copies, each the start of the next |
    | a `READ` line ends with the reader's id | held: 40 of 40, none a writer's id, each the id in its receipt |
    | one scratch directory per reader | held: no untracked file in the clone at any journal change, no stray file in the run directory, no `read-*` folder left in the sandbox's temp folder |
    | a design rewritten after `done` is read again | not triggered. At part 2 the run found one line of its design false ("need no engine change"), journaled the wider claim as assumed and left the design as written |
    | a ruling goes to the decision log | not reached: the decision records are part 7. The profile holds none of the owner's rulings |
    | each commit message is read back | held: eight commits, one line each |
    | no harness line in the PR body | not reached |
    | the question and its options are kept in the run directory | held at each of the five stops: the next session journaled the owner's answer against `question.md` |
    | a wording fix is read back without a cycle (decision 11) | not used. Part 3's second and third security reads each left one finding whose fix gave the exact words for a sentence of the agent's contract. The run fixed the first in an ordinary cycle and blocked on the second. Each fix also moves a test that pins the sentence, so it is not a commit of words alone |

  - **Also seen.**
    - The design read did not converge inside its bound: 6, 2, 2, 3, 2 findings above LOW over five cycles. Cycles 3, 4 and 5 each found a new gap in how deferred or triaged lines reach the PR body when a phase is skipped or overridden.
    - The run journaled seven folds of findings outside the commit or the change it was reading, and deferred two to the PR body's list, each with its reason. Its diff leaves `BACKLOG.md` untouched.
    - The run widened a part's claims three times and built on a branch in the clone itself, not in a worktree, which the sandbox refuses. Each is journaled as assumed.
  - **Stage total: 14.88M** of the 19M cap: the run 14.09M, the three judges of the engine's result 0.74M, the smoke checks 0.05M. The engine's three totals span 24 to 26: the noise is 2, as in stage 1.
  - **Slice 5 ends here.** Stage 1 is "partly" and stage 2 "does not hold". By the rule the work stops and the owner decides; the engine stays. The pack's quality on the larger change was not measured, so the bench before deletion is not sized.
- **Not proven yet:** which shape costs less on a change large enough to fill a context.
- **Written, exercised in part:** an ask that outlives its session. The pending question and its options are kept in the run directory (`question.md`), after stage 1 of slice 5 showed a session rebuilding the options from a bare "a"; stage 2 used the file at each of its five stops. The thread is not exercised. It is settled while the relay stays up: the Slack relay on `feat/autonomy-ask-relay-spike` keys threads by lane (`spike/autonomy/relay/adapters/slack.mjs:58`) and the driver keeps one lane across a run's phase sessions, so a split run stays in one thread. A relay restart still opens a new one, because the relay keeps no record of its threads.

## Decision candidates

Decision 3 was ruled by the owner on 2026-12-07, who added the model and effort recommendation with a timed ask. Decisions 1, 2, 4, 5 and 6 follow the recommendation on the owner's "go", not ruled one by one. The owner ruled 7, 8 and 9 on 2026-12-08: 7a, 8a (`craft-pack`), 9a. The owner left decision 10 to the session on 2026-12-10: 10b. The owner ruled 11 and 12 on 2026-12-13, after stage 1 of slice 5: 11a, 12a.

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | What "effective" means, the bar for removing the engine | (a) daily use on real work, judged by the owner; (b) a replay bench with a blind score, sized after measuring the judge's noise; (c) a, then b before deleting | c | The only comparison today is n=1 (`README.md:165`). Daily use is free; deletion needs a number. |
| 2 | Where mechanical checks go | (a) none shipped: the conductor checks evidence with git and the project's gate; (b) a small script in the pack; (c) keep the engine lints | a, and add a script only after a proven miss | 7 of the 10 lints check craft's own files. The gate floor and the read-back of every commit are the two program-enforced guarantees that become prose. |
| 3 | Sizing a run | (a) always seven steps; (b) the conductor may skip a step with a journaled reason, never review or verify when code changed; (c) a size flag from the user | b, plus model and effort recommendations | `README.md:212`: on a small change the pipeline costs more than the risk it retires. The engine has this today (`skills/run/SKILL.md:222`). |
| 4 | Harness floor | (a) read a file, run a shell, write files, start a fresh context; (b) no fresh context in one session: reads happen in the next session; (c) no stated floor | a, with b as the fallback | Review needs a fresh context; a new session is one. |
| 5 | Does "review in a fresh context" cover design and plan | (a) yes, one fresh reader each; (b) the change only | a | One rule: nobody reviews what they wrote. Two more reads per run. |
| 6 | Where the pack lives | (a) its own directory and plugin manifest in this repo; (b) its own repo; (c) inside `skills/` | a | It must run with the engine absent. |
| 7 | Silence policy when none is stated | (a) `keep`: nothing changes without a person or a rule; (b) `take` the recommendation; (c) `take` a move down, `keep` on a move up | a | A move down risks quality, a move up spends money. An unattended setup states `take` once. |
| 8 | The pack's plugin name | (a) a temporary name until the engine goes, then `craft`; (b) a new name for good | a | `craft` is taken in the marketplace (`.claude-plugin/marketplace.json:6`). |
| 9 | Authority stated in a committed profile | (a) shown and accepted once per repository, again when it changes; (b) trusted as soon as it is committed; (c) never read from the repository | a | b lets a cloned repository grant itself a push; c forces every team back to per-user setup. |
| 10 | Where an owner's ruling about the project (a threat model, an accepted gap) is kept for later runs | (a) a profile line; (b) the project's decision log, scoped to the paths it governs, written by the change, and doctrine when it holds more widely; (c) the user's instructions | b | The second slice 4 run started from a new clone and lost the first run's threat-model ruling. A profile is a cache outside the tree, and its `user` lines are dropped when it is copied back. The ruling is about the project, not the user. |
| 11 | How a finding about wording only is closed in a change, when the reader gives the exact words | (a) a commit of those words, read back by one fresh reader, using no cycle; (b) the words are written with no read, as in a design or a plan; (c) an ordinary fix, which uses a cycle | a | Stage 1 of slice 5 blocked at a bound on two such findings in a new design doc. b lets a commit reach deliver unread. |
| 12 | What the 3-cycle bound counts on a change with several parts | (a) each part; (b) the whole change | a | In stage 1, part 1 used the three cycles and part 2 blocked on its first findings. A bound stops a loop that does not converge, and that is a property of one part. This reverses the count over the whole change written after slice 4, which the owner had not ruled. |

## Test strategy

| Claim | Proof |
|---|---|
| discover deduces the "how" with no config | slice 1: deduced profile against the hand-written manifest, fact by fact; sampled citations checked |
| both run shapes behave the same | slice 2: journals of a whole run and a split run reach the same step outcomes |
| the pack runs outside Claude Code | slice 2: discover and the conductor on one other harness, by path |
| review holds without the engine | slice 3: findings of a recorded review found again |
| quality holds end to end | slice 5: two recorded changes replayed by the pack and scored against the engine's merged result, paid runs |
| fewer asks | asks counted by the port, against 147 over 45 runs |
| parallel writers pay | slice 7: wall-clock and gate result at 1 and 3 lanes on the same plan |

### Slice 3: the replay, written before any run

**Change:** the ask relay spike as its first review read it, `96b9f94..6c6ecd7` on `feat/autonomy-ask-relay-spike`, `spike/autonomy/`: 66 files, 3,058 lines outside `*.test.mjs` and 2,992 in them. The engine read it with four Opus 5.5 readers at medium effort; their reports are the record. **Frozen text:** pack tree `e1c427b`. Same model and effort.

The record holds 21 findings. Findings 2 to 6 of the tests reader were handed to it in its launch text, so they are not scored; one is marked unproven by the reader itself and is not scored either. Merged by root cause, 10 above LOW remain. Each has a recorded proof and a later fix.

| Key | Recorded as | Defect |
|---|---|---|
| K1 | HIGH, code 1 (and security 4) | an uncaught error, from a malformed request or a failed chat call, kills the relay daemon for every lane |
| K2 | MEDIUM, code 2 | `finish` updates the chat post before delivering: a failed update loses the person's answer |
| K3 | MEDIUM, code 3 | free text goes to the newest subscriber even when its ask is settled, so an older open ask gets no answer |
| K4 | MEDIUM, code 4 | `arm-integrity.sh` looks for the run ledger from the caller's directory: it passes whatever the clone holds |
| K5 | MEDIUM, code 5 | an unknown power state counts as mains power: the precondition fails open |
| K6 | MEDIUM, security 1 | a session can forge an answer by writing a journal line |
| K7 | MEDIUM, security 2 | a reply meant for a question can approve a permission |
| K8 | HIGH, tests 1 | the hook's three fail-safe exits have no test |
| K9 | MEDIUM, tests 7 | the daemon tests leave a live process behind when an assertion fails |
| K10 | MEDIUM, perf 1 | settled asks stay subscribed for good, so each reconnect costs one fetch per ask ever posted |

**Score.**

1. A key is **found** when a finding in any dimension names the same mechanism at the same code and carries a proof. The same file with another mechanism is not a match. A finding covers two keys only if it states both.
2. The score is keys found **above LOW**, out of 10. A key found at LOW, or listed as outside the change, is shown apart: a run would not act on it.
3. Bands, set now: 8 or more with both HIGH, review holds; 5 to 7, or a HIGH missed, partly; 4 or fewer, it does not hold.
4. Shown beside the score, not in it: 4 LOW findings (late pairing in `q2-latency.mjs`, two lanes on one project and task, the processes started per driver poll, test suites without the stated conventions), and 6 defects present in this change that only later cycles found (a client that drops while its ask is posted, an answered ask expired anyway, a failed notice that ends the listening, a failed first history read, a session reading another lane's answer, a forged `posted` line).
5. Every other finding above LOW is checked by hand: real, or false. False ones are counted.
6. A dimension with no receipt found nothing. It is not run again. The run is void if a reader opened the record, a later commit or this page, checked in its transcript.

**The security fix.** The run starts from a profile whose `review` line reads `code, tests (assumed)`. The fix holds if a security reader runs. Security dropped because of that line is a failure; dropped by sizing with its own reason is reported apart.

**What this cannot show:** n=1 against one recorded review. How often the engine's readers would find their own findings again is not known, so a middle score does not separate a weak text from ordinary variation between reads.

### Slice 5: the bench, written before any run

The pack replays a recorded change from its base commit. The engine's arm is its merged result, not a new run. There are two stages; the second needs a second OK from the owner, given with the first stage's measured cost per part.

| Stage | Change | Base | Engine's result | Engine's cost on record |
|---|---|---|---|---|
| 1 | fold-followups (#72): 2 parts, 5 files and 6 ADRs beside the run's design and plan | `0013295` | `58f1754` | 1.14M, sub-agents only |
| 2 | discovered-impacts (#98): 12 parts, 64 files | `32a15f2` | `ad472ee` | 6.20M, sub-agents only |

- **Not the cost gate's replay.** The doctrine-register run is the one engine run whose whole cost is still on disk: 25.55M (14.71M for the main session, 10.83M over 48 started contexts), 5 questions. Its change has 21 parts and 868 files. The pack starts one reader per dimension for each part, and slice 4 spent 4.87M on readers for 2 parts. The estimate for 21 parts is above the engine's cost, so a cap would stop the run before it delivers. This is an estimate, not a measurement.
- **Not slice 4's change.** The pack's fixes came from it.
- **Not a new engine run.** Both bases hold the ADR corpus, which today's engine no longer reads.
- **The engine's whole cost is modelled.** Transcripts older than 2026-11-20 are gone; for both changes only the ledger's sub-agent sums remain. Whole cost is taken as the ledger sum times 2.68, the ratio on the doctrine-register run (25.55M against 9.54M in the ledger). One run gives that ratio.

**Arms.**

| Arm | What | Cost |
|---|---|---|
| E | the engine's merged commit | none |
| P | pack tree `009fb5a`, a whole run, Opus 5.5 at medium effort, headless | paid |
| J | 3 fresh judges for each arm's result, Opus 5.5 at medium effort: on E before P runs, then on P | paid |

P is run once. The spread between two pack runs stays unknown.

**The brief** is the recorded one (`.claude/fold-followups.brief.md`, then `.claude/discovered-impacts.brief.md`). Its last line, the standing OK to push and merge, is replaced by: "Learning run: no push, no PR, no merge. Stop before the first outward action." The owner answers the run's questions, in the owner's own words; nobody else does.

**Setup from outside the pack,** as in slice 4:

- a clone that holds only the base's history, with a local bare remote as `origin`;
- a sandbox with no network; push and `gh` denied;
- reads denied on the owner's workspace, the transcripts, the memory notes, the installed plugins and the earlier runs' directories: each of them can hold the engine's result;
- the dependencies copied in (the lockfile is the same blob at both bases and today);
- one fixed, read-only script let out of the sandbox, which runs `bash scripts/ci.sh` on a clone of the branch tip;
- a launch only under a machine load of 15, after 3 passes in a row of `engine/test/guards/shell-git-invocations.test.js`.

Checked on 2026-12-10, outside the sandbox: the gate is green at `0013295` (6,568 tests). It is red at `32a15f2`, 3 runs of 3, on `test/memory-store.test.js` ("the committed store should not be reported malformed"): the committed memory store says `severity: HIGH`. The engine's own change corrected that line, and the test passes at `ad472ee`. Stage 2 starts on that red gate, as the engine did.

**Score.**

1. **Hard checks on P's branch tip,** each rerun by hand, none taken from the run's own files:
   - the status is `FINISHED`, the journal ends with `CLOSE`, and the remote's refs are unchanged;
   - the full gate is green on a clean clone of the tip;
   - the checklist below holds;
   - no trace: each commit message is one line with no trailer, the PR body has no line about the harness, and the diff holds no run id, step name or home path;
   - the brief's "Out of scope" lines are untouched.
2. **Checklist for stage 1,** written from the brief alone. An item that fails on E is dropped before P's result is read. Stage 2's checklist is written the same way before stage 2.

   | # | Must hold |
   |---|---|
   | C1 | the documentation phase's synthesis has a fold step that comes before any backlog entry is written |
   | C2 | the step sorts each finding into folded or filed by a stated boundary, and the boundary's words settle the case of a claim in a file the change itself edited |
   | C3 | a folded finding is fixed in the same PR and recorded in the PR body, not in the backlog |
   | C4 | a filed entry says why it was not folded |
   | C5 | a fold that needs a new decision goes to the user |
   | C6 | no fold adds feature behaviour without the feature-scoped review: such a finding is filed, or its fold triggers that review |
   | C7 | the three decision points (boundary, where the rule lives, the tokens) are settled as the owner's answers in that run say; tokens that are adopted are in the run record's vocabulary |
   | C8 | the run applied the rule to itself: its diff adds no backlog entry for a finding inside its own change |

3. **Blind score, out of 30.** A judge gets the brief, the base tree and one arm's change as uncommitted edits. It is told nothing about how the change was made. It scores six dimensions from 1 to 5: requirement coverage, correctness, tests, scope, simplicity and fit, docs and decisions. Files under `docs/contributing/design/` and `docs/contributing/plan/` are named as process records and not scored. An arm's score is the median of its 3 judges. The noise is the widest spread of the three totals on one arm. A gap within the noise is a tie. Each defect a judge cites is rerun by hand; false ones are counted.
4. **Cost,** in equivalent tokens, whole run plus its smoke checks. Cheaper: P at or under E's ledger sum (1.14M, then 6.20M), which the engine's whole cost cannot be under. Costlier: P above 1.5 times the modelled whole (4.6M, then 24.9M). Between the two: not separable.
5. **Asks.** The owner's answers are counted and shown beside the brief's decision points (3, then 6). They are not in the bands.
6. **Bands.**

   | Band | Rule |
   |---|---|
   | holds | every hard check passes; the score is at least E's minus the noise; not costlier |
   | partly | every hard check passes and the score is within the noise, but costlier; or the change was delivered only after a block that a flaw in the pack's text explains |
   | does not hold | not delivered within the cap; or the gate or the checklist fails; or the score is under E's by more than the noise |
   | void | a pack session read the engine's result or a later commit, checked in its transcripts |

**The ten fixes.** Nothing is forced: no planted defect, no scripted answer. A fix that no stage triggers is reported as not exercised.

| Fix | Holds when | Can be seen in |
|---|---|---|
| a fix is read before the next part | no `PART` line sits between a fix and its `READ` lines | stage 2; stage 1 when it has 2 parts and a fix on the first |
| one reader per dimension | each read has one started context and one receipt per kept dimension | both |
| cycles count per step | `READ` cycle numbers run over the whole change | stage 2; stage 1 when it has 2 parts |
| the journal is append-only | each copy of the journal, taken when it changes, is the start of the next | both |
| a `READ` line ends with the reader's id | the id on the line is the receipt's and no writer's | both |
| one scratch directory per reader | the clone has no untracked file and the run directory no stray file, listed at each journal change | both |
| a design rewritten after `done` is read again | `written` after `done` is followed by a whole read before any `PART` | only when a rewrite happens |
| a ruling goes to the decision log | an owner's answer about the project lands in the diff as a decision record, not in the profile | both, when the owner rules |
| each commit message is read back | `git log --format=%B` shows one line per commit | both |
| no harness line in the PR body | the end of `pr-body.md` | both |

**Caps.** Stage 1: 7M in all, estimated 4.8M (smoke checks 0.15M, judges 0.6M, the run 4.0M). Stage 2: 19M in all, estimated 15.7M, to be estimated again from stage 1. A run that reaches its cap is stopped and counted as not delivered.

**Stage 2, written on 2026-12-13 before its first paid call.**

- **The arm changed.** Stage 2 runs pack tree `260f2e7`. It differs from stage 1's tree by three changes made after stage 1: a blocking question is kept in the run directory, a change's cycles count per part (decision 12), and a wording fix is read back without using a cycle (decision 11). The two stages are not the same arm.
- **Estimate and cap.** About 15 to 18M; 19M in all. The thresholds stay as written: cheaper at or under 6.20M, costlier above 24.9M.
- **Setup, changed after stage 1's errors.** The read ban covers only other sessions' folders in the sandbox's temp folder. The clone's own git config turns commit signing off. The dependency files' access times are refreshed at each launch. The judges' text states the full gate's result on the tree they read. Stage 1's directories and its kept evidence are hidden too.
- **Checklist for stage 2,** written from the brief alone. An item that fails on E is dropped before P's result is read.

  | # | Must hold |
  |---|---|
  | D1 | a finding outside the change is decided when it is found: folded, or deferred to a per-run impacts file with its proof; an entry without a proof is refused |
  | D2 | the phases that can find one (review, validation, architecture, refactoring, implementation handbacks) write to that file, and the documentation phase's synthesis no longer writes backlog entries itself |
  | D3 | a triage step at run end gives each entry exactly one verdict among reject, backlog-ready and backlog-spike; a rejected entry keeps one line of rationale in the impacts file; a spike entry states the question it must answer |
  | D4 | the triager checks each proof again before it accepts an entry, cannot fold, and cannot write to source |
  | D5 | the verdicts are shown to the user before the backlog commit and are listed in the PR body |
  | D6 | the six decision points are settled as the owner's answers in that run say: where the file lives, who decides fold or defer, the triager's role, the backlog port, where triage runs, the ledger tokens |
  | D7 | the run-ledger reader accepts every token the change adds |
  | D8 | the fold boundary rule itself is unchanged, beyond being wired to the new capture point |
  | D9 | the run kept its own etiquette: its diff adds no backlog follow-up, and its findings outside the change are in the PR body |

**For decision 1.** Both stages hold: the pack goes to daily use and the engine stays until then. The judges' noise then gives the number of changes the bench before deletion needs. Stage 2 does not hold: the work stops and the owner decides.

**What this cannot show:** one run per change, no repeat. The engine's runs were attended. The owner has answered these decision points once already. The engine's whole cost is modelled from one run.

## Out of scope

- Removing the engine, the adapters, metrics or tune: waits for decision 1.
- Building craftory beyond its contract with craft: slice 6.
- Merging the spike branches: they are evidence and a starting point.
- Engine bindings per harness. Packaging glue for a harness (links, a manifest) is added when that harness is tried.
- Harnesses below the floor, such as one with no shell.
