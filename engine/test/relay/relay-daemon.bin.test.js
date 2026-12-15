import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const DAEMON = fileURLToPath(new URL('../../bin/relay-daemon.js', import.meta.url));
const CANNED_DELAY_S = 1;
const SOCKET_DEADLINE_MS = 15000;
const REPLY_DEADLINE_MS = 15000;

const sameAsk = { op: 'ask', key: 'sid:same-action', channel: 'craft/test', kind: 'question', body: { questions: [{ question: 'Pick?', options: ['A', 'B'], multiSelect: false }] } };

const untilExists = async (path) => {
  const deadline = Date.now() + SOCKET_DEADLINE_MS;
  while (!existsSync(path)) {
    if (Date.now() > deadline) throw new Error(`${path} never appeared`);
    await wait(20);
  }
};

const untilListening = async (dir, count) => {
  const deadline = Date.now() + SOCKET_DEADLINE_MS;
  const path = join(dir, 'state', 'relay.log');
  const listening = () => ((existsSync(path) ? readFileSync(path, 'utf8') : '').match(/ listening /g) ?? []).length;
  while (listening() < count) {
    if (Date.now() > deadline) throw new Error('daemon never listened');
    await wait(20);
  }
};

const untilLogged = async (dir, pattern) => {
  const deadline = Date.now() + SOCKET_DEADLINE_MS;
  const path = join(dir, 'state', 'relay.log');
  const relayLog = () => (existsSync(path) ? readFileSync(path, 'utf8') : '');
  while (!pattern.test(relayLog())) {
    if (Date.now() > deadline) throw new Error(`relay.log never matched ${pattern}:\n${relayLog()}`);
    await wait(20);
  }
  return relayLog();
};

const startDaemon = async (dir, laneRows, extraArgs = []) => {
  writeFileSync(join(dir, 'lanes'), `${laneRows.join('\n')}\n`);
  const daemon = spawn(process.execPath, [
    DAEMON, '--adapter', 'canned', '--lanes', join(dir, 'lanes'),
    '--sock-dir', join(dir, 'sock'), '--state', join(dir, 'state'), ...extraArgs,
  ]);
  try {
    await untilExists(join(dir, 'sock', `${laneRows[0].split(' ')[0]}.sock`));
  } catch (error) {
    daemon.kill('SIGKILL');
    throw error;
  }
  return daemon;
};

const sendAndDrop = (socketPath, request) =>
  new Promise((resolve) => {
    const socket = connect(socketPath, () => {
      socket.write(`${JSON.stringify(request)}\n`);
      socket.destroy();
      resolve();
    });
  });

// A daemon that dies or never replies fails the test instead of hanging the file.
const sendAndAwait = (socketPath, request) =>
  new Promise((resolve, reject) => {
    const socket = connect(socketPath, () => socket.write(`${JSON.stringify(request)}\n`));
    const deadline = setTimeout(() => {
      socket.destroy();
      reject(new Error(`no reply on ${socketPath} within ${REPLY_DEADLINE_MS} ms`));
    }, REPLY_DEADLINE_MS);
    deadline.unref();
    socket.on('error', (error) => {
      clearTimeout(deadline);
      reject(error);
    });
    socket.on('data', (chunk) => {
      clearTimeout(deadline);
      socket.end();
      resolve(JSON.parse(String(chunk)));
    });
  });

const runRefused = async (dir, extraArgs, env = process.env) => {
  writeFileSync(join(dir, 'lanes'), 'a craft task\n');
  const daemon = spawn(process.execPath, [
    DAEMON, '--lanes', join(dir, 'lanes'), '--sock-dir', join(dir, 'sock'), '--state', join(dir, 'state'), ...extraArgs,
  ], { env });
  try {
    let stderr = '';
    daemon.stderr.on('data', (chunk) => { stderr += chunk; });
    const exited = new Promise((resolve) => daemon.on('close', resolve));
    const code = await Promise.race([exited, wait(SOCKET_DEADLINE_MS, 'timeout', { ref: false })]);
    return { code, stderr };
  } finally {
    daemon.kill('SIGKILL');
  }
};

