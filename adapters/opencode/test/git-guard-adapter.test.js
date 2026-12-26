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

describe('decideGuard() — composition of extraction + predicate', () => {
  it('Given a bash event carrying a bare git diff, when guarded, then returns block:true with a reason', () => {
    const sut = decideGuard;

    const result = sut(LIVE_INPUT, { args: { command: 'git diff' } });

    assert.equal(result.block, true);
    assert.equal(typeof result.reason, 'string');
  });

  it('Given a bash event carrying git diff --no-ext-diff, when guarded, then returns block:false', () => {
    const sut = decideGuard;

    const result = sut(LIVE_INPUT, { args: { command: 'git diff --no-ext-diff' } });

    assert.equal(result.block, false);
  });

  it('Given an injected spy guard, when guarded, then the spy receives the extracted command', () => {
    let received;
    const spyGuard = (command) => {
      received = command;
      return { block: false };
    };
    const sut = decideGuard;

    sut(LIVE_INPUT, { args: { command: 'git diff' } }, spyGuard);

    assert.equal(received, 'git diff');
  });

  it('Given an injected guard that blocks, when guarded, then its verdict comes back unchanged', () => {
    const blockingGuard = () => ({ block: true, reason: 'guard-reason' });
    const sut = decideGuard;

    const result = sut(LIVE_INPUT, { args: { command: 'git diff' } }, blockingGuard);

    assert.deepEqual(result, { block: true, reason: 'guard-reason' });
  });
});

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

  it('Given a clean input.args.command and no output args, when guarded, then blocks with the unreadable-call reason', () => {
    const sut = decideGuard;

    const result = sut({ ...LIVE_INPUT, args: { command: 'ls' } }, {});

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
    ['a bash call with a whitespace-only command', LIVE_INPUT, { args: { command: ' ' } }],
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

  const bareGitDiffCallers = [
    ['a bash call', LIVE_INPUT],
    ['another tool', { tool: 'srv_exec' }],
  ];

  for (const [label, input] of bareGitDiffCallers) {
    it(`Given ${label} carrying a bare git diff, when the hook runs, then it rejects with the predicate reason`, async () => {
      const { 'tool.execute.before': sut } = await GitGuardPlugin();

      await assert.rejects(sut(input, { args: { command: 'git diff' } }), /--no-ext-diff/);
    });
  }

  it('Given a bash call carrying a clean command, when the hook runs, then it resolves', async () => {
    const { 'tool.execute.before': sut } = await GitGuardPlugin();

    await assert.doesNotReject(sut(LIVE_INPUT, { args: { command: 'ls' } }));
  });

  it('Given a read call, when the hook runs, then it resolves', async () => {
    const { 'tool.execute.before': sut } = await GitGuardPlugin();

    await assert.doesNotReject(sut({ tool: 'read' }, { args: { filePath: 'x' } }));
  });
});
