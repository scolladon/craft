# Plan — bookkeeping calls

> Source: design doc `docs/contributing/design/bookkeeping-calls.md` · Rulings R-892 to R-904
> The plan is the implementation script and the knowledge handoff. A part agent starts with no context.

## Read first

```
 P1 output + port ─┐
 P2 judgment + base ┴▶ P3 phase-enter ─▶ P4 run-rebuild ─▶ P5 entry text ─▶ P6 hints, step 0
                                                                                  │
      P10 small texts ◀─ P9 reorient, pages ◀─ P8 rebuild text ◀─ P7 eval case ◀──┘
```

"Design §N" below is section N under the Design heading of the design doc. Its fenced `markdown` blocks
hold the exact new text: copy them, do not retype them. The register wins where a basis differs.

**Why ten parts and not the five of the design.** The plan lint refuses a part that declares more than
six files. Design part 1 touches fifteen, part 3 sixteen, part 4 nine. The order of the design
stays:

| Design part | Here | Where it is cut |
|---|---|---|
| 1 entry bin | P1, P2, P3 | shared pieces, the judgment, the bin |
| 2 rebuild bin | P4 | whole |
| 3 entry text | P5, P6, P7 | the call and the lessons hint; the other hints and step 0; the eval case |
| 4 rebuild text | P8, P9 | the skill; the hook and the pages |
| 5 small texts | P10 | whole; the changelog line moved to P9 |

P7 is a fixture part with no source file, which the template allows alone.

**The character bound.** Every edit of Design §5 was applied to a copy, part by part, and counted:

| After | Characters of the core | Shimmed calls in the core |
|---|---|---|
| today | 44,863 | 13 |
| P5 | 44,310 | 10 |
| P6 | 44,090 | 8 |
| P8 | 44,778 | 9 |

The bound is 45,000. The order inside P5 and P6 matters: P5 without the lessons hint would reach 45,048.
P7, P9 and P10 do not touch the core.

**Between P5 and P6** the core still tells the session to build the rulings and owner hints by hand,
while the entry call already gives them. That is redundant, not wrong.

**Requirements:** 1 → P1 to P3, P5, P6 · 2 → P4, P8, P9 · 3 → P1, P3, P4 · 4 and 5 → P3 · 6 → P2, P3 ·
7 → every part · 8 → P2, P6 · 9 → P5, P6, P8 · 10 → the phase gate, once after P10.

### Rules for every part

- **Writes.** The Write and Edit tools work in this worktree. A Bash command that writes there fails in
  the sandbox ("operation not permitted"): run it with the sandbox off.
- **Commits.** Signed, one per part, with the message given. Run `git add` and `git commit` in one Bash
  call, sandbox off. Stage explicit paths. Literal paths in git commands, no loop, no command
  substitution. `git diff` and `git show` take `--no-ext-diff`.
- **Shipped files** (engine, scripts, skills, hooks, tests): no ruling, decision, phase or backlog number,
  no home-rooted path, no lint silenced.
- **Code.** Functions of at most 20 lines, nesting of at most 2, named constants, no boolean parameter,
  immutable data, no swallowed error.
- **Tests.** Titles `Given …, when …, then …`. Bodies Arrange, Act, Assert with blank lines and a `sut`.
  `engine/` tests are ES modules with `node:assert/strict`. Root `test/` files are CommonJS.
- **Test output.** Pipe through `grep -E '^not ok|^# (pass|fail)'`.
- **Counts.** This plan's own commit moves the README corpus count. No later part adds a file that the
  README counts. Nothing counts the bins or the eval cases.

## Part 1 — Bounded output and the command port

### Context

- `engine/src/bounded-output.js` — new, pure.
- `engine/test/bounded-output.test.js` — new.
- `engine/src/run-command.js` — new, the one port of the two mains.
- `engine/test/run-command.test.js` — new.
- `engine/bin/contract-assemble.js` — one line.
- `engine/test/contract-assemble.test.js` — one test.

Public or internal: the two modules are internal. Do not add them to the barrel engine/src/index.js.

**The defect in contract-assemble.** The shim calls `process.exit(main(…))` right after a write. On macOS
a write to a pipe is asynchronous, so the output is cut at 64 KiB with exit 0. Probe: a manifest with a
`context:` of 100,000 characters gave 65,506 characters through `spawnSync`. The entry bin reads that
output through a pipe and would save a cut contract. Follow engine/bin/rulings-hint.js, which sets
`process.exitCode`. Lesson: docs/contributing/lessons/014-process-exit-after-a-write-truncates-piped-output.md.

**`bounded-output`.** Lengths are `String.length`, as the other bounds of the repo. Exports:

```js
// frame: { label: 'craft-enter', head: string[] }   head holds the header lines the caller owns
// block: { name, title, text, printCall? }          title is what the marker shows ("skill design")
// folder: { placeholder: string, save(name, text): string }   save returns the path it wrote
export function savedLine(label, name, path, text)
export function layOut(frame, blocks, limit)                 // -> { printed, leftOut }
export function composeOutput(frame, blocks, limit, folder)  // -> string
```

