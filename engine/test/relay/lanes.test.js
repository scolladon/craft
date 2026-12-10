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

  for (const [title, text, reason] of [
    ['a duplicate id', 'a p t\na p u', 'duplicate lane id a'],
    ['two ids on one project and task', 'a p t one\nb p t  one', 'duplicate project/task p t one'],
    ['a two-field row', 'a p', 'row needs 3 fields: a p'],
    ['an id that is not a file name', '../x p t', 'invalid lane id ../x'],
    ['no rows', '# nothing\n', 'no rows'],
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
