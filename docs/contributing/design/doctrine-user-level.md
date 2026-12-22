# Design — user-level doctrine

> Brief: the owner's own rules get one home, a private file at a path set on the machine; craft ranks choices with them and cites them without leaking the file or its path.
> Status: draft → self-reviewed ×3 → accepted (R-802 to R-813)

## Context

An owner's rule holds in every repository. Today it has no home of its own:

```
 today                                       after
 instruction files, notes ──┐                user doctrine file (private, machine path)
                            │ paraphrase        │ only the lines marked PUBLIC
 project DOCTRINE.md        ▼                   ▼
 D-3, D-4, D-11, D-14 ──▶ owner hint          owner-hint bin ──▶ owner hint ──▶ author, triage
 (copies of owner rules)                      project DOCTRINE.md: repository rules only
```

This is the second half of `docs/contributing/design/doctrine-learning.md` ("slice 1"). That doc left
"the final citation form of a private rule" to this one.

Measured on the base commit, in a throwaway copy where a file is edited:

| Probe | Result | Consequence |
|---|---|---|
| Citations of the four entries in the register | D-3: 1, D-4: 0, D-11: 6, D-14: 6. 13 citations on 11 lines | the counts of the brief hold |
| `doctrine-lint` with the Rule of the four entries set to `withdrawn — <reason>` | `20 entries, 58 ruling citations — OK`, exit 0, no note; the same line as before the edit | withdrawing needs no edit of a past line |
| `doctrine-lint` with D-11 deleted | 6 findings `DOCTRINE(D-11) names no entry`, exit 2 | deleting would force a rewrite of history |
| `rulings-lint` on `PRINCIPLE(see /srv/private/notes.md)` and on `PRINCIPLE(ask someone@example.org)` | OK | the lint does not check what a principle holds |
| `rulings-lint` on `OWNER(types over runtime checks)` | `adoption basis is outside the grammar` | the token is free |
| `OWNER(` and `CRAFT_USER_DOCTRINE` in the tracked tree | 0 and 0 | both names are free |

The brief says `doctrine-lint` refuses a basis "that names no live entry". The code is weaker:
`orphanFindings` looks for the id among all entries, withdrawn ones included. The design relies on that.

Constraints kept:

- **R-797**: the session carries the owner sources to a spawned author in the slot-1 prepend. It refused
  "a new bin prints them", where "them" was the instruction files, because that needed one path per
  harness. This design keeps the carrier. Its bin feeds the session from one file that did not exist
  then. See row 5.
- **R-790**: D-1 to D-20 keep their rank. It settled whether an entry resting on one ruling is demoted.
  Four entries are withdrawn here for another reason, which the brief orders. The lint rule R-790
  states does not change, so R-790 is not superseded.
- **D-18**: the repository says yes, the machine owner says where and who.
- **D-12**: no home-rooted path in a shipped file.

### `rule-vs-fact-stated`: why standing rules, not one missing fact

The fact considered: "the owner's user doctrine holds these rules: …". The bin does print that fact,
in the exact form to cite, so no agent file gains a citation rule. The fact alone leaves four gaps:

| New standing rule | Why a fact does not suffice |
|---|---|
| The session never prints the variable and never opens the file it names (`skills/run/SKILL.md`, `skills/decisions/SKILL.md`) | "The file is private" does not say that `cat` in a shell stores its text in the transcript |
| An owner line ranks as an owner's instruction (`skills/decisions/SKILL.md` step 1) | The printed line says what the owner wants. It does not say what wins when a project entry says otherwise |
| `OWNER(<text>)` is copied from a printed line, never composed (token table of the same step) | The lint sees the form, not the origin. Without the rule a session could coin an owner rule |
| A due promotion that an owner line already states is written as a withdrawn entry (step 5) | Today's step 5 says to write an entry. A fact beside that instruction does not change it, and the copy comes back |

## Requirements

1. The owner sets one absolute path on the machine. No tracked file, manifest key or command line holds it.
2. Text of the file reaches craft's output only from a line the owner marked `PUBLIC:`, and only when it
   has the publishable form. The path reaches no output at all.
