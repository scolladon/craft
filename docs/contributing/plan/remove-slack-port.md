# Plan — remove-slack-port

> Source: design doc `docs/contributing/design/remove-slack-port.md` · Rulings `R-834 to R-840`
>
> The plan is the implementation script AND the knowledge handoff. Part agents start with zero
> context: whatever a part block omits is paid later as agent rediscovery. `plan-lint.sh` enforces
> the schema below — the plan phase cannot close without it.

## Sizing rules

- Every part costs a full agent lifecycle, so it must earn it. No standalone test-only part for
  feature code. Test-infra-only and docs-only parts are standalone.
- A part lands in ~100 tool calls: at most ~5 RED→GREEN cycles and 6 files in `### Context`. A
  backticked path there is a file the part creates or edits. Read-only and deleted paths are in
  plain text; the deletion lists are exact `git rm` commands in the TDD steps.

## Shape

```
 1 refuse the key ──▶ 2 unbind the hook ──▶ 3 delete the relay ──▶ 4 delete the example
   manifest.js          hooks.json            58 files, docs,        2 files, 2 catalogue
   customizing.md                             changelog              rows, changelog line
```

| # | Part | Requirements | Needs |
|---|---|---|---|
| 1 | Refuse a leftover `relay` key | R2, R3 | — |
| 2 | Unbind the ask hook | R1 | — |
| 3 | Delete the relay and its docs | R1, R4, R5, R8 | 1 (removes an import), 2 (removes the binding) |
| 4 | Delete the remote decisions example | R5 | 3 (the deleted guide names the example) |

Parts run one after the other, on one working tree.

- The design's part b is parts 2 and 3 here: it edits 8 files, over the limit of 6. The binding is
  the one piece that separates cleanly. No kept or deleted test reads hooks/hooks.json except the
  two that part 2 edits. The guide, the spec page, the source and their tests stay together.
- The changelog entry lands in part 3, not in part 1: it becomes true there, and part 1 is at 6 files.
- Two files are in two parts, on purpose. `customizing.md`: part 1 owns the key's row, part 4 the
  example's row. `CHANGELOG.md`: part 3 writes the breaking entry, part 4 the example's line.

**Already done, do not redo:** the rulings, their `Superseded by` marks, the doctrine citations and
the README rulings count (design section 4).

**Not in any part:** the lessons edits of design section 5. The `lessons` phase makes them, after
validation. Do not touch docs/contributing/lessons/.

Every edit and every step result below was run on a throwaway copy of the tree.

## Rules for every part

- Work in the worktree only. Edit files with the Edit and Write tools. `git rm`, `git add`,
  `git commit` and the gate need the sandbox bypass.
- **Full gate:** `nice -n 19 bash scripts/ci.sh`, alone in its Bash call, with the sandbox bypass and
  a 600000 ms timeout. Until part 3 deletes them, the relay tests listen on sockets: without the
  bypass they fail with `EPERM` or hang. Send the output to a file under `$TMPDIR` and read back the
  failing lines only (`grep -E '^not ok|^# fail|^ci:' <file>`). Run it once per part, just before the
  commit, with the part's files staged. Commit only on exit 0.
- **Known flake, parts 1 and 2 only:** the SIGTERM row of engine/test/relay/relay-daemon.bin.test.js.
  If it is the only red row, run the gate again.
- While iterating, run only the touched test files. One heavy command at a time.
- Git: write each path and commit literally, no shell variable. Stage explicit paths, never `-A` or
  `-a`. Pass `--no-ext-diff` to every `git diff` and `git show`.
- A commit title that holds `!` goes in a file outside the tree: write it under `$TMPDIR` with the
  Write tool, then `git commit -F <file>`. One line, no body, no trailer.
- No phase, part, ruling, requirement or design reference in source or tests. No AI trace anywhere.
- Test titles are `Given …, when …, then …`. The subject is `sut`. Body: arrange, act, assert.
- A `GUARD` test passes when it is read or written. Never break code to see it fail.
- Never touch: scripts/driver-state.sh, engine/src/driver-state*.js, BACKLOG.md, the other design and
  plan docs, the 3.0.0 and older changelog entries, docs/contributing/RULINGS.md, DOCTRINE.md, a
  relay home or a running daemon.