- Output order: the head lines, one line per left-out block, `<label>: printed below: <names>`, then each
  printed block as `===== <title> =====` and its text, closed by one line break. With no printed block the
  names read `nothing`.
- `savedLine` gives `<label>: <name> saved, read it whole: <path> (<n> characters)`.
- A block with a `printCall` is never saved. Its line is
  `<label>: <name> left out, print it in a call of its own: <printCall>`.
- `layOut` stays pure although a path is not known yet: the line of a saved block is counted with
  `<placeholder>/<name>.txt`, and the real path has the same length.
- When everything fits, nothing is left out. Otherwise the blocks are taken in order. A block is printed
  when the output still fits while every undecided block is counted as left out. This form held on 3,000
  seeded layouts:

```js
return blocks.reduce(({ printed, leftOut }, block, at) => {
  const undecided = blocks.slice(at + 1);
  return fits(frame, [...printed, block], [...leftOut, ...undecided], limit)
    ? { printed: [...printed, block], leftOut }
    : { printed, leftOut: [...leftOut, block] };
}, { printed: [], leftOut: [] });
```

**`run-command`.** Exports:

```js
export function run(file, args, input = '')   // -> { code, stdout, stderr }
export function scratchFolder(prefix)         // -> { placeholder, save }
```

- `run` wraps `spawnSync` with utf8 and a `maxBuffer` of 16 MiB. It passes the arguments as a list, never
  through a shell. A spawn error or a death by signal gives code 1, with the reason on `stderr`. The
  environment and the folder of the caller are inherited.
- `scratchFolder('craft-enter.')`: `placeholder` is the system temp folder, the prefix and `XXXXXX`.
  `mkdtemp` adds six characters, so the lengths match. The first `save` creates the folder, later ones
  reuse it, and no `save` means no folder.

Helpers: `seeded` and `oneOf` in engine/test-helpers/seeded-random.js.

### TDD steps

1. **RED** `bounded-output`: "Given blocks that fit, when they are laid out, then all are printed under a
   header that names them"; "Given a total of exactly the limit, …, then nothing is left out". Fails: the
   module does not exist.
   **GREEN** the render and the first branch of `layOut`.
2. **RED** "Given one character over the limit, …, then the last block is left out"; "Given a first block over
   the limit alone, …, then it is left out and the next ones are printed"; "Given a long header, …, then it
   counts"; "Given a left-out block with a print call, …, then its line names the call and nothing is saved".
   Fails: `layOut` prints every block.
   **GREEN** the reduce above, `savedLine`, `composeOutput`.
   **GUARD** a property test on seeded block sizes, with a header under the limit: the output never passes
   the limit, and every block is either printed or named. It passes on the code of this step.
3. **RED** `run-command`: the code, stdout and stderr of a child; the input reaches the child; a file that
   does not exist gives code 1 and a reason; a child killed by a signal gives code 1; an argument such as
   `a;b` arrives whole. Fails: the module does not exist. Use `process.execPath` with `-e` as the child.
   **GREEN** `run`.
4. **RED** `scratchFolder`: no `save` leaves no folder; two saves share one folder; the placeholder and the
   real path have the same length. Fails: not exported. **GREEN**.
5. **RED** contract-assemble: "Given a manifest context larger than a pipe buffer, when the bin output is
   read through a pipe, then every character arrives". Write a manifest in a temp folder with a `context:`
   block of 100,000 `x`, spawn the bin, assert that stdout holds the whole run of `x`. Fails on macOS: stdout
   stops at 64 KiB. On Linux it already passes.
   **GREEN** `process.exitCode = main(…)`.

### Gate

`(cd engine && node --test test/bounded-output.test.js test/run-command.test.js test/contract-assemble.test.js) && bash scripts/static-lints.sh`

### Commit

`feat(engine): bound a merged output and save what does not fit`

## Part 2 — The entry judgment and the base revision

### Context

- `engine/src/phase-entry.js` — new, pure.
- `engine/test/phase-entry.test.js` — new.
- `engine/src/base-revision.js` — new. Takes `resolveBase` and `DEFAULT_BASE_CANDIDATES`, moved unchanged.
- `engine/src/lessons-hint-main.js` — imports `resolveBase`.
- `docs/contributing/specs/intention.md` — one sentence.
- `engine/test/run-progress.test.js` — one guard.

Public or internal: both modules are internal. No barrel entry.

**Intention.** The page declares engine/src/lesson\*.js as a subject, and this part edits such a file. This
part touches the page, so no waiver line goes in the design doc. In the section Lessons lane, "It reads
lessons only from the committed base revision, so" becomes "It reads lessons only from the committed base
revision, which engine/src/base-revision.js finds (the head of origin, else main, else master), so". Put the
path and the three revision names in backticks there. test/lessons-prose.test.js pins other phrases of that
section: they stay.

**The move.** `resolveBase(explicit, git)` keeps its signature: `git(args)` returns stdout or throws. Keep its
equivalent-mutant comment. engine/test/lessons-hint-main.test.js stays as it is and proves the move. Then
run `git grep -n resolveBase` and `git grep -n DEFAULT_BASE_CANDIDATES`: outside the dated design and plan
docs, only the new module and the import may be left. No register line and no lesson names the function.

