import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseLaneTable } from '../../src/relay/lanes.js';

describe('lane table', () => {
  it('Given two rows, When parsed, Then both lanes exist and the task is the rest of the row', () => {
    // Arrange
    const sut = parseLaneTable;

    // Act
    const result = sut('a craft task one\n# c\n\nb craft t2\n');

    // Assert
    assert.deepEqual([...result.values()], [
      { id: 'a', project: 'craft', task: 'task one' },
      { id: 'b', project: 'craft', task: 't2' },
    ]);
  });

  it('Given a multi-character id and CRLF indented rows, When parsed, Then the rows are trimmed', () => {
    // Arrange
    const sut = parseLaneTable;

    // Act
    const result = sut('  lane-1 craft task\r\n\t# note\r\n lane-2 craft other\r\n');

    // Assert
    assert.deepEqual([...result.values()], [
      { id: 'lane-1', project: 'craft', task: 'task' },
      { id: 'lane-2', project: 'craft', task: 'other' },
    ]);
  });

  it('Given two projects with the same task, When parsed, Then both lanes exist', () => {
    // Arrange
    const sut = parseLaneTable;

    // Act
    const result = sut('a p1 task\nb p2 task');

    // Assert
    assert.deepEqual([...result.keys()], ['a', 'b']);
  });

  for (const [title, text, reason] of [
    ['a duplicate id', 'a p t\na p u', 'duplicate lane id a'],
    ['two ids on one project and task', 'a p t one\nb p t  one', 'duplicate project/task p t one'],
    ['a two-field row', 'a p', 'row needs 3 fields: a p'],
    ['an id that is not a file name', '../x p t', 'invalid lane id ../x'],
    ['no rows', '# nothing\n', 'no rows'],
    ['an id with a trailing character outside the set', 'a_b p t', 'invalid lane id a_b'],
  ]) {
    it(`Given ${title}, When parsed, Then it is refused with its reason`, () => {
      // Arrange
      const sut = parseLaneTable;

      // Act
      const act = () => sut(text);

      // Assert
      assert.throws(act, { message: `lane table refused: ${reason}` });
    });
  }
});
