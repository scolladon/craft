import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { relayProblem, relayOptInOf } from '../src/relay-opt-in.js';

describe('relayProblem', () => {
  it('Given the string slack, When checked, Then there is no problem', () => {
    const sut = relayProblem;

    const result = sut('slack');

    assert.equal(result, null);
  });

  for (const value of ['Slack', 'yes', 'zulip', '']) {
    it(`Given ${JSON.stringify(value)}, When checked, Then the problem is unknown relay`, () => {
      const sut = relayProblem;

      const result = sut(value);

      assert.equal(result, `unknown relay: ${value} (expected slack)`);
    });
  }

  const NON_STRINGS = [
    ['null', null],
    ['true', true],
    ['1', 1],
    ['a list', ['slack']],
    ['a mapping', { adapter: 'slack', channel: 'x' }],
  ];
  for (const [label, value] of NON_STRINGS) {
    it(`Given ${label}, When checked, Then the problem is relay must be the string slack`, () => {
      const sut = relayProblem;

      const result = sut(value);

      assert.equal(result, 'relay must be the string slack');
    });
  }

  it('Given a string holding a newline, When checked, Then the problem is one line with the newline escaped', () => {
    const sut = relayProblem;

    const result = sut(['a', 'b'].join('\n'));

    assert.equal(result, 'unknown relay: a\\nb (expected slack)');
    assert.equal(result.includes('\n'), false);
  });
});

describe('relayOptInOf', () => {
  const NOT_OPTED = [
    ['null', null],
    ['a string', 'We use craft.'],
    ['a list', ['relay']],
    ['a mapping without relay', { Note: 'x' }],
    ['an inherited relay key', Object.create({ relay: 'slack' })],
  ];
  for (const [label, manifest] of NOT_OPTED) {
    it(`Given ${label}, When read, Then it is not opted in`, () => {
      const sut = relayOptInOf;

      const result = sut(manifest);

      assert.deepEqual(result, { optedIn: false });
    });
  }

  it('Given relay slack, When read, Then it is opted in', () => {
    const sut = relayOptInOf;

    const result = sut({ relay: 'slack' });

    assert.deepEqual(result, { optedIn: true });
  });

  it('Given relay zulip, When read, Then the problem is reported', () => {
    const sut = relayOptInOf;

    const result = sut({ relay: 'zulip' });

    assert.deepEqual(result, { problem: 'unknown relay: zulip (expected slack)' });
  });

  it('Given relay null, When read, Then the problem is reported', () => {
    const sut = relayOptInOf;

    const result = sut({ relay: null });

    assert.deepEqual(result, { problem: 'relay must be the string slack' });
  });

  it('Given a fixed sample of values, When each is checked, Then a value is opted in exactly when it has no problem and only the string slack has none', () => {
    const sample = ['slack', 'Slack', 'slack ', ' slack', '', 'zulip', null, undefined, true, false, 0, 1, [], ['slack'], {}, { adapter: 'slack' }];

    for (const v of sample) {
      const problemFree = relayProblem(v) === null;
      assert.equal(problemFree, v === 'slack');
      assert.equal(relayOptInOf({ relay: v }).optedIn === true, problemFree);
    }
  });
});
