# Design — skill context split

> Brief: keep the run skill whole and small after a compaction. Move the text that one moment needs out of it, and stop finished phase skills from coming back.
> Status: draft → self-reviewed ×3

## Context

`skills/run/SKILL.md` is 73,350 characters. The harness attaches it again after each compaction and
cuts it at 60,000. The session then loads the whole skill a second time.

```
 after each compaction, today                 after this change (tokens at 2.45 chars per token)
 run skill, cut at 60,000 chars   ~24 k       core, whole (43,977 chars)          ~17.9 k
 run skill, loaded again          29.8 k      no reload                            0
 phase skills already finished    9 to 30 k   none                                 0
 section needed now               -           rebuild + load, printed once         ~6.4 k
```

Example: the first boundary of the reference run held 134 k tokens three calls later. Without the cut
copy, the reload and the four finished phase skills, and with the core and the printed sections, the
same arithmetic gives about 95 k. The four boundaries come out between 94 k and 97 k.

This is a move of text. No rule changes meaning. No phase changes behaviour.

### What was measured

Claude Code 2.1.358 unless the row says otherwise. The transcripts are those of this repository.

| Question | Result | Consequence |
|---|---|---|
| What does the Skill tool put in the context? | The body without frontmatter, a `Base directory` line, and `${CLAUDE_PLUGIN_ROOT}` replaced by the absolute root. `${CRAFT_ROOT:-` stays | A file opened another way must get the same replacement |
| Is `CLAUDE_PLUGIN_ROOT` set in a Bash call? | No. The literal shim expands to `/scripts/driver-state.sh`, exit 127 | A section read raw gives broken commands |
| What does the harness count at 60,000? | The text after replacement, marker included. The run's arguments count too (73,546 to 75,205 for the same skill) | The bound needs room for the root and the brief |
| Does text opened with Read leave at a compaction? | It depends on the version. On 2.1.329 and 2.1.337 up to five read files came back whole, a `SKILL.md` of 11,684 characters among them. From 2.1.347 on, only their paths did | Read does not give the guarantee the split needs |
| Does the output of a Bash call come back? | No attachment type carries it | Print the sections with Bash |
| How long may a Bash output be? | The longest inline output on record is 29,950 characters. One of 36.6 KB was replaced by a 2 KB preview | Each printed moment stays under 28,000 |
| Is a markdown file beside `SKILL.md` a skill? | No. `claude plugin validate` passes and `claude plugin details` lists `Skills (1) run` | Sections can live in `skills/run/` |

### What constrains the design

- R-025: a procedure is dispatched from the string `phase.procedure`, with no translation table.
- R-384: one ledger per run, in the git common dir. Its rules hold for the whole run.
- R-373 and R-376: the reorient hook is always on, and its first paragraph protects sub-agents.
- D-5 (a fixed bound), D-7 (a known failure gets its protection now), D-12 (no provenance ids and no
  home-rooted paths in shipped files).
- R-216: the other harnesses run the same single-sourced procedure.

Every adapter entry (`craft-run`) refers to `skills/run/SKILL.md` and copies nothing. Every one
already runs scripts of the plugin through `CRAFT_ROOT`, so a new script is reachable the same way.
Codex links the whole skill folder, so the sections travel with it. No adapter file changes.

`scripts/static-lints.sh`, `engine/bin/readme-drift.js` and `engine/bin/intention-lint.js` do not walk
`skills/**`. Three tests do: `owner-hint-one-reader`, `escalation-one-home` and `prune-lens`. They need
no edit.

### Why standing rules, not one missing fact

The fact considered: "the skill is attached whole after a compaction". Alone it does not help. The
session reloaded the skill after 24 of 26 compactions, when the section the reorient block names was
past the cut. With the split, a section is absent by design.

