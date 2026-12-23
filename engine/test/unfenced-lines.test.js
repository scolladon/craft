import test from 'node:test';
import assert from 'node:assert/strict';
import { fenceRoles, unfencedLines } from '../src/unfenced-lines.js';

const texts = (content) => unfencedLines(content).map(({ text }) => text);

test('Given empty content, When scanned, Then it is one empty line numbered 1', () => {
  // Act
  const result = unfencedLines('');

  // Assert
  assert.deepEqual(result, [{ text: '', line: 1 }]);
});

test('Given two plain lines, When scanned, Then they are numbered 1 and 2', () => {
  // Act
  const result = unfencedLines('first\nsecond');

  // Assert
  assert.deepEqual(result, [
    { text: 'first', line: 1 },
    { text: 'second', line: 2 },
  ]);
});

for (const fence of ['```', '~~~']) {
  test(`Given a ${fence} fence, When scanned, Then it is absent and the next line keeps its number`, () => {
    // Arrange
    const content = `before\n${fence}\nbody\n${fence}\nafter`;

    // Act
    const result = unfencedLines(content);

    // Assert
    assert.deepEqual(result, [
      { text: 'before', line: 1 },
      { text: 'after', line: 5 },
    ]);
  });
}

test('Given an unclosed fence, When scanned, Then everything to the end is hidden', () => {
  // Act
  const result = texts('before\n```\nbody\nmore');

  // Assert
  assert.deepEqual(result, ['before']);
});

test('Given CRLF content, When scanned, Then texts and numbers match the LF form', () => {
  // Arrange
  const lines = ['before', '```', 'body', '```', 'after'];

  // Act
  const result = unfencedLines(lines.join('\r\n'));

  // Assert
  assert.deepEqual(result, unfencedLines(lines.join('\n')));
  assert.deepEqual(result, [
    { text: 'before', line: 1 },
    { text: 'after', line: 5 },
  ]);
});

test('Given a closer of the other character, When scanned, Then the fence stays open', () => {
  // Act
  const result = texts('```\n~~~\nafter');

  // Assert
  assert.deepEqual(result, []);
});

test('Given a closer shorter than the opener, When scanned, Then the fence stays open', () => {
  // Act
  const result = texts('````\n```\nafter');

  // Assert
  assert.deepEqual(result, []);
});

test('Given a closer longer than the opener, When scanned, Then the fence closes', () => {
  // Act
  const result = texts('```\n````\nafter');

  // Assert
  assert.deepEqual(result, ['after']);
});

test('Given a closer followed by text, When scanned, Then the fence stays open', () => {
  // Act
  const result = texts('```\n``` done\nafter');

  // Assert
  assert.deepEqual(result, []);
});

test('Given a closer indented 3 columns, When the fence opened at column 0, Then it closes', () => {
  // Act
  const result = texts('```\n   ```\nafter');

  // Assert
  assert.deepEqual(result, ['after']);
});

test('Given a closer indented 4 columns, When the fence opened at column 0, Then it stays open', () => {
  // Act
  const result = texts('```\n    ```\nafter');

  // Assert
  assert.deepEqual(result, []);
});

test('Given a tab-indented closer, When the fence opened at column 0, Then the tab counts past the margin', () => {
  // Act
  const result = texts('```\n\t```\nafter');

  // Assert
  assert.deepEqual(result, []);
});

test('Given a tab-indented closer, When the opener is indented 4 columns, Then it closes', () => {
  // Act
  const result = texts('    ```\n\t```\nafter');

  // Assert
  assert.deepEqual(result, ['after']);
});

test('Given a tab-indented closer, When the opener is indented 3 columns, Then it stays open', () => {
  // Act
  const result = texts('   ```\n\t```\nafter');

  // Assert
  assert.deepEqual(result, []);
});

test('Given a closer as deep as an opener indented 6, When scanned, Then it closes', () => {
  // Act
  const result = texts('      ```\n      ```\nafter');

  // Assert
  assert.deepEqual(result, ['after']);
});

test('Given a backtick opener whose info string holds a backtick, When scanned, Then it opens nothing', () => {
  // Act
  const result = texts('``` a`b\nafter');

  // Assert
  assert.deepEqual(result, ['``` a`b', 'after']);
});

test('Given a tilde opener whose info string holds a backtick, When scanned, Then it opens a fence', () => {
  // Act
  const result = texts('~~~ a`b\nafter');

  // Assert
  assert.deepEqual(result, []);
});

for (const run of ['``', '~~']) {
  test(`Given a ${run} run, When scanned, Then it opens nothing`, () => {
    // Act
    const result = texts(`${run}\nafter`);

    // Assert
    assert.deepEqual(result, [run, 'after']);
  });
}

test('Given a closer followed by a tab, When scanned, Then the fence closes', () => {
  // Act
  const result = texts('```\nbody\n```\t\nafter');

  // Assert
  assert.deepEqual(result, ['after']);
});

test('Given a lone carriage return, When scanned, Then it does not split the line', () => {
  // Act
  const result = unfencedLines('first\rsecond\nthird');

  // Assert
  assert.deepEqual(result, [
    { text: 'first\rsecond', line: 1 },
    { text: 'third', line: 2 },
  ]);
});

const SEPARATORS = [
  ['a line separator', '\u2028'],
  ['a paragraph separator', '\u2029'],
  ['a carriage return', '\r'],
];

for (const [name, separator] of SEPARATORS) {
  test(`Given a tilde opener whose info string holds ${name}, When scanned, Then it opens a fence`, () => {
    // Act
    const result = texts(`~~~ a${separator}b\nbody`);

    // Assert
    assert.deepEqual(result, []);
  });
}

test('Given a fenced block between two lines, When the roles are read, Then the opener and the block are told from the lines outside', () => {
  // Act
  const result = fenceRoles('before\n```js\nbody\n```\nafter');

  // Assert
  assert.deepEqual(result, [
    { text: 'before', line: 1, role: 'outside' },
    { text: '```js', line: 2, role: 'opener' },
    { text: 'body', line: 3, role: 'inside' },
    { text: '```', line: 4, role: 'inside' },
    { text: 'after', line: 5, role: 'outside' },
  ]);
});

test('Given an unclosed fence, When the roles are read, Then every line below the opener is inside', () => {
  // Act
  const result = fenceRoles('~~~\nbody\nmore').map(({ role }) => role);

  // Assert
  assert.deepEqual(result, ['opener', 'inside', 'inside']);
});