3. A choice an owner line ranks is adopted with a basis a stranger can read without the file.
4. `rulings-lint` checks the form of that basis without the file.
5. No variable, no file, or an unreadable file: the run goes on. The first is silent. The others are
   named on stderr with no path and no text.
6. On a machine with no user file, a given tree gives the same lint verdicts and the same hints as after
   slice 1, and every register slice 1 accepts is accepted.
7. D-3, D-4, D-11 and D-14 keep their number, title, trigger and evidence, and cover nothing. No past
   register line is edited.
8. craft never writes the user file.
9. The result holds whether the owner's instruction file keeps its rules or loses them.

## Design

### The user doctrine file

A markdown file of any shape. craft knows one thing about it: a line that starts at column 0 with
`PUBLIC: `, outside a fenced block, is a rule the owner agrees to publish. The line counts where a paragraph
starts: at the top of the file, below a blank line, below the end of a fenced block or below another rule.

```
## Types first                                    never leaves the file
Learned on the billing work, see my notes.        never leaves the file

PUBLIC: types over runtime checks                 ──▶ - OWNER(types over runtime checks)
```

The mark is the owner's consent, given once per rule and in the owner's words. Everything else is private
by default: a mistyped mark is a private line, not a leak.

**What craft cannot place.** The scanner reads lines, not markdown. It is exact only while every fence
starts at column 0. An indented fence and a fence behind a list or quote marker need a full markdown
parser, and one misread fence flips every later one: a mark the owner sees inside a fenced example would be
published. A line that starts with `<`, at most three columns in, may open an HTML block, which hides what
follows from a reader, a rule the owner commented out included. A lone carriage return is a line break to
some readers and no character to others. So from the first such line on, no marked line is published, and
one note gives that line and the count of marked lines left out. A leading byte-order mark is dropped before
the scan.

| File | A markdown reader | craft |
|---|---|---|
| a fence at column 0, then a marked line | outside the fence | published |
| `- ` and a fence on one line, then a fenced marked line | inside a fence | left out, with a note |
| `<!--` on its own line, then a marked line | hidden in a comment | left out, with a note |
| a marked line above any of these | shown | published |

**Where a marked line counts.** Inside a paragraph, a reader can hide text that no fence holds: a comment
that opens in the middle of a line, a link title or a reference definition that runs over several lines.
None of them crosses a blank line. So a marked line is read only where a paragraph starts: at the top of
the file, below a blank line, below the end of a fence, or below a rule just published, which holds nothing
a reader hides. A marked line right below any other line is left out, and a note gives its number.

| Above the marked line | A markdown reader | craft |
|---|---|---|
| a blank line, the end of a fence, another rule | shows the line | published |
| a prose line | shows it glued to that line | left out, with a note |
| a `#` heading | shows the line | left out, with a note: the rule asks for the blank line |
| `text <!--`, `[//]: # (`, a link title left open | hides it | left out, with a note |

One limit stays: a line that starts with `<` and opens no HTML block, an autolink for one, still stops the
rules. To withdraw a rule, delete its mark or comment it out.

Both rules were checked by hand against `pandoc -f commonmark` on random files. Fences: the scanner
before the rule published a fenced mark in 6 of 600 files, the rule in none of 9 000. Hidden text: the
parser before the paragraph rule published a line the reader does not show as text in 11 of 800 files, the
rule in none of 4 000. No committed test runs a markdown parser (R-484 refused the dependency); a property
on files built block by block pins both rules.

**The publishable form.** At most 80 characters. Words of letters and digits, one blank between two
words. Inside a word, an apostrophe or a hyphen, only before a letter. Nothing else.

Pinned with a prototype of the pattern:

| Text | Verdict | What the form excludes |
|---|---|---|
| `types over runtime checks`, `no-any`, `the owner's rule`, `état partagé` | accepted | |
| 80 letters / 81 letters | accepted / refused | a paragraph |
| `~/x`, `see /srv/private/notes.md`, `C:\x`, `notes.md` | refused | a path, a file name |
| `a@b.c`, `https://x` | refused | an address |
| `R-123 says`, `D-9` | refused | an id of another register |
| `YAGNI, KISS`, `a (b)`, `a. Rejected: b`, `a -> b` | refused | any syntax of the register |
| a zero-width or a bidi character, a double blank, an outer blank, empty text | refused | hidden text |