| Rule | Why a fact does not suffice |
|---|---|
| Print the named section at its moment | The text is not in the context. Knowing that it exists does not bring it there |
| Open a `craft:<id>` procedure with the printer, any other one with the Skill tool | The walk said to invoke every procedure, and the Skill tool is how a session does that. A fact beside that line leaves the habit |
| Do not load the run skill again after a compaction | The reorient block named the skill file. The session followed it by loading the skill |

## Requirements

1. `skills/run/SKILL.md` holds at most 45,000 characters, and a test fails past that.
2. The text of each moved section is unchanged, except for the edits listed in this document.
3. Each moment prints what it needs with one Bash call, under 28,000 characters.
4. No printed text holds `${CLAUDE_PLUGIN_ROOT}`. A printed skill body is byte-equal to what the Skill
   tool gives.
5. Every rule that holds for the whole run is still in the core.
6. The reorient block gives the call that prints the rebuild text. It names no skill to load.
7. A `craft:<id>` phase skill is printed. Any other procedure goes through the Skill tool.
8. Every prose pin still holds, on the file that now carries its sentence.
9. `bash scripts/ci.sh` is green.

Checked by the next real run after the merge, in a new process. This run cannot execute its own
change, because the live plugin root is the main checkout. That run's hand-off reports:

- `skills/run/SKILL.md` is under the pinned bound, and a test fails when it grows past it.
- After each compaction: no `Skill craft:run` reload, and no truncation marker on the run skill.
- Context three calls after each boundary: under 100 k (today 134 k to 154 k).
- `bash scripts/ci.sh` green. Every prose pin still holds.

## Design

### The files and their moments

```
 skills/run/SKILL.md    core: walk, invariants, ledger rules, tokens, four short stubs
 skills/run/resolve.md  start and join
 skills/run/load.md     start, join and after a compaction
 skills/run/rebuild.md  the message after a boundary stop, and after a compaction
 skills/run/done.md     after the last phase

 start or --join  ->  skill-text.sh run resolve load     13,962 chars
 Join step 5      ->  skill-text.sh run rebuild          11,027 chars
 stop, no compaction  ->  the same call as Join step 5
 compaction       ->  skill-text.sh run rebuild load     15,657 chars
 last phase done  ->  skill-text.sh run done              6,065 chars
```

The third line is the message a person sends after a `compact` stop, before any compaction: no
reorient block tells the session to print, so the **Boundary crossing** stub carries the call.

`load` is its own file because the rebuild re-runs steps 0b, 1, 1b, 1c-mem and 1c-int. Without it,
each compaction would print all of §0.

### `scripts/skill-text.sh`

`skill-text.sh <skill> [<section>...]` prints `skills/<skill>/<section>.md` for each section, in
order. With no section it prints `SKILL.md`.

- Root: found from the script's own place (`pwd -P`), as the reorient hook does. It reads no variable.
- It drops the frontmatter block, when line 1 is `---`.
- It replaces each literal `${CLAUDE_PLUGIN_ROOT}` with the root, and nothing else.
- Exit 2 with a usage line: no argument, or a name outside `^[a-z][a-z0-9-]*$`. That also refuses `..`.
- Exit 1 with `skill-text: no file skills/<skill>/<section>.md`: a missing file. All files are checked
  before anything is printed, so a failure prints nothing on stdout.

The replacement is a literal search (`index` and `substr`) in awk, with the root passed through the
environment. A trial with the bash form `${body//"$variable"/"$root"}` failed: bash 3.2 kept the quotes
around the root. An unquoted root is unsafe in newer versions, where `&` stands for the match. Build the
variable's name in awk as `"$" "{CLAUDE_PLUGIN_ROOT}"`: a single-quoted shell literal fails `shellcheck`
(SC2016), and no lint is silenced.

Trial result: for 13 phase skills loaded in two real runs, 11 outputs were equal, line by line, to the
text the Skill tool gave. The other two are `decisions` and `documentation`, which changed after that
run. A root that holds a space and `&` printed correctly. `shellcheck` passed.

The new file is executable, like its siblings.

### The move, by line of today's file

