# Plan — opencode-guard-fail-loud

> Source: design doc `docs/contributing/design/opencode-guard-fail-loud.md` · Rulings R-911 to R-915
> One part. The module, its unit tests and the plugin-level test land together.

## Decisions taken by this plan

- **Plugin test in the existing file.** engine/test/mutation-config.test.js refuses a stryker test file
  that has no matching mutated source. A new test file could not be listed there, so its kills would
  not count. engine/stryker.conf.json does not change.
- **The `.ts` import needs no flag.** Checked on Node 22.18.0 (the lowest supported) and 22.22.3: the
  file loads and prints no warning. CI asks for Node 22.
- **Documentation has no part.** The documentation phase edits gate.md, opencode-poc-record.md,
  BACKLOG.md and CHANGELOG.md, as the design lists.
- **Public surface: none added.** `commandFromToolEvent` is removed. Only the module and its own test
  file use it. The new constants and helpers are internal: do not export them.

Requirements 1 to 6 are all delivered by Part 1.

## Part 1 — Refuse a shell call the guard cannot read

### Context

Files edited, all repo-relative:

- `adapters/opencode/src/git-guard-adapter.js`
- `adapters/opencode/test/git-guard-adapter.test.js`
- `adapters/opencode/plugins/git-guard.ts` (comment only)

Current module: it imports `gitGuardPredicate` from ./git-guard-predicate.js and exports two functions.

```js
export function commandFromToolEvent(input, output) {
  return output?.args?.command ?? input?.args?.command ?? '';
}
export function decideGuard(input, output, guard = gitGuardPredicate) {
  return guard(commandFromToolEvent(input, output));
}
```

The signature of `decideGuard` does not change. It returns `{ block: boolean, reason?: string }`. The
shared predicate answers `block: false` for an empty string and for a value that is not a string:
that is the hole.

The plugin exports `GitGuardPlugin`, an async function that returns
`{ 'tool.execute.before': async (input, output) => … }`. The hook throws `new Error(v.reason)` when the
verdict blocks. Its code stays as it is.

Current test file: a `commandFromToolEvent()` describe (5 tests), then a
`decideGuard() — composition of extraction + predicate` describe (4 tests).

Traps:

- No ruling, phase, part or backlog id in a comment or a test title: test/source-hygiene.test.js
  refuses them.
- Do not edit the shared engine predicate, a sibling adapter, or the documentation files. Adapters may
  not import one another, so the small `isNonEmptyString` helper is local on purpose.
- The reason string holds an em dash and backticks. Keep the bytes exact.

### TDD steps

These steps were rehearsed in a throwaway copy: 15 failures before GREEN, 25 of 25 passing after, and
28 of 28 mutants of the module killed.

1. **Test file edit.** Replace everything above the `decideGuard() — composition…` describe (imports,
   comment, constant, and the whole `commandFromToolEvent()` describe) with:

   ```js
   import { describe, it } from 'node:test';
   import assert from 'node:assert/strict';
   import { decideGuard } from '../src/git-guard-adapter.js';
   import { GitGuardPlugin } from '../plugins/git-guard.ts';

   // Live-pinned opencode 1.18.3 and 1.19.6 shapes:
   //   input  = { tool: 'bash', sessionID, callID }
   //   output = { args: { command: '<the bash command>' } }
   const LIVE_INPUT = { tool: 'bash', sessionID: 'ses_x', callID: 'bash_y' };
   const UNREADABLE_CALL_REASON =
     'craft: guard could not read the shell call (`command` must be a non-empty string) — denied fail-closed';
   const UNREADABLE_VERDICT = { block: true, reason: UNREADABLE_CALL_REASON };
   ```

   In the composition describe, delete the test "Given a bash event with no command, when guarded, then
   returns block:false": it asserts the hole. Keep its other three tests. Then append:

   ```js
   describe('decideGuard() — a shell call with no readable command fails closed', () => {
     const unreadableOutputs = [
       ['no output', undefined],
       ['no args', {}],
       ['a renamed command field', { args: { cmd: 'git diff HEAD~1' } }],
       ['a null command', { args: { command: null } }],
       ['a number command', { args: { command: 42 } }],
       ['an object command', { args: { command: {} } }],
       ['an array command', { args: { command: ['git', 'diff'] } }],
       ['an empty command', { args: { command: '' } }],
     ];

     for (const [label, output] of unreadableOutputs) {
       it(`Given a bash event with ${label}, when guarded, then blocks with the unreadable-call reason`, () => {
         const sut = decideGuard;

         const result = sut(LIVE_INPUT, output);

         assert.deepEqual(result, UNREADABLE_VERDICT);
       });
     }

     const unnamedInputs = [
       ['no input', undefined],
       ['no tool name', { sessionID: 'ses_x' }],
       ['an empty tool name', { tool: '' }],
       ['a non-string tool name', { tool: 42 }],
     ];

     for (const [label, input] of unnamedInputs) {
       it(`Given an event with ${label} and no readable command, when guarded, then blocks with the unreadable-call reason`, () => {
         const sut = decideGuard;

         const result = sut(input, undefined);

         assert.deepEqual(result, UNREADABLE_VERDICT);
       });
     }

     it('Given a clean input.args.command and an unreadable output, when guarded, then blocks with the unreadable-call reason', () => {
       const sut = decideGuard;

       const result = sut({ ...LIVE_INPUT, args: { command: 'ls' } }, { args: { cmd: 'git diff' } });

       assert.deepEqual(result, UNREADABLE_VERDICT);
     });

     it('Given an unreadable bash event and a spy guard, when guarded, then the spy is not called', () => {
       let calls = 0;
       const spyGuard = () => {
         calls += 1;
         return { block: false };
       };
       const sut = decideGuard;

       sut(LIVE_INPUT, { args: {} }, spyGuard);

       assert.equal(calls, 0);
     });
   });

   describe('decideGuard() — calls that are not an unreadable shell call', () => {
     const allowedCalls = [
       ['a read call', { tool: 'read' }, { args: { filePath: 'x' } }],
       ['a task call with no command', { tool: 'task' }, { args: { prompt: 'x' } }],
       ['another tool with an array command', { tool: 'srv_exec' }, { args: { command: ['git', 'diff'] } }],
       ['a bash call with a whitespace-only command', LIVE_INPUT, { args: { command: '  ' } }],
     ];

     for (const [label, input, output] of allowedCalls) {
       it(`Given ${label}, when guarded, then returns block:false`, () => {
         const sut = decideGuard;

         const result = sut(input, output);

         assert.equal(result.block, false);
       });
     }

     const judgedInputs = [
       ['another tool', { tool: 'srv_exec' }],
       ['an event with no tool name', undefined],
     ];

     for (const [label, input] of judgedInputs) {
       it(`Given ${label} carrying a bare git diff, when guarded, then the predicate blocks it`, () => {
         const sut = decideGuard;

         const result = sut(input, { args: { command: 'git diff' } });

         assert.equal(result.block, true);
         assert.notEqual(result.reason, UNREADABLE_CALL_REASON);
       });
     }
   });

   describe('GitGuardPlugin — the tool.execute.before hook enforces the verdict', () => {
     it('Given an unreadable bash call, when the hook runs, then it rejects with the unreadable-call reason', async () => {
       const { 'tool.execute.before': sut } = await GitGuardPlugin();

       await assert.rejects(sut(LIVE_INPUT, { args: { cmd: 'git diff' } }), { message: UNREADABLE_CALL_REASON });
     });

     it('Given a read call, when the hook runs, then it resolves', async () => {
       const { 'tool.execute.before': sut } = await GitGuardPlugin();

       await assert.doesNotReject(sut({ tool: 'read' }, { args: { filePath: 'x' } }));
     });
   });
   ```

