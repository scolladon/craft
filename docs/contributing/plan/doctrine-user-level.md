# Plan — doctrine-user-level

> Source: design doc `docs/contributing/design/doctrine-user-level.md` · Rulings `R-802 to R-813`
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.
> `plan-lint.sh` enforces the schema below — the plan phase cannot close without it.

## Sizing rules

- Every part costs a full agent lifecycle, so it must earn it. No standalone test-only part for
  feature code. Test-infra-only and docs-only parts are standalone.
- A part lands in ~100 tool calls: at most ~5 RED→GREEN cycles and 6 files in `### Context`. A
  backticked path there is a file the part creates or edits. Read-only paths are in plain text.

## Shape

```
 1 fence scanner ──▶ 2 public phrase + parser ──▶ 3 OWNER token ──▶ 4 owner-hint bin ──▶ 5 skills ──▶ 6 doctrine file
```

| # | Part | Properties | Needs |
|---|---|---|---|
| 1 | The fence scanner moves to its own module | — | — |
| 2 | The publishable form and the parser of the user file | P1 | 1 |
| 3 | The `OWNER` basis token | P2, P5 | 2 |
| 4 | The `owner-hint` bin | P3, P4 | 2, 3 |
| 5 | The run and decisions skills | — | 4 |
| 6 | Four entries withdrawn | P6 | 3, 5 |

The precedents test file is in parts 2, 3 and 6. Part 2 only moves two helpers out of it, part 3 tests
the token, part 6 tests a withdrawal. Merging them would break the order and the size limit.

Not in any part: the guides and the changelog. The documentation phase writes them from the design doc,
and lists in the PR body the four public lines the design proposes to the owner.

## Rules for every part

- Run commands as `cd <worktree> && …`; each line of a gate starts from the worktree root. Write files with the file tools. The sandbox blocks the git
  index, so `git add` and `git commit` need the sandbox bypass. Stage explicit paths only.
- `git diff` and `git show` always take `--no-ext-diff`, with paths written literally.
- Skills, source and tests never cite a ruling id, a doctrine id, a phase number, a property number
  (P1 to P6) or a backlog id of this repository. Placeholders such as `R-NNN` and `D-<n>`, and test
  fixture ids from R-901 up, are fine. Before the commit, run `git diff --no-ext-diff` and read it for ids.
- **Privacy.** No test reads a real user-level file or the ambient `CRAFT_USER_DOCTRINE`. A file is created
  under `mkdtempSync` and removed. A child process gets an explicit `env`. Every rule text in a test is an
  invented, generic sentence, such as `types over runtime checks`.
- **Public or internal.** Every new export is **internal**: a module boundary inside the engine. None joins
  the barrel engine/src/index.js, which exports no ruling or doctrine symbol. The bin is the only new
  public surface; its documentation is the guides, written by the documentation phase.
- Mutation testing runs later over the engine sources. Test both sides of every condition and every
  boundary. Keep functions pure and under 20 lines. Put no logic in a multi-line string literal. Test
  titles hold no raw control or invisible character: escape them.
- A `GUARD` test passes when it is written. Never break code to see it fail.
- engine/test/relay/relay-daemon.bin.test.js fails now and then under load. Run that file alone before
  believing it, then run the gate again.

## Readings of the design

The design leaves these open. Each was run in a throwaway copy of the tree.

1. **Hidden letters.** Four letters of Unicode render as nothing: U+115F, U+1160, U+3164, U+FFA0. A pattern
   of letters accepts them. The design refuses hidden text, so the form also refuses every
   `\p{Default_Ignorable_Code_Point}`.
2. **"Digits" is `\p{Nd}`.** `½` and `①` are refused. An apostrophe is the ASCII one. A letter written with a
   separate combining accent is refused; the one-character form of the same letter passes.