| Lines | What | Goes to |
|---|---|---|
| 1-16 | frontmatter, opening, input | core |
| 17-79 | §0 heading, 0-driver, 0a, Join | `resolve.md` |
| 81-119 | 0b, 1, 1b | `load.md` |
| 121-123 | 1c | `resolve.md` |
| 125-144 | 1c-mem, 1c-int | `load.md` |
| 146-173 | 1d, 1e, 2, 3 | `resolve.md` |
| 175-182 | step 4, what the ledger is and how its path is written | core, **Run ledger** |
| 184-228 | step 4, `open`, the seeded lines, the refused `open` | `resolve.md` |
| 230-234 | flush per line, one ledger | core, **Run ledger** |
| 236-238 | the §0 lines held before the run id exists | `resolve.md` |
| 240-245 | one record per line, only the orchestrator appends | core, **Run ledger** |
| 247-275 | run-record tokens | core |
| 277-823 | walk, error paths, invariants, smokes, cadence | core |
| 825-882 | Boundary crossing | `rebuild.md` |
| 884-964 | Rebuild after compaction, Closed run | `rebuild.md` |
| 966-1054 | Done, driver hand-off, election, final message | `done.md` |

Blank lines between blocks go with the block above. The three ledger blocks lose their three-space
indent, since they no longer sit in a list. Step 4 is split because its middle rules hold for the whole
run. Today they are still in the context after a compaction, so they must stay in the core.

### What the core keeps in place of each section

The headings stay, so "§0", "Boundary crossing", "Rebuild after compaction" and "Done" still resolve
from the walk, from the phase skills and from the prompt in `hooks/progress/boundary.ts`. That file does
not change.

In place of §0, before the tokens:

````markdown
## 0 — Resolve

The parts of this skill that only one moment needs live beside it, in `skills/run/<section>.md`.
Print them with the call given under each heading below, in a Bash call of its own, and follow
the whole output. A non-zero exit is a STOP: surface its stderr.

A run starts here, `--join` included, before anything else:

```
"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" run resolve load
```

`resolve` holds steps 0-driver, 0a, **Join**, 1c, 1d, 1e, 2, 3 and 4. `load` holds steps 0b, 1, 1b,
1c-mem and 1c-int. Take them in this order: 0-driver, 0a, 0b, 1, 1b, 1c, 1c-mem, 1c-int, 1d, 1e, 2,
3, 4.

## Run ledger

The **run record** is an append-only on-disk ledger at `<git-common-dir>/craft-runs/<run-id>.md`,
the directory `run-ledger.sh dir` prints: inside the git common dir, where no commit can write,
outside every working tree and never under `${CLAUDE_PLUGIN_ROOT}` — see
`docs/contributing/specs/run-record.md`. §0 step 4 opens it. In this skill `run-ledger.sh` means
the path below, and `$ledger` stands for it:

```
ledger="${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/run-ledger.sh"
```

Shell variables do not survive between Bash calls, so the orchestrator expands the shim itself in
every call — never a bare `${CLAUDE_PLUGIN_ROOT}` path.
````

Then the two blocks of lines 230-234 and 240-245, then `### Run-record tokens`.

At the end of the core, after "Review cadence", in this order:

````markdown
## Boundary crossing

This section applies after a `BOUNDARY(<next>):` stop of walk step 0. Its text is in the `rebuild`
section, whether or not the session was compacted. When that section is not in the context, print
it before the crossing call:

```
"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" run rebuild
```

## Rebuild after compaction

After a compaction, do not load this skill again: the harness attaches it whole. When this
session drives a run, print the section before any other act, then follow it:

```
"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" run rebuild load
```

## Done

When the last phase has closed, print the section, then follow it:

```
"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" run done
```
````

### Edits inside the moved or kept text

These are the only edits. Each one repairs a reference that the move breaks, except the last, which is
the phase-skill change.

