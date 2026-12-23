# Design — remove-slack-port

> Brief: remove the whole ask relay from craft, and the `decisions-remote` example with it.
> Status: draft → self-reviewed ×3

## Context

```
 today
   AskUserQuestion ─> hooks.json[1] ─> ask-hook.js ─┐
   relay.sh session ─> relay-hook.js ───────────────┼─> relay daemon ─> Slack | canned
   manifest `relay: slack` ─> relay-opt-in.js ──────┘

 after
   AskUserQuestion ─> the session's own prompt
   manifest `relay: <anything>` ─> refused: "relay is removed: ..."
```

The owner ruled the scope in a dialog on 2026-12-23, both times with the recommendation:

1. The whole relay goes, not the Slack binding only. The one other adapter, `canned`, is a dry run
   that answers by itself, so no question would reach a person.
2. `examples/decisions-remote/` and `examples/.claude/workflow/slack-escalation.md` go too.

`relay:` shipped in 3.0.0 and 3.0.1, so this is a breaking change.

**What constrains the change.**

| Source | What it fixes |
|---|---|
| R-734, `skills/decisions/SKILL.md` "Reversal" | a reversed ruling keeps its line, marked `Superseded by R-M: <scope>.`; the doctrine that cites it changes in the same commit |
| R-735, R-730 | the last removal of a feature superseded the rulings that described it (R-355, R-356, R-357, R-480, R-486, R-566) |
| `RENAMED_PATHS` in `engine/src/manifest.js` | the shape of a refusal that names the remedy |
| R-619, R-628, R-634 | the driver contract; none is re-opened |
| D-12 | no provenance ref and no home-rooted path in what ships |

**Probed facts.** Each was run on a throwaway copy of the tree with the removal applied.

| # | Fact | How |
|---|---|---|
| P1 | No kept module imports a deleted one. The 5,863 engine tests give 5 failures, all relay rows of `manifest.test.js`. | both `node --test` suites on the copy |
| P2 | The root suite fails only on relay pins: 4 rows of `hooks.test.js`, 3 of `manifest-lint.test.js`, `boundary-prose.test.js` at load, and the count row of `craft-root-shim.test.js`. Seven more rows failed because the copy has no git history. | same |
| P3 | Both suites ran inside the command sandbox with no `EPERM`. | same, `grep EPERM` on the logs |
| P4 | `scripts/static-lints.sh` exits 0, with the register and doctrine edits below. | run on the copy |
| P5 | The CI link check finds 0 broken links. The dated docs name the deleted files in code spans, not in links. | `lychee` with the arguments of the CI job |
| P6 | With the 5 doctrine citations left as they are, `doctrine-lint` exits 2 and names each one. | register edited, doctrine not |
| P7 | `lesson-lint` prints a `stale-evidence` note for each missing evidence path of an `active` lesson, and exits 0. A retired lesson gets no note. | run on the copy; `staleEvidence` in `engine/src/lesson-lint-main.js` |
| P8 | `manifest-lint` exits 2 on `relay: slack` and on an empty `relay:`, with the message of section 1. | a prototype of section 1 |
| P9 | A hook command whose file is gone exits 127. Claude Code runs the call on exit 127. | `sh -c`; `docs/contributing/specs/gate.md`, pinned there on the Bash hook with 2.1.296 |

P9 is not pinned for `AskUserQuestion` itself.

## Requirements

- **R1.** No file of the relay is left: source, bins, launcher, hook binding, tests, guide, spec page.
- **R2.** A manifest that holds `relay`, with any value, is refused with exactly one error, which says
  the key is removed and what to do. `manifest-lint` exits 2.
- **R3.** Every other unknown top-level key keeps its message, `unknown top-level key: <key>`.
- **R4.** The driver works as before: `scripts/driver-state.sh`, `engine/src/driver-state*.js` and
  `CRAFT_DRIVER_STATE` are untouched.
- **R5.** No kept living doc names the relay. `CHANGELOG.md` history, dated design and plan docs, the
  register and the run ledger stay as written, apart from the marks of section 4.
- **R6.** `rulings-lint`, `doctrine-lint` and `readme-drift` pass on each commit that touches a register.
- **R7.** After the `lessons` phase, `lesson-lint` prints no `stale-evidence` note.
- **R8.** The changelog tells a consumer what to do by hand, before and after the upgrade.

## Design

### 1. The leftover key

`relay` leaves `TOP_KEYS`. `validateRelay`, its `case` and the import of `relay-opt-in.js` go.
A removed key gets its own message, next to `RENAMED_PATHS`:

```js
const REMOVED_TOP_KEYS = Object.freeze({
  relay: 'craft no longer ships the ask relay, delete the key',
});

function unknownTopKeyProblem(key) {
  if (Object.hasOwn(REMOVED_TOP_KEYS, key)) return `${key} is removed: ${REMOVED_TOP_KEYS[key]}`;
  return `unknown top-level key: ${key}`;
}
```

`validateManifest` calls it where it builds the message today, in the `!TOP_KEYS.has(key)` branch.

| Manifest | Errors |
|---|---|
| `relay: slack`, `relay:`, `relay: [slack]`, `relay: { channel: x }` | `relay is removed: craft no longer ships the ask relay, delete the key` |
| `adr: {}` | `unknown top-level key: adr`, as today |
| `constructor: 1` | `unknown top-level key: constructor`; `Object.hasOwn` keeps inherited names out |

The value is never read. This is a key lookup on parsed YAML: the change adds no parser and no
hand-written reader of a grammar.

`pipeline-resolve` does not check top-level keys today, for any key. That stays: the run skill calls
`manifest-lint` first and stops on exit 2.

### 2. What is deleted

| Group | Files | Lines |
|---|---|---|
| Source | `engine/src/relay/**` (21 files), `engine/src/relay-opt-in.js`, `engine/src/ask-hook-main.js`, `engine/bin/{relay-daemon,relay-hook,relay-session,ask-hook}.js`, `scripts/relay.sh` | 2,188 |
| Tests | `engine/test/relay/**`, `engine/test/{ask-hook-main,ask-hook.bin,relay-opt-in}.test.js`, `test/{relay-bins,ask-relay-guide}.test.js` | 10,473 |
| Docs | `docs/guides/ask-relay.md`, `docs/contributing/specs/relay.md` | 397 |
| Example | `examples/decisions-remote/`, `examples/.claude/workflow/slack-escalation.md` | 113 |

### 3. What is edited

| File | Edit |
|---|---|
| `hooks/hooks.json` | the second `PreToolUse` entry goes; the `Bash` entry and the other events stay byte-identical |
| `engine/src/manifest.js`, `engine/src/manifest-vocabulary.js` | section 1 |
| `README.md` | the `guides/ask-relay.md` row of the Docs table goes |
| `docs/guides/customizing.md` | `relay` leaves the Ports heading; the **relay** row and the `decisions-remote` row go. No link uses the heading's anchor |
| `docs/contributing/specs/driver.md` | the paragraph "A driven session in a repository that opts in to the relay…" goes. The paragraphs above it already say how the variable is passed and why it is never exported |
| `CONTRIBUTING.md` | "Inside a sandbox the gate needs two things…" becomes: "Inside a sandbox the gate needs a writable `$TMPDIR`." The `listen EPERM` sentence goes (P3) |
| `examples/README.md` | the `decisions-remote` row goes |
| `CHANGELOG.md` | below |

`CHANGELOG.md`, under `[Unreleased]`, first section. The 3.0.0 entries stay:

```markdown
### Breaking
- The ask relay is removed: `scripts/relay.sh`, its daemon, its Slack adapter and the `AskUserQuestion` hook. A background session's questions wait in the session's own prompt. A manifest that still holds `relay:` is refused: delete the key. Before you upgrade, stop the daemon with `scripts/relay.sh stop`. If you already upgraded, check that the pid in `<relay-home>/state/daemon.pid` is still `relay-daemon.js`, then kill it. Then revoke the Slack app's two tokens, delete the relay home (`<home>/.config/craft-relay`, or your `CRAFT_RELAY_HOME`) and unset `CRAFT_RELAY_HOME`. Restart the sessions that were open during the upgrade.

### Removed
- The `decisions-remote` example and its Slack escalation protocol.
```

The restart is there because an open session keeps the old hook list. Its hook file is gone, so the
hook fails with 127 and the prompt appears (P9): the question is not lost, but the session shows a hook error.

### 4. Rulings and doctrine

The owner's two dialog answers become two register lines, both `Ruled: with the recommendation.`
The decisions phase writes them. The ids below assume that no other line lands first.

| Line | Statement | Refused | Trade-off |
|---|---|---|---|
| R-834 | The ask relay is removed whole, with its hook, its launcher and its manifest key. | Remove the Slack binding only | `removal-extent -> whole-feature` |
| R-835 | The `decisions-remote` example and its Slack escalation protocol are removed. | Keep them, as they do not use the relay | `sibling-example -> remove-too` |

A line is superseded when its statement about the shipped tree is false after the change:

| Lines | After the change | Mark |
|---|---|---|
| R-743, R-747, R-750 to R-757, R-759 to R-766 | false: the subject is gone | append ` Superseded by R-834: the whole choice, as the ask relay is removed.` |
| R-758 | false | same mark |
| R-744, R-748 | already superseded by R-759 and R-758 | the pointer becomes R-834; the scope text stays, as the skill only re-points |
| R-745, R-746, R-749 | true: permission requests are not relayed, there is no Zulip adapter, no pending marker | none |
| R-295 to R-299 | false: the example is gone | append ` Superseded by R-835: the whole choice, as the example is removed.` |

That is 19 new marks and 2 re-pointed ones for R-834, and 5 new marks for R-835. Each new mark gets
its `DECISION-REVERSAL(R-N)` line. Live lines that cite a relay ruling or path in their basis
(R-802 cites `engine/src/relay/home.js` as a pattern) stay as written: R-811.

The doctrine changes in the commit of R-834. The relay lines hold no trade-off key, so the skill's
table applies its first row: "R-N becomes R-M", Rule kept.

| Entry | Citation today | After | Rule |
|---|---|---|---|
| D-7 | counter-case R-747 | counter-case R-834, same reason text | kept |
| D-15 | evidence R-749 | unchanged: R-749 stays live | kept |
| D-16 | evidence R-755 | R-834 | kept |
| D-17 | evidence R-757 | R-834 | kept |
| D-18 | evidence R-761, R-760 | R-834, once | kept |

Probe on the copy: `rulings-lint: 835 rulings — OK`, `doctrine-lint: 20 entries, 58 ruling
citations — OK`, no `DUE` and no `COUNTER` note.

The cost, stated plainly: R-834 says the relay is gone, not why the four principles hold. The trail
is one step longer: `grep 'Superseded by R-834' docs/contributing/RULINGS.md` gives the old lines.
Their ids cannot be written in the entry, because the lint reads every `R-NNN` there as a citation.

Each commit that appends a line bumps the rulings count in `README.md`.

### 5. Lessons

Deleting the files makes the six lessons below print `stale-evidence` (P7). `validation` emits
`LESSON-REVERIFY` for them, and the `lessons` phase makes the edits. The implementation parts do not
touch the lessons. The table is the expected verdict; the phase re-checks each one.

| Lesson | Verdict | Edit |
|---|---|---|
| 011 | re-verified | the 2 relay subjects, the 2 relay evidence paths and the "A third time" paragraph go; the `hooks/progress` evidence stays |
| 016 | re-verified | evidence becomes `scripts/ci.sh:43`, `adapters/pi/test/run.test.js:506-516` (a child raced against a deadline and released in a `finally`) and `test/run-ledger.test.js:669` (a deadline that kills the child); the Evidence section follows |
| 017 | re-verified | evidence `test/relay-bins.test.js` becomes `engine/bin/run-state.js`, an executable JavaScript file: a mode check on it under `engine/test` fails the mutation dry run. The same check on a shell hook passes there, so `test/hooks.test.js` does not reproduce the event; `engine/stryker.conf.json:6` stays |
| 019, 021, 022 | retired | `status: retired`; body and evidence stay as the record. No surviving file reproduces the event |
| 015 | re-verified | `engine/test/manifest.test.js:4019` is right today, and shifts because rows above it change: re-anchor it on the test "Given tool names 12x apart in length…", in the frontmatter and in the body |
| 018 | re-verified | its evidence resolves; the README edit is below line 230, so the line holds |

No lesson file is deleted, so the README lessons count stays at 31.

### 6. Order

```
 decisions:       R-834 + marks + doctrine + README count   ─ one commit
                  R-835 + marks + README count              ─ one commit
                  one commit per adopted row below, each with its README count
 implementation:  a. manifest refusal (red test first), customizing.md relay row, changelog
                  b. hook binding, relay source, bins, launcher, tests, guide, spec, driver.md, CONTRIBUTING.md
                  c. example, its catalogue rows, changelog line
 lessons:         section 5
 squash:          feat(relay)!: ...
```

Part a stands alone: `ask-hook-main.js` reads `relay-opt-in.js` itself, not `validateManifest`.
Part b cannot be split by layer: `test/ask-relay-guide.test.js` ties the guide to the code, and the
living-corpus pin ties the spec page to the test. Each part ends on a green gate.

The hook of the session that makes this change comes from the main checkout, not from this tree, so
part b cannot break the run.

## Decision candidates