- Files that only use the verb "relay" stay as they are: BACKLOG.md, specs/telemetry.md,
  skills/run/SKILL.md, engine/src/observability/metrics-emit-main.js, test/run-record.test.js,
  test/run-ledger.test.js (its hit is "BareLayout"), adapters/codex/test/hook-trust-differential.test.js.

## Part 1 — Refuse a leftover relay key

### Context

The manifest key `relay` was valid in 3.0.1. It becomes a removed key with its own message, whatever
its value. Every other unknown key keeps `unknown top-level key: <key>`. `TOP_KEYS` has one reader,
`validateManifest`. No symbol is exported: the two new names are internal to the module, so no
barrel, API report or registry changes.

- `engine/src/manifest.js`
  - line 31: the import of `relayProblem` and `RELAY_KEY` from ./relay-opt-in.js.
  - lines 118-131: `RENAMED_PATHS` and `checkRenamedPaths`, the pattern to follow. The new code goes
    right after `checkRenamedPaths`, before `const SAFE_REPO_PATH`.
  - lines 383-391: `validateRelay` and its doc comment.
  - lines 592-594: the `!TOP_KEYS.has(key)` branch of `validateManifest`.
  - lines 637-639: `case RELAY_KEY`.
- `engine/src/manifest-vocabulary.js`, line 10: `'relay'` ends the last line of `TOP_KEYS`.
- `engine/test/manifest.test.js`
  - lines 2597-2605: the `adr` row, unchanged. It pins the generic message.
  - lines 2607-2628: the acceptance row and the `for` loop with its four refusal rows, to replace.
  - `ALWAYS_EXISTS` and `validateManifest` are already in scope.
- `test/manifest-lint.test.js`
  - lines 292-301: `lintText(text)`. It stays. Its `mkdtempSync` prefix `relay-lint-` becomes
    `manifest-lint-`.
  - lines 303-318: the three relay rows at the end of the file, to replace with one.
- `engine/test/pipeline-resolve-main.test.js`, lines 1400-1411: the last test of the file, about a
  manifest with and without the key. It goes: its subject is an accepted key. Its helpers
  (`makeCaptureIo`, `writeTmp`) have many other users and stay.
- `docs/guides/customizing.md`
  - line 211: the heading `### Ports (cross-cutting) — …` loses `relay ·`. No link uses its anchor and
    no test pins it.
  - line 221: the table row that starts with `| **relay** *(Tier 0)*` goes.

Read-only: engine/src/relay-opt-in.js stays until part 3, because engine/src/ask-hook-main.js still
imports it. The run skill calls manifest-lint before pipeline-resolve, which checks no top-level key;
leave that as it is.

A lesson cites engine/test/manifest.test.js:4019. That line moves with this part. The lessons phase
re-anchors it.

### TDD steps

1. **RED** — in `engine/test/manifest.test.js`, replace lines 2607-2628 with:

   ```js
   const RELAY_REMOVED = 'relay is removed: craft no longer ships the ask relay, delete the key';

   for (const [label, value] of [
     ['slack', 'slack'],
     ['null', null],
     ['a list', ['slack']],
     ['a mapping', { channel: 'x' }],
   ]) {
     test(`Given relay ${label}, when validateManifest runs, then the only error says the key is removed`, () => {
       const sut = validateManifest;

       const result = sut({ relay: value }, { fileExists: ALWAYS_EXISTS });

       assert.deepStrictEqual(result.errors, [RELAY_REMOVED]);
     });
   }
   ```

   Expected failure, 4 rows: `slack` gives no error at all; the three others give
   `relay must be the string slack`.
2. **RED** — in `test/manifest-lint.test.js`, replace the three relay rows with:

   ```js
   test('Given a manifest with relay: slack, when lint runs, then it exits 2 and says the key is removed', () => {
     const r = lintText('---\nrelay: slack\n---\n# W\n');
     assert.strictEqual(r.status, 2);
     assert.ok(r.output.includes('relay is removed: craft no longer ships the ask relay, delete the key'), r.output);
   });
   ```

   Expected failure: the status is 0, because the value is valid today.