| Place | Edit |
|---|---|
| `resolve.md` step 4, first lines | `4. Open the **run record**, the ledger that **Run ledger** describes.` Then the existing "Open the ledger by running…" paragraph |
| `resolve.md` Join step 3 | "`$ledger` is expanded as in step 4 of §0" becomes "as in **Run ledger**" |
| `resolve.md` Join step 5 | "Print the `rebuild` section, then rebuild with steps 3 to 6 of **Rebuild after compaction**…" |
| `rebuild.md` Closed run, first bullet | after "§Done's **Driver hand-off**", add "(print the `done` section)" |
| core, walk step 0, `compact` protocol | "expanded as in §0 step 4" becomes "expanded as in **Run ledger**" |
| core, walk step 2 | the new opening below |

### Phase skills

Walk step 2 opens like this. The rest of the step stays as it is.

````markdown
2. **Resolve the skill** — take `phase.procedure` **verbatim** (the descriptor's
   `procedure:` field — e.g. `craft:design`, or an inserted phase's `craft:bench` /
   `acme:bench`). The string says how to open it:
   - `craft:<id>`: print the skill with `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" <id>`,
     in a Bash call of its own, and follow the whole output. Never load it through the Skill
     tool: the harness attaches a skill loaded that way again after every compaction.
     An id that does not match `^[a-z][a-z0-9-]*$` never reaches a Bash call: it is the STOP below.
   - Any other namespace: invoke it with the Skill tool.
````

The id sentence keeps a `procedure:` string out of a shell: the id is written bare into the Bash
call, and the name check of the script runs only after the shell has read the line. The Skill tool
took the same string with no shell. A test holds the sentence to the pattern of the script.

The guard sentence gains one clause: "no `skills/<id>/` dir for a craft-native procedure, where
`skill-text.sh` exits 1".

| Case | How it is opened | When the skill is missing |
|---|---|---|
| default phase, `craft:design` | printed | exit 1, the loud STOP |
| swapped or inserted, `craft:bench` | printed | exit 1, the loud STOP |
| namespaced, `acme:bench` | Skill tool | the loud STOP, as today |

The phase skills lose nothing: none has an `$ARGUMENTS`, an `allowed-tools` key or an inline command.
The longest one, `decisions`, prints 17,077 characters. After a compaction the text of a phase in flight
is gone. Rebuild step 5 already re-enters it at walk step 2, which prints it again.

The evals `run-fires-craft-this` and `run-fires-default-workflow` check that the session calls the Skill
tool with `craft:run`. `run-quiet-unrelated` checks that it calls no `craft:` skill. The person's phrase
still triggers the run skill, so all three keep their meaning. The two firing cases grant no Bash. They
stop at the printer, as they stop today at the driver probe, and `workflow-engaged` accepts that stop.

### The reorient block

`hooks/reorient-after-compact.sh` replaces its line `Rebuild (skills/run/SKILL.md, …):` with these two:

```
Rebuild: print the rebuild text with this one Bash call and follow it. The craft run skill is already attached: do not load it again.
<craft_root>/scripts/skill-text.sh run rebuild load
```

The hook prints each path of a call in the form a shell reads back as one word (`printf %q`): the
path of the script here, and the paths of `run-state.js` and of the ledger in step 3 of the block. A
root that holds a space, a quote or a dollar sign then still pastes as one word. The hook writes the
word in the C locale, so it is plain ASCII: in a UTF-8 locale bash 3.2 escapes one byte of a letter
such as `É` and leaves the next one raw, and the session then reads a path that does not exist.

`<craft_root>` is the absolute root the hook already computes. It becomes one more `printf` argument,
before the root of the `run-state.js` line. In item 4, "that section" becomes "the rebuild section". The
first paragraph, the four items and the ledger tail stay.

### The size

```
 today                                                   73,350
 moved: resolve 9,332 + load 4,630 + rebuild 11,027
        + done 6,065                                    -31,054
 stubs: §0 644, crossing 173, rebuild 286, done 155      +1,258
 other edits: Run ledger, walk steps 0 and 2               +423
 core, trial split                                       43,977
 print call in the crossing stub, about                    +160
 core, about                                             44,140   (bound 45,000)
```