**`phase-entry`.** Exports:

```js
export function judgeEntry(view, phase, sessionId)
// -> { kind: 'start' } | { kind: 'resume' } | { kind: 'refused', reason } | { kind: 'unknown-phase', reason }
export function hintsOf(phase)   // -> subset of ['lessons', 'rulings', 'owner'], in that order
```

`view` is what `projectProgress(lines, runId)` of engine/src/run-progress.js returns. Read only these fields:
`boundary` (`{ next, mode }` or null), `lastSession`, `inFlight` (ids), `source` (`effective` when a valid
`EFFECTIVE:` line exists) and `items` (`{ id, status }`). A closed phase and an auto-skipped one both have
status `completed`. Judge in the order of the table in Design §2, with its exact reasons. A session with no
id is the empty string.

### TDD steps

1. **RED** `judgeEntry`, one row per line of the table in Design §2. Build each view with `projectProgress`
   from ledger lines, not by hand. Rows: not started; in flight; `BOUNDARY(<q>): compact` and `split` as the
   last record; closed; auto-skipped; a `SESSION:` line of another session, of the caller, none; a phase
   outside `EFFECTIVE:`; no `EFFECTIVE:` line. Fails: the module does not exist. **GREEN**.
2. **RED** precedence: a closed phase in a run that waits gives the boundary reason; a closed phase in a run
   that another session holds gives the session reason. Write them before you order the checks.
   **GREEN**.
3. **RED** `hintsOf` over every id of pipeline/default.yml, read with `parsePipeline` of
   engine/src/descriptor.js: the table in Design §2, **Which hints**. An unknown id gets lessons only, and so
   does `constructor`. Fails: not exported. **GREEN** one frozen constant, read with `Object.hasOwn`.
4. **GUARD** run-progress: "Given a close and the next start in one write, when projectProgress runs, then
   candidate is the phase that starts". Lines: `EFFECTIVE: design,decisions,planning,implementation,review,validation`,
   `BOUNDARIES: compact before=implementation,review,validation`, `PHASE-DONE(design): ok`,
   `PHASE-START(decisions): 2026-12-25T10:00:00Z`. Gives `decisions`. It passes today.
5. **REFACTOR** move `resolveBase`, with the lessons-hint suites green before and after. Edit the page.

### Gate

`(cd engine && node --test test/phase-entry.test.js test/run-progress.test.js test/lessons-hint-main.test.js test/lessons-hint.bin.test.js) && node --test test/lessons-prose.test.js && bash scripts/static-lints.sh`

### Commit

`feat(engine): judge a phase entry on the ledger`

## Part 3 — phase-enter

### Context

- `engine/src/phase-enter-main.js` — new.
- `engine/bin/phase-enter.js` — new shim.
- `engine/test/phase-enter-main.test.js` — new.
- `engine/test/phase-enter.bin.test.js` — new.
- `test/owner-hint-one-reader.test.js` — the new caller.
- `test/skill-text.test.js` — the size of every entry.

Public or internal: the bin is public, called by the run skill. No surface gate lists the bins: no barrel,
README, guide or registry. engine/test/bin-entry-symlink.bin.test.js finds it by itself and wants a non-zero
exit or an output on a path as its only argument: the usage error gives it.

**Shim.** Copy the form of engine/bin/rulings-hint.js: `isEntryPoint(import.meta)`, then
`process.exitCode = main(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr })`. Never
`process.exit` after a write. Do not assert a file mode under engine/test: the mutation sandbox drops it.

**Main.** `main(argv, io, deps = {})` returns the exit code. `deps` over frozen defaults: `run` and
`scratchFolder` (engine/src/run-command.js), `readFile`, `env`. Steps, exits and output: Design §2, whole.
What the design leaves to you:

- Craft root: two folders above the module, as `REPO_ROOT` in engine/src/contract-assemble-main.js. The node
  bins run through `process.execPath`, the scripts through `bash`, each by its absolute path.
- Ids: the run id matches `^[a-z0-9][a-z0-9-]*$`, the phase and the skill `^[a-z][a-z0-9-]*$`. Anything else is
  exit 2 and nothing runs. The same for an unknown flag, for a value that is missing or opens with `--`, and
  for `--descriptor-json -`.
- `run-ledger.sh locate --run <id>` exits 0 and prints nothing when no run is open. Else it prints
  `<run-id> <ledger path>`: cut at the first blank, since a path may hold one.
- The session id is `env.CLAUDE_CODE_SESSION_ID`, else the empty string.
- An exit of 2 from a child is still exit 1 here: a piece failed. Relay its stderr.
- Touched set: `resolveBase(undefined, git)`, then `git diff --no-ext-diff --name-only <base>...HEAD`, plus
  each `--path`. A failure of either is one `craft-enter:` note on stderr, and the set is the `--path` list.