A pattern of 100 000 characters in the worst shape is judged in under one millisecond, so it does not
backtrack.

The form cannot see that a word is a person's or a client's name. No lint can. The `PUBLIC:` mark is
what covers it: the owner wrote that line to be published.

**Context for the plan part**

- New `engine/src/public-phrase.js`, pure: `isPublicPhrase(text) → boolean`, `MAX_PUBLIC_PHRASE_LENGTH`.
  Imported by the parser below and by `engine/src/precedents.js`, so the bin and the lint share one verdict.
- New `engine/src/user-doctrine.js`, pure: `parsePublicRules(content) → { rules, refused, attached, unplaced: { from, count } | null }`, where
  `refused`, `attached` and `unplaced.from` hold 1-based line numbers, never text.
- The fence scanner exists as the private `unfencedLines(content) → string[]` in
  `engine/src/hygiene-lint-core.js`, with `openedFence`, `closesFence`, `indentWidth` and their constants.
  Move them to a new `engine/src/unfenced-lines.js` as
  `unfencedLines(content) → { text: string, line: number }[]`; `waivedPaths` reads `.text`. A second scanner
  would be a copy. The simpler toggle of `engine/src/doctrine.js` is not touched.
- Tests: new `engine/test/public-phrase.test.js`, `engine/test/user-doctrine.test.js`,
  `engine/test/unfenced-lines.test.js`; `engine/test/hygiene-lint-core.test.js` must stay green unedited.

### The machine path

```
machine owner:   CRAFT_USER_DOCTRINE=<absolute path>     shell profile, or the harness's user settings
repository:      nothing. No manifest key, no default path
```

- Unset or empty means no user doctrine.
- The value must be absolute. A relative value would resolve inside the repository, so the repository
  would choose the content. It is ignored with a note.
- There is no default location. A default would be a home-rooted path in a shipped file.
- No key of `.claude/workflow.md` names it. `manifest-lint` accepts an unknown key under `paths` today
  (probed with `paths.user_doctrine`: exit 0), and nothing reads it, so a repository cannot steer the path.
- Limit: a harness may let a repository's own settings set environment variables. The file named that way
  still yields only `PUBLIC:` lines, so a private file is not exposed. A repository could plant rules of its
  own, as it already can in its instruction file.

### The reader: `owner-hint`

One new bin is the only code that opens the file. It takes no argument, so the path is in no command line
and in no transcript.

```
$ node <craft-root>/engine/bin/owner-hint.js
Owner principles (rank options with these):
- OWNER(types over runtime checks)
- OWNER(measure or probe a fact before a choice rests on it)
```

Each line is the citation itself. The author copies it, so neither the agent files nor
`contracts/producer.md` need a new rule.

| State | stdout | stderr, prefixed `craft-owner-hint:` | Exit |
|---|---|---|---|
| variable unset or empty | 0 bytes | 0 bytes | 0 |
| not an absolute path | 0 bytes | `CRAFT_USER_DOCTRINE is not an absolute path; ignored` | 0 |
| no regular file there | 0 bytes | `CRAFT_USER_DOCTRINE names no readable file; ignored` | 0 |
| the read fails | 0 bytes | the same, with the error code: `(EACCES)` | 0 |
| no `PUBLIC:` line | 0 bytes | `the user doctrine holds no PUBLIC line` | 0 |
| a marked line outside the form | the other lines | `line <n>: not a publishable rule; left out` | 0 |
| a marked line right below a line that is not blank | the other lines | `line <n>: needs a blank line above it; left out` | 0 |
| marked lines below a line craft cannot place | the rules above it | `line <n>: a markdown reader may hide or fence what follows; PUBLIC lines left out: <k>` | 0 |
| more than 20 rules | the first 20, in file order | `<n> rules over the cap of 20; left out` | 0 |
| any argument | 0 bytes | usage | 2 |

A file error prints `error.code` only. Node puts the path in `error.message`, so the message is never printed.
Naming a dropped input on stderr follows D-16.

**Context for the plan part**

- New `engine/bin/owner-hint.js`, the six-line shape of `engine/bin/rulings-hint.js` (`isEntryPoint`,
  `process.exitCode`).