These figures come from a trial split on the line ranges above. The print call of the crossing stub was
added after the trial, so its line is arithmetic. The small edits inside the sections move the figures
by a few characters.

The count is the characters of the file on disk, frontmatter included. The harness counts the text after
replacement, which adds about 22 characters per use of the root on this machine, and the run's arguments.
The bound leaves 15,000 characters under the cut for both.

The brief's sketch hoped for 17 k tokens. The estimate is 17.9 k. The success criteria do not depend
on that figure, and the arithmetic above stays under 100 k.

### The living page

`docs/contributing/specs/run-record.md` is in this change, so it needs no waiver.

- `subjects` becomes `skills/run/*.md`, since the rules it describes now sit in several of these files.
- "§0 step 4 is the binding statement" becomes `skills/run/SKILL.md` **Run ledger**.
- The run-id derivation cites `skills/run/resolve.md` §0 step 3.
- The `MEMORY-RETRACT` derivation cites `skills/run/done.md`.
- The rebuild citation names `skills/run/rebuild.md`.

`model.md`, `execution.md` and `memory.md` cite invariants that stay in the core. They do not change.
Older design docs keep their paths. The 52 register lines that named `skills/run/SKILL.md` in their
path list name `skills/run/**` instead (R-873): the rulings hint matches on paths, and it returned 3
rulings for a section file against 55 for the core.

### Parts

1. `scripts/skill-text.sh` and its test.
2. The move, the stubs, the reorient block, the pins, the size test and the run-record page, in one
   commit: the pins are red with only half of it.
3. Walk step 2 prints the phase skills.
4. The eval case and its lines in `docs/contributing/maintainer-smokes.md`.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | How a section reaches the context | A script prints it with the root filled in · Read tool plus a rule on how to expand the root · Placeholder `<craft-root>` in the sections | The script | Read files came back whole on two harness versions, and the raw text gives commands that exit 127. The script is testable and serves the phase skills too. It costs one small file. Trade-off: on-demand-text -> printed-by-script. Basis: DOCTRINE(D-7), PRINCIPLE(prompt behaviour is proven by a mechanical test where one exists), PATTERN(hooks/reorient-after-compact.sh finds its own root). |
| 2 | Where steps 0b, 1, 1b, 1c-mem and 1c-int live | Own section `load` · In `resolve`, printed whole after each compaction · In the core | Own section | The rebuild needs them each time. In `resolve` they would bring 9,332 more characters per compaction. In the core they make about 48,600 characters, over the suggested bound. Trade-off: shared-steps -> own-section. Basis: BRIEF(suggested bound 45,000), PRINCIPLE(small units). |
| 3 | Boundary crossing | In `rebuild` · In the core | In `rebuild` | Both are read at the message after a stop. In the core it makes 46,963 characters, over the bound. When a person speaks first, the cost is one print. Trade-off: section-home -> moment-of-use. Basis: BRIEF(each section is read at one named moment; suggested bound 45,000). |
| 4 | The whole-run ledger rules inside §0 step 4 | Stay in the core under **Run ledger** · Move with step 4 | Stay | They are in the context after a compaction today. Moving them would drop "only the orchestrator appends" for most of the run. Trade-off: whole-run-rule -> stays-in-core. Basis: BRIEF(no rule changes meaning), R-384. |
| 5 | The size pin | 45,000 characters of the file on disk · 55,000 · The text after replacement | 45,000 on disk | A fixed count needs no harness and no root. It leaves a quarter of the cut for the root and the arguments. Trade-off: attached-text-size -> fixed-bound. Basis: DOCTRINE(D-5), BRIEF(suggested bound 45,000). |
| 6 | Finished phase skills | Print `craft:<id>`, Skill tool for the others · Skill tool for all | Print | They add up to about 72,000 characters at the last boundary. The string still decides, with no table, so the verbatim dispatch holds. Trade-off: finished-phase-text -> printed-not-attached. Basis: BRIEF(reading a craft-native skill by path avoids the re-attachment), R-025. |
| 7 | The prose pins | Follow each sentence to its file · Read the union of the files | Follow. The union serves only the checks on absent text and on the whole vocabulary | A region pin on a union can match the wrong file and hides a rule that left the core. Trade-off: moved-prose-pin -> follow-the-sentence. Basis: PATTERN(test/helpers/region-slice.js: a pin must not pass as a whole-file grep). |
| 8 | Rewording the release of `awaitingHarnesses` | Leave it out · Shorten it after a new pin | Leave it out | No test pins that prose; `run-state.test.js` pins the code. It would save about 1,000 characters, 400 tokens per call. The bound holds without it. Trade-off: cut-without-payback -> leave-out. Basis: PRECEDENT(R-816), BRIEF(only where a test pins the meaning). |
| 9 | Proof that a session prints the sections | One eval case, written and not run · Wait for the next real run alone | The eval case | No free test sees what a session does with the stub. Trade-off: prompt-behaviour-proof -> unrun-eval-case. Basis: PRECEDENT(R-832), PRECEDENT(R-862). |