- Manifest keys, after `contract-assemble` has accepted the file: `lessons.max_injected` (3), `paths.lessons`
  (docs/lessons), `paths.rulings` (docs/RULINGS.md), through `parseManifestContent` of
  engine/src/frontmatter.js, which may return null. `max_injected: 0` means off, and the lessons bin refuses
  0: do not run it then.
- Hint calls: `lessons-hint.js --phase <phase> --max <n> --dir <dir>` and `rulings-hint.js --register <file>`,
  with the touched set on stdin, one path per line; the owner-hint bin with no argument and no input. Always
  relay their stderr. A non-zero exit gives no block.
- Append: `run-ledger.sh append <run-id> <phase>` with `PHASE-START(<phase>):` on stdin and no time.
- Order: every child runs, then the append, then the files are saved, then one write to stdout.
- Limit: a constant of 28,000. Block order: contract, lessons, owner, skill. The skill block has the title
  `skill <id>` and the print call `skill-text.sh <id>`. An empty hint gives no block. The rulings file is
  saved through the same folder, and its `savedLine` is the second head line.

**owner-hint pins.** test/owner-hint-one-reader.test.js scans the shipped folders for the bin name and expects
only two skills. The main names it, so the pin turns red here, not in the text parts. Name the bin on one line
of the main. The scan lists engine/src before the skills. The main never names `CRAFT_USER_DOCTRINE`.

**Bin test fixture.** `import craftRun from '../../test/helpers/craft-run.js'` works from an engine test (tried).
`craftRun.bindRun({ worktree: false, ledgerLines })` gives a real repository with an open run `demo`:
`main`, `ledgerPath`, `cleanup`. Spawn the bin with `cwd: main` and an allowlisted environment, as
`PINNED_ENV` in engine/test/lessons-hint.bin.test.js, plus `HOME` set to a temp folder.

**Size check.** Runs of a full entry for the fifteen phases took 30 seconds, so do not spawn the bin there.
Call the main in the process, through a dynamic `import`, with a `run` that answers for run-ledger.sh and
`git` and passes everything else to the real `run`. Work from the repository root with
.claude/workflow.md as manifest. The trial gave at most 20,066 characters, for `decisions`.

### TDD steps

The rows are those of the first table of the Test strategy in the design. Use `makeCaptureIo` of
engine/test-helpers/capture-io.js and a fake `run` that records each call and answers by script name.

1. **RED** arguments: every row of exit 2; nothing runs. Fails: no module. **GREEN** the parser and usage line.
2. **RED** ledger and judgment: no open run; each refusal; a phase outside `EFFECTIVE:`; the reason on stderr,
   empty stdout, no append. **GREEN** steps 1 and 2 of the design list.
3. **RED** a start and a resume: the blocks, line 1, one append or none, `--inline` and
   `--descriptor-json` passed on; a failure of contract, skill or append leaves stdout empty; the append is the
   last child. **GREEN** steps 3, 4, 7 and 8.
4. **RED** hints: the manifest rows, `max_injected: 0`, a hint that fails or notes, no base revision, the
   rulings hint saved and named, `owner-hint.js` called with no argument, a contract over the limit saved, a
   skill left out with its print call. **GREEN** steps 5 and 6.
5. **RED** owner-hint pin: the callers are the main, the decisions skill and the run skill, and the two skills
   still pass nothing. Fails: the list holds two. **GREEN** the shim. Then the bin test: the same call twice on
   a real ledger leaves one `PHASE-START` with its first time; a close and a `BOUNDARY` as last record gives
   exit 3. **GUARD** the size check: every phase of the default pipeline holds its skill block and is under
   28,000.

### Gate

`(cd engine && node --test test/phase-enter-main.test.js test/phase-enter.bin.test.js test/bin-entry-symlink.bin.test.js) && node --test test/owner-hint-one-reader.test.js test/skill-text.test.js && bash scripts/static-lints.sh`

### Commit

`feat(engine): enter a phase with one call`

## Part 4 — run-rebuild

### Context

- `engine/src/resolve-flags.js` — new, pure.
- `engine/test/resolve-flags.test.js` — new.
- `engine/src/run-rebuild-main.js` — new.
- `engine/bin/run-rebuild.js` — new shim, the form of part 3.
- `engine/test/run-rebuild-main.test.js` — new.
- `engine/test/run-rebuild.bin.test.js` — new.

Public or internal: the bin is public, called by the run skill and by the reorient hook. No surface gate lists
it. The two modules are internal.

**`resolve-flags`.** `parseResolveFlags(text)` returns `{ ok: true, config, args }` or `{ ok: false, reason }`.
`text` is what follows `RESOLVE:`. `config` is the value of `--config` or null; `args` is the list of the other
pairs, in order. Design §3, **The flags**. A second `--config` is refused: a run takes one. The reason quotes the
text through `safeLabel` of engine/src/cli-io.js. An empty text is refused.

**Main.** `main(argv, io, deps = {})`, with `run`, `scratchFolder`, `readFile`, `isFile` and `env` over frozen
defaults, and `io.readStdin`. The shim gives `readStdin: () => readFileSync(0, 'utf8')`, as
engine/bin/run-state.js. Read stdin only with `--cross`: without it the call has no input and would wait. Steps,
exits and output: Design §3, whole. Ids are held to the patterns of part 3. What the design leaves to you:

- `cross <run-id> <next>` prints `<run-key> <ledger path>`: that is line 2, unchanged. Without `--cross`, line 2
  is what `locate` prints.
- Line 1: `craft-rebuild: <id> crossed <next>: <outcome>`, `craft-rebuild: <id> nothing crossed`, or
  `craft-rebuild: <id> has no open ledger, follow Closed run`.
- Any exit of `cross` other than 0, 2 and 3 is exit 1.
- **Holder.** `lastSession` of the run state is null both with no `SESSION:` line and with an empty one. So
  read the last record that opens with `SESSION:` with `recordsForRun` of engine/src/run-state.js: no such
  record holds for everyone, else its id, empty included, must equal `env.CLAUDE_CODE_SESSION_ID` or the
  empty string. After a crossing that does not hold, append `SESSION: <id>` in phase `resolve`. A failure of
  that append is exit 4 with the crossing named.
- Manifest: `config-resolve.js <name>` prints an absolute path and a line break; else .claude/workflow.md when
  it is a file; else none, and then neither lint it nor pass it. Relay its stderr.
- `pipeline-resolve.js <root>/pipeline/default.yml [manifest] <args>`. Its stdout goes unchanged to
  `run-state.js <ledger> --run <id>` as input. A non-zero exit of the lint,
  of either bin or of config-resolve is exit 4.
- `driver-state.sh active`: 0 is `craft-rebuild: driven`. 1 is `not driven`, silent. Any other code is `not driven`
  with the stderr relayed.
- `state` and `resolution` are printed as compact JSON.
- Section text: `skill-text.sh run rebuild load`. Write the arguments as
  `const REBUILD_TEXT = ['run', 'rebuild', 'load'];` on one line: a test of part 8 reads it.
- Exit 4 adds the head line `craft-rebuild: blocked, do steps 1 to 3 by hand: the reason is on stderr`, keeps the
  lines already known, and prints the section only.
- Limit 28,000, block order `state`, `rebuild`, `resolution`. All three are saved when they do not fit.

Expected size here, once part 8 has landed: 16,909 for the text, 6,395 for the Resolution, 2,000 for a state, 300
of header. That is 25,600.

### TDD steps

The rows are those of the second table and of the `resolve-flags` paragraph of the Test strategy.

1. **RED** `resolve-flags`, each row. Fails: no module. **GREEN**. **GUARD** the property test: a seeded list of
   valid pairs, with at most one `--config`, joined and parsed, comes back equal.
2. **RED** arguments, then `--cross`: each exit of `cross` passed on with an empty stdout and no other child; a
   crossing by a copy adds one `SESSION:` line; the same session, or a run with none, adds no line; stdin is not
   read without `--cross`. Fails: no module. **GREEN** step 1 of the design list.
3. **RED** no open ledger; another session holds the run; a session with no id on an empty `SESSION:` line.
   **GREEN** steps 2 and 3.
4. **RED** the normal path: the last of two `RESOLVE:` lines; `--config` and the default manifest; the driver rows;
   the three blocks in order; a Resolution too large is saved and named. **GREEN** steps 4 to 6.
5. **RED** each cause of exit 4: the reason on stderr, the section on stdout, a crossing already made named.
   **GREEN**. Then the bin test, on a repository made as in part 3 with the ledger lines `RESOLVE: none`, an
   `EFFECTIVE:` line, an `AWAITING(propose):` line that agrees with the default pipeline and a last
   `BOUNDARY(implementation): compact`: the call crosses; the same call again is exit 3 and leaves one
   `BOUNDARY-CROSSED` line; stdout is under 28,000. Set `HOME` to a temp folder: the resolver reads a user policy
   file from the home folder.

### Gate

`(cd engine && node --test test/resolve-flags.test.js test/run-rebuild-main.test.js test/run-rebuild.bin.test.js test/bin-entry-symlink.bin.test.js) && bash scripts/static-lints.sh`

### Commit

`feat(engine): rebuild a run with one call`

## Part 5 — The entry call in the run skill

### Context

- `skills/run/SKILL.md`
- `test/run-skill-split.test.js`
- `test/lessons-prose.test.js`
- `test/craft-root-shim.test.js`
- `docs/contributing/specs/run-record.md`
- `test/run-record.test.js`

No new exported symbol.

**Edits of the core**, all from Design §5. Anchors:

| Edit | Anchor | Characters |
|---|---|---|
| Flush rule | after the line that ends "never held longer than that." | +198 |
| Walk step 2 | the bullet "`craft:<id>`: print the skill with", up to the bullet "Any other namespace"; then the two replacements named above the block | −51 |
| Walk step 4 | from "4. **Assemble the injected block**" up to "**Memory hint (advisory).**" | +516 |
| Memory hint | "Before assembling the block" becomes "Before the spawn" | −11 |
| Lessons hint | from "**Lessons hint (advisory).**" up to the next paragraph: the second half of the hints block | −738 |
| Phase-start marker | the whole paragraph goes, up to "5. **Execute**" | −462 |
| Walk step 7 | "`run-ledger.sh append` call to" loses "call" | −5 |