- New `engine/src/owner-hint-main.js`: `main(argv, io, deps = {}) → number`, with
  `deps = { env, isFile, readFile }` defaulting to `process.env`, `isRegularFile` from `engine/src/cli-io.js`
  and `readFileSync(path, 'utf8')`. The pattern is `engine/src/rulings-hint-main.js`.
- Tests: new `engine/test/owner-hint-main.test.js` with `makeCaptureIo` from
  `engine/test-helpers/capture-io.js`; new `engine/test/owner-hint.bin.test.js` on the pattern of
  `engine/test/rulings-hint.bin.test.js`, whose file lives in a `mkdtempSync` directory and whose child gets
  an explicit `env`.

### What the owner hint becomes

The session still writes the hint and still puts it in slot 1. Its first lines now come from the bin.

```
Owner principles (rank options with these):
- OWNER(types over runtime checks)                 from the bin, unchanged
- instruction: keep scripts short                  written by the session, as today
- memory: a root-cause fix beats a follow-up       written by the session, as today
```

- The total stays at 20 lines. Bin lines come first, and the session fills what is left.
- The session leaves out an instruction or a note that an `OWNER` line already states.
- With empty stdout the session writes the hint of slice 1.
- `requirements` and `design` receive it in slot 1. The `decisions` phase is session-owned: it runs the
  bin itself.

**The two readings of "the rules leave the instruction file".** No step depends on which one the owner meant:

| Reading | Bin lines | `instruction:` lines | Result |
|---|---|---|---|
| the rules move out of the instruction file | all owner rules | those that remain, or none | one home |
| the instruction file stays a source | the owner rules marked public | the others; a repeated rule is left out | the user file is the home that is cited |

craft edits neither file. So the owner can choose later, and change the choice, with no change to craft.

**Context for the plan part**

- `skills/run/SKILL.md` step 4, paragraph "**Owner hint (advisory).**" (lines 444-456): add the command
  `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/owner-hint.js"`, the order, the duplicate rule, and
  "Never print `CRAFT_USER_DOCTRINE` and never open the file it names." Keep the phrases
  `test/resolve-from-sources-prose.test.js` pins: the opening, "at most 20", "never committed".
- The last sentence, "`decisions` needs none", changes: that phase runs the bin (its Preamble item 3).
- `skills/design/SKILL.md` item 5 and `skills/requirements/SKILL.md` item 3 point to step 4 and do not change.
- `agents/designer.md:15-16` says "the owner principles you were given". It stays true, so the agent and its
  six adapter copies do not change.

### The citation

```
- R-901 [engine/src/a.js] Parse the port into a type. Refused: Check it at each call.
        Trade-off: port-value -> parsed-type. Adopted: OWNER(types over runtime checks).
```

R-901 is an example, one physical line in the register. A stranger reads the rule in the basis itself. The
line does not say where the file is, what it is called or what else it holds.

| Question | Answer |
|---|---|
| Kind | a root basis, like `PRINCIPLE`: it ranks the options alone and makes a line independent |
| Does it count as the owner's ruling? | no. `isOwnerRuled` reads `Ruled:`. Any number of `OWNER` lines never promotes an entry |
| Form check | `isPublicPhrase`. Outside it, `adoption basis is outside the grammar` |
| `PRINCIPLE` | unchanged, for an instruction or a note the user file does not state |
| Origin check | the triage compares the text with the bin's output. A text that is not printed there does not count |
| A line cited on another machine later | valid: the lint needs no file, and a rule the owner rewrote leaves old lines green |

An `OWNER` text holds no comma, parenthesis, colon or dot. So it can close no token, open no segment marker
and name no `R-` or `D-` id that the lints would try to resolve.

**Context for the plan part**

- `engine/src/precedents.js`, `BASIS_TOKENS`: one row, `['owner', worded('OWNER'), publicPhrase]`, where
  `publicPhrase(text)` returns the text or `null`, as `repoPath` does. `DERIVED_KINDS`, `isIndependent` and
  `isOwnerRuled` need no edit. `parseBasis(text) → { kind, ref }[] | null` keeps its signature.