No row fires the escalation test: none conflicts with a source, each one can be undone by a commit, and
the sources rank the values.

## Test strategy

### New tests

`test/skill-text.test.js`, on a temporary copy that holds the script and small skill files:

| Given | Then |
|---|---|
| a skill with frontmatter and no section | the body, without the frontmatter |
| two sections | both, in the order asked |
| a text with `${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/x` twice on a line | both replaced, `${CRAFT_ROOT:-` kept |
| a root with a space, `&` and `\` | the root unchanged in the output |
| neither variable set | same output |
| a missing section after a valid one | exit 1, the named file on stderr, empty stdout |
| no argument, `../x`, `SKILL` | exit 2, usage on stderr, empty stdout |

In the same file, over the real tree:

- The output of each default phase skill of `pipeline/default.yml` is under 28,000 characters and holds
  no `${CLAUDE_PLUGIN_ROOT}`.

`test/run-skill-split.test.js`:

- `skills/run/SKILL.md` holds at most 45,000 characters. RED today with 73,350.
- Each run moment (`resolve load`, `rebuild load`, `rebuild`, `done`) is under 28,000 characters and holds
  no `${CLAUDE_PLUGIN_ROOT}`.
- Each `skill-text.sh" run …` call in the core names sections that exist, and every section file is named
  by at least one call.
- The start stub orders the steps, and each step it names opens a line in the file it gives for it.
- **Run ledger** in the core holds the flush rule, the one-ledger rule and the only-writer rule.
- Walk step 2 prints `craft:<id>`, and sends any other namespace to the Skill tool (part 3).

`test/hooks.test.js`, the test "…prints the reorient block scoped to this run's tail": add that the output
holds `<root>/scripts/skill-text.sh run rebuild load`, the root in the form a shell reads back as one
word, and the sentence that forbids a reload, and does not hold `skills/run/SKILL.md`. The existing
assertions stay. `test/reorient-print-call.test.js` pastes both calls of the block into a shell, for
roots that hold a quote, a dollar sign, a backtick, a substitution, a space or a letter outside ASCII,
for 16 seeded roots and for one root per fragment of the generator. The hook runs in a UTF-8 locale
there. Each call must run the file of its root with its arguments whole.

### Existing tests

A small helper, `test/helpers/run-skill.js`, gives `readRunSkill('core' | 'resolve' | 'load' | 'rebuild' |
'done')` and `readWholeRunSkill()`. The whole is every `.md` of `skills/run/`, core first. "Same" means
that the asserted phrases do not change, only the file and the region's end. The last region of a section
file ends with `TO_END`.