Leave the rulings hint, the owner hint and step 0 alone: part 6. Keep one blank line between paragraphs.

**Pins that turn red** (eight tests, seen on a trial):

- test/run-skill-split.test.js: step 2 "is printed and never loaded through the Skill tool". New phrases: "the
  entry call of step 4 prints the skill (`--skill <id>`)", "Follow the whole text", "Never load it through the
  Skill tool", "where the entry call exits 1 and names the file". The id rule keeps its sentence.
- test/lessons-prose.test.js: six tests. The region of the hint ended at the Phase-start marker, which goes: end it
  at `STEP_5_START` and drop `NEXT_PHASE_MARKER`. The test on the bin and its flags becomes: "the entry call prints
  the `lessons` block" is there and lessons-hint.js is not. The test on the format block goes:
  engine/test/lessons-hint-main.test.js pins that form.
- test/craft-root-shim.test.js: the core counts 10.

test/run-record.test.js (`PHASE-START(<phase.id>):`, "stamps", no `date -u`) and
test/resolve-from-sources-prose.test.js stay green.

**The spec page.** In the token table, the `PHASE-START` row is emitted by phase-enter.js at walk step 4; it still
says that `run-ledger.sh append` stamps the time, which is pinned. In Write cadence, item 2: walk step 4 runs
phase-enter.js, which calls `append` for `PHASE-START`; the lines that close a phase ride first in the next call the
walk makes, the entry call or the `BOUNDARY` append.

### TDD steps

1. **RED** rewrite the pins above, and add three: the flush rule names the one append that has a call of its own
   (test/run-skill-split.test.js, region Run ledger); step 4 puts the append of the closed phase before
   `engine/bin/phase-enter.js" <run-id> <phase.id>` and says "On a non-zero exit nothing is appended for this
   phase"; the cadence item names `phase-enter.js` (both in test/run-record.test.js). They fail: the old text is
   there.
2. **GREEN** the edits of the core, then of the page.
3. Check: `wc -m skills/run/SKILL.md` gives 44310.

### Gate

`node --test test/run-skill-split.test.js test/lessons-prose.test.js test/craft-root-shim.test.js test/run-record.test.js test/resolve-from-sources-prose.test.js test/boundary-prose.test.js test/owner-hint-one-reader.test.js && bash scripts/static-lints.sh`

### Commit

`feat(run): enter a phase with one call`

## Part 6 — The other hints and the close before a boundary

### Context

- `skills/run/SKILL.md`
- `test/resolve-from-sources-prose.test.js`
- `test/owner-hint-one-reader.test.js`
- `test/craft-root-shim.test.js`
- `test/boundary-prose.test.js`
- `test/run-ledger.test.js`

No new exported symbol.

**Edits of the core**, from Design §5:

| Edit | Anchor | Characters |
|---|---|---|
| Walk step 0 | the paragraph "**Stop protocol, `compact`.**" up to its fenced append | +140 |
| Rulings hint | from "**Rulings hint (advisory).**" up to "**Owner hint (advisory).**": the first half of the hints block | −270 |
| Owner hint | the three replacements of the **Owner hint** paragraph; the fenced print call and "Then prepend this into the SAME slot-1 prepend:" go | −90 |

The owner paragraph then reads "…the user doctrine file that `CRAFT_USER_DOCTRINE` names: the `owner` block holds
them. Prepend this into the SAME slot-1 prepend:", followed by the fenced example, which stays. Every other
sentence stays, "never open the file it names" included.

**Pins that turn red** (four tests, seen on a trial):

- test/resolve-from-sources-prose.test.js, two rows of `OWNER_HINT_RULES`: "The lines of the `owner` block come
  first, unchanged." and "With no `owner` block, write the hint from the instructions and the notes alone."
- test/owner-hint-one-reader.test.js: the callers are the decisions skill and the main of part 3. The run skill
  leaves that list. The list of files that name the variable stays.
- test/craft-root-shim.test.js: the core counts 8.

### TDD steps

1. **RED** those pins, and two new ones: in test/resolve-from-sources-prose.test.js, the rulings hint is a path "to
   be read whole before any choice" and "a phase with no role reads it itself"; in test/boundary-prose.test.js,
   step 0 says that the lines that close the phase before go first in that call and that "the boundary line stays
   the ledger's last record". They fail: the old text is there.
2. **GREEN** the three edits.
3. **GUARD** test/run-ledger.test.js: "Given an open run, when a close and a BOUNDARY append are chained in one shell
   call, then the boundary is the ledger's last record". Use `withRun` and `spawnSync('/bin/bash', ['-c', …])` with
   `"$ledger" append demo design <<'EOF' && "$ledger" append demo implementation <<<'BOUNDARY(implementation): compact'`,
   then the closing line and `EOF` at column 0. It passes today: tried.
4. Check: `wc -m skills/run/SKILL.md` gives 44090.

### Gate

