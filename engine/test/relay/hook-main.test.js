import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { runHook } from '../../src/relay/hook-main.js';

const askPayload = {
  session_id: 'sid-1',
  hook_event_name: 'PreToolUse',
  tool_name: 'AskUserQuestion',
  tool_use_id: 'toolu_1',
  tool_input: {
    questions: [
      {
        question: 'Pick one?',
        header: 'H',
        options: [
          { label: 'A', description: 'a' },
          { label: 'B', description: 'b' },
        ],
        multiSelect: false,
      },
    ],
  },
};

const capture = () => ({ out: '', write(s) { this.out += s; } });

const run = (stdin, env) => {
  const stdout = capture();
  const stderr = capture();
  const done = runHook({ stdin, env, stdout, stderr, connect });
  return { stdout, stderr, done };
};

const within = (promise, ms = 2000) =>
  Promise.race([
    promise.then(() => 'resolved'),
    new Promise((resolve) => setTimeout(() => resolve('timeout'), ms)),
  ]);

describe('runHook', () => {
  let dir;
  let server;

  beforeEach(() => {
    dir = mkdtempSync('/tmp/r-');
  });

  afterEach(() => {
    server?.close();
    server = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  const listen = async (name, onConnection) => {
    const path = join(dir, name);
    server = createServer(onConnection);
    await new Promise((resolve) => server.listen(path, resolve));
    return path;
  };

  const askWith = async (name, onConnection) => {
    const path = await listen(name, onConnection);
    return run(JSON.stringify(askPayload), { RELAY_SOCKET: path });
  };

  it('Given RELAY_CHANNEL set, When the hook relays an ask, Then the request carries no channel field', async () => {
    // Arrange
    let request;
    const path = await listen('fake.sock', (socket) => {
      socket.on('data', (chunk) => {
        request = JSON.parse(String(chunk));
        socket.write(`${JSON.stringify({ ok: true, answers: { 'Pick one?': 'A' } })}\n`);
      });
    });
    const sut = run(JSON.stringify(askPayload), { RELAY_SOCKET: path, RELAY_CHANNEL: 'forged/lane' });

    // Act
    await sut.done;

    // Assert
    assert.equal('channel' in request, false);
    assert.equal(request.op, 'ask');
    assert.equal(request.kind, 'question');
    assert.equal(JSON.parse(sut.stdout.out).hookSpecificOutput.permissionDecision, 'allow');
  });

  it('Given RELAY_SOCKET unset, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = run(JSON.stringify(askPayload), {});

    // Act
    await sut.done;

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: RELAY_SOCKET unset; falling back to the session prompt\n');
  });

  it('Given RELAY_SOCKET empty, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = run(JSON.stringify(askPayload), { RELAY_SOCKET: '' });

    // Act
    await sut.done;

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: RELAY_SOCKET unset; falling back to the session prompt\n');
  });

  it('Given a socket path that does not exist, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = run(JSON.stringify(askPayload), { RELAY_SOCKET: join(dir, 'missing.sock') });

    // Act
    await sut.done;

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(
      sut.stderr.out,
      'relay-hook: daemon unreachable (ENOENT); falling back to the session prompt\n',
    );
  });

  it('Given a daemon that refuses the ask, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = await askWith('refusing.sock', (socket) => {
      socket.on('data', () => socket.end(`${JSON.stringify({ ok: false, reason: 'x' })}\n`));
    });

    // Act
    await sut.done;

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: daemon refused: x; falling back to the session prompt\n');
  });

  it('Given stdin that is not JSON, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = run('not json', { RELAY_SOCKET: join(dir, 'unused.sock') });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: unparseable stdin; falling back to the session prompt\n');
  });

  it('Given a daemon reply that is not JSON, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = await askWith('garbled.sock', (socket) => {
      socket.on('data', () => socket.end('garbage\n'));
    });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: unparseable reply; falling back to the session prompt\n');
  });

  it('Given a daemon reply that is the JSON value null, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = await askWith('null-reply.sock', (socket) => {
      socket.on('data', () => socket.end('null\n'));
    });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: unparseable reply; falling back to the session prompt\n');
  });

  it('Given a daemon reply that is an empty line, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = await askWith('empty-line.sock', (socket) => {
      socket.on('data', () => socket.write('\n'));
    });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: unparseable reply; falling back to the session prompt\n');
  });

  for (const [label, reply] of [
    ['missing', { ok: true }],
    ['null', { ok: true, answers: null }],
    ['an array', { ok: true, answers: ['A'] }],
    ['a string', { ok: true, answers: 'A' }],
  ]) {
    it(`Given a daemon reply whose answers are ${label}, When the hook runs, Then it prints nothing and the reason on stderr`, async () => {
      // Arrange
      const sut = await askWith('noanswers.sock', (socket) => {
        socket.on('data', () => socket.end(`${JSON.stringify(reply)}\n`));
      });

      // Act
      const result = await within(sut.done);

      // Assert
      assert.equal(result, 'resolved');
      assert.equal(sut.stdout.out, '');
      assert.equal(sut.stderr.out, 'relay-hook: reply without answers; falling back to the session prompt\n');
    });
  }

  it('Given a reply whose ok is not exactly true, When the hook runs, Then it prints nothing and the refusal on stderr', async () => {
    // Arrange
    const sut = await askWith('truthy.sock', (socket) => {
      socket.on('data', () => socket.end(`${JSON.stringify({ ok: 'yes', answers: { 'Pick one?': 'A' } })}\n`));
    });

    // Act
    await sut.done;

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.match(sut.stderr.out, /daemon refused: /);
  });

  it('Given a daemon that closes without a reply, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = await askWith('silent.sock', (socket) => {
      socket.on('data', () => socket.end());
    });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: daemon closed without a reply; falling back to the session prompt\n');
  });

  it('Given a reply split across several chunks, When the hook runs, Then stdout is written exactly once', async () => {
    // Arrange
    const line = `${JSON.stringify({ ok: true, answers: { 'Pick one?': 'A' } })}\n`;
    const sut = await askWith('chunked.sock', (socket) => {
      socket.on('data', () => {
        socket.write(line.slice(0, 5));
        setTimeout(() => socket.write(line.slice(5)), 20);
      });
    });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(sut.stdout.out, JSON.stringify(JSON.parse(sut.stdout.out)));
    assert.equal(JSON.parse(sut.stdout.out).hookSpecificOutput.permissionDecision, 'allow');
    assert.equal(sut.stderr.out, '');
  });

  it('Given a second line after the reply, When the hook runs, Then stdout is written exactly once', async () => {
    // Arrange
    const ok = `${JSON.stringify({ ok: true, answers: { 'Pick one?': 'A' } })}\n`;
    const sut = await askWith('twice.sock', (socket) => {
      socket.on('data', () => socket.write(`${ok}${JSON.stringify({ ok: false, reason: 'late' })}\n`));
    });

    // Act
    await within(sut.done);

    // Assert
    assert.equal(sut.stdout.out, JSON.stringify(JSON.parse(sut.stdout.out)));
    assert.equal(sut.stderr.out, '');
  });

  it('Given a daemon that closes right after a good reply, When the hook runs, Then nothing extra reaches stderr', async () => {
    // Arrange
    const sut = await askWith('closing.sock', (socket) => {
      socket.on('data', () =>
        socket.end(`${JSON.stringify({ ok: true, answers: { 'Pick one?': 'A' } })}\n`),
      );
    });

    // Act
    await within(sut.done);
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert
    assert.equal(sut.stderr.out, '');
    assert.equal(JSON.parse(sut.stdout.out).hookSpecificOutput.permissionDecision, 'allow');
  });

  it('Given a PermissionRequest for AskUserQuestion and a listening socket, When the hook runs, Then no connection is made and nothing is printed', async () => {
    // Arrange
    let connections = 0;
    const path = await listen('perm.sock', () => {
      connections += 1;
    });
    const payload = { ...askPayload, hook_event_name: 'PermissionRequest' };
    const sut = run(JSON.stringify(payload), { RELAY_SOCKET: path });

    // Act
    const result = await within(sut.done);
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(connections, 0);
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, '');
  });

  it('Given stdin holding the JSON value null, When the hook runs, Then it prints nothing and the reason on stderr', async () => {
    // Arrange
    const sut = run('null', { RELAY_SOCKET: join(dir, 'x.sock') });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, 'relay-hook: unparseable stdin; falling back to the session prompt\n');
  });

  it('Given a reply whose two-byte character is split across chunks, When the hook runs, Then the answer keeps the character', async () => {
    // Arrange
    const line = Buffer.from(`${JSON.stringify({ ok: true, answers: { 'Pick one?': 'caf\u00e9' } })}\n`);
    const cut = line.indexOf(0xc3) + 1;
    const sut = await askWith('split.sock', (socket) => {
      socket.once('data', () => {
        socket.write(line.subarray(0, cut));
        setTimeout(() => socket.write(line.subarray(cut)), 50);
      });
    });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(JSON.parse(sut.stdout.out).hookSpecificOutput.updatedInput.answers['Pick one?'], 'caf\u00e9');
  });

  it('Given a payload for another tool, When the hook runs, Then nothing is printed', async () => {
    // Arrange
    const sut = run(JSON.stringify({ ...askPayload, tool_name: 'Bash' }), { RELAY_SOCKET: join(dir, 'x.sock') });

    // Act
    await sut.done;

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, '');
  });

  const UNRELAYABLE = 'relay-hook: unrelayable payload; falling back to the session prompt\n';

  const runUnrelayable = async (toolInput) => {
    let connections = 0;
    const path = await listen('bad.sock', () => {
      connections += 1;
    });
    const sut = run(JSON.stringify({ ...askPayload, tool_input: toolInput }), { RELAY_SOCKET: path });
    const result = await within(sut.done);
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { result, connections: () => connections, stdout: sut.stdout.out, stderr: sut.stderr.out };
  };

  it('Given an AskUserQuestion payload with no questions, When the hook runs, Then no connection is made and the reason is on stderr', async () => {
    // Arrange
    const sut = runUnrelayable;

    // Act
    const outcome = await sut({});

    // Assert
    assert.equal(outcome.result, 'resolved');
    assert.equal(outcome.connections(), 0);
    assert.equal(outcome.stdout, '');
    assert.equal(outcome.stderr, UNRELAYABLE);
  });

  it('Given an AskUserQuestion payload whose question has no options, When the hook runs, Then no connection is made and the reason is on stderr', async () => {
    // Arrange
    const sut = runUnrelayable;

    // Act
    const outcome = await sut({ questions: [{ question: 'Pick one?' }] });

    // Assert
    assert.equal(outcome.result, 'resolved');
    assert.equal(outcome.connections(), 0);
    assert.equal(outcome.stdout, '');
    assert.equal(outcome.stderr, UNRELAYABLE);
  });
});
