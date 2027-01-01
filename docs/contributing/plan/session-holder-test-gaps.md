# Plan — session holder test gaps

> Source: design doc `docs/contributing/design/session-holder-test-gaps.md` · Rulings R-953, R-954, R-955, R-956
> One part, tests only. No line of engine/src or scripts changes: the code is right today, its tests are short.

```
 break 2  engine falls back to any phase ──> new unit test            engine/test/run-state.test.js
 break 3  shell drops the SESSION: token ──> new HOLDER_PARITY row    test/run-ledger-cross.test.js
 break 4  shell falls back to any phase  ──> new FOREIGN_HOLDERS row  test/run-ledger-cross.test.js
```

| Design requirement | Where |
|---|---|
| 1, 2, 4: each break fails exactly one new test | Part 1, step 4 |
| 3: the new tests pass on the unchanged source | Part 1, steps 1 to 3 |
| 5: no source, eval or backlog change | Part 1, step 5 |

## Part 1 — pin the holder check on both readers

### Context

Files edited, and nothing else:

- `engine/test/run-state.test.js`
- `test/run-ledger-cross.test.js`

The rule under test: the session that holds a run is the last `SESSION:` record of phase `resolve`. A
`SESSION:` line under any other phase never counts. Two readers apply it, read-only here:

- engine: engine/src/run-state.js:278-279, `sessionRecords`, behind `sessions` and `lastSession`.
- shell: scripts/run-ledger.sh:497, in `require_holding_session`, through `last_record` (:476).

Public surface: no new exported symbol. No new helper, fixture or table. No existing test changes.

Line numbers below are those before any edit.

**Addition A**, in `engine/test/run-state.test.js`. Insert after line 724, the `});` that closes "Given a
SESSION line of another phase after the holder, …", and before the blank line 725. Start with a blank line:

```js

test('Given a SESSION line of another phase and none of phase resolve, when deriveRunState runs, then sessions is empty and lastSession is null', () => {
  const sut = deriveRunState;

  const result = sut([forgedSessionLine(SESSION_64)], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.sessions, []);
  assert.equal(result.state.lastSession, null);
});
```

Names it uses, all in that file: `deriveRunState(lines, runId, resolution)` (import, :13), `RUN_ID` = `'demo'`
(:16), `NO_AWAITING_RESOLUTION` (:558), `SESSION_64` = 64 times `f` (:624), `forgedSessionLine(id)` =
`demo review SESSION: <id>` (:713). Keep `SESSION_64`: a malformed id gives `null` on the broken code too, so
the test would prove nothing.

**Addition B**, in `test/run-ledger-cross.test.js`. New last row of `HOLDER_PARITY` (:203), after line 210, the
row 'names another session under a phase that starts with resolve', before the `];` of line 211:

```js
  { title: 'holds a later resolve record that is no SESSION line', lines: [sessionLine(YIELDER_ID), 'demo resolve RESOLVE: none'] },
```

The loop at :213 asserts `(exit status === 0) === (lastSession === YIELDER_ID)`.

**Addition C**, in `test/run-ledger-cross.test.js`. New last row of `FOREIGN_HOLDERS` (:166), after line 172, the
row 'the lost session is named again under another phase', before the `];` of line 173:

```js
  { title: 'only another phase names the caller', lines: [forgedSessionLine(YIELDER_ID)], id: YIELDER_ID },
```

The loop at :175 asserts exit 3, `not held by this session` on stderr, no crossing line and no claim.

Names B and C use, all in that file: `YIELDER_ID` (:149), `sessionLine(id)` = `demo resolve SESSION: <id>`
(:151), `forgedSessionLine(id)` = `demo review SESSION: <id>` (:152). Both loops append `SPLIT_LINE` (:153)
themselves: do not put it in a row.

**The three breaks.** They go in the throwaway copy only, never in this tree.

Breaks 3 and 4 both act on line 497 of scripts/run-ledger.sh, break 2 on line 279 of engine/src/run-state.js.

```js
// break 2 replaces this line
  records.filter(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX));
// with
  records.some(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX))
    ? records.filter(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX))
    : records.filter(({ record }) => record.startsWith(SESSION_PREFIX));
```

```bash
# breaks 3 and 4 act on this line
  record="$(last_record "$run_id" "$SESSION_PHASE" 'SESSION:')"
# break 3 replaces it with
  record="$(last_record "$run_id" "$SESSION_PHASE")"
# break 4 keeps it and adds one line after it
  [ -n "$record" ] || record="$(last_record "$run_id" "$ANY_PHASE_PATTERN" 'SESSION:')"
```

**Traps**

- On macOS a bare `mktemp -d` ignores `TMPDIR` and fails in the sandbox. Use `mktemp -d "$TMPDIR/holder.XXXXXX"`.
- Shell redirections into this tree fail in the sandbox. Edit the two files with the edit tool.
- A signed `git commit` fails in the sandbox, because gpg is hidden. `git add` can fail there too, on
  `index.lock`. Stage the two paths by name, then commit; run with the sandbox off only the command it refused. Never turn signing off, never use `commit -am`.