- `skills/decisions/SKILL.md`: Preamble item 3 (sources: run the bin), step 1 (rank, token table), step 5.
- Tests: the `single` and `refused` tables of `engine/test/precedents.test.js`; `RANDOM_DECIDERS` in the same
  file gains an `Adopted: OWNER(…)` decider; `ADOPT_TOKENS` in `test/decisions-doctrine-prose.test.js`.

### Rank against the other sources

An owner line ranks as an owner's instruction. That is one sentence in step 1 of `skills/decisions/SKILL.md`,
and the reading rules of slice 1 give the rest:

| The disagreement | Outcome | Why |
|---|---|---|
| project entry, ruling or precedent for x, owner line for y; x recommended | adopt x, cite the project source | the owner made the project rule here; the specific word beats the general one |
| the same, y recommended | ask under (a) | the recommendation conflicts with a ruling, a precedent or a doctrine entry |
| owner line for y, a note or a code pattern for x | adopt y | an instruction beats a note, which beats a pattern |
| two owner lines, or an owner line and an instruction, for opposite options | ask under (c) | two instructions that rank in opposite ways rank nothing |

So a disagreement is not a conflict by itself. `contracts/escalation.md` does not change: "a doctrine entry"
there means an entry of the project file. A question names the two values in the words of the public lines, so
it is safe to relay.

### Learning

```
ruling in this repository ──▶ precedent ──▶ DUE ──▶ project entry D-n     no dialog, as in slice 1
                                                        │ the owner sees it in the PR diff
                                                        ▼
                                           owner adds a PUBLIC line to the user file, by hand
```

craft writes project entries and never the user file. That file is outside the repository, may be under its
own version control, and no pull request shows a change to it, so the owner would have no veto.

A rule applied in three repositories has its evidence in three registers. craft reads one, so it cannot count
the others, and it does not try. The owner is the only one who sees all three. The PR body already lists each
entry added, which is the prompt to act on; no new output is needed. In the user file the owner may write any
evidence below a rule. craft does not read it.

**A due entry that an owner line already states.** Written as usual, it would be a new copy. Left alone, the
note never ends. So step 5 records it withdrawn: add the named lines to the Evidence of the withdrawn entry
that states the same rule, or write the entry with the Rule
`withdrawn — an owner rule; its home is the owner's user doctrine`. `duePromotions` reads the evidence of
withdrawn entries too, so the note stops. The rulings remain precedents for everyone.

### `doctrine-lint` and the user file

`doctrine-lint` never sees it. Its checks resolve evidence in one register, and the user file has none there.
The gate runs where the file is absent. The form check of the user file is the bin's stderr, on the owner's
machine. `engine/src/doctrine.js` and `engine/src/doctrine-lint-main.js` do not change.

### D-3, D-4, D-11 and D-14

Each keeps its heading, Trigger, Evidence and Counter-cases. Only the Rule changes, to the same text for all:

```
- **Rule:** withdrawn — an owner rule, not a rule of this repository; its home is the owner's user doctrine
```

The four public lines for the owner to put in the user file, as one block below a blank line. Each passes
the form. They restate text this repository already publishes:

| Entry | Line |
|---|---|
| D-3 | `PUBLIC: fix a proven defect the change exposes in the same change with test cover` |
| D-4 | `PUBLIC: delete code that cannot change behaviour and document the contract` |
| D-11 | `PUBLIC: one verdict has one implementation that every caller shares` |
| D-14 | `PUBLIC: measure or probe a fact before a choice rests on it` |

craft does not write them. The PR body lists them for the owner. Until the owner adds them, the rules still
reach a run through the instruction file, if they are there.

**The 13 citations stay as written.** They record what the entry said on that day. Each still resolves to an
entry whose title states the rule. No lint forces a rewrite, as the first probe shows:

| Check | After the withdrawal |
|---|---|
| `orphanFindings` | the four ids are still entries |
| `qualificationFindings`, `missingCounterCases` | skip a withdrawn entry |
| `duePromotions` for `adjacent-defect` (R-799) and `shared-prompt-text` (R-794) | silent: both ids stay in the evidence |

A new line could cite a withdrawn entry and stay green, as after slice 1. The lint cannot tell it from an old
line, because a withdrawal carries no date. Step 1 already says a withdrawn entry covers nothing.