3. **GUARD** — in `engine/test/manifest.test.js`, after the loop. It passes today, because the generic
   branch handles `constructor`. It keeps an `in` lookup out of the next step.

   ```js
   test('Given a manifest carrying a constructor key, when validateManifest runs, then the only error is the unknown top-level key', () => {
     const sut = validateManifest;

     const result = sut({ constructor: 1 }, { fileExists: ALWAYS_EXISTS });

     assert.deepStrictEqual(result.errors, ['unknown top-level key: constructor']);
   });
   ```

4. Remove the last test of `engine/test/pipeline-resolve-main.test.js`, with the blank line before it.
5. **GREEN** — in `engine/src/manifest.js`, add before `const SAFE_REPO_PATH`:

   ```js
   const REMOVED_TOP_KEYS = Object.freeze({
     relay: 'craft no longer ships the ask relay, delete the key',
   });

   /**
    * Name the remedy for a removed top-level key: the generic message reads like a typo.
    * @param {string} key
    * @returns {string}
    */
   function unknownTopKeyProblem(key) {
     if (Object.hasOwn(REMOVED_TOP_KEYS, key)) return `${key} is removed: ${REMOVED_TOP_KEYS[key]}`;
     return `unknown top-level key: ${key}`;
   }
   ```

   The branch in `validateManifest` becomes `errors.push(unknownTopKeyProblem(key));`. Delete the
   import, `validateRelay` with its comment, and its `case`. Delete `'relay'` from `TOP_KEYS`.
6. **REFACTOR** — edit the heading and the row of `docs/guides/customizing.md`. Check that
   `grep -n relay engine/src/manifest.js engine/src/manifest-vocabulary.js` gives only the
   `REMOVED_TOP_KEYS` line.

While iterating:

```bash
(cd engine && node --test test/manifest.test.js test/pipeline-resolve-main.test.js)
node --test test/manifest-lint.test.js
```

### Gate

`nice -n 19 bash scripts/ci.sh` — see "Rules for every part". The relay's own tests stay green: the
relay reads its opt-in from engine/src/relay-opt-in.js, not from `validateManifest`.

### Commit

`feat(manifest)!: refuse a leftover relay key and name the remedy` (through `git commit -F`)

## Part 2 — Unbind the ask hook

### Context

The plugin stops binding `AskUserQuestion`. The session's own prompt then handles the question. The
hook of the session that runs this change comes from another checkout, so this edit cannot break it.

- `hooks/hooks.json`, lines 11-16: the second entry of `PreToolUse` goes, with the comma that ends
  line 10. The `Bash` entry and the other events stay byte-identical.
- `test/hooks.test.js`
  - lines 753-768: the row that pins the whole `PreToolUse` list.
  - lines 770-790: `TOOL_EVENTS`, the comment on tool matchers, `bindsTool`, the "exactly one tool
    event binding" row and the `bindsTool` row. No other user.
  - lines 816-838: `askHookCommand` and its two rows. No other user.
  - Keep `readHooksConfig`, `registeredCommand`, `expandHookCommand`, `withSpacedRoots`,
    `assertExecutableFile`, `REGISTERED_HOOKS` (lines 677-715) and the loop at lines 792-814: the three
    other hooks use them.
  - lines 743-751: the event-key row, unchanged. With the first row it pins that nothing binds
    `AskUserQuestion`, which is why the count row can go.
- `test/craft-root-shim.test.js`, line 16: the pinned count of shimmed invocations in the hook file.

Read-only: engine/bin/ask-hook.js is unbound after this part and is deleted by part 3. Its own tests
do not read the hook file and stay green. hooks/progress/register.tsx and its test name
`AskUserQuestion` for the status line: that is another feature, leave it.

### TDD steps

1. **RED** — in `test/hooks.test.js`, retitle the row at line 753 to
   `Given hooks/hooks.json, when parsed, then PreToolUse binds Bash to the git hook and nothing else`
   and keep only the `Bash` element in its `deepStrictEqual`. Expected failure: the parsed list holds a
   second element, matcher `AskUserQuestion`.
2. **RED** — in `test/craft-root-shim.test.js`, line 16, `count: 4` becomes `count: 3`. Expected
   failure: the file holds 4 shimmed invocations.