3. **80 characters is `text.length`.**
4. **The read error** is `CRAFT_USER_DOCTRINE names no readable file (EACCES); ignored`.
5. **Only refused lines** gives one note per line, no header, and not the "holds no PUBLIC line" note.
6. **"The lint prints no note" is a command of part 6, not a test.** A later veto can leave a note pending
   on purpose, and the existing test of the committed files accepts that. A note must not turn the gate red.

## Part 1 — The fence scanner moves to its own module

### Context

Files:

- `engine/src/unfenced-lines.js` (new): the scanner.
- `engine/src/hygiene-lint-core.js`: loses it, imports it.
- `engine/test/unfenced-lines.test.js` (new).

engine/test/hygiene-lint-core.test.js stays **unedited** and green: that is the proof that nothing changed.

To move, all module-private today, at lines 63 to 130 of the core module, with their doc comments:
`FENCE_OPENER`, `FENCE_CLOSER`, `MAX_CLOSER_MARGIN_INDENT = 3`, `TAB_WIDTH = 4`, `LINE_BREAK = /\r?\n/`,
`indentWidth(indent)`, `openedFence(line)`, `closesFence(line, fence)`, `unfencedLines(content) → string[]`.
None of them has another user in that module. `WAIVER_REASON`, `anchorWaiver` and everything below stay.

New signature: `export function unfencedLines(content) → { text: string, line: number }[]`, `line` 1-based in
the whole content. Only the scanner is exported.

One caller, `waivedPaths(content, anchored)`: it runs `anchored.exec` on each line and now reads `.text`.

Two `// equivalent mutant` comments sit inside `unfencedLines`: on the seeded array and on the
`fence === undefined` push. Both argue from the waiver pattern. The new tests see both cases, so the
comments become false: delete them.

The simpler fence toggle of engine/src/doctrine.js is not touched.

### TDD steps

1. **RED** `unfenced-lines.test.js`. All fail: the module does not exist.
   - empty content gives `[{ text: '', line: 1 }]`; two plain lines give lines 1 and 2.
   - a backtick fence and a tilde fence: opener, body and closer are absent, and the line after the closer
     keeps its number in the whole content.
   - an unclosed fence hides everything to the end.
   - CRLF content gives texts with no `\r` and the same numbers as LF.
   - a closer needs the same character, at least the same length, and no text after it: one case each.
   - a closer indented 3 columns closes a column-0 fence, 4 columns does not; a tab counts as 4 columns; a
     closer as deep as an opener indented 6 closes it.
   - a backtick opener whose info string holds a backtick opens nothing; the tilde form with a backtick opens.
   **GREEN** Move the symbols. Iterate over `content.split(LINE_BREAK).entries()` and push
   `{ text, line: index + 1 }`.
2. **GUARD** `hygiene-lint-core.test.js` passes before and after: the waiver verdicts depend on the text of
   the same lines.
   **REFACTOR** In the core module import the scanner, read `.text` in `waivedPaths`, delete the old copy.
   Check with `grep -n "FENCE\|TAB_WIDTH\|LINE_BREAK" engine/src/hygiene-lint-core.js`: no output.

### Gate

```bash
cd engine && node --test test/unfenced-lines.test.js test/hygiene-lint-core.test.js
nice -n 19 bash scripts/ci.sh
```

### Commit

`refactor(engine): move the fence scanner to its own module`

## Part 2 — The publishable form and the parser of the user file

### Context

Files:

- `engine/src/public-phrase.js` (new, pure): `isPublicPhrase(text) → boolean`, `MAX_PUBLIC_PHRASE_LENGTH = 80`.
- `engine/src/user-doctrine.js` (new, pure): `parsePublicRules(content) → { rules: string[], refused: number[] }`.
- `engine/test/public-phrase.test.js` (new).
- `engine/test/user-doctrine.test.js` (new).
- `engine/test-helpers/seeded-random.js` (new): `seeded(seed) → () => number` and `oneOf(items, random)`.
- `engine/test/precedents.test.js`: imports the two helpers instead of declaring them.