A contributor of this repository with no user file loses these four entries as a ranking source. The rulings
behind them remain, and two are precedents. That is a change in this repository's own doctrine, ordered by
the brief, not in how craft behaves.

**Context for the plan part**: `docs/contributing/DOCTRINE.md` (four Rule bullets, and one sentence in the
intro: an entry is also withdrawn when it moves to the owner's user doctrine). The whole-corpus test is
`doctrine-lint main, the committed files` in `engine/test/doctrine-lint-main.test.js`.

### Where nothing private can go

| Surface | What stops the text | What stops the path |
|---|---|---|
| commit, register, PR body | only a printed `OWNER` line is cited; `rulings-lint` checks its form | no output holds it |
| run ledger | it records tokens and bases, the same `OWNER` lines | same |
| stored prompt, transcript | the hint holds bin output, not file text | the command has no argument |
| relayed question | built from public lines | same |
| error message | line numbers and an error code | `error.message` is never printed |

By construction: every route craft ships goes through the bin. By lint: the form of a committed `OWNER`
basis. Neither stops an agent with a shell that opens the file against the skill text. That residue is why
the first standing rule exists. `PRINCIPLE` stays free text, governed by the written rule of slice 1.

### A machine with no user file

Observable proof that it behaves as after slice 1:

| Claim | Proof |
|---|---|
| same hints | `owner-hint` prints 0 bytes on stdout and stderr and exits 0. `rulings-hint` and `lessons-hint` do not change |
| same verdicts | no lint reads the variable: `rulings-lint` and `doctrine-lint` give the same bytes with it unset, valid, and naming a missing file |
| same grammar | the six tokens and `no trade-off` parse to the same value. One token is added, which slice 1 refuses |
| same register | the 801 lines give `801 rulings — OK`, with no line edited |

### The adapters

The bin needs Node and an environment variable, not a harness feature. No adapter file changes.

| Adapter | How it reaches the shared skill text | User doctrine |
|---|---|---|
| Claude Code (main binding) | natively | yes; the user settings can set a variable, as `docs/guides/ask-relay.md` does for the relay |
| `codex`, `copilot`, `opencode`, `cursor`, `antigravity` | the entry point defers to `skills/run/SKILL.md` | through that text, if the variable and the file reach the shell. Not probed |
| `pi` | loads the phase skill body | same; its `decisions` step is a headless no-op |
| `aider` | no shared skill is referenced in its files | none |

Where a sandbox hides the variable, the bin is silent. Where it refuses the read, the bin prints a note. Both
end as a machine with no file, so an unprobed harness costs the feature and nothing else.

### Files that change

| File | Change |
|---|---|
| `engine/src/public-phrase.js`, `engine/src/user-doctrine.js`, `engine/src/unfenced-lines.js`, `engine/src/owner-hint-main.js`, `engine/bin/owner-hint.js` (new) | as above |
| `engine/src/hygiene-lint-core.js` | imports the fence scanner it held |
| `engine/src/precedents.js` | one basis token |
| `engine/test/` siblings | unit, bin and property tests |
| `skills/run/SKILL.md`, `skills/decisions/SKILL.md` | the hint; sources, rank, token row, due entry |
| `docs/contributing/DOCTRINE.md` | four Rules, one intro sentence |
| `docs/contributing/RULINGS.md`, `README.md` | this run's lines, and the counts |
| `docs/guides/customizing.md` (§3, Ports table), `docs/guides/concepts.md:174` | set the variable, mark a line, move a project rule up |
| `test/resolve-from-sources-prose.test.js`, `test/decisions-doctrine-prose.test.js` | new pins |
| `CHANGELOG.md` | one Added line |

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | How the machine path is set | (a) an environment variable, with no default; (b) a named user-scope config; (c) a manifest key | **(a)** | (b) selects a whole manifest and lives under one harness's home directory. (c) lets the repository steer the path. Trade-off: machine-path -> env-variable. Basis: DOCTRINE(D-18), PATTERN(engine/src/relay/home.js), BRIEF(a path set on the machine). R-802 |
| 2 | What may leave the user file | (a) only lines marked `PUBLIC:`; (b) every heading; (c) a paraphrase by the session | **(a)** | (b) publishes a heading nobody meant to publish. (c) puts the private text in the transcript first. Trade-off: private-file-output -> marked-lines-only. Basis: DOCTRINE(D-1), BRIEF(nothing beyond a paraphrase the owner would publish), PRINCIPLE(when in doubt omit). R-803 |
| 3 | How a ruling cites an owner rule | (a) a new token `OWNER(<public line>)`; (b) `PRINCIPLE(<words>)` with a stricter form; (c) a user-level id | **(a)** | (b) refuses registers slice 1 accepts, or leaves the form unchecked. (c) tells a stranger nothing. Trade-off: private-rule-citation -> own-token. Basis: PRINCIPLE(a fixed greppable token over per-context idioms), BRIEF(the citation must stand alone). R-804 |
| 4 | How the publishable form is defined | (a) an allow-list of letters and digits with single blanks; (b) a list of refused shapes; (c) no check | **(a)** | (b) misses the next shape. (a) needs no list to maintain. Its cost is a reworded line now and then. Trade-off: publishable-form -> allow-list. Basis: DOCTRINE(D-1). R-805 |
| 5 | Who opens the user file | (a) a bin of its own that feeds the session's hint; (b) the session reads it; (c) a mode of `rulings-hint` | **(a)** | (b) stores the whole file in the transcript. (c) ties it to a register and to `planning`, which gets no owner hint. R-797 keeps the session as carrier and this row does not reopen it; R-783 is about precedents, which the register holds. Trade-off: private-file-reader -> own-bin. Basis: PATTERN(engine/src/lessons-hint-main.js), BRIEF(nothing from the user file in a stored prompt). R-806 |
| 6 | Rank of an owner line against the project doctrine | (a) as an owner's instruction, below project sources; (b) above them; (c) every disagreement asks | **(a)** | A project entry rests on a ruling the owner made in that repository. (b) overturns it silently. (c) asks what the sources already rank. Trade-off: general-against-local-rule -> local-wins. Basis: R-779, PATTERN(skills/decisions/SKILL.md). R-807 |
| 7 | Whether `doctrine-lint` reads the user file | (a) no, the bin reports a refused line; (b) yes, form only; (c) yes, against a list of registers | **(a)** | The gate runs where the file is absent. (c) needs a list of private repositories. Trade-off: private-file-lint -> at-the-reader. Basis: PRINCIPLE(YAGNI and KISS). R-808 |
| 8 | How a user-level rule is learned | (a) the owner adds the line by hand, prompted by the entry in the PR; (b) craft writes the file; (c) craft reads several registers | **(a)** | (b) changes a file no pull request shows, so the owner has no veto. (c) needs the same private list as row 7. Trade-off: user-rule-learning -> owner-writes. Basis: BRIEF(the owner vetoes in the PR diff). R-809 |
| 9 | What the four entries become | (a) withdrawn in place; (b) deleted; (c) kept beside the user file | **(a)** | (b) turns the lint red on 6 lines for D-11 alone. (c) keeps two homes. Trade-off: retired-record -> keep-marked. Basis: PRECEDENT(R-789), BRIEF(do not renumber and do not delete), PATTERN(engine/src/doctrine.js). R-810 |
| 10 | What the 13 citations become | (a) nothing; (b) rewritten to `OWNER(…)` | **(a)** | They record the basis of that day, and no lint asks for more. Trade-off: past-citation -> keep-as-written. Basis: R-734, PRINCIPLE(YAGNI). R-811 |
| 11 | A due promotion that an owner line already states | (a) recorded as a withdrawn entry; (b) written as a live entry; (c) a new way to silence the note | **(a)** | (b) brings the copy back. (c) needs lint code for a state the file can already express. Trade-off: promotion-of-an-owner-rule -> withdrawn-entry. Basis: BRIEF(one home), PATTERN(engine/src/precedents.js). R-812 |
| 12 | A path that is set but cannot be used | (a) a note without the path, and the run goes on; (b) stop the run; (c) silence | **(a)** | (b) blocks work for an advisory source. (c) hides a typing error from the owner. Trade-off: unusable-owner-file -> note-and-continue. Basis: DOCTRINE(D-16), PATTERN(engine/src/rulings-hint-main.js). R-813 |

No row carries `ASK(`. The token, the variable and the bin are additions: a revert restores slice 1, and no
register breaks. The note "the rules leave the instruction file" needs no question, because the design holds under both readings.
Row 5 comes closest to condition (a), and names the two rulings the triage should compare it with.

## Test strategy

Engine, `node:test`. Every file is created under `mkdtempSync`; no test reads a real user file, and every
child process gets an explicit `CRAFT_USER_DOCTRINE` or none.

Unit and bin:

- `public-phrase`: the matrix above, 80 and 81 characters, linear time on the long inputs.
- `user-doctrine`: a marked line; an indented, lower-case or fenced mark is not public; an unclosed fence hides
  what follows; CRLF; refused line numbers; each line that makes what follows unplaceable; the files a
  markdown reader shows with the mark inside a fence or a comment; the lines a marked line may not follow.
- `owner-hint-main`: one case per row of the state table; 20 and 21 rules.
- `owner-hint.bin`: variable unset gives 0 bytes on both streams; a set variable prints the hint; an unreadable
  path appears on neither stream.
- `precedents`: `OWNER(…)` accepted as a root basis; refused shapes; five `OWNER` lines are not due.
- `rulings-lint.bin`, `doctrine-lint.bin`: the same bytes with the variable unset, valid, and naming no file.
- Committed corpus: both lints exit 0; the four entries are withdrawn and the lint prints no note.

Properties, over seeded random inputs with the `seeded(seed)` and `oneOf` helpers of
`engine/test/precedents.test.js`, written before the first review:

| # | Invariant | Generator |
|---|---|---|
| P1 | an accepted phrase has at most 80 characters and holds only letters, digits, apostrophes, hyphens and single inner blanks, and no `R-<digit>` or `D-<digit>` | strings over letters, digits, every mark of the register, path and address characters, controls and invisible characters |
| P2 | for an accepted phrase, `parseBasis('OWNER(' + p + ')')` is one `owner` basis with `ref === p`, and a register line that cites it parses, formats back to the same text and has no finding | phrases built from the grammar |
| P3 | `owner-hint` writes no text of an unmarked line, no text of a refused line and no part of the path, on either stream | files mixing marked, refused, fenced and private lines, each private line with a unique sentinel |
| P4 | every line `owner-hint` prints is a valid basis for `rulings-lint` | the files of P3 |
| P5 | a basis list of slice 1 tokens parses to the value the generator built it from | lists of the six old tokens |
| P6 | withdrawing any set of entries adds no citation, orphan or qualification finding, leaves `duePromotions` unchanged, and leaves `missingCounterCases` a subset of what it was | the random registers of that file, with random entries citing them |

P6 is why the 801 lines stay green. P3 is the privacy guarantee. An escaped or cut sentinel would hide from a
plain search, so sentinels are ASCII letters, shorter than any cut.

Process tests: the run skill names the bin, the order and the ban on opening the file; the decisions skill
names the token, the rank sentence and the withdrawn form of a due entry; no file under `skills/`, `agents/`,
`adapters/`, `contracts/`, `templates/` or `engine/src/` passes a path to `owner-hint`.

Evals, by hand and only with the owner's word: no case is added. Whether the eval runner passes the variable
into its sandbox was not checked, so the existing decisions cases are launched with it unset
(`env -u CRAFT_USER_DOCTRINE`). No eval shows that a session cites an `OWNER` line. The first run with a user
file will be the evidence.

## Out of scope

- Any change to the private repository that holds the owner's file. craft does not know it exists, and a test
  uses a throwaway file.
- Re-cutting craft's phases and their coordination. It is the next piece of work, and it needs this run's data.
- The base-revision check of the register, for a pointer rewritten on an existing line. Slice 1 states the
  limit and rejected the check at impact triage.
- Catching read errors in `rulings-lint` and `doctrine-lint`. Known and low: an unreadable input exits 1 with
  a stack. The new bin handles its own.
- Editing the owner's instruction file. Both readings of the owner's note hold without it.
- A stricter form for `PRINCIPLE`. It would refuse registers slice 1 accepts.
- Probing each adapter's environment. An unprobed one behaves as a machine with no file.