3. **GREEN** — delete the second `PreToolUse` entry of `hooks/hooks.json`. Now the "exactly one tool
   event binding" row and the two `askHookCommand` rows have no subject: delete them with
   `TOOL_EVENTS`, its comment, `bindsTool`, the `bindsTool` row and `askHookCommand`.
4. **REFACTOR** — check that `grep -nE 'TOOL_EVENTS|bindsTool|askHook|AskUserQuestion' test/hooks.test.js`
   gives nothing, and that `git diff --no-ext-diff hooks/hooks.json` shows 6 lines deleted and none
   added (the closing brace moves up, so git shows no comma change).

While iterating: `node --test test/hooks.test.js test/craft-root-shim.test.js`. Expected at the end:
150 pass, 0 fail.

### Gate

`nice -n 19 bash scripts/ci.sh` — see "Rules for every part".

### Commit

`feat(hooks)!: stop routing AskUserQuestion to the ask relay` (through `git commit -F`)

## Part 3 — Delete the relay and its docs

### Context

58 files go: 28 source files, 28 test files, the guide and the spec page. The exact list is the
`git rm` command of the TDD steps. No kept module imports a deleted one. The deletion cannot be split
by layer: test/ask-relay-guide.test.js reads the guide, and the corpus pin reads the spec page. Six
kept files change:

- `test/living-corpus.test.js`, line 38: the entry docs/contributing/specs/relay.md of `EXPECTED` goes.
  The set is pinned both ways.
- `test/boundary-prose.test.js`
  - line 384: `askRelayGuide`. The file reads the guide when it loads, so this line must go with it.
  - lines 397-398: `RUN_IT_START` and `EDGE_BEHAVIOUR_START`. No other user.
  - lines 573-578: the ask-relay guide row.
  - Keep `TO_END`, `sliceProse`, `GUIDE_DIR` and `assertIncludesAll`: other rows use them. That the
    ledger's cross call prints the run-key stays pinned by test/run-ledger-cross.test.js.
- `docs/contributing/specs/driver.md`, lines 33-39: the paragraph that opens with "A driven session in
  a repository that opts in to the relay" goes, with one blank line. The paragraph above it, about
  never exporting the variable, and the next heading, `## State dir layout`, stay as they are.
- `CONTRIBUTING.md`, lines 30-32: the sandbox sentence of "The local gate".
- `README.md`, line 319: the row of the Docs table for the ask-relay guide. No count of the README
  changes: guides and specs are not counted.
- `CHANGELOG.md`: the entry goes under `## [Unreleased]` (line 8), before its `### Added`. The 3.0.0
  entries that announced the relay stay.

Expected noise, not a defect: once the files are gone, lesson-lint prints
`craft-lessons: stale-evidence …` notes for lessons 011, 016, 017, 019, 021 and 022. It still exits 0
and the gate stays green. The lessons phase clears them. Do not chase them.

After this part no test listens on a socket, and the known flake is gone.

### TDD steps

1. **RED** — delete line 38 of `test/living-corpus.test.js`, then run
   `node --test test/living-corpus.test.js`. Expected failure: the script still emits the relay spec
   page, because the page exists, so the set has one entry too many.
2. In `test/boundary-prose.test.js`, delete the row, the two constants and `askRelayGuide`. The other
   rows stay green.
3. **GREEN** — delete the files, with the sandbox bypass:

   ```bash
   git rm -r engine/src/relay engine/test/relay engine/src/relay-opt-in.js engine/src/ask-hook-main.js engine/bin/relay-daemon.js engine/bin/relay-hook.js engine/bin/relay-session.js engine/bin/ask-hook.js scripts/relay.sh engine/test/ask-hook-main.test.js engine/test/ask-hook.bin.test.js engine/test/relay-opt-in.test.js test/relay-bins.test.js test/ask-relay-guide.test.js docs/guides/ask-relay.md docs/contributing/specs/relay.md
   ```

   Check that `git diff --no-ext-diff --cached --diff-filter=D --name-only | wc -l` gives 58, and that
   no empty engine/src/relay or engine/test/relay directory is left.