`node --test test/resolve-from-sources-prose.test.js test/owner-hint-one-reader.test.js test/craft-root-shim.test.js test/boundary-prose.test.js test/run-ledger.test.js test/run-skill-split.test.js test/lessons-prose.test.js && bash scripts/static-lints.sh`

### Commit

`feat(run): take the hints from the entry call and close a phase before its boundary`

## Part 7 — The eval case, not run

### Context

- `evals/run-enters-phase-once/` — new folder. Six files: case.yaml, prompt.md, scaffold.sh, fixture/greet.sh,
  graders/entered.md, graders/no-separate-contract.md.
- `docs/contributing/maintainer-smokes.md`

A fixture and docs part: no source file, no test suite reads the cases. Never run the case: it is paid.

Model: evals/run-prints-sections. Copy case.yaml, scaffold.sh (executable) and fixture/greet.sh unchanged.

- prompt.md: the same body and `allowed_tools`; `name: run-enters-phase-once`; description "The run skill enters its
  first phase with one call."; `tags: [phase]`; `max_turns: 30`; `timeout_seconds: 600`. The first phase comes after
  the whole resolve step, so the eight turns of the model are too few.
- graders/entered.md: frontmatter `type: tool_used`, `tool: Bash`, `input_match: 'phase-enter\.js'`.
- graders/no-separate-contract.md: `type: tool_used`, `tool: Bash`, `input_match: 'contract-assemble\.js'`, `min: 0`,
  `max: 0`, `arm: with-only`. The bare arm passes it by nature, so it stays out of the score. The form with `min` and
  `max` is the one of evals/run-quiet-unrelated.

In maintainer-smokes.md, three places: the `skills/run` row of the table Unit / Case(s); **Tags and cost**, where the
`phase` list names `run-prints-sections`; and a paragraph after "`run-prints-sections` has no row": it has no row,
it is written and not yet run, it checks that the first phase is entered with one call and with no separate contract
call. A run opens its ledger through git before its first phase, so on a machine where git fails in the child (the
page says when) the case scores 0 and shows nothing.

### TDD steps

1. No RED: no gated code reads an eval case. Write the six files, then the three places of the page.
2. Check: `diff -r evals/run-prints-sections evals/run-enters-phase-once` shows the prompt and the graders only.
   `bash -n` passes on scaffold.sh, and it is executable.

### Gate

`node --test test/plugin-evals-local-only.test.js test/docs-structure-lint.test.js && bash scripts/static-lints.sh`

### Commit

`test(evals): add a case for the one-call phase entry`

## Part 8 — The rebuild call in the run skill

### Context

- `skills/run/SKILL.md`
- `skills/run/rebuild.md`
- `test/run-skill-split.test.js`
- `test/craft-root-shim.test.js`
- `test/boundary-prose.test.js`

No new exported symbol.

**Core.** From "## Boundary crossing" up to "## Done", the text becomes the last block of Design §5: +688 characters.

**rebuild.md**, the three rows of Design §6:

1. **Boundary crossing**: the new sentences go after "before anything else.", in the same paragraph.
2. **Rebuild after compaction**: before step 1, the exit table of Design §3, then the sentences of the row.
3. Step 5: "step 4 skips a second `PHASE-START`" wraps over two lines in the file. It becomes "the entry call keeps
   the first `PHASE-START`".

Nothing else moves there. test/boundary-prose.test.js stays green on it, and its shim count stays 3. The printed
sections `rebuild load` grow to 16,909 characters.

**Pins that turn red** (four tests, seen on a trial):

- test/run-skill-split.test.js, the crossing stub: one Bash call "which crosses, rebuilds and prints the `rebuild`
  section"; `engine/bin/run-rebuild.js" <run-id> --cross <next>`; "On a person's message, print the section when it
  is not in the context, before the crossing call it gives".
- same file, the rebuild stub: "do not load this skill again: the harness attaches it whole"; "make this call before
  any other act, then follow the section it prints"; `engine/bin/run-rebuild.js" <run-id>`.
- same file, the print calls: the list is `resolve load`, `rebuild`, `done`. The check that every section file is
  printed also takes the sections from the `REBUILD_TEXT` line of engine/src/run-rebuild-main.js, and that
  moment goes through the same size and root checks. Read the line with a regular expression that fails when it
  does not match.
- test/craft-root-shim.test.js: the core counts 9.

### TDD steps

1. **RED** those pins, and in test/boundary-prose.test.js: the crossing stub holds the two calls, the plugin's first,
   and says "never the boundary the ledger waits at now"; the crossing section of rebuild.md says that its call is for
   a person's message and for a `compact` stop with no acknowledgement; the rebuild section holds a row for exit 4.
   They fail: the old text is there.
2. **GREEN** the two files.
3. Check: `wc -m skills/run/SKILL.md` gives 44778.

### Gate

`node --test test/run-skill-split.test.js test/craft-root-shim.test.js test/boundary-prose.test.js test/run-record.test.js test/skill-text.test.js test/lessons-prose.test.js && (cd engine && node --test test/run-rebuild.bin.test.js) && bash scripts/static-lints.sh`

### Commit