| Test file | Reads after the move | Assertions |
|---|---|---|
| `test/run-record.test.js`, ledger path before the walk, walk steps 4 and 7, section order, token sentence | core | same; the four headings keep their order |
| same file, step 4 (`open`, refused `open`, `EFFECTIVE`) | `resolve` | same, but `FLUSH_PER_LINE` is read in the core's **Run ledger**. The "buffer" absence is checked on the whole |
| same file, Rebuild section | `rebuild` | same |
| same file, all `§Done` tests and the final message | `done` | same |
| same file, tokens of the whole skill, ledger and store literals | whole | same |
| same file, unknown `run-ledger.sh` verbs | every `skills/*/*.md` | same; without this the moved verbs lose their check |
| `test/boundary-prose.test.js`, walk step 0, tokens, order of the walk, order of the headings | core | same |
| same file, step 0a and Join | `resolve` | same; both regions end at step 1c instead of 0b |
| same file, step 1b | `load` | same; the region ends at 1c-mem |
| same file, step 4 | `resolve` | same |
| same file, Boundary crossing, Rebuild, resume rows | `rebuild` | same |
| same file, Done | `done` | same |
| `test/driver-contract.test.js`, driver probe | `resolve` | same |
| same file, Rebuild and Closed run | `rebuild` | same |
| same file, Driven stop | core | same |
| same file, Done, close, hand-off, election | `done` | same |
| `test/no-op-token.test.js`, walk steps 1 and 7 | core | same |
| same file, two `implementation` resume rows | `rebuild` | same |
| `test/decision-tokens.test.js`, tokens and walk | core | same |
| same file, resume row; Done rule | `rebuild`; `done` | same |
| `test/discovered-impacts.test.js`, invariant, tokens, walk | core | same |
| same file, resume row; impacts store; close | `rebuild`; `resolve`; `done` | same |
| `test/lessons-prose.test.js`, step 1c-int | `load` | same; the region ends with the file |
| same file, resume row | `rebuild` | same |
| same file, the rest | core | same |
| `test/model-retry-token.test.js` | core; whole for the retired phrase | same |
| `test/craft-root-shim.test.js` | core and four sections | counts: core 13 (12 before the phase-skill change), `resolve` 3, `load` 4, `rebuild` 3, `done` 2. The preserved prose line is in `load`. Add the missing row `skills/lessons/SKILL.md`, 1 |
| `test/plugin-evals-local-only.test.js` | every `.md` under `skills/` | the pattern becomes `\.md$`, so the sections stay scanned |
| `test/gate-token.test.js`, `test/intention-token.test.js`, `test/hygiene-gates-ci.test.js`, `test/fold-followups.test.js`, `test/resolve-from-sources-prose.test.js`, `test/owner-hint-one-reader.test.js` | core | no edit |
| `test/prune-lens.test.js` | does not read the run skill's text | no edit |
| `engine/test/run-progress.test.js`, `run-state.test.js`, `skip-signals.test.js` | the path is only sample data | no edit |
| the four `adapters/*/test/native-surface.test.js` | check that `skills/run/SKILL.md` exists and is cited | no edit |

Proof of a pure move, for the reviewer: remove the stubs and the listed edits, join the blocks back in the
order of the table, and compare with the base file. The blocks of the trial split added up to 73,350
characters, the size of the source.

### The eval case

`evals/run-prints-sections`, built like `run-fires-craft-this`: the same fixture, `craft this:` prompt,
`Bash` added to the allowed tools, and a low turn limit. One grader: `tool_used`, tool `Bash`, whose input
matches `skill-text\.sh.*run resolve load`. It joins the `skills/run` row and the tag paragraph of
`docs/contributing/maintainer-smokes.md`. It is written, never run, and stated there as not yet run.

## Out of scope

- The designer and planner cost: a separate experiment.
- The owner's global setup: skill listing, agents, MCP instructions.
- Any change to what a phase does, to the review cycles or to the models.
- Rewording the walk or the invariants: row 8.
- Splitting `decisions` or `validation`: once printed, they leave at the next compaction.
- The skills a person calls by name (`init`, `metrics`, `tune`, `promote-config`, `prune`): the walk never
  opens them, and they take `$ARGUMENTS`.