4. Edit the docs:
   - `docs/contributing/specs/driver.md`: delete the paragraph.
   - `README.md`: delete the row.
   - `CONTRIBUTING.md`: the text from "Inside a sandbox" to "`listen EPERM`." becomes
     "Inside a sandbox the gate needs a writable `$TMPDIR`."
   - `CHANGELOG.md`: insert this text, byte for byte, between `## [Unreleased]` and `### Added`, one
     blank line on each side:

   ```markdown
   ### Breaking
   - The ask relay is removed: `scripts/relay.sh`, its daemon, its Slack adapter and the `AskUserQuestion` hook. A background session's questions wait in the session's own prompt. A manifest that still holds `relay:` is refused: delete the key. Before you upgrade, stop the daemon with `scripts/relay.sh stop`. If you already upgraded, check that the pid in `<relay-home>/state/daemon.pid` is still `relay-daemon.js`, then kill it. Then revoke the Slack app's two tokens, delete the relay home (`<home>/.config/craft-relay`, or your `CRAFT_RELAY_HOME`) and unset `CRAFT_RELAY_HOME`. Restart the sessions that were open during the upgrade.
   ```

   The text starts at column 0 in the file. The indent above belongs to this list.
5. **GUARD** — `node --test test/living-corpus.test.js test/boundary-prose.test.js`: 61 pass, 0 fail.
   `bash scripts/readme-drift.sh` passes: no counted file moved.
6. **REFACTOR** — leftovers. This command must give only the verb-only files listed in the rules, the
   refusal of part 1 with its tests, and the example that part 4 deletes with its two catalogue rows:

   ```bash
   git grep -niE 'relay|slack' -- . ':!docs/contributing/design' ':!docs/contributing/plan' ':!CHANGELOG.md' ':!docs/contributing/RULINGS.md' ':!.claude/craft-metrics.md' ':!docs/contributing/lessons'
   ```

   Then check the links, as CI does. 0 errors expected:

   ```bash
   lychee --offline --include-fragments --no-progress --exclude-path engine/node_modules --exclude '/docs/contributing/adr/' './**/*.md'
   ```

7. Check that `git diff --no-ext-diff --stat main` shows no driver file but the driver spec page.

### Gate

`nice -n 19 bash scripts/ci.sh` — see "Rules for every part". Run it after the `git rm`: the gate finds
test files on disk.

### Commit

`feat(relay)!: remove the ask relay` (through `git commit -F`)

## Part 4 — Delete the remote decisions example

### Context

An example-only and docs-only part, with no source or test delta. Two files go:
examples/decisions-remote/workflow.md and examples/.claude/workflow/slack-escalation.md. The second
one is used by the first only. The four other files of examples/.claude/workflow/ stay.

- `examples/README.md`, line 33: the row that starts with `| — | **decisions → Slack**` goes. It has no
  index number, so nothing is renumbered.
- `docs/guides/customizing.md`: the row that starts with `| decisions → Slack (remote escalation)` goes
  (line 482 before part 1, 481 after it).
- `CHANGELOG.md`: a `### Removed` section under `## [Unreleased]`, right after the `### Breaking`
  section of part 3 and before `### Added`. The 1.1.0 entry that announced the example stays.

Read-only: test/examples-lint.test.js checks the catalogue against the directories both ways: every
example directory has a linked row, and every linked row has a directory. The dated design and plan docs
of the example stay; they name it in code spans, not in links.

### TDD steps

1. **GUARD** — `node --test test/examples-lint.test.js` passes before the change: 5 rows. It needs no new
   row, because it derives both sides from the tree. A row left behind, or a directory left behind, fails
   it.
2. Delete the two files, with the sandbox bypass:

   ```bash
   git rm -r examples/decisions-remote examples/.claude/workflow/slack-escalation.md
   ```

3. Delete the two catalogue rows, in `examples/README.md` and `docs/guides/customizing.md`.
4. Add to `CHANGELOG.md`, at column 0, one blank line on each side:

   ```markdown
   ### Removed
   - The `decisions-remote` example and its Slack escalation protocol.
   ```

5. **GUARD** — `node --test test/examples-lint.test.js`: 5 pass, 0 fail. The two one-time checks of part 3
   step 6 again: the `git grep` now gives only the verb-only files and the refusal with its tests, and
   lychee gives 0 errors.

### Gate

`nice -n 19 bash scripts/ci.sh` — see "Rules for every part".

### Commit

`docs(examples): remove the decisions-remote example`