The scope (R-834, R-835) is settled by the owner and has no row.

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | What a leftover `relay:` gets | (a) its own message naming the remedy; (b) the generic `unknown top-level key: relay`, as `adr` gets | **(a)** | (b) reads like a typo to someone whose manifest was valid in 3.0.1. Trade-off: leftover-key -> targeted-refusal. Basis: BRIEF(a clear refusal on the paths.adr precedent), PATTERN(engine/src/manifest.js). |
| 2 | Which relay lines the removal supersedes | (a) those whose statement becomes false; (b) all 24; (c) only those whose paths survive | **(a)** | (b) marks three lines that stay true, and takes from D-15 the evidence that fits it. (c) leaves live lines that describe a deleted program. The last removal marked the lines whose subject went (R-735). Trade-off: removed-subject-ruling -> supersede-when-false. Basis: R-734, R-735, DOCTRINE(D-9). |
| 3 | What D-7, D-16, D-17 and D-18 cite | (a) R-834, Rule kept; (b) withdraw the entries; (c) keep the old lines live so the citations hold | **(a)** | (b) drops principles the owner did not revoke. (c) contradicts row 2 for the lint's sake. The skill's table already gives (a). Trade-off: citation-of-a-superseded-line -> cite-the-superseding-line. Basis: R-734, PATTERN(skills/decisions/SKILL.md). |
| 4 | Lessons 019, 021 and 022, whose whole evidence goes | (a) retire them; (b) re-anchor them on other code that looks alike | **(a)** | A lesson is bound to a path that reproduces its event, and none is left. (b) would cite code where the trap never happened. The cost: three valid rules are no longer injected. Trade-off: lesson-without-evidence -> retire. Basis: PATTERN(skills/lessons/SKILL.md), PATTERN(docs/guides/lessons.md). |
| 5 | Where the by-hand steps for a consumer live | (a) the changelog entry; (b) a stub guide in place of `ask-relay.md` | **(a)** | (b) keeps a page about a feature that is gone, and someone has to delete it later. Trade-off: removal-steps -> changelog-entry. Basis: R-740, PATTERN(CHANGELOG.md). |

## Test strategy

**New rows, red first.**

| File | Row |
|---|---|
| `engine/test/manifest.test.js` | for `slack`, `null`, a list and a mapping: `deepStrictEqual` of `errors` to the one removal message. Replaces the acceptance row and the four refusal rows at 2607-2627 |
| `engine/test/manifest.test.js` | key `constructor` gives `unknown top-level key: constructor`; it kills an `in` lookup. The existing `adr` row pins R3 |
| `test/manifest-lint.test.js` | `relay: slack` through the wrapper: exit 2 and the message. Replaces the three rows; `lintText` stays and its temp prefix loses `relay` |

**Rows that change.**

| File | Edit |
|---|---|
| `test/hooks.test.js` | the `PreToolUse` `deepStrictEqual` keeps the `Bash` entry only, and its title follows. This row and the event-key row pin that nothing binds `AskUserQuestion`, so the binding count row goes, with `TOOL_EVENTS`, `bindsTool` and its row, `askHookCommand` and its two rows |
| `test/craft-root-shim.test.js` | the count for `hooks/hooks.json`: 4 becomes 3 |
| `test/living-corpus.test.js` | the `specs/relay.md` entry goes |
| `test/boundary-prose.test.js` | the ask-relay row goes with `askRelayGuide`, `RUN_IT_START` and `EDGE_BEHAVIOUR_START`; `TO_END` has other users. The claim was about a relayed question. That `cross` prints the run-key stays pinned by `test/run-ledger-cross.test.js` |
| `engine/test/pipeline-resolve-main.test.js` | the row "with and without relay: slack" goes: its subject is an accepted key |

**Checks on the whole tree.**

- R1 and R5: `git grep -niE 'relay|slack'` outside the dated docs, `CHANGELOG.md`, `RULINGS.md`,
  `.claude/craft-metrics.md` and `docs/contributing/lessons/` gives only the new refusal, its tests
  and the verb "relay" (`BACKLOG.md`, `telemetry.md`, `skills/run/SKILL.md`, `metrics-emit-main.js`,
  `run-record.test.js`, `run-ledger.test.js`, the Codex differential test). A one-time check, not a test.
- R4: `git diff --no-ext-diff --stat` against the base shows no driver file but `specs/driver.md`.
- `test/examples-lint.test.js` checks the examples catalogue both ways.
- The CI link check, run locally with the CI arguments, stays at 0 errors.
- Mutation on the changed hunk of `engine/src/manifest.js` only.

## Out of scope

- A release or a version bump: the owner holds it.
- A targeted message for the removed `adr` key: it is refused today, and this change does not touch it.
- A top-level key check in `pipeline-resolve`: no key has one, and `manifest-lint` runs before it.
- Stopping a live daemon, deleting a relay home or revoking a token: the machine owner does it by hand.
- Any replacement channel for a background session's questions.