### TDD steps

The code is right today, so each new test is green on arrival: three GUARD entries, no RED and no GREEN. The
red proof is the replay of step 4, in a throwaway copy.

1. GUARD — Addition A. Passes because `sessionRecords` keeps phase `resolve` only, so a lone `review` line
   gives `[]` and `null`. `(cd engine && node --test test/run-state.test.js)`: 73 pass, 0 fail.
2. GUARD — Addition B. Passes because `last_record` is given the `'SESSION:'` token and skips the later
   `RESOLVE: none` record: the shell exits 0 and the engine names the caller.
3. GUARD — Addition C. Passes because `last_record` is given phase `resolve`, finds nothing, and the caller is
   refused. `node --test test/run-ledger-cross.test.js`: 60 pass, 0 fail.
4. Red proof, by replay. Write this script to a file under `$TMPDIR`, outside the repository, as `replay.mjs`.
   It applies one break at a time to the copy, runs the test file, restores the source, and prints the failures.

   ```js
   import { spawnSync } from 'node:child_process';
   import { readFileSync, writeFileSync } from 'node:fs';
   import { join } from 'node:path';

   const copy = process.argv[2];
   const ENGINE = { file: 'engine/src/run-state.js', cwd: 'engine', test: 'test/run-state.test.js' };
   const SHELL = { file: 'scripts/run-ledger.sh', cwd: '.', test: 'test/run-ledger-cross.test.js' };
   const FILTER = '  records.filter(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX));';
   const HOLDER = `  record="$(last_record "$run_id" "$SESSION_PHASE" 'SESSION:')"`;
   const BREAKS = [
     { name: 'none, engine', ...ENGINE, line: FILTER, broken: [FILTER] },
     { name: 'none, shell', ...SHELL, line: HOLDER, broken: [HOLDER] },
     { name: '2', ...ENGINE, line: FILTER, broken: [
       '  records.some(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX))',
       '    ? records.filter(({ phase, record }) => phase === RESOLVE_PHASE && record.startsWith(SESSION_PREFIX))',
       '    : records.filter(({ record }) => record.startsWith(SESSION_PREFIX));',
     ] },
     { name: '3', ...SHELL, line: HOLDER, broken: ['  record="$(last_record "$run_id" "$SESSION_PHASE")"'] },
     { name: '4', ...SHELL, line: HOLDER, broken: [
       HOLDER,
       `  [ -n "$record" ] || record="$(last_record "$run_id" "$ANY_PHASE_PATTERN" 'SESSION:')"`,
     ] },
   ];

   for (const { name, file, cwd, test, line, broken } of BREAKS) {
     const path = join(copy, file);
     const source = readFileSync(path, 'utf8');
     const lines = source.split('\n');
     if (lines.filter((text) => text === line).length !== 1) throw new Error(`break ${name}: line not found once in ${file}`);
     writeFileSync(path, lines.flatMap((text) => (text === line ? broken : [text])).join('\n'));
     const run = spawnSync('node', ['--test', '--test-reporter=tap', test], { cwd: join(copy, cwd), encoding: 'utf8' });
     writeFileSync(path, source);
     const report = run.stdout.split('\n').filter((text) => /^\s*not ok |^# (pass|fail) /.test(text));
     console.log([`break ${name}: exit ${run.status}`, ...report].join('\n'));
   }
   ```

   Then, from the worktree root, in one shell call:

   ```bash
   set -eu
   copy="$(mktemp -d "$TMPDIR/holder.XXXXXX")"
   git archive HEAD | tar -x -C "$copy"
   cp engine/test/run-state.test.js "$copy/engine/test/run-state.test.js"
   cp test/run-ledger-cross.test.js "$copy/test/run-ledger-cross.test.js"
   ln -s "$PWD/engine/node_modules" "$copy/engine/node_modules"
   node "$TMPDIR/replay.mjs" "$copy"
   ```

   Expected, measured while planning with the three additions in place:

   | Break | Exit | Pass / fail | The one failing test |
   |---|---|---|---|
   | none, engine | 0 | 73 / 0 | |
   | none, shell | 0 | 60 / 0 | |
   | 2 | 1 | 72 / 1 | Given a SESSION line of another phase and none of phase resolve, … |
   | 3 | 1 | 59 / 1 | Given a ledger that holds a later resolve record that is no SESSION line, … |
   | 4 | 1 | 59 / 1 | Given a split boundary where only another phase names the caller, … |

   Any other result, a second failure included, is a blocker: report it, do not adjust a test to fit.
5. REFACTOR — none. Check that `git status --short` lists the two test files and nothing else.

Report the five result rows in the final message.

### Gate

```bash
(cd engine && node --test test/run-state.test.js) && node --test test/run-ledger-cross.test.js && bash scripts/static-lints.sh
```

### Commit

`test(run): pin the holder check on both readers`
