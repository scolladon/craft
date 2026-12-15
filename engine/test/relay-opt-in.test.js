import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { relayOptInOf, relayProblem } from '../src/relay-opt-in.js';

const NOT_A_STRING = 'relay must be the string slack';

describe('relayProblem', () => {
  it('Given the string slack, When checked, Then there is no problem', () => {
    // Arrange
    const sut = relayProblem;

    // Act
    const result = sut('slack');

    // Assert
    assert.equal(result, null);
  });

  for (const value of ['Slack', 'SLACK', 'slack ', ' slack', 'slacks', 'yes', 'zulip', '']) {
    it(`Given ${JSON.stringify(value)}, When checked, Then the problem is unknown relay`, () => {
      // Arrange
      const sut = relayProblem;

      // Act
      const result = sut(value);

      // Assert
      assert.equal(result, `unknown relay: ${value} (expected slack)`);
    });
  }

  for (const [label, value] of [
    ['null', null],
    ['true', true],
    ['1', 1],
    ['a list', ['slack']],
    ['a mapping', { adapter: 'slack', channel: 'x' }],
  ]) {
    it(`Given ${label}, When checked, Then the problem is relay must be the string slack`, () => {
      // Arrange
      const sut = relayProblem;

      // Act
      const result = sut(value);

      // Assert
      assert.equal(result, NOT_A_STRING);
    });
  }

  it('Given a string holding a newline, When checked, Then the newline is escaped in the problem', () => {
    // Arrange
    const sut = relayProblem;

    // Act
    const result = sut(['a', 'b'].join('\n'));

    // Assert
    assert.equal(result, 'unknown relay: a\\nb (expected slack)');
  });

  it('Given slack padded and 500 seeded random strings, When checked, Then only the string slack has no problem', () => {
    // Arrange
    const sut = relayProblem;
    const padded = ['\n', '\t', '\r', '\u00a0', '\u200b'].flatMap((space) => [`slack${space}`, `${space}slack`]);
    const values = ['slack', ...padded, ...randomValues(500)];

    // Act
    const result = values.filter((value) => sut(value) === null);

    // Assert
    assert.deepEqual([...new Set(result)], ['slack']);
  });
});

// Short strings over the letters of slack.
function randomValues(count) {
  const letters = ['s', 'l', 'a', 'c', 'k', 'S', ' '];
  let seed = 11;
  const next = (limit) => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return Math.floor((seed / 4294967296) * limit);
  };
  return Array.from({ length: count }, () => Array.from({ length: 3 + next(4) }, () => letters[next(letters.length)]).join(''));
}

describe('relayOptInOf', () => {
  for (const [label, manifest] of [
    ['null', null],
    ['undefined', undefined],
    ['a string', 'We use craft.'],
    ['a list', ['relay']],
    ['a mapping without relay', { Note: 'x' }],
    ['an inherited relay key', Object.create({ relay: 'slack' })],
  ]) {
    it(`Given ${label}, When read, Then it is not opted in`, () => {
      // Arrange
      const sut = relayOptInOf;

      // Act
      const result = sut(manifest);

      // Assert
      assert.deepEqual(result, { optedIn: false });
    });
  }

  it('Given relay slack, When read, Then it is opted in', () => {
    // Arrange
    const sut = relayOptInOf;

    // Act
    const result = sut({ relay: 'slack' });

    // Assert
    assert.deepEqual(result, { optedIn: true });
  });

  for (const [label, value, problem] of [
    ['zulip', 'zulip', 'unknown relay: zulip (expected slack)'],
    ['null', null, NOT_A_STRING],
  ]) {
    it(`Given relay ${label}, When read, Then the problem is reported`, () => {
      // Arrange
      const sut = relayOptInOf;

      // Act
      const result = sut({ relay: value });

      // Assert
      assert.deepEqual(result, { problem });
    });
  }
});
