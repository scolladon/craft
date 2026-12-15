import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLaneManager } from '../../src/relay/lane-manager.js';
import { laneIdOf } from '../../src/relay/lanes.js';

const fieldsOf = (task) => ({ repo: '0123456789abcdef', project: 'tsgit', task, owner: '1f2e3d4c' });
const closedServer = { listening: false };

const setup = ({ listen = async () => closedServer, forget = () => {}, laneCap = 2 } = {}) => {
  const lines = [];
  const sut = createLaneManager({
    relay: { isIdle: () => true },
    adapter: { forget },
    log: (line) => lines.push(line),
    sockDir: '/nonexistent-sock-dir',
    laneCap,
    listen,
  });
  return { sut, lines };
};

describe('createLaneManager failures', () => {
  it('Given a lane whose socket cannot open, When it registers, Then it is refused and the failure is logged', async () => {
    // Arrange
    const { sut, lines } = setup({ listen: async () => { throw new Error('EMFILE'); } });

    // Act
    const result = await sut.register(fieldsOf('one'));

    // Assert
    assert.deepEqual(result, { refused: 'lane unavailable' });
    assert.deepEqual(lines, [`register-failed lane=${laneIdOf(fieldsOf('one'))} error=EMFILE`]);
  });

  it('Given a lane whose socket failed once, When it registers again, Then it is opened anew', async () => {
    // Arrange
    let attempts = 0;
    const { sut } = setup({
      listen: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('EMFILE');
        return closedServer;
      },
    });
    await sut.register(fieldsOf('one'));

    // Act
    const result = await sut.register(fieldsOf('one'));

    // Assert
    assert.deepEqual(result, { id: laneIdOf(fieldsOf('one')) });
    assert.equal(attempts, 2);
  });

  it('Given two registrations of one lane whose socket cannot open, When both settle, Then both are refused', async () => {
    // Arrange
    const { sut } = setup({ listen: async () => { throw new Error('EMFILE'); } });

    // Act
    const result = await Promise.all([sut.register(fieldsOf('one')), sut.register(fieldsOf('one'))]);

    // Assert
    assert.deepEqual(result, [{ refused: 'lane unavailable' }, { refused: 'lane unavailable' }]);
  });

  it('Given an evicted lane the adapter cannot forget, When the next lane registers, Then the failure is logged and the new lane opens', async () => {
    // Arrange
    const { sut, lines } = setup({ laneCap: 1, forget: async () => { throw new Error('gone'); } });
    await sut.register(fieldsOf('one'));

    // Act
    const result = await sut.register(fieldsOf('two'));

    // Assert
    assert.deepEqual(result, { id: laneIdOf(fieldsOf('two')) });
    assert.deepEqual(lines.slice(1), [
      `evict-failed lane=${laneIdOf(fieldsOf('one'))} error=gone`,
      `registered lane=${laneIdOf(fieldsOf('two'))} project=tsgit task=two`,
    ]);
  });
});
