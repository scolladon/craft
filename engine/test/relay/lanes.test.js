import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLaneRegistry, laneIdOf, registerProblem, parseLaneTable } from '../../src/relay/lanes.js';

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

const FIELDS = { repo: '0123456789abcdef', project: 'tsgit', task: 'relay-mention', owner: '1f2e3d4c' };
const REQUEST = { op: 'register', ...FIELDS };

describe('laneIdOf', () => {
  const rows = [
    ['the pinned fields', FIELDS, 'p_de307eba1d86a66f'],
    ['another task', { ...FIELDS, task: 'job-1f2e3d4c' }, 'p_eb6c6271c3b12e7e'],
    ['another owner', { ...FIELDS, owner: '8a1b2c3d' }, 'p_9ec5c6a126c5d34e'],
  ];
  for (const [label, fields, expected] of rows) {
    it(`Given ${label}, When identified, Then the id is ${expected}`, () => {
      // Arrange
      const sut = laneIdOf;

      // Act
      const result = sut(fields);

      // Assert
      assert.equal(result, expected);
    });
  }

  it('Given any fields, When identified, Then the id matches p_ and 16 hex digits', () => {
    // Arrange
    const sut = laneIdOf;

    // Act
    const result = sut(FIELDS);

    // Assert
    assert.match(result, /^p_[0-9a-f]{16}$/);
  });
});

describe('registerProblem', () => {
  const rows = [
    ['a list', ['register'], 'request must be an object'],
    ['null', null, 'request must be an object'],
    ['another op', { ...REQUEST, op: 'ask' }, 'only register is accepted'],
    ['a short repo', { ...REQUEST, repo: 'abc' }, 'repo must be 16 hex digits'],
    ['a repo with a leading character', { ...REQUEST, repo: 'x0123456789abcdef' }, 'repo must be 16 hex digits'],
    ['a repo with a trailing character', { ...REQUEST, repo: '0123456789abcdefx' }, 'repo must be 16 hex digits'],
    ['an uppercase repo', { ...REQUEST, repo: 'ABCDEF0123456789' }, 'repo must be 16 hex digits'],
    ['a project with a space', { ...REQUEST, project: 'a b' }, 'project cannot name a Slack channel'],
    ['a list as project', { ...REQUEST, project: ['tsgit'] }, 'project cannot name a Slack channel'],
    ['an empty task', { ...REQUEST, task: '' }, 'task must be a slug'],
    ['an 81-character task', { ...REQUEST, task: 'a'.repeat(81) }, 'task must be a slug'],
    ['an empty owner', { ...REQUEST, owner: '' }, 'owner must be a slug'],
    ['a 64-character owner', { ...REQUEST, owner: 'a'.repeat(64) }, 'owner must be a slug'],
    ['an extra field', { ...REQUEST, lane: 'a' }, null],
    ['a valid request', REQUEST, null],
  ];
  for (const [label, request, expected] of rows) {
    it(`Given ${label}, When checked, Then the problem is ${expected}`, () => {
      // Arrange
      const sut = registerProblem;

      // Act
      const result = sut(request);

      // Assert
      assert.equal(result, expected);
    });
  }
});

describe('createLaneRegistry', () => {
  const fieldsOf = (n) => ({ ...FIELDS, task: `t${n}` });
  const idOf = (n) => laneIdOf(fieldsOf(n));
  const build = (cap, busy = new Set()) => createLaneRegistry({ cap, isBusy: (id) => busy.has(id) });

  it('Given the same fields twice, When registered, Then one lane is added and the second call reports it known', () => {
    // Arrange
    const sut = build(3);

    // Act
    const first = sut.register(FIELDS);
    const second = sut.register(FIELDS);

    // Assert
    const lane = { id: 'p_de307eba1d86a66f', project: 'tsgit', task: 'relay-mention' };
    assert.deepEqual([first, second], [{ lane, added: true }, { lane, added: false }]);
  });

  it('Given a full registry with an idle oldest lane, When a new lane registers, Then the oldest idle lane is evicted', () => {
    // Arrange
    const sut = build(2);
    sut.register(fieldsOf(1));
    sut.register(fieldsOf(2));

    // Act
    const result = sut.register(fieldsOf(3));

    // Assert
    assert.equal(result.evicted, idOf(1));
    assert.equal(result.added, true);
  });

  it('Given a full registry whose oldest lane is busy, When a new lane registers, Then the next oldest idle lane is evicted', () => {
    // Arrange
    const sut = build(2, new Set([idOf(1)]));
    sut.register(fieldsOf(1));
    sut.register(fieldsOf(2));

    // Act
    const result = sut.register(fieldsOf(3));

    // Assert
    assert.equal(result.evicted, idOf(2));
  });

  it('Given a lane registered again, When the registry fills, Then the re-registered lane is evicted after older ones', () => {
    // Arrange
    const sut = build(2);
    sut.register(fieldsOf(1));
    sut.register(fieldsOf(2));
    sut.register(fieldsOf(1));

    // Act
    const result = sut.register(fieldsOf(3));

    // Assert
    assert.equal(result.evicted, idOf(2));
  });

  it('Given a full registry with every lane busy, When a new lane registers, Then it is refused with lane limit reached and nothing is evicted', () => {
    // Arrange
    const sut = build(2, new Set([idOf(1), idOf(2)]));
    sut.register(fieldsOf(1));
    sut.register(fieldsOf(2));

    // Act
    const result = sut.register(fieldsOf(3));
    const known = sut.register(fieldsOf(1));

    // Assert
    assert.deepEqual(result, { refused: 'lane limit reached' });
    assert.equal(known.added, false);
  });

  it('Given a removed lane, When its fields register again, Then it is added anew', () => {
    // Arrange
    const sut = build(3);
    sut.register(FIELDS);
    sut.remove(laneIdOf(FIELDS));

    // Act
    const result = sut.register(FIELDS);

    // Assert
    assert.equal(result.added, true);
  });
});
