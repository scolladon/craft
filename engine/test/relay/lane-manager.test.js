import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLaneManager } from '../../src/relay/lane-manager.js';
import { laneIdOf } from '../../src/relay/lanes.js';

const fieldsOf = (task) => ({ repo: '0123456789abcdef', project: 'tsgit', task, owner: '1f2e3d4c' });
const closedServer = { listening: false };

const setup = ({ listen = async () => closedServer, forget = () => {}, adapter = { forget }, laneCap = 2, onLog = () => {} } = {}) => {
  const lines = [];
  const sut = createLaneManager({
    relay: { isIdle: () => true },
    adapter,
    log: (line) => {
      lines.push(line);
      onLog(line);
    },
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

const never = () => new Promise(() => {});
const countedServer = (closes, name) => ({ listening: true, close: (done) => { closes.push(name); done(); } });

describe('createLaneManager eviction', () => {
  it('Given a lane whose socket is still opening, When another lane registers at the cap, Then it is refused as the lane limit', async () => {
    // Arrange
    const { sut } = setup({ laneCap: 1, listen: never });
    sut.register(fieldsOf('one'));

    // Act
    const result = await sut.register(fieldsOf('two'));

    // Assert
    assert.deepEqual(result, { refused: 'lane limit reached' });
  });

  it('Given an adapter that cannot forget a lane, When the lane is evicted, Then the eviction is logged and the next lane opens', async () => {
    // Arrange
    const { sut, lines } = setup({ laneCap: 1, adapter: {} });
    await sut.register(fieldsOf('one'));

    // Act
    const result = await sut.register(fieldsOf('two'));

    // Assert
    assert.deepEqual(result, { id: laneIdOf(fieldsOf('two')) });
    assert.ok(lines.includes(`evicted lane=${laneIdOf(fieldsOf('one'))}`));
  });

  it('Given an evicted lane, When the manager closes, Then the evicted server is not closed again', async () => {
    // Arrange
    const closes = [];
    const servers = [countedServer(closes, 'one'), countedServer(closes, 'two')];
    const { sut } = setup({ laneCap: 1, listen: async () => servers.shift() });
    await sut.register(fieldsOf('one'));
    await sut.register(fieldsOf('two'));

    // Act
    await sut.close();

    // Assert
    assert.deepEqual(closes, ['one', 'two']);
  });
});

describe('createLaneManager close', () => {
  it('Given a lane whose socket fails to open, When the manager closes meanwhile, Then it closes without error', async () => {
    // Arrange
    const { sut } = setup({ listen: async () => { throw new Error('EMFILE'); } });
    const registering = sut.register(fieldsOf('one'));

    // Act
    await sut.close();

    // Assert
    assert.deepEqual(await registering, { refused: 'lane unavailable' });
  });

  it('Given a lane with a connected client, When the manager closes, Then the client is destroyed', async () => {
    // Arrange
    const destroyed = [];
    const { sut } = setup({
      listen: async (context) => {
        context.sockets.add({ destroy: () => destroyed.push('client') });
        return closedServer;
      },
    });
    await sut.register(fieldsOf('one'));

    // Act
    await sut.close();

    // Assert
    assert.deepEqual(destroyed, ['client']);
  });
});

describe('createLaneManager concurrent failures', () => {
  it('Given two registrations of a failing lane and a third made as the first fails, When all settle, Then the third lane stays registered', async () => {
    // Arrange
    let attempts = 0;
    let retried;
    const { sut } = setup({
      listen: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('EMFILE');
        return closedServer;
      },
      onLog: (line) => {
        if (retried === undefined && line.startsWith('register-failed')) retried = sut.register(fieldsOf('one'));
      },
    });
    const first = sut.register(fieldsOf('one'));
    const second = sut.register(fieldsOf('one'));
    await Promise.all([first, second]);
    await retried;

    // Act
    await sut.register(fieldsOf('one'));

    // Assert
    assert.equal(attempts, 2);
  });
});