The helpers exist in the precedents test, just after the `RANDOM_TRADE_OFFS` constant. Move them as they are:
the seeds of the existing random tests must give the same registers. Other test files hold their own
generators; leave them.

The form: words of letters and digits, one blank between two words. Inside a word, an apostrophe or a hyphen
only before a letter. At most 80 characters. No hidden character. Nothing else.

The mark: a line starting at column 0 with `PUBLIC: ` (one blank), outside a fence. `refused` holds the
1-based line numbers of marked lines outside the form, never their text. Lines come from
`unfencedLines(content) → { text, line }[]` of engine/src/unfenced-lines.js.

Doc comment of the parser module: say why a refused line is reported by number only (the text is private).

### TDD steps

1. **GUARD** Move `seeded` and `oneOf` to the helper and import them in the precedents test. It passes before
   and after: the same functions run.
2. **RED** `public-phrase.test.js`, two tables. All fail: the module does not exist.
   - accepted: `types over runtime checks`, `no-any`, `the owner's rule`, `état partagé` (one-character
     letters), `v2`, `2 of 3`, `x`, 80 letters.
   - refused, by name: 81 letters; `~/x`, `see /srv/private/notes.md`, `C:\x`, `notes.md`; `a@b.c`,
     `https://x`; `R-123 says`, `D-9`, `a-1`; `YAGNI, KISS`, `a (b)`, `a. Rejected: b`, `a -> b`, `a_b`;
     empty text, ` a`, `a `, `a  b`; `a-`, `-a`, `'a`, `a--b`, `a'-b`; a tab, a no-break space, a trailing
     line feed; `\u200b`, `\u202e`, `\u3164`, `\u115f`, `\uffa0`; a combining accent; `½`; `’`.
   **GREEN**
   ```js
   const WORD = String.raw`[\p{L}\p{Nd}]+(?:['-]\p{L}[\p{L}\p{Nd}]*)*`;
   const PHRASE = new RegExp(`^${WORD}(?: ${WORD})*$`, 'u');
   const HIDDEN = /\p{Default_Ignorable_Code_Point}/u;
   ```
   The verdict is length, then `PHRASE`, then not `HIDDEN`. Comment why `HIDDEN` exists: some letters render
   as nothing.
3. **GUARD** Texts of 100 000 characters in the worst shapes (`a…a!`, `a-a-…!`, `a a …!`) are refused within
   one second of processor time, measured with `process.cpuUsage()` like the unclosed-token test of the
   precedents test file. It passes: the length is judged first, and the pattern does not backtrack.
4. **GUARD** (P1) Over at least 3000 seeded random strings, every accepted one has at most 80 characters, holds
   only letters, digits, `'`, `-` and single inner blanks, and no `R-<digit>` or `D-<digit>`. The alphabet:
   letters, digits, `R-1`, `D-9`, every mark of the register (`. , : ; ( ) [ ] · ->`), `/ \ ~ @ _`, controls,
   and the invisible characters above. Write the oracle by character class, not with the pattern of the
   module. Mix in strings built from valid words, and assert that some are accepted and some refused, so the
   test cannot pass on nothing.
5. **RED** `user-doctrine.test.js`. All fail: the module does not exist.
   - a marked line gives its text; several keep file order; headings and prose give nothing.
   - private, so in neither list: ` PUBLIC: a`, `- PUBLIC: a`, `public: a`, `Public: a`, `PUBLIC:a`, `PUBLIC:`,
     a mark after a byte-order mark, a mark in a fence, a mark after an unclosed fence.
   - refused by number: `PUBLIC: ` alone, `PUBLIC:  a`, `PUBLIC: a ` and `PUBLIC: see /srv/x`. One case has
     a closed fence above, so the number counts the fence lines.
   - CRLF content gives the rule with no `\r` and is not refused.
   - empty content gives two empty lists.
   **GREEN** Filter the unfenced lines on the mark, cut it, split on `isPublicPhrase`.
   **REFACTOR** `PUBLIC_MARK` is one constant and its length is read from it.

### Gate

```bash
cd engine && node --test test/public-phrase.test.js test/user-doctrine.test.js test/precedents.test.js
nice -n 19 bash scripts/ci.sh
```

### Commit

`feat(doctrine): read the public lines of a user doctrine`

## Part 3 — The OWNER basis token

### Context

Files:

- `engine/src/precedents.js`: one row and one reader.
- `engine/test/precedents.test.js`: extend.

`BASIS_TOKENS` is a table of `[kind, pattern, read]` rows. `worded(word)` builds the pattern of a free text
with no comma and no parenthesis. A reader returns the reference or `null`; `null` makes the whole basis
invalid. The model is `repoPath`: `(text) => (isUnsafePath(text) ? null : text)`.

Add `publicPhrase` on that model, from `isPublicPhrase` of engine/src/public-phrase.js, and the row
`['owner', worded('OWNER'), publicPhrase]` after `principle`.

No other edit. `DERIVED_KINDS` holds `precedent` and `doctrine`, so an `owner` basis is independent.
`isOwnerRuled` reads the `Ruled:` segment, so it is not the owner's voice. `parseBasis(text) →
{ kind, ref }[] | null` keeps its signature.

In the test file: the tables `single` (`[name, text, kind, ref]`) and `refused` (texts) in
`describe('parseBasis')`; `keyed(id, tail, tradeOff)`, `citing(ref, tradeOff)`, `parse(...lines)`;
`RANDOM_DECIDERS`; `OUTSIDE_GRAMMAR`; the helpers `seeded` and `oneOf`, imported from the test helpers. The
constant `OWNER` there is the text of a `Ruled:` segment, not the token.

`formatRulingLine(ruling)` is exported by engine/src/rulings.js, for the round trip.

### TDD steps

1. **RED** Table `single`: `OWNER(types over runtime checks)` is one `owner` basis with that text. Fails:
   `parseBasis` returns `null`, no row matches.
   **RED** `OWNER(no-any), DOCTRINE(D-91)` gives both, in order. Fails: `null`.
   **RED** `R-905` citing `PRECEDENT(R-901)`, where R-901 is `Adopted: OWNER(…)` with the same key and pick, has
   no finding. Fails: R-901 has no valid basis today, so it "rests only on a precedent or a doctrine entry",
   and its own line is outside the grammar.
   **GREEN** The reader and the row.
2. **GUARD** Table `refused`: `OWNER()`, `OWNER( )`, `OWNER( a)`, `OWNER(a )`, `OWNER(a, b)`, `OWNER(a (b))`,
   `OWNER(R-123 says)`, `OWNER(notes.md)`, `OWNER(a: b)`, 81 letters inside `OWNER(…)`, `xOWNER(a)`,
   `OWNER(a)x`, `owner(a)`. They pass once the reader exists, because it judges the form.
   **GUARD** A line adopted on `OWNER(see /srv/x)` has the finding `OUTSIDE_GRAMMAR`.
   **GUARD** Five live lines on one key and pick, all `Adopted: OWNER(…)`, give no due promotion: no line is
   ruled by the owner.
3. **GUARD** (P2) Over seeded random phrases built from the grammar (words, inner `'` and `-`, digits, one accented
   letter, up to 80 characters): `parseBasis` gives one `owner` basis with `ref === phrase`; the register line
   that cites it parses, `formatRulingLine` gives the same text back, and `precedentFindings` is empty.
4. **GUARD** (P5) Build random lists of one to four slice-1 bases (`R-NNN`, `PRECEDENT`, `DOCTRINE`, `PRINCIPLE`,
   `PATTERN`, `BRIEF`), each generated with its expected `{ kind, ref }`. `parseBasis` of the joined text
   equals the expected list. It passes: the old rows are untouched.
5. **GUARD** Replace one of the two `'Adopted: PRINCIPLE(YAGNI).'` items of `RANDOM_DECIDERS` by
   `'Adopted: OWNER(types over runtime checks).'`. The random-register tests stay green.

### Gate

```bash
cd engine && node --test test/precedents.test.js test/rulings.test.js test/doctrine-lint-main.test.js
nice -n 19 bash scripts/ci.sh
```

### Commit

`feat(rulings): accept OWNER as an adoption basis`

## Part 4 — The owner-hint bin

### Context

Files:

- `engine/bin/owner-hint.js` (new).
- `engine/src/owner-hint-main.js` (new).
- `engine/test/owner-hint-main.test.js` (new).
- `engine/test/owner-hint.bin.test.js` (new).
- `engine/test/rulings-lint.bin.test.js`: extend.
- `engine/test/doctrine-lint.bin.test.js`: extend.

The bin is the shape of engine/bin/rulings-hint.js: shebang, `isEntryPoint(import.meta)`,
`process.exitCode = main(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr })`. Never
`process.exit`: it cuts piped output. The file mode is the one of that bin, not executable.

`main(argv, io, deps = {}) → number`, `deps = { env, isFile, readFile }`, defaults `process.env`,
`isRegularFile` from engine/src/cli-io.js, `(path) => readFileSync(path, 'utf8')`. The model is
engine/src/rulings-hint-main.js: a frozen `DEFAULT_DEPS`, spread with the given deps.

The state table, exact texts. Each stderr note is one line, prefixed `craft-owner-hint: `:

| State | stdout | stderr | Exit |
|---|---|---|---|
| any argument, judged before the variable is read | empty | `usage: owner-hint (no argument: CRAFT_USER_DOCTRINE names the file)`, without the prefix | 2 |
| variable unset or empty | empty | empty | 0 |
| not absolute (`isAbsolute` of `node:path`) | empty | `CRAFT_USER_DOCTRINE is not an absolute path; ignored` | 0 |
| no regular file | empty | `CRAFT_USER_DOCTRINE names no readable file; ignored` | 0 |
| the read throws | empty | `CRAFT_USER_DOCTRINE names no readable file (<error.code>); ignored` | 0 |
| no marked line | empty | `the user doctrine holds no PUBLIC line` | 0 |
| a refused line | the other rules | `line <n>: not a publishable rule; left out` | 0 |
| more than 20 rules | the first 20 | `<n> rules over the cap of 20; left out`, after the refused lines | 0 |

stdout is `Owner principles (rank options with these):` then one `- OWNER(<text>)` per rule, each line ended by
a line feed. No rule means no header.

`error.message` holds the path: never print it. The `try` covers the read alone, so a defect in the parser is not
reported as an unreadable file. The value of the variable is never printed.

`parsePublicRules(content) → { rules, refused }` comes from engine/src/user-doctrine.js. `makeCaptureIo()` from
engine/test-helpers/capture-io.js gives `io.stdout.joined()` and `io.stderr.joined()`. `seeded` and `oneOf` come
from engine/test-helpers/seeded-random.js. The bin test follows engine/test/rulings-hint.bin.test.js.

engine/test/bin-entry-symlink.bin.test.js enumerates the bins and spawns each with one bad argument. It covers
the new bin with no edit, through the usage row.

### TDD steps

Privacy in this part: every unit test passes `env`, so `process.env` is never read. Every spawned bin gets an
explicit `env` (`{}` or `{ CRAFT_USER_DOCTRINE: <file under mkdtempSync> }`), never the ambient one.

1. **RED** `owner-hint-main.test.js`, silent and refused states. Fail: the module does not exist.
   - an argument gives usage and 2, also when the variable is set, and `readFile` is not called.
   - unset and empty give 0 bytes on both streams and 0; `isFile` is not called.
   - `notes.md`, `~/notes.md` and one blank are not absolute; `isFile` is not called.
   - `isFile` false gives the note; `readFile` is not called.
   - `readFile` throws an error with `code: 'EACCES'` and a message holding the path: the note has the code and
     not the path.
   **GREEN** `main` with early returns and one function per question: which path, what content, which notes.
2. **RED** The printed states. Fail: nothing prints a rule yet.
   - two rules give the exact three lines, 0 bytes on stderr.
   - no marked line gives the note and no header.
   - one rule and two refused lines: the rule on stdout, two notes with the right numbers.
   - refused lines alone: the notes only, no header, no "holds no PUBLIC line".
   - 20 rules print 20 and no note; 21 print the first 20 in order and `1 rules over the cap of 20; left out`;
     21 rules and one refused line print the refused note first.
   - with only `env` injected and a real file under `mkdtempSync`, the hint prints. It covers the defaults of
     `isFile` and `readFile`.
   - **GUARD** with only `env` injected, a directory path gives the "no readable file" note: step 1 wrote it.
   **GREEN** Header, rules, notes, cap as named constants.
3. **RED** `owner-hint.bin.test.js`. Fails: the bin does not exist.
   - `env: {}` gives 0 bytes on both streams and exit 0.
   - a set variable prints the hint and exits 0.
   - a missing file whose path holds a unique word: exit 0, the word is on neither stream.
   - an argument exits 2 with usage on stderr and nothing on stdout.
   - imported as a module, it prints nothing.
   **GREEN** The bin.
4. **GUARD** (P3) Over seeded random files mixing accepted, refused, fenced, indented-mark and plain lines, each
   private, fenced or refused line holds a unique sentinel of ASCII letters, shorter than 20 characters, so no
   cut or escape can hide it. The path holds one too. Outcomes vary: the read works, no file, the read
   throws a message holding the path, a relative value. No sentinel is on either stream. Assert that some runs
   print a rule and some a refused note.
5. **GUARD** (P4) On the same files, each printed rule line without its `- ` gives one `owner` basis with
   `parseBasis`. The bin and the lint share one verdict.
6. **GUARD** In both lint bin tests, give the run helper an `env` parameter, `{}` by default, and pass it to the
   spawn. Then: status, stdout and stderr are the same with the variable unset, naming a valid file, and
   naming a missing file. The register of the test cites an `OWNER(…)` text that the valid file does not
   hold. It passes: no lint reads the variable.

### Gate

```bash
cd engine && node --test test/owner-hint-main.test.js test/owner-hint.bin.test.js test/rulings-lint.bin.test.js test/doctrine-lint.bin.test.js test/bin-entry-symlink.bin.test.js
nice -n 19 bash scripts/ci.sh
```

### Commit

`feat(doctrine): print the owner's public rules with owner-hint`

## Part 5 — The run and decisions skills

### Context

Files:

- `skills/run/SKILL.md`: step 4, paragraph "**Owner hint (advisory).**", lines 444 to 456.
- `skills/decisions/SKILL.md`: Preamble item 3, step 1, step 5.
- `test/owner-hint-one-reader.test.js` (new).
- `test/resolve-from-sources-prose.test.js`: extend.
- `test/decisions-doctrine-prose.test.js`: extend.
- `test/craft-root-shim.test.js`: two counts of `TARGET_FILES`, run 18 → 19, decisions 4 → 5.

Not edited: the "Agent spawns" invariant of the run skill (lines 709 to 710), skills/design/SKILL.md and
skills/requirements/SKILL.md, which point to step 4 and stay true; the designer agent and its adapter
copies; contracts/escalation.md.

The call has one spelling, on its own line in a fenced block, with nothing after it:
`node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/owner-hint.js"`

The prose tests compare with runs of blanks folded to one, through `sliceProse(content, start, end)` of
test/helpers/region-slice.js. So a pinned sentence may wrap. In the run test, `assembleStep()` returns step 4. In
the decisions test, `STEP_1`, `STEP_2`, `STEP_5`, `STEP_6`, `PREAMBLE`, `PROCEDURE` bound the slices,
`TRIAGE_RULES` is a table of `[name, sentence]`, and `ADOPT_TOKENS` lists the token cells.

Phrases pinned today that must survive: "**Owner hint (advisory).** For the `requirements` and `design` phases
only", "at most 20", "never committed"; in the decisions skill every sentence of `TRIAGE_RULES`, and "the owner's
instructions" in the Preamble. That skill holds no numbered id.

**What the prose may claim.** "Never print `CRAFT_USER_DOCTRINE` and never open the file it names" is an order to
the session, not a protection the code gives. Do not write that the file cannot leak: an agent with a shell can
still open it. What is checked is the shipped text: the new process test finds that no shipped file passes
anything to `owner-hint`, that no other code reads the variable, and that no shipped file expands it.

### TDD steps

1. **RED** `owner-hint-one-reader.test.js`. List files on disk under agents, adapters, contracts, engine/bin,
   engine/src, hooks, pipeline, scripts, skills and templates, without `node_modules`, with a recursive
   `readdirSync` like `listFiles` of test/escalation-one-home.test.js.
   - every line naming `owner-hint.js`, trimmed, as `[file, line]`: exactly the call above, once in the
     decisions skill and once in the run skill. Fails: the list is empty.
   - the files naming `CRAFT_USER_DOCTRINE` are exactly engine/src/owner-hint-main.js and the two skills.
     Fails: only the module names it.
   - **GUARD** no file holds `$CRAFT_USER_DOCTRINE` or `${CRAFT_USER_DOCTRINE`. It passes: nothing expands it.
   Both RED tests turn green at the end of step 3. Set the two shim counts in the same step.
2. **RED** Run skill, in `assembleStep()`. Each fails: the sentence is absent.
   - "The lines the bin prints come first, unchanged."
   - "leaves out an instruction or a note that an `OWNER` line already states"
   - "Never print `CRAFT_USER_DOCTRINE` and never open the file it names"
   - "With empty output, write the hint from the instructions and the notes alone."
   - "that phase runs the bin itself"; and "`decisions` needs none" is gone.
   **GREEN** Rewrite the paragraph: what the hint holds, the call, the template with
   `- OWNER(<public line>)` first, then `- instruction:` and `- memory:`, the order, the duplicate rule, the
   order not to print or open with its reason (a shell that reads the file stores private text in the
   transcript), the limit of 20 lines for the whole hint, the rest as today.
3. **RED** Decisions skill, Preamble slice: it holds the call and "never open the file it names". Fails: absent.
   **GREEN** In item 3, after "An absent source is never a reason to ask.": the owner's public rules are
   instructions too; print them with the call; empty output means there are none; the same order not to
   print or open. The text keeps "Six sources".
4. **RED** Decisions skill, step 1. Add to `ADOPT_TOKENS` `` `OWNER(<public line>)` `` and to `TRIAGE_RULES`:
   - "An `OWNER` line ranks as an owner's instruction, below a ruling, a precedent or a doctrine entry of the repository."
   - "A recommendation that follows an `OWNER` line against one of them is a conflict (a)."
   - "An `OWNER` text the bin did not print in this session does not count."
   Each fails: absent.
   **GREEN** The first two sentences are one bullet after the one that ranks the sources, with: a recommendation
   that follows the repository is adopted, and cites the repository source. The third ends the bullet on
   `Basis:`. The table row, after `DOCTRINE`: a line `owner-hint` printed, copied as it stands, never composed.
   The `PRINCIPLE` row gains "that no `OWNER` line states".
5. **RED** Decisions skill, step 5. Each fails: absent.
   - `` `withdrawn — an owner rule; its home is the owner's user doctrine` ``
   - "add the lines to the Evidence of the withdrawn entry that states the same rule"
   - "Never write the user doctrine file: the owner adds a line there by hand."
   **GREEN** In the `DUE(<key>)` bullet: when an `OWNER` line already states the rule, do that, or write the entry
   with that Rule. The note stops, because the evidence of a withdrawn entry counts.
6. **REFACTOR** Read both skills once from the top for a contradiction, and the diff for ids.

### Gate

```bash
node --test test/owner-hint-one-reader.test.js test/resolve-from-sources-prose.test.js test/decisions-doctrine-prose.test.js test/craft-root-shim.test.js test/decision-tokens.test.js
nice -n 19 bash scripts/ci.sh
```

### Commit

`feat(decisions): rank and cite the owner's public rules`

## Part 6 — Four entries withdrawn

### Context

Files:

- `docs/contributing/DOCTRINE.md`: four Rule bullets and one intro sentence.
- `engine/test/doctrine-lint-main.test.js`: extend the last `describe`.
- `engine/test/precedents.test.js`: one property.

The entries D-3, D-4, D-11 and D-14. Each keeps its heading, Trigger, Evidence and Counter-cases, byte for byte.
Only the Rule changes, to the same text for all four:

`withdrawn — an owner rule, not a rule of this repository; its home is the owner's user doctrine`

The dash is an em dash with one blank on each side: `WITHDRAWN_RULE` in the parser asks for it.

Intro, after the sentence on the veto: an entry is also withdrawn when it is an owner rule whose home is the
owner's user doctrine.

No line of the register changes. No entry is added, so no README count changes. The other entries keep their text.

`parseDoctrine(content) → { entries, errors }`; an entry is
`{ id, title, trigger, rule, evidence, counterCases, withdrawn, line }`, ids of `evidence` as strings.
`describe('doctrine-lint main, the committed files')` has `committed(name)`, which gives an absolute path; read
the file with `readFileSync`.

For the property, in the precedents test: `randomRegisters()`, `seeded`, `oneOf`, `parse`, and `raw` on each ruling
(its line). `unqualifiedEntries`, `duePromotions` and `missingCounterCases` take `(rulings, entries)`. The citation
and orphan findings are private to engine/src/doctrine-lint-main.js: reach them through its `main` with fake
`{ cwd, isFile, readFile }` that serve a doctrine text and a register text.

### TDD steps

1. **RED** In the committed-files `describe`: the titles of the entries whose Rule is exactly the text above are
   the four titles, and all are `withdrawn`. Use titles, not ids. Fails: the list is empty.
   **GREEN** Edit the four Rules and the intro.
2. **GUARD** The existing test of the committed files still returns 0 on the OK line: a withdrawn entry stays an
   entry, so each past citation resolves.
3. **GUARD** (P6) For each random register: rewrite some `PRINCIPLE(YAGNI)` bases to `DOCTRINE(D-1)`, `D-2` or `D-3`;
   build entries 1 and 2 with random evidence and counter-cases taken from its ids (so D-3 is an orphan);
   withdraw a random set of them. Then, after against before:
   - the finding lines of `main` are a subset;
   - `duePromotions` is deeply equal;
   - `missingCounterCases` is a subset.
   Count and assert that some registers have a due promotion, some lose a finding and some lose a
   counter-case. A throwaway run over the 3000 registers held all three, with 78, 870 and 1402 such registers.
   Split the generator, the doctrine text and the lint run into small helpers.
4. Run both lints on the committed files. `doctrine-lint` prints one line, `20 entries, 58 ruling citations — OK`,
   with no `DUE(` or `COUNTER(` note before it.
   Check `git diff --no-ext-diff docs/contributing/RULINGS.md`: no output.

### Gate

```bash
cd engine && node --test test/doctrine-lint-main.test.js test/precedents.test.js
node engine/bin/doctrine-lint.js docs/contributing/DOCTRINE.md docs/contributing/RULINGS.md
nice -n 19 bash scripts/ci.sh
```

### Commit

`docs(doctrine): withdraw four owner rules from the project doctrine`