2. **RED** — run the file. 15 tests fail against the current module:
   - The 8 "bash event with …" rows: the current code returns `block: false`. It turns a missing
     command into `''` and hands any other value to a predicate that allows it.
   - The 4 "event with … and no readable command" rows: same cause. The tool name is never read.
   - "a clean input.args.command and an unreadable output": the fallback judges `ls` and allows.
   - "the spy is not called": the current code calls the guard with `''`, so `calls` is 1.
   - The plugin hook on an unreadable `bash` call: `Missing expected rejection.`

3. **GUARD** — these 10 already pass at step 2 and stay green:
   - The 3 kept composition tests: a readable `bash` command is already judged.
   - `read`, `task`, the array command on another tool, and the whitespace-only `bash` command: the
     predicate already allows each of them.
   - `git diff` from another tool, and from an event with no tool name: the current code already
     judges any tool.
   - The plugin hook on a `read` call: it already resolves.

4. **GREEN** — the module becomes:

   ```js
   import { gitGuardPredicate } from './git-guard-predicate.js';

   const SHELL_TOOL = 'bash';
   const REASON_UNREADABLE_CALL =
     'craft: guard could not read the shell call (`command` must be a non-empty string) — denied fail-closed';

   function isNonEmptyString(value) {
     return typeof value === 'string' && value.length > 0;
   }

   function isOtherTool(tool) {
     return isNonEmptyString(tool) && tool !== SHELL_TOOL;
   }

   /**
    * Judges opencode's `tool.execute.before(input, output)` event.
    * Live-pinned against opencode 1.18.3 and 1.19.6: `input` carries the tool name and ids, never the
    * args; the command lives in `output.args.command`. The hook fires before opencode validates the
    * args, so an unreadable shell call reaches this function and is refused.
    * @param {{ tool?: string, sessionID?: string, callID?: string }} [input]
    * @param {{ args?: { command?: unknown } }} [output]
    * @param {(command: string) => { block: boolean, reason?: string }} [guard]
    * @returns {{ block: boolean, reason?: string }}
    */
   export function decideGuard(input, output, guard = gitGuardPredicate) {
     const command = output?.args?.command;
     if (isNonEmptyString(command)) return guard(command);
     return isOtherTool(input?.tool) ? { block: false } : { block: true, reason: REASON_UNREADABLE_CALL };
   }
   ```

   All 25 tests of the file pass.

5. **REFACTOR** — in the plugin file, change the version pin of the first comment line from
   "opencode 1.18.3" to "opencode 1.18.3 and 1.19.6". Re-wrap the comment if needed. Then
   `grep -rn commandFromToolEvent adapters engine/src engine/test test scripts` prints nothing.

### Gate

```bash
node --test adapters/opencode/test/git-guard-adapter.test.js && bash scripts/static-lints.sh
```

### Commit

`fix(opencode): refuse a shell call the git guard cannot read`
