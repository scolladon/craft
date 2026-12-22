import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatId } from '../src/ruling-id.js';

const cases = [
  ['a single digit', 7, 'R-007'],
  ['two digits', 42, 'R-042'],
  ['three digits', 779, 'R-779'],
  ['four digits', 1234, 'R-1234'],
];

describe('formatId', () => {
  for (const [name, id, expected] of cases) {
    it(`Given an id of ${name}, when formatted, then it is padded to at least three digits`, () => {
      const sut = formatId;

      const result = sut(id);

      assert.equal(result, expected);
    });
  }
});