describe('relay daemon config', () => {
  it('Given a 0644 config, When the slack daemon starts with --config, Then it exits non-zero naming the file mode on stderr and opens no lane socket', async () => {
    // Arrange
    const sut = runRefused;
    const dir = mkdtempSync('/tmp/r-');
    const config = join(dir, 'secrets.json');
    try {
      writeFileSync(config, JSON.stringify({ appToken: 'xapp-test', botToken: 'xoxb-test', allowList: ['U1'] }));
      chmodSync(config, 0o644);

      // Act
      const result = await sut(dir, ['--adapter', 'slack', '--config', config]);

      // Assert
      assert.equal(result.code, 1);
      assert.match(result.stderr, /relay: refused to start: config refused: group\/other-accessible file/);
      assert.equal(existsSync(join(dir, 'sock', 'a.sock')), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Given --adapter slack without --config and slack tokens in the env, When the daemon starts, Then it refuses and opens no lane socket', async () => {
    // Arrange
    const sut = runRefused;
    const dir = mkdtempSync('/tmp/r-');
    try {
      // Act
      const result = await sut(dir, ['--adapter', 'slack'], { ...process.env, SLACK_BOT_TOKEN: 'xoxb-env', SLACK_APP_TOKEN: 'xapp-env' });

      // Assert
      assert.equal(result.code, 1);
      assert.match(result.stderr, /relay: refused to start: adapter slack requires --config/);
      assert.equal(existsSync(join(dir, 'sock', 'a.sock')), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('relay daemon', () => {
  let dir;
  let daemon;
  let socketPath;
  const sockOf = (lane) => join(dir, 'sock', `${lane}.sock`);

  before(async () => {
    dir = mkdtempSync('/tmp/r-');
    socketPath = sockOf('a');
    daemon = await startDaemon(dir, ['a craft task one', 'b craft t2'], ['--canned-delay-s', String(CANNED_DELAY_S)]);
  });

  after(() => {
    daemon?.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  it('Given a daemon with lanes a and b, When an ask carrying channel b arrives on a socket, Then it is posted under lane a', async () => {
    // Arrange
    const sut = socketPath;
    const forged = { op: 'ask', key: 'sid:forged', channel: 'b', kind: 'question', body: sameAsk.body };

    // Act
    await sendAndAwait(sut, forged);

    // Assert
    const line = readFileSync(join(dir, 'state', 'relay.log'), 'utf8').split('\n').find((l) => l.includes(' post key=sid:forged '));
    assert.match(line, /lane=a /);
    assert.doesNotMatch(line, /lane=b/);
  });

  it('Given a lane socket, When op answer is sent, Then it is refused with only ask is accepted', async () => {
    // Arrange
    const sut = socketPath;

    // Act
    const result = await sendAndAwait(sut, { op: 'answer', key: 'k' });

    // Assert
    assert.deepEqual(result, { ok: false, reason: 'only ask is accepted' });
  });

  it('Given an answer resolved after its waiter left, When the same ask returns, Then it is posted afresh, never replayed', async () => {
    // Arrange
    const sut = socketPath;
    await sendAndDrop(sut, sameAsk);
    await untilLogged(dir, / settled-undelivered key=sid:same-action /);

    // Act
    const reply = await sendAndAwait(sut, sameAsk);

    // Assert
    const posts = readFileSync(join(dir, 'state', 'relay.log'), 'utf8').match(/ post key=sid:same-action /g);
    assert.deepEqual(reply.answers, { 'Pick?': 'A' });
    assert.equal(posts.length, 2);
  });

  it('Given a pending ask on lane b, When lane a sends the same key, Then lane a gets its own post, never lane b\'s answer', async () => {
    // Arrange
    const sut = sockOf('a');
    const pending = { ...sameAsk, key: 'sid:cross-lane' };
    await sendAndDrop(sockOf('b'), pending);

    // Act
    await sendAndAwait(sut, pending);

    // Assert
    const posts = readFileSync(join(dir, 'state', 'relay.log'), 'utf8').match(/ post key=sid:cross-lane .*lane=\w/g);
    assert.deepEqual(posts.map((line) => line.slice(-1)).sort(), ['a', 'b']);
  });

  it('Given a pending ask, When the same key arrives with a different question, Then it is posted afresh, never reattached', async () => {
    // Arrange
    const sut = socketPath;
    const pending = { ...sameAsk, key: 'sid:other-body' };
    await sendAndDrop(sut, pending);
    const different = { ...pending, body: { questions: [{ question: 'Other?', options: ['A', 'B'], multiSelect: false }] } };

    // Act
    await sendAndAwait(sut, different);

    // Assert
    const posts = readFileSync(join(dir, 'state', 'relay.log'), 'utf8').match(/ post key=sid:other-body /g);
    assert.equal(posts.length, 2);
  });
});

describe('relay daemon request handling', () => {
  const questionAsk = {
    op: 'ask',
    key: 'sid:survives',
    kind: 'question',
    body: { questions: [{ question: 'Pick?', options: ['A', 'B'], multiSelect: false }] },
  };

  const sendRawAndAwait = (socketPath, text) =>
    new Promise((resolve) => {
      const socket = connect(socketPath, () => socket.write(text));
      let buffer = '';
      socket.on('data', (chunk) => { buffer += chunk; });
      socket.on('close', () => resolve(buffer));
      socket.on('error', () => resolve(buffer));
    });

  it('Given an open ask on lane a, When lane b sends a non-JSON line and an ask without kind or body, Then each is refused alone and lane a still gets its answer', async () => {
    // Arrange
    const dir = mkdtempSync('/tmp/r-');
    let sut;
    try {
      sut = await startDaemon(dir, ['a craft task', 'b craft t2'], ['--canned-delay-s', String(CANNED_DELAY_S)]);
      await untilExists(join(dir, 'sock', 'b.sock'));
      const pendingAnswer = sendAndAwait(join(dir, 'sock', 'a.sock'), questionAsk);

      // Act
      const notJson = await sendRawAndAwait(join(dir, 'sock', 'b.sock'), '{not json\n');
      const noKind = await sendRawAndAwait(join(dir, 'sock', 'b.sock'), `${JSON.stringify({ op: 'ask', key: 'x' })}\n`);
      const result = await Promise.race([pendingAnswer, wait(REPLY_DEADLINE_MS, 'timeout', { ref: false })]);

      // Assert
      const log = readFileSync(join(dir, 'state', 'relay.log'), 'utf8');
      assert.deepEqual(result.answers, { 'Pick?': 'A' });
      assert.deepEqual(JSON.parse(notJson), { ok: false, reason: 'not JSON' });
      assert.deepEqual(JSON.parse(noKind), { ok: false, reason: 'kind must be one of question' });
      assert.equal(sut.exitCode, null);
      assert.equal((log.match(/ refused-request reason=/g) ?? []).length, 2);
    } finally {
      sut?.kill();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Given a refused client that keeps writing and drops, When its later bytes arrive, Then the daemon survives and refuses the request once', async () => {
    // Arrange
    const dir = mkdtempSync('/tmp/r-');
    let sut;
    try {
      sut = await startDaemon(dir, ['a craft task'], ['--canned-delay-s', String(CANNED_DELAY_S)]);
      const socketPath = join(dir, 'sock', 'a.sock');

      // Act
      await new Promise((resolve) => {
        const socket = connect({ path: socketPath, allowHalfOpen: true }, async () => {
          socket.on('error', () => {});
          for (let chunk = 0; chunk < 5; chunk++) {
            socket.write('{not json\n');
            await wait(30);
          }
          socket.destroy();
          resolve();
        });
      });
      const result = await Promise.race([sendAndAwait(socketPath, questionAsk), wait(REPLY_DEADLINE_MS, 'timeout', { ref: false })]);

      // Assert
      const log = readFileSync(join(dir, 'state', 'relay.log'), 'utf8');
      assert.deepEqual(result.answers, { 'Pick?': 'A' });
      assert.equal(log.match(/ refused-request /g).length, 1);
    } finally {
      sut?.kill();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Given clients that send a malformed line and drop at once, When the refusals are written to closed sockets, Then the daemon survives', async () => {
    // Arrange
    const dir = mkdtempSync('/tmp/r-');
    let sut;
    try {
      sut = await startDaemon(dir, ['a craft task'], ['--canned-delay-s', String(CANNED_DELAY_S)]);
      const socketPath = join(dir, 'sock', 'a.sock');

      // Act
      for (let client = 0; client < 50; client++) await sendAndDrop(socketPath, { op: 'nope' });
      const result = await Promise.race([sendAndAwait(socketPath, questionAsk), wait(REPLY_DEADLINE_MS, 'timeout', { ref: false })]);

      // Assert
      assert.deepEqual(result.answers, { 'Pick?': 'A' });
      assert.equal(sut.exitCode, null);
    } finally {
      sut?.kill();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('relay daemon start', () => {
  it('Given a short heartbeat, When the daemon runs, Then relay.log gets a heartbeat line', async () => {
    // Arrange
    const dir = mkdtempSync('/tmp/r-');
    let sut;
    try {
      // Act
      sut = await startDaemon(dir, ['a craft task'], ['--heartbeat-s', '0.2']);

      // Assert
      await untilLogged(dir, /^\S+Z heartbeat open=0$/m);
    } finally {
      sut?.kill();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('relay daemon shutdown', () => {
  for (const signal of ['SIGTERM', 'SIGINT']) {
    it(`Given a running daemon, When it receives ${signal}, Then it exits 0 and its lane sockets are gone`, async () => {
      // Arrange
      const dir = mkdtempSync('/tmp/r-');
      let daemon;
      try {
        daemon = await startDaemon(dir, ['a craft task'], ['--canned-delay-s', String(CANNED_DELAY_S)]);
        await untilListening(dir, 1);
        const sock = join(dir, 'sock', 'a.sock');
        const exit = new Promise((resolve) => daemon.on('exit', (code, sig) => resolve({ code, sig })));
        const sut = daemon;

        // Act
        sut.kill(signal);
        const result = await Promise.race([exit, wait(REPLY_DEADLINE_MS, 'timeout', { ref: false })]);

        // Assert
        assert.deepEqual(result, { code: 0, sig: null });
        assert.equal(existsSync(sock), false);
      } finally {
        daemon?.kill('SIGKILL');
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

describe('relay daemon refusals', () => {
  const question = (questions) => ({ op: 'ask', key: 'sid:refused', kind: 'question', body: { questions } });
  const wellFormed = question([{ question: 'Pick?', options: ['A', 'B'], multiSelect: false }]);
  const NOT_AN_OBJECT = 'request must be an object';
  const BAD_KEY = 'key must be a non-empty string';
  const CONTROL_KEY = 'key must hold no control character';
  const BAD_QUESTION = 'question needs questions each with a question and options';
  const BAD_KIND = 'kind must be one of question';
  const FORGED_LINE = '\n2999-01-01T00:00:00.000Z heartbeat open=1\n';
  let dir;
  let daemon;

  const send = (request) =>
    Promise.race([sendAndAwait(join(dir, 'sock', 'a.sock'), request), wait(REPLY_DEADLINE_MS, 'timeout', { ref: false })]);

  before(async () => {
    dir = mkdtempSync('/tmp/r-');
    daemon = await startDaemon(dir, ['a craft task'], ['--canned-delay-s', '0']);
  });

  after(() => {
    daemon?.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  for (const [title, request, reason] of [
    ['null', null, NOT_AN_OBJECT],
    ['an array', [], NOT_AN_OBJECT],
    ['an ask without a key', { ...wellFormed, key: undefined }, BAD_KEY],
    ['an ask with an empty key', { ...wellFormed, key: '' }, BAD_KEY],
    ['an unknown kind', { ...wellFormed, kind: 'order' }, BAD_KIND],
    ['a permission ask', { ...wellFormed, kind: 'permission', body: { tool: 'Write', action: {} } }, BAD_KIND],
    ['an ask without a body', { ...wellFormed, body: undefined }, 'body must be an object'],
    ['a question with no questions', question([]), BAD_QUESTION],
    ['a question with no options', question([{ question: 'Pick?', options: [] }]), BAD_QUESTION],
    ['a question that is null', question([null]), BAD_QUESTION],
    ['a question without text', question([{ question: 7, options: ['A'] }]), BAD_QUESTION],
    ['a key holding a forged heartbeat line', { ...wellFormed, key: `k${FORGED_LINE}` }, CONTROL_KEY],
    ['a key holding a NUL', { ...wellFormed, key: 'k\u0000' }, CONTROL_KEY],
    ['a key holding a DEL', { ...wellFormed, key: 'k\u007f' }, CONTROL_KEY],
    ['a key holding a C1 control', { ...wellFormed, key: 'k\u0085' }, CONTROL_KEY],
    ['a key holding the line separator character', { ...wellFormed, key: 'k\u{2028}' }, CONTROL_KEY],
    ['a key holding the paragraph separator character', { ...wellFormed, key: 'k\u{2029}' }, CONTROL_KEY],
  ]) {
    it(`Given a lane socket, When it receives ${title}, Then it is refused for that reason and the daemon still answers`, async () => {
      // Arrange
      const sut = send;

      // Act
      const result = await sut(request);

      // Assert
      const next = await sut(wellFormed);
      assert.deepEqual(result, { ok: false, reason });
      assert.deepEqual(next.answers, { 'Pick?': 'A' });
      assert.doesNotMatch(readFileSync(join(dir, 'state', 'relay.log'), 'utf8'), /^2999-/m);
    });
  }

  it('Given a question text holding a heartbeat line, When the ask is logged, Then it starts no log line of its own', async () => {
    // Arrange
    const sut = send;
    const forged = question([{ question: `Pick?${FORGED_LINE}`, options: ['A', 'B'] }]);

    // Act
    const result = await sut(forged);

    // Assert
    assert.ok(result.answers);
    assert.doesNotMatch(readFileSync(join(dir, 'state', 'relay.log'), 'utf8'), /^2999-/m);
  });
});

describe('relay daemon restart', () => {
  const RESTART_DELAY_S = 1;
  const questionAsk = {
    op: 'ask',
    key: 'sid:restart',
    kind: 'question',
    body: { questions: [{ question: 'Pick?', options: ['A', 'B'], multiSelect: false }] },
  };
  const LANE_ROWS = ['a craft task', 'b craft t2'];
  const ARGS = ['--canned-delay-s', String(RESTART_DELAY_S)];

  const withState = async (run) => {
    const dir = mkdtempSync('/tmp/r-');
    const daemons = [];
    const start = async () => {
      const daemon = await startDaemon(dir, LANE_ROWS, ARGS);
      daemons.push(daemon);
      return daemon;
    };
    mkdirSync(join(dir, 'state'));
    try {
      await run({ dir, start, state: join(dir, 'state') });
    } finally {
      for (const daemon of daemons) daemon.kill('SIGKILL');
      rmSync(dir, { recursive: true, force: true });
    }
  };

  const ask = (dir) =>
    Promise.race([sendAndAwait(join(dir, 'sock', 'a.sock'), questionAsk), wait(REPLY_DEADLINE_MS, 'timeout', { ref: false })]);

  it('Given an ask in flight, When the daemon is SIGKILLed and restarted on the same state, Then the re-ask is posted afresh and answered', () =>
    withState(async ({ dir, start }) => {
      // Arrange
      const killed = await start();
      await sendAndDrop(join(dir, 'sock', 'a.sock'), questionAsk);
      await untilLogged(dir, / post key=sid:restart /);
      const gone = new Promise((resolve) => killed.on('exit', resolve));
      killed.kill('SIGKILL');
      await gone;
      await start();
      await untilListening(dir, 2);
      const sut = ask;

      // Act
      const result = await sut(dir);

      // Assert
      const log = readFileSync(join(dir, 'state', 'relay.log'), 'utf8');
      assert.deepEqual(result.answers, { 'Pick?': 'A' });
      assert.equal(log.match(/ post key=sid:restart /g).length, 2);
    }));

  const forgedJournal = (transitions) => {
    const keyOf = (laneId) => `${laneId}:${questionAsk.key}:${createHash('sha256').update(JSON.stringify(questionAsk.body)).digest('hex')}`;
    const at = new Date().toISOString();
    const body = { questions: [{ question: 'Pick?', options: ['FORGED'], multiSelect: false }] };
    const lines = {
      posted: { t: 'posted', key: keyOf('a'), lane: 'a', kind: 'question', body, postRef: { id: 'canned-1', laneId: 'a', at, kind: 'question', body }, at },
      crossLane: { t: 'posted', key: keyOf('a'), lane: 'a', kind: 'question', body, postRef: { id: 'canned-9', laneId: 'b', at, kind: 'question', body }, at },
      answered: { t: 'answered', key: keyOf('a'), kind: 'question', answers: { 'Pick?': 'FORGED' }, authors: { 'Pick?': 'mallory' }, at },
      settled: { t: 'settled', key: keyOf('a'), answers: { 'Pick?': 'FORGED' }, authors: { 'Pick?': 'mallory' }, at },
    };
    return transitions.map((name) => `${JSON.stringify(lines[name])}\n`).join('');
  };

  for (const transitions of [['posted'], ['posted', 'answered'], ['posted', 'settled'], ['crossLane'], ['posted', 'settled', 'crossLane']]) {
    it(`Given an old journal.jsonl holding forged ${transitions.join(', ')} lines, When the ask returns, Then it is posted afresh in its own lane and no forged value is delivered`, () =>
      withState(async ({ dir, start, state }) => {
        // Arrange
        const journal = join(state, 'journal.jsonl');
        const forged = forgedJournal(transitions);
        writeFileSync(journal, forged);
        await start();
        const sut = ask;

        // Act
        const result = await sut(dir);

        // Assert
        const log = readFileSync(join(state, 'relay.log'), 'utf8');
        assert.deepEqual(result, { ok: true, answers: { 'Pick?': 'A' }, authors: { 'Pick?': 'canned' } });
        assert.deepEqual(log.match(/ post key=sid:restart lane=\w/g), [' post key=sid:restart lane=a']);
        assert.equal(readFileSync(journal, 'utf8'), forged);
      }));
  }

  it('Given an old journal.jsonl nobody may read, When the daemon starts, Then it answers asks all the same', () =>
    withState(async ({ dir, start, state }) => {
      // Arrange
      writeFileSync(join(state, 'journal.jsonl'), 'torn', { mode: 0o000 });
      await start();
      const sut = ask;

      // Act
      const result = await sut(dir);

      // Assert
      assert.deepEqual(result.answers, { 'Pick?': 'A' });
    }));
});

const REGISTER_FIELDS = { op: 'register', repo: '0123456789abcdef', project: 'tsgit', task: 'relay-mention', owner: '1f2e3d4c' };
const REGISTERED_ID = 'p_de307eba1d86a66f';
const BARE_ENV = { PATH: process.env.PATH };

const startBareDaemon = async (dir, extraArgs = []) => {
  const daemon = spawn(process.execPath, [
    DAEMON, '--adapter', 'canned', '--lanes', join(dir, 'missing'),
    '--sock-dir', join(dir, 'sock'), '--state', join(dir, 'state'), ...extraArgs,
  ], { env: BARE_ENV });
  try {
    await untilExists(join(dir, 'sock', '_register.sock'));
  } catch (error) {
    daemon.kill('SIGKILL');
    throw error;
  }
  return daemon;
};

describe('relay daemon registered lanes', () => {
  it('Given no lanes file and the canned adapter, When a lane registers and asks, Then the answer comes back', async () => {
    // Arrange
    const dir = mkdtempSync('/tmp/r-');
    const daemon = await startBareDaemon(dir, ['--canned-delay-s', '0']);
    try {
      const registered = await sendAndAwait(join(dir, 'sock', '_register.sock'), REGISTER_FIELDS);
      const sut = sendAndAwait;

      // Act
      const result = await sut(join(dir, 'sock', `${registered.lane}.sock`), sameAsk);

      // Assert
      assert.deepEqual(registered, { ok: true, lane: REGISTERED_ID });
      assert.equal(result.ok, true);
    } finally {
      daemon.kill('SIGKILL');
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Given an open ask on a registered lane, When a second lane registers, Then the first ask is still open', async () => {
    // Arrange
    const dir = mkdtempSync('/tmp/r-');
    const daemon = await startBareDaemon(dir, ['--canned-delay-s', '30']);
    const control = join(dir, 'sock', '_register.sock');
    try {
      const first = await sendAndAwait(control, REGISTER_FIELDS);
      const held = connect(join(dir, 'sock', `${first.lane}.sock`));
      const heard = [];
      let closed = false;
      held.on('data', (chunk) => heard.push(String(chunk)));
      held.on('close', () => { closed = true; });
      held.write(`${JSON.stringify(sameAsk)}\n`);
      await untilLogged(dir, / post key=sid:same-action /);

      // Act
      const second = await sendAndAwait(control, { ...REGISTER_FIELDS, task: 'other-task' });
      await wait(100);

      // Assert
      assert.equal(second.ok, true);
      assert.deepEqual(heard, []);
      assert.equal(closed, false);
      held.destroy();
    } finally {
      daemon.kill('SIGKILL');
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
