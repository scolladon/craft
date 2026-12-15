import assert from 'node:assert/strict';
import { mkdirSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { runHook, runPluginHook } from '../../src/relay/hook-main.js';
import { shortTempDir } from './helpers/short-temp.js';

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
    dir = shortTempDir();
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

const LANE = 'p_0123456789abcdef';
const SHA = 'a'.repeat(40);
const BLOB_LINE = `${SHA} blob 20\n`;
const MANIFEST = '---\nrelay: slack\n---\n';
const FALLBACK = (reason) => `relay-hook: ${reason}; falling back to the session prompt\n`;

describe('runPluginHook', () => {
  let dir;
  let common;
  let servers;
  let connects;
  let calls;

  beforeEach(() => {
    dir = shortTempDir();
    common = join(dir, 'tsgit', '.git');
    mkdirSync(common, { recursive: true });
    mkdirSync(join(dir, 'sock'));
    servers = [];
    connects = 0;
    calls = [];
  });

  afterEach(() => {
    mock.restoreAll();
    for (const server of servers) server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const env = (extra = {}) => ({
    CLAUDE_JOB_DIR: '/jobs/1f2e3d4c',
    CLAUDE_PROJECT_DIR: join(dir, 'tsgit'),
    CRAFT_RELAY_HOME: dir,
    ...extra,
  });

  const optedInRun = (overrides = {}) => (command, args) => {
    calls.push([command, ...args]);
    if (command === 'bash') return { status: 0, stdout: '' };
    if (args.includes('rev-parse')) return overrides.revParse ?? { status: 0, stdout: `${common}\nfalse\n` };
    if (args.includes('--batch-check')) return { status: 0, stdout: overrides.batch ?? BLOB_LINE };
    return { status: 0, stdout: MANIFEST };
  };

  const countingConnect = (...args) => {
    connects += 1;
    return connect(...args);
  };

  const listen = async (path, onConnection) => {
    const server = createServer(onConnection);
    servers.push(server);
    await new Promise((resolve) => server.listen(path, resolve));
  };

  const controlPath = () => join(dir, 'sock', '_register.sock');
  const lanePath = () => join(dir, 'sock', `${LANE}.sock`);

  const hook = (stdin, environment, extra = {}) => {
    const stdout = capture();
    const stderr = capture();
    const done = runPluginHook({
      stdin,
      env: environment,
      stdout,
      stderr,
      connect: countingConnect,
      run: optedInRun(),
      home: '/unused-home',
      readOptIn: async () => ({ optedIn: true }),
      registerDeadlineMs: 2000,
      ...extra,
    });
    return { stdout, stderr, done };
  };

  const ask = JSON.stringify(askPayload);

  const replyingControl = (reply, onRequest = () => {}) =>
    listen(controlPath(), (socket) => {
      socket.on('data', (chunk) => {
        onRequest(JSON.parse(String(chunk)));
        socket.write(`${reply}\n`);
      });
    });

  const settled = async (sut) => {
    const result = await within(sut.done);
    await new Promise((resolve) => setTimeout(resolve, 30));
    return result;
  };

  it('Given RELAY_SOCKET set and listening control and lane sockets, When the plugin hook runs on an ask, Then it connects zero times, runs nothing and prints nothing', async () => {
    // Arrange
    await replyingControl(JSON.stringify({ ok: true, lane: LANE }));
    const sut = hook(ask, env({ RELAY_SOCKET: join(dir, 'sock', 'launcher.sock') }), { run: (...args) => { calls.push(args); return { status: 1, stdout: '' }; } });

    // Act
    const result = await settled(sut);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(connects, 0);
    assert.deepEqual(calls, []);
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, '');
  });

  it('Given RELAY_SOCKET empty and a valid opt-in, When the plugin hook runs, Then it does not stay silent on that account', async () => {
    // Arrange
    const sut = hook(ask, env({ RELAY_SOCKET: '' }));

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stderr.out, FALLBACK('relay not running (ENOENT)'));
  });

  for (const [label, jobDir] of [['unset', undefined], ['empty', '']]) {
    it(`Given CLAUDE_JOB_DIR ${label}, When it runs, Then it runs nothing and prints nothing`, async () => {
      // Arrange
      const sut = hook(ask, env({ CLAUDE_JOB_DIR: jobDir }));

      // Act
      await settled(sut);

      // Assert
      assert.deepEqual(calls, []);
      assert.equal(connects, 0);
      assert.equal(sut.stdout.out, '');
      assert.equal(sut.stderr.out, '');
    });
  }

  for (const [label, payload] of [
    ['a PermissionRequest', { ...askPayload, hook_event_name: 'PermissionRequest' }],
    ['another tool', { ...askPayload, tool_name: 'Bash' }],
  ]) {
    it(`Given ${label}, When it runs, Then it prints nothing`, async () => {
      // Arrange
      const sut = hook(JSON.stringify(payload), env());

      // Act
      await settled(sut);

      // Assert
      assert.equal(connects, 0);
      assert.equal(sut.stdout.out, '');
      assert.equal(sut.stderr.out, '');
    });
  }

  it('Given stdin that is not JSON, When it runs, Then stderr is the unparseable stdin line', async () => {
    // Arrange
    const sut = hook('not json', env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('unparseable stdin'));
  });

  it('Given a control reply whose lane is a list holding a valid lane, When it runs, Then the lane is refused', async () => {
    // Arrange
    await replyingControl(JSON.stringify({ ok: true, lane: [LANE] }));
    const sut = hook(ask, env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('reply without a valid lane'));
  });

  it('Given stdin holding the JSON value null, When it runs, Then stderr is the unparseable stdin line', async () => {
    // Arrange
    const sut = hook('null', env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('unparseable stdin'));
  });

  it('Given a project that is not inside a git work tree, When it runs, Then nothing is printed and nothing connects', async () => {
    // Arrange
    const run = optedInRun({ revParse: { status: 128, stdout: '' } });
    const sut = hook(ask, env(), { run });

    // Act
    await settled(sut);

    // Assert
    assert.equal(connects, 0);
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, '');
  });

  it('Given a manifest path that is a tree, When it runs, Then stderr is the manifest refused line', async () => {
    // Arrange
    const run = optedInRun({ batch: `${SHA} tree 4\n` });
    const sut = hook(ask, env(), { run });

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('manifest refused: not a file'));
    assert.equal(connects, 0);
  });

  it('Given a manifest whose relay value is refused, When it runs, Then stderr is that problem line', async () => {
    // Arrange
    const problem = 'relay refused: unknown relay: zulip (expected slack)';
    const sut = hook(ask, env(), { readOptIn: async () => ({ problem }) });

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK(problem));
    assert.equal(connects, 0);
  });

  it('Given an opted-in session and no control socket, When it runs, Then stderr is the relay not running line', async () => {
    // Arrange
    const sut = hook(ask, env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('relay not running (ENOENT)'));
  });

  it('Given an opted-in session and a question without options, When it runs, Then stderr is the unrelayable line and nothing connects', async () => {
    // Arrange
    const payload = { ...askPayload, tool_input: { questions: [{ question: 'Pick one?' }] } };
    const sut = hook(JSON.stringify(payload), env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('unrelayable payload'));
    assert.equal(connects, 0);
  });

  it('Given a non-opted-in session and a question without options, When it runs, Then it stays silent', async () => {
    // Arrange
    const payload = { ...askPayload, tool_input: { questions: [{ question: 'Pick one?' }] } };
    const sut = hook(JSON.stringify(payload), env(), { readOptIn: async () => ({ optedIn: false }) });

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stderr.out, '');
    assert.equal(connects, 0);
  });

  it('Given a control reply that refuses, When it runs, Then stderr is the daemon refused line', async () => {
    // Arrange
    await replyingControl(JSON.stringify({ ok: false, reason: 'lane limit reached' }));
    const sut = hook(ask, env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('daemon refused: lane limit reached'));
  });

  it('Given a control reply that is not JSON, When it runs, Then stderr is the unparseable reply line', async () => {
    // Arrange
    await replyingControl('garbage');
    const sut = hook(ask, env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('unparseable reply'));
  });

  for (const lane of ['../x', 'p_ZZ', 'p_0123456789abcdef/../x', 7, undefined]) {
    it(`Given a control reply with the lane ${JSON.stringify(lane)}, When it runs, Then the lane is refused and the lane socket sees nothing`, async () => {
      // Arrange
      let laneConnections = 0;
      await listen(lanePath(), () => {
        laneConnections += 1;
      });
      await replyingControl(JSON.stringify({ ok: true, lane }));
      const sut = hook(ask, env());

      // Act
      await settled(sut);

      // Assert
      assert.equal(sut.stdout.out, '');
      assert.equal(sut.stderr.out, FALLBACK('reply without a valid lane'));
      assert.equal(laneConnections, 0);
    });
  }

  it('Given an opted-in session, When it registers, Then the request names the repo, project, task and owner', async () => {
    // Arrange
    let request;
    await replyingControl(JSON.stringify({ ok: false, reason: 'x' }), (received) => {
      request = received;
    });
    const sut = hook(ask, env());

    // Act
    await settled(sut);

    // Assert
    assert.match(request.repo, /^[0-9a-f]{16}$/);
    assert.deepEqual(request, {
      op: 'register',
      repo: request.repo,
      project: 'tsgit',
      task: 'job-1f2e3d4c',
      owner: '1f2e3d4c',
    });
  });

  it('Given a control socket that never replies, When the deadline is 50 ms, Then stderr is the register timed out line', async () => {
    // Arrange
    await listen(controlPath(), () => {});
    const sut = hook(ask, env(), { registerDeadlineMs: 50 });

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('register timed out'));
  });

  it('Given a control reply inside the deadline, When the hook has an outcome, Then the deadline timer is cleared', async () => {
    // Arrange
    const DEADLINE = 4321;
    const handles = [];
    const realSetTimeout = globalThis.setTimeout;
    mock.method(globalThis, 'setTimeout', (callback, ms, ...rest) => {
      const handle = realSetTimeout(callback, ms, ...rest);
      if (ms === DEADLINE) handles.push(handle);
      return handle;
    });
    const cleared = [];
    const realClearTimeout = globalThis.clearTimeout;
    mock.method(globalThis, 'clearTimeout', (handle) => {
      cleared.push(handle);
      return realClearTimeout(handle);
    });
    await replyingControl(JSON.stringify({ ok: false, reason: 'x' }));
    const sut = hook(ask, env(), { registerDeadlineMs: DEADLINE });

    // Act
    await within(sut.done);

    // Assert
    assert.equal(handles.length, 1);
    assert.equal(cleared.includes(handles[0]), true);
  });

  it('Given a registration that throws, When it runs, Then stderr names the failure', async () => {
    // Arrange
    const sut = hook(ask, env(), { readOptIn: async () => { throw new Error('boom'); } });

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('registration failed (boom)'));
  });

  it('Given no register deadline from the caller, When it registers, Then the hook waits five seconds for the reply', async () => {
    // Arrange
    const FIVE_SECONDS_MS = 5000;
    const delays = [];
    const realSetTimeout = globalThis.setTimeout;
    mock.method(globalThis, 'setTimeout', (callback, ms, ...rest) => {
      delays.push(ms);
      return realSetTimeout(callback, ms, ...rest);
    });
    await replyingControl(JSON.stringify({ ok: false, reason: 'x' }));
    const sut = hook(ask, env(), { registerDeadlineMs: undefined });

    // Act
    await sut.done;

    // Assert
    assert.equal(sut.stderr.out, FALLBACK('daemon refused: x'));
    assert.equal(delays.includes(FIVE_SECONDS_MS), true);
  });

  it('Given a valid lane whose socket is gone, When it asks, Then stderr is the daemon unreachable line', async () => {
    // Arrange
    await replyingControl(JSON.stringify({ ok: true, lane: LANE }));
    const sut = hook(ask, env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stdout.out, '');
    assert.equal(sut.stderr.out, FALLBACK('daemon unreachable (ENOENT)'));
  });

  it('Given a reason holding a newline, a terminal escape and a direction override, When it falls back, Then stderr is one plain line', async () => {
    // Arrange
    await replyingControl(JSON.stringify({ ok: false, reason: 'a\nb\u001bc\u202ed' }));
    const sut = hook(ask, env());

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stderr.out, FALLBACK('daemon refused: a b c d'));
  });

  it('Given a reason with a two-unit character across the cut, When it falls back, Then that character is kept whole', async () => {
    // Arrange
    const GRIN = String.fromCodePoint(0x1f600);
    const sut = hook(ask, env(), { readOptIn: async () => ({ problem: `${'x'.repeat(299)}${GRIN}tail` }) });

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stderr.out, FALLBACK(`${'x'.repeat(299)}${GRIN}`));
  });

  it('Given a reason of 10000 characters, When it falls back, Then stderr holds its first 300', async () => {
    // Arrange
    const problem = 'x'.repeat(10000);
    const sut = hook(ask, env(), { readOptIn: async () => ({ problem }) });

    // Act
    await settled(sut);

    // Assert
    assert.equal(sut.stderr.out, FALLBACK('x'.repeat(300)));
  });

  it('Given an opted-in session and a daemon that answers, When the plugin hook runs, Then stdout holds the answers and the ask carries no lane field', async () => {
    // Arrange
    let asked;
    await replyingControl(JSON.stringify({ ok: true, lane: LANE }));
    await listen(lanePath(), (socket) => {
      socket.on('data', (chunk) => {
        asked = JSON.parse(String(chunk));
        socket.write(`${JSON.stringify({ ok: true, answers: { 'Pick one?': 'A' } })}\n`);
      });
    });
    const sut = hook(ask, env());

    // Act
    const result = await within(sut.done);

    // Assert
    assert.equal(result, 'resolved');
    assert.deepEqual(JSON.parse(sut.stdout.out).hookSpecificOutput.updatedInput.answers, { 'Pick one?': 'A' });
    assert.equal(asked.op, 'ask');
    assert.equal('lane' in asked, false);
    assert.equal('channel' in asked, false);
    assert.equal(sut.stderr.out, '');
  });
});
