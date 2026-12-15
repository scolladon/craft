import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CHANNEL_NAME, projectOf, repoKeyOf, slug } from '../../src/relay/project.js';

const SEED = 20260101;
const SAMPLE_SIZE = 500;
const MAX_LENGTH = 100;
const ALPHABET = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._- #@<é日'];

const mulberry32 = (seed) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const randomNames = () => {
  const next = mulberry32(SEED);
  return Array.from({ length: SAMPLE_SIZE }, () =>
    Array.from({ length: Math.floor(next() * (MAX_LENGTH + 1)) }, () => ALPHABET[Math.floor(next() * ALPHABET.length)]).join(''),
  );
};

describe('slug', () => {
  const rows = [
    ['tsgit', 'tsgit'],
    ['My.App', 'my-app'],
    ['two CJK characters', '', '日本'],
    ['_x', 'x'],
    ['a.', 'a-'],
    ['a  b', 'a-b'],
  ];
  for (const [label, expected, raw] of rows) {
    it(`Given ${label}, When slugged, Then it is ${expected === '' ? 'empty' : expected}`, () => {
      // Arrange
      const sut = slug;

      // Act
      const result = sut(raw ?? label);

      // Assert
      assert.equal(result, expected);
    });
  }

  it('Given a 120-character name, When slugged, Then it is cut to 80', () => {
    // Arrange
    const sut = slug;

    // Act
    const result = sut('a'.repeat(120));

    // Assert
    assert.equal(result, 'a'.repeat(80));
  });

  it('Given 500 seeded random names, When slugged, Then each result is empty or a valid channel name', () => {
    // Arrange
    const sut = slug;

    // Act
    const results = randomNames().map(sut);

    // Assert
    assert.ok(results.every((result) => result === '' || CHANNEL_NAME.test(result)));
  });
});

describe('projectOf', () => {
  const rows = [
    ['/x/tsgit/.git', 'tsgit'],
    ['/x/tsgit.git', 'tsgit'],
    ['/x/my.github', 'my-github'],
    ['/x/My.App/.git', 'my-app'],
  ];
  for (const [commonDir, expected] of rows) {
    it(`Given ${commonDir}, When named, Then the project is ${expected}`, () => {
      // Arrange
      const sut = projectOf;

      // Act
      const result = sut(commonDir);

      // Assert
      assert.equal(result, expected);
    });
  }
});

describe('repoKeyOf', () => {
  const rows = [
    ['/x/tsgit/.git', '63e0c54cce89673d'],
    ['/y/tsgit/.git', 'e0595663d871ae4f'],
  ];
  for (const [path, expected] of rows) {
    it(`Given ${path}, When keyed, Then the key is ${expected}`, () => {
      // Arrange
      const sut = repoKeyOf;

      // Act
      const result = sut(path);

      // Assert
      assert.equal(result, expected);
    });
  }

  it('Given two paths, When keyed, Then two paths give two keys', () => {
    // Arrange
    const sut = repoKeyOf;

    // Act
    const result = [sut('/x/tsgit/.git'), sut('/y/tsgit/.git')];

    // Assert
    assert.notEqual(result[0], result[1]);
  });
});