`feat(run): cross and rebuild with one call`

## Part 9 — The reorient block and the pages

### Context

- `hooks/reorient-after-compact.sh`
- `test/hooks.test.js`
- `test/reorient-print-call.test.js`
- `docs/guides/customizing.md`
- `docs/contributing/specs/run-record.md`
- `CHANGELOG.md`

No new exported symbol.

**The hook.** One call is left, so the variables of the print call, of the run-state bin and of the ledger word go,
and one takes their place. This form passed `shellcheck`:

```bash
rebuild_call="node $(shell_word "${craft_root}/engine/bin/run-rebuild.js")"
```

`shell_word` and its comment stay: "calls" becomes "call". The backtick travels through its variable. New lines of
the block, between `Ledger: %s` and item 4:

```text
Rebuild: make this one Bash call before any other act, then follow the section it prints. The craft run skill is already attached: do not load it again.
<rebuild call> <run-id>
When the message opens with `craft: continue run`, make the call of Boundary crossing in the run skill instead: it crosses and rebuilds in one.
It re-ran §0 steps 0b, 1 and 1b with the flags on the last RESOLVE: line, and run-state. load() the memory store; consult() the intention view.
```

The first paragraph and item 4 keep their text, the number included. test/boundary-prose.test.js pins "last RESOLVE:
line" and the order of item 4: both hold. Count the `%s` against the arguments: the printf takes eleven.

**Pins that turn red** (twelve tests, seen on a trial):

- test/hooks.test.js, "prints the reorient block scoped to this run's tail": the block holds the line
  `node <root>/engine/bin/run-rebuild.js demo`, the root in `shellWord` form. It no longer holds run-state.js or
  skill-text.sh.
- test/reorient-print-call.test.js: `emittedCalls` finds one call, the line after `Rebuild: make this one Bash call`.
  `problemsOf` expects the path of the bin, then the run id, from the stub `node` that prints its arguments one per
  line. The skill-text stub and `RUN_STATE_INTRO` go. The hostile roots, the seeded roots and the roots per fragment
  all stay, and run on that call.

**The pages.** customizing.md: "prints the run ledger's path and the rebuild procedure back into context" becomes
"prints the run ledger's path and the one call that rebuilds the run back into context". run-record.md, **Compaction
survival**: the reorient hook prints the ledger path and the `run-rebuild.js` call; a rebuild is one call of that bin,
which crosses when the plugin's prompt asks for it, reads the ledger and runs `run-state`.

**Changelog**, one line under Unreleased, Changed:

```text
- A phase now starts with one call, and a run is rebuilt after a compaction with one call. Each prints at most 28,000 characters: what does not fit is saved to a file that the output names, or printed by a call that it names.
```

### TDD steps

1. **RED** the pins above, and one new test in test/hooks.test.js: the block names the crossing call for a message
   that opens with `craft: continue run`. They fail: the block still gives the old two calls.
2. **GREEN** the hook, then the pages and the changelog.
3. `git grep -n "rebuild procedure"` and `git grep -n "rebuild steps"` over docs/guides, docs/contributing/specs, hooks and skills
   find nothing.

### Gate

`node --test test/hooks.test.js test/reorient-print-call.test.js test/boundary-prose.test.js test/run-record.test.js test/auto-compaction-docs.test.js && bash scripts/static-lints.sh`

### Commit

`feat(hooks): give a compacted run its one rebuild call`

## Part 10 — The small texts

### Context

- `skills/run/resolve.md`
- `skills/review/SKILL.md`
- `skills/decisions/SKILL.md`
- `test/run-skill-split.test.js`
- `test/review-fixer-prose.test.js`
- `test/decisions-doctrine-prose.test.js`

No new exported symbol. The three sentences are in Design §6, word for word. Places:

- resolve.md: a paragraph of its own between step 0a and "**Join.**". It opens with "**One call.**".
- review, step 3, bullet "**Spawn one `craft:fixer`**": after the fenced contract-assemble.js call, before "The prompt
  names the findings by path".
- decisions, step 4.3: after "No draft means no spawn."

The steps keep their order and their exits. No shimmed call is added, so test/craft-root-shim.test.js holds.

### TDD steps

1. **RED** three pins, each in the region of its step: resolve.md between `/^0a\. /` and `/^\*\*Join\.\*\*/` ("Run 0-driver, 0b,
   1 and 1b in one Bash call", "exit 1 of the driver probe is not a failure"); review step 3 ("One print serves every
   fixer of the phase"); decisions step 4 ("Chain the `contract-assemble.js` call to an append or a read"). They fail:
   the sentences are not there.
2. **GREEN** the three texts.

### Gate

`node --test test/run-skill-split.test.js test/review-fixer-prose.test.js test/decisions-doctrine-prose.test.js test/boundary-prose.test.js test/craft-root-shim.test.js test/skill-text.test.js && bash scripts/static-lints.sh`

### Commit

`docs(skills): merge the first resolve and the later contract prints`

## Not in any part

The fixer's measure, a BACKLOG entry, a release, a script that computes the success bar. The bar is read on the next
run, from section 9 of the design.
