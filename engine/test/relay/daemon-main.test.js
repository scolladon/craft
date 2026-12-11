import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, symlinkSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { afterEach, describe, it } from 'node:test';
import { EXPIRY_GRACE_S } from '../../src/relay/relay.js';
import { MAX_REQUEST_BYTES, MAX_SOCKET_PATH_BYTES, handle, main, oneLine, requestProblem, socketPathProblem } from '../../src/relay/daemon-main.js';

const question = { question: 'Which?', options: [{ label: 'a' }] };
const ask = (overrides = {}) => ({ op: 'ask', key: 'k', kind: 'question', body: { questions: [question] }, ...overrides });
const withoutField = (field) => {
  const { [field]: _omitted, ...rest } = ask();
  return rest;
};

const CONTROL_KEY = 'key must hold no control character';
const QUESTION_SHAPE = 'question needs questions each with a question and options';

const rows = [
  ['a well-formed one-question ask', ask(), null],
  ['null', null, 'request must be an object'],
  ['an array', [], 'request must be an object'],
  ['an answer op', { op: 'answer', key: 'k' }, 'only ask is accepted'],
  ['a missing key', withoutField('key'), 'key must be a non-empty string'],
  ['an empty key', ask({ key: '' }), 'key must be a non-empty string'],
  ['a key forging a heartbeat line', ask({ key: 'k\n2999-01-01T00:00:00.000Z heartbeat open=1\n' }), CONTROL_KEY],
  ['a key holding NUL', ask({ key: 'k\u0000' }), CONTROL_KEY],
  ['a key holding DEL', ask({ key: 'k\u007f' }), CONTROL_KEY],
  ['a key holding a C1 control', ask({ key: 'k\u0085' }), CONTROL_KEY],
  ['a key holding U+2028', ask({ key: 'k\u{2028}' }), CONTROL_KEY],
  ['a key holding U+2029', ask({ key: 'k\u{2029}' }), CONTROL_KEY],
  ['kind order', ask({ kind: 'order' }), 'kind must be one of question'],
  ['kind permission', ask({ kind: 'permission', body: { tool: 'Write', action: {} } }), 'kind must be one of question'],
  ['a missing body', withoutField('body'), 'body must be an object'],
  ['an array body', ask({ body: [] }), 'body must be an object'],
  ['empty questions', ask({ body: { questions: [] } }), QUESTION_SHAPE],
  ['missing questions', ask({ body: {} }), QUESTION_SHAPE],
  ['empty options', ask({ body: { questions: [{ question: 'Q', options: [] }] } }), QUESTION_SHAPE],
  ['non-array options', ask({ body: { questions: [{ question: 'Q', options: 'a' }] } }), QUESTION_SHAPE],
  ['a null question', ask({ body: { questions: [null] } }), QUESTION_SHAPE],
  ['an array question', ask({ body: { questions: [[]] } }), QUESTION_SHAPE],
  ['a valid question followed by a null one', ask({ body: { questions: [question, null] } }), QUESTION_SHAPE],
  ['a non-string question text', ask({ body: { questions: [{ question: 3, options: [{}] }] } }), QUESTION_SHAPE],
];

describe('requestProblem', () => {
  for (const [name, request, expected] of rows) {
    it(`Given ${name}, When checked, Then the problem is ${expected ?? 'none'}`, () => {
      // Arrange
      const sut = requestProblem;
      // Act
      const result = sut(request);
      // Assert
      assert.equal(result, expected);
    });
  }
});

describe('oneLine', () => {
  it('Given text holding a newline, a U+2028 and a NUL, When made one line, Then each becomes a space', () => {
    // Arrange
    const sut = oneLine;
    // Act
    const result = sut('a\nb\u{2028}c\x00d');
    // Assert
    assert.equal(result, 'a b c d');
  });
});

describe('socketPathProblem', () => {
  const SUFFIX_BYTES = Buffer.byteLength('/a.sock');
  const lanesOf = (...ids) => new Map(ids.map((id) => [id, { id, project: 'proj', task: 'one' }]));
  const sockDirOf = (bytes, unit = 'x') => `/${unit.repeat((bytes - 1) / Buffer.byteLength(unit))}`;

  it('Given a lane whose socket path is exactly 104 bytes, When checked, Then there is no problem', () => {
    // Arrange
    const sut = socketPathProblem;
    const sockDir = sockDirOf(MAX_SOCKET_PATH_BYTES - SUFFIX_BYTES);
    // Act
    const result = sut(sockDir, lanesOf('a'));
    // Assert
    assert.equal(result, null);
  });

  it('Given a lane whose socket path is 105 bytes, When checked, Then the problem names the lane and the byte count', () => {
    // Arrange
    const sut = socketPathProblem;
    const sockDir = sockDirOf(MAX_SOCKET_PATH_BYTES - SUFFIX_BYTES + 1);
    // Act
    const result = sut(sockDir, lanesOf('a'));
    // Assert
    assert.equal(result, 'lane a: socket path is 105 bytes, over 104');
  });

  it('Given a two-byte character path under 104 characters but over 104 bytes, When checked, Then bytes are counted, not characters', () => {
    // Arrange
    const sut = socketPathProblem;
    const sockDir = sockDirOf(MAX_SOCKET_PATH_BYTES - SUFFIX_BYTES + 2, 'é');
    // Act
    const result = sut(sockDir, lanesOf('a'));
    // Assert
    assert.equal(result, 'lane a: socket path is 106 bytes, over 104');
  });

  it('Given a short lane id and a longer one that alone exceeds the bound, When checked, Then the problem names the longer lane', () => {
    // Arrange
    const sut = socketPathProblem;
    const sockDir = sockDirOf(MAX_SOCKET_PATH_BYTES - SUFFIX_BYTES);
    // Act
    const result = sut(sockDir, lanesOf('a', 'bb'));
    // Assert
    assert.equal(result, 'lane bb: socket path is 105 bytes, over 104');
  });
});

const REFUSED = 'relay: refused to start: ';

const sandbox = () => {
  const roots = [];
  const started = [];
  const root = () => {
    const path = mkdtempSync('/tmp/r-');
    roots.push(path);
    return path;
  };
  const layout = (laneRows = 'a proj one') => {
    const dir = root();
    const lanes = join(dir, 'lanes.tsv');
    writeFileSync(lanes, laneRows);
    return { dir, lanes, state: join(dir, 'state'), sockDir: join(dir, 'sock') };
  };
  const argvOf = ({ lanes, state, sockDir }, extra = []) => ['--lanes', lanes, '--sock-dir', sockDir, '--state', state, ...extra];
  const start = async (argv, io = {}) => {
    const stderr = [];
    const result = await main(argv, { stderr: { write: (text) => stderr.push(text) }, ...io });
    if (result.close) started.push(result);
    return { result, stderr: stderr.join('') };
  };
  const cleanup = async () => {
    await Promise.all(started.splice(0).map((daemon) => daemon.close()));
    for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
  };
  return { layout, argvOf, start, cleanup };
};

describe('main refusals', () => {
  const env = sandbox();
  afterEach(env.cleanup);

  it('Given an unknown positional argument, When the daemon starts, Then it refuses with exit code 1', async () => {
    // Arrange
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(['/nonexistent']);
    // Assert
    assert.equal(result.code, 1);
    assert.match(stderr, /^relay: refused to start: .*\n$/);
  });

  it('Given no required option, When the daemon starts, Then it refuses naming the three options', async () => {
    // Arrange
    const sut = env.start;
    // Act
    const { result, stderr } = await sut([]);
    // Assert
    assert.equal(result.code, 1);
    assert.equal(stderr, `${REFUSED}--lanes, --sock-dir and --state are required\n`);
  });

  for (const missing of ['--lanes', '--sock-dir', '--state']) {
    it(`Given only ${missing} missing, When the daemon starts, Then it refuses naming the three options`, async () => {
      // Arrange
      const layout = env.layout();
      const argv = env.argvOf(layout);
      const at = argv.indexOf(missing);
      argv.splice(at, 2);
      const sut = env.start;
      // Act
      const { result, stderr } = await sut(argv);
      // Assert
      assert.equal(result.code, 1);
      assert.equal(stderr, `${REFUSED}--lanes, --sock-dir and --state are required\n`);
    });
  }

  it('Given every required option and a stray positional argument, When the daemon starts, Then it refuses and creates no socket dir', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    const { result } = await sut(env.argvOf(layout, ['--adapter', 'canned', 'stray']));
    // Assert
    assert.equal(result.code, 1);
    assert.equal(existsSync(layout.sockDir), false);
  });

  it('Given an unreadable lane table, When the daemon starts, Then it refuses', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(env.argvOf({ ...layout, lanes: join(layout.dir, 'missing.tsv') }));
    // Assert
    assert.equal(result.code, 1);
    assert.match(stderr, /^relay: refused to start: ENOENT/);
  });

  it('Given an invalid lane table, When the daemon starts, Then it refuses with the table reason', async () => {
    // Arrange
    const layout = env.layout('only two');
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(env.argvOf(layout));
    // Assert
    assert.equal(result.code, 1);
    assert.equal(stderr, `${REFUSED}lane table refused: row needs 3 fields: only two\n`);
  });

  it('Given no adapter flag and no config, When the daemon starts, Then it refuses because adapter slack requires --config', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(env.argvOf(layout));
    // Assert
    assert.equal(result.code, 1);
    assert.equal(stderr, `${REFUSED}adapter slack requires --config\n`);
    assert.equal(existsSync(layout.sockDir), false);
  });

  it('Given an unreadable config, When the daemon starts, Then it refuses with the config reason', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(env.argvOf(layout, ['--config', join(layout.dir, 'missing.json')]));
    // Assert
    assert.equal(result.code, 1);
    assert.match(stderr, /^relay: refused to start: config refused: /);
  });

  it('Given the adapter name zulip, When the daemon starts, Then it refuses because adapter zulip requires --config', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(env.argvOf(layout, ['--adapter', 'zulip']));
    // Assert
    assert.equal(result.code, 1);
    assert.equal(stderr, `${REFUSED}adapter zulip requires --config\n`);
  });

  it('Given the adapter zulip and a config, When the daemon starts, Then it refuses with the config reason', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(env.argvOf(layout, ['--adapter', 'zulip', '--config', join(layout.dir, 'c.json')]));
    // Assert
    assert.equal(result.code, 1);
    assert.equal(stderr, `${REFUSED}config refused: unknown adapter\n`);
  });

  it('Given a socket dir whose lane path exceeds 104 bytes, When the daemon starts, Then it refuses naming the lane and creates no socket dir', async () => {
    // Arrange
    const layout = env.layout();
    const sockDir = join(layout.dir, 'x'.repeat(100));
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(env.argvOf({ ...layout, sockDir }, ['--adapter', 'canned']));
    // Assert
    assert.equal(result.code, 1);
    assert.equal(stderr, `${REFUSED}lane a: socket path is ${Buffer.byteLength(join(sockDir, 'a.sock'))} bytes, over 104\n`);
    assert.equal(existsSync(sockDir), false);
  });
});

const SOCKET_MODE = 0o600;

const fakeAdapter = (overrides = {}) => {
  const calls = { start: 0, stop: 0 };
  const adapter = {
    name: 'fake',
    botId: undefined,
    start: async () => {
      calls.start += 1;
    },
    stop: async () => {
      calls.stop += 1;
    },
    post: async (lane) => ({ id: 'p1', laneId: lane.id, at: new Date().toISOString() }),
    candidates: async function* () {},
    settle: async () => {},
    notice: async () => {},
    ...overrides,
  };
  return { adapter, calls, create: () => adapter };
};

const sendLine = (socketPath, request) =>
  new Promise((resolve, reject) => {
    const client = connect(socketPath);
    let reply = '';
    client.setEncoding('utf8');
    client.on('error', reject);
    client.on('data', (chunk) => {
      reply += chunk;
      if (reply.includes('\n')) {
        client.destroy();
        resolve(JSON.parse(reply));
      }
    });
    client.write(`${JSON.stringify(request)}\n`);
  });

const questionAsk = (key = 'sid:q') => ({ op: 'ask', key, kind: 'question', body: { questions: [question] } });
const logOf = (layout) => readFileSync(join(layout.state, 'relay.log'), 'utf8');

describe('main with an injected adapter', () => {
  const env = sandbox();
  afterEach(env.cleanup);
  const cannedArgs = (layout) => env.argvOf(layout, ['--adapter', 'canned']);

  it('Given an adapter whose start rejects, When the daemon starts, Then it refuses with the cause and opens no lane socket', async () => {
    // Arrange
    const layout = env.layout();
    const fake = fakeAdapter({ start: async () => Promise.reject(new Error('chat down')) });
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(cannedArgs(layout), { createAdapter: fake.create });
    // Assert
    assert.equal(result.code, 1);
    assert.equal(stderr, `${REFUSED}chat down\n`);
    assert.equal(existsSync(join(layout.sockDir, 'a.sock')), false);
  });

  it('Given an adapter factory that throws, When the daemon starts, Then it refuses with the cause', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(cannedArgs(layout), {
      createAdapter: () => {
        throw new Error('no such chat');
      },
    });
    // Assert
    assert.equal(result.code, 1);
    assert.equal(stderr, `${REFUSED}no such chat\n`);
  });

  it('Given two lanes, When the daemon has started, Then each socket exists with mode 0600 and relay.log has one listening line for two lanes', async () => {
    // Arrange
    const layout = env.layout('a proj one\nb proj two');
    const fake = fakeAdapter();
    const sut = env.start;
    // Act
    const { result } = await sut(cannedArgs(layout), { createAdapter: fake.create });
    // Assert
    assert.equal(result.code, 0);
    for (const id of ['a', 'b']) assert.equal(statSync(join(layout.sockDir, `${id}.sock`)).mode & 0o777, SOCKET_MODE);
    const listening = logOf(layout).split('\n').filter((line) => line.includes(' listening '));
    assert.equal(listening.length, 1);
    assert.match(listening[0], new RegExp(`listening adapter=canned lanes=2 sock-dir=${layout.sockDir} pid=${process.pid}$`));
    assert.equal(statSync(layout.sockDir).mode & 0o777, 0o700);
  });

  it('Given an adapter whose post rejects, When an ask arrives, Then the client gets ask failed with the cause', async () => {
    // Arrange
    const layout = env.layout();
    const fake = fakeAdapter({ post: async () => Promise.reject(new Error('chat down')) });
    await env.start(cannedArgs(layout), { createAdapter: fake.create });
    const sut = sendLine;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), questionAsk());
    // Assert
    assert.deepEqual(result, { ok: false, reason: 'ask failed: chat down' });
  });

  it('Given an invalid request, When it arrives, Then the client gets the problem and the log records the refusal', async () => {
    // Arrange
    const layout = env.layout();
    await env.start(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    const sut = sendLine;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), { op: 'answer', key: 'k' });
    // Assert
    assert.deepEqual(result, { ok: false, reason: 'only ask is accepted' });
    assert.match(logOf(layout), / refused-request reason=only ask is accepted\n/);
  });

  it('Given a line that is not JSON, When it arrives, Then the client gets not JSON', async () => {
    // Arrange
    const layout = env.layout();
    await env.start(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    const sut = (socketPath) =>
      new Promise((resolve) => {
        const client = connect(socketPath);
        client.setEncoding('utf8');
        client.on('data', (chunk) => resolve(JSON.parse(chunk)));
        client.write('not json\n');
      });
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'));
    // Assert
    assert.deepEqual(result, { ok: false, reason: 'not JSON' });
  });

  it('Given an adapter error holding a heartbeat line, When the refusal is logged, Then relay.log gains no line of its own', async () => {
    // Arrange
    const layout = env.layout();
    const forged = new Error('chat down\n2999-01-01T00:00:00.000Z heartbeat open=1');
    await env.start(cannedArgs(layout), { createAdapter: fakeAdapter({ post: async () => Promise.reject(forged) }).create });
    const sut = sendLine;
    // Act
    await sut(join(layout.sockDir, 'a.sock'), questionAsk());
    // Assert
    assert.doesNotMatch(logOf(layout), /^2999-/m);
    assert.match(logOf(layout), / refused-request reason=ask failed: chat down 2999-01-01T00:00:00.000Z heartbeat open=1\n/);
  });

  it('Given lane b whose socket path is a non-empty directory, When the daemon starts, Then it refuses naming lane b, removes lane a socket and stops the adapter', async () => {
    // Arrange
    const layout = env.layout('a proj one\nb proj two');
    mkdirSync(join(layout.sockDir, 'b.sock', 'inner'), { recursive: true });
    const fake = fakeAdapter();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(cannedArgs(layout), { createAdapter: fake.create });
    // Assert
    assert.equal(result.code, 1);
    assert.match(stderr, /^relay: refused to start: lane b: .+\n$/);
    assert.equal(existsSync(join(layout.sockDir, 'a.sock')), false);
    assert.equal(fake.calls.stop, 1);
  });

  it('Given a stale socket file from a previous run, When the daemon starts, Then the lane is served', async () => {
    // Arrange
    const layout = env.layout();
    mkdirSync(layout.sockDir, { recursive: true });
    writeFileSync(join(layout.sockDir, 'a.sock'), 'stale');
    const sut = env.start;
    // Act
    const { result } = await sut(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    // Assert
    assert.equal(result.code, 0);
    assert.deepEqual(await sendLine(join(layout.sockDir, 'a.sock'), { op: 'x' }), { ok: false, reason: 'only ask is accepted' });
  });

  it('Given a started daemon, When close is called, Then every lane socket is gone and the adapter is stopped', async () => {
    // Arrange
    const layout = env.layout('a proj one\nb proj two');
    const fake = fakeAdapter();
    const { result } = await env.start(cannedArgs(layout), { createAdapter: fake.create });
    const sut = result.close;
    // Act
    await sut();
    // Assert
    for (const id of ['a', 'b']) assert.equal(existsSync(join(layout.sockDir, `${id}.sock`)), false);
    assert.equal(fake.calls.stop, 1);
  });
});

const POLL_DEADLINE_MS = 5000;
const POLL_STEP_MS = 20;
const SHORT_GRACE_MS = 100;
const SLOW_POST_MS = 500;

const waitFor = async (condition) => {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  while (Date.now() < deadline) {
    if (condition()) return true;
    await new Promise((resolve) => setTimeout(resolve, POLL_STEP_MS));
  }
  return false;
};

describe('main with injected timers', () => {
  const env = sandbox();
  afterEach(env.cleanup);

  it('Given an adapter slow to post, When the client drops during the post, Then the ask is orphaned and expires after the grace', async () => {
    // Arrange
    const layout = env.layout();
    const slow = fakeAdapter({
      post: async (lane) => {
        await new Promise((resolve) => setTimeout(resolve, SLOW_POST_MS));
        return { id: 'p1', laneId: lane.id, at: new Date().toISOString() };
      },
    });
    const timers = {
      setTimeout: (callback, ms, ...rest) => setTimeout(callback, ms === EXPIRY_GRACE_S * 1000 ? SHORT_GRACE_MS : ms, ...rest),
      clearTimeout,
      setInterval,
      clearInterval,
    };
    await env.start(env.argvOf(layout, ['--adapter', 'canned']), { createAdapter: slow.create, timers });
    const client = connect(join(layout.sockDir, 'a.sock'));
    client.on('error', () => {});
    client.end(`${JSON.stringify(questionAsk('sid:dropped'))}\n`);
    // Act
    const expired = await waitFor(() => existsSync(join(layout.state, 'relay.log')) && logOf(layout).includes(' expired key=sid:dropped'));
    // Assert
    assert.equal(expired, true);
    const log = logOf(layout);
    assert.ok(log.indexOf(' post key=sid:dropped ') < log.indexOf(' orphaned key=sid:dropped'));
  });
});

describe('main numeric flags', () => {
  const env = sandbox();
  afterEach(env.cleanup);
  const MAX_TIMER_S = 2147483;
  const HEARTBEAT = `--heartbeat-s must be a positive number, at most ${MAX_TIMER_S}`;
  const DELAY = `--canned-delay-s must be zero or a positive number, at most ${MAX_TIMER_S}`;
  const CHOICE = '--canned-choice must be a positive integer';
  const rows = [
    ['--heartbeat-s=abc', HEARTBEAT],
    ['--heartbeat-s=0', HEARTBEAT],
    ['--heartbeat-s=-1', HEARTBEAT],
    ['--heartbeat-s=', HEARTBEAT],
    ['--heartbeat-s=Infinity', HEARTBEAT],
    [`--heartbeat-s=${MAX_TIMER_S + 1}`, HEARTBEAT],
    [`--canned-delay-s=${MAX_TIMER_S + 1}`, DELAY],
    ['--canned-delay-s=soon', DELAY],
    ['--canned-delay-s=-1', DELAY],
    ['--canned-delay-s= ', DELAY],
    ['--canned-choice=0', CHOICE],
    ['--canned-choice=1.5', CHOICE],
    ['--canned-choice=first', CHOICE],
  ];
  for (const [flag, reason] of rows) {
    it(`Given the flag ${JSON.stringify(flag)}, When the daemon starts, Then it refuses naming the flag and creates no socket dir`, async () => {
      // Arrange
      const layout = env.layout();
      const sut = env.start;
      // Act
      const { result, stderr } = await sut(env.argvOf(layout, ['--adapter', 'canned', flag]));
      // Assert
      assert.equal(result.code, 1);
      assert.equal(stderr, `${REFUSED}${reason}\n`);
      assert.equal(existsSync(layout.sockDir), false);
    });
  }

  it('Given a heartbeat and a canned delay exactly at the timer bound, When the daemon starts, Then it starts', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(env.argvOf(layout, ['--adapter', 'canned', `--heartbeat-s=${MAX_TIMER_S}`, `--canned-delay-s=${MAX_TIMER_S}`]));
    // Assert
    assert.equal(result.code, 0, stderr);
  });
});

const PICK = { question: 'Pick?', options: ['A', 'B'], multiSelect: false };
const pickAsk = (key, extra = {}) => ({ op: 'ask', key, kind: 'question', body: { questions: [PICK] }, ...extra });

describe('main with the canned adapter', () => {
  const env = sandbox();
  afterEach(env.cleanup);
  const cannedNow = (layout, extra = []) => env.argvOf(layout, ['--adapter', 'canned', '--canned-delay-s', '0', ...extra]);

  it('Given choice 2, When an ask arrives, Then the client gets the second option from the canned author', async () => {
    // Arrange
    const layout = env.layout();
    await env.start(cannedNow(layout, ['--canned-choice', '2']));
    const sut = sendLine;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), pickAsk('sid:choice'));
    // Assert
    assert.deepEqual(result, { ok: true, answers: { 'Pick?': 'B' }, authors: { 'Pick?': 'canned' } });
  });

  it('Given a script naming the question, When an ask arrives, Then the scripted value wins over the choice', async () => {
    // Arrange
    const layout = env.layout();
    const script = join(layout.dir, 'script.json');
    writeFileSync(script, JSON.stringify({ 'Pick?': 'A' }));
    await env.start(cannedNow(layout, ['--canned-choice', '2', '--canned-script', script]));
    const sut = sendLine;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), pickAsk('sid:script'));
    // Assert
    assert.deepEqual(result.answers, { 'Pick?': 'A' });
  });

  it('Given a chat config path beside the canned adapter, When an ask arrives, Then the dry run answers and the config is never read', async () => {
    // Arrange
    const layout = env.layout();
    const { result: daemon, stderr } = await env.start(cannedNow(layout, ['--config', join(layout.dir, 'absent.json')]));
    const sut = sendLine;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), pickAsk('sid:config'));
    // Assert
    assert.equal(daemon.code, 0, stderr);
    assert.deepEqual(result.answers, { 'Pick?': 'A' });
  });
});

const sendRaw = (socketPath, chunks) =>
  new Promise((resolve) => {
    const client = connect(socketPath);
    let reply = '';
    client.setEncoding('utf8');
    // The daemon may drop the connection while this side still writes: the reply read so far is the result.
    client.on('error', () => client.destroy());
    // The daemon keeps an answered connection open: one full line is the reply.
    client.on('data', (chunk) => {
      reply += chunk;
      if (reply.includes('\n')) client.destroy();
    });
    client.on('close', () => resolve(reply));
    const writeNext = ([chunk, ...rest]) => {
      if (chunk === undefined || client.destroyed) return;
      client.write(chunk, () => setTimeout(() => writeNext(rest), POLL_STEP_MS));
    };
    writeNext(chunks);
  });

const answering = (posts = []) =>
  fakeAdapter({
    post: async (lane) => {
      posts.push(lane.id);
      return { id: `p${posts.length}`, laneId: lane.id, at: new Date().toISOString() };
    },
    candidates: async function* () {
      yield { questionIndex: 0, value: 'A', authorId: 'canned', authorName: 'ann', at: new Date().toISOString() };
    },
  });

describe('main serving', () => {
  const env = sandbox();
  afterEach(env.cleanup);
  const cannedArgs = (layout) => env.argvOf(layout, ['--adapter', 'canned']);

  it('Given an ask naming lane b in its fields on the socket of lane a, When it is answered, Then the post went to lane a and the client gets the answer', async () => {
    // Arrange
    const layout = env.layout('a proj one\nb proj two');
    const posts = [];
    await env.start(cannedArgs(layout), { createAdapter: answering(posts).create });
    const sut = sendLine;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), pickAsk('sid:forged', { lane: 'b', channel: 'b' }));
    // Assert
    assert.deepEqual(result, { ok: true, answers: { 'Pick?': 'A' }, authors: { 'Pick?': 'ann' } });
    assert.deepEqual(posts, ['a']);
  });

  it('Given a request written in two chunks, When the newline arrives in the second, Then the whole line is served', async () => {
    // Arrange
    const layout = env.layout();
    await env.start(cannedArgs(layout), { createAdapter: answering().create });
    const line = `${JSON.stringify(pickAsk('sid:two-chunks'))}\n`;
    const half = Math.floor(line.length / 2);
    const sut = sendRaw;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), [line.slice(0, half), line.slice(half)]);
    // Assert
    assert.deepEqual(JSON.parse(result).answers, { 'Pick?': 'A' });
  });

  it('Given a first line one byte over the request bound, When it arrives, Then the client gets request too large and the connection is closed', async () => {
    // Arrange
    const layout = env.layout();
    await env.start(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    const sut = sendRaw;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), ['x'.repeat(MAX_REQUEST_BYTES + 1)]);
    // Assert
    assert.deepEqual(JSON.parse(result), { ok: false, reason: 'request too large' });
    assert.match(logOf(layout), / refused-request reason=request too large\n/);
  });

  it('Given a client that keeps writing after an over-bound first line, When the daemon has refused it, Then the daemon drops the connection', async () => {
    // Arrange
    const layout = env.layout();
    await env.start(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    const client = connect({ path: join(layout.sockDir, 'a.sock'), allowHalfOpen: true });
    const dropped = new Promise((resolve) => {
      client.on('error', () => resolve('dropped'));
      client.on('close', () => resolve('dropped'));
    });
    const flood = setInterval(() => client.write('x'.repeat(1024)), POLL_STEP_MS);
    const deadline = new Promise((resolve) => setTimeout(() => resolve('still open'), POLL_DEADLINE_MS).unref());
    try {
      // Act
      client.write('x'.repeat(MAX_REQUEST_BYTES + 1));
      const result = await Promise.race([dropped, deadline]);
      // Assert
      assert.equal(result, 'dropped');
    } finally {
      clearInterval(flood);
      client.destroy();
    }
  });

  it('Given a first line exactly at the request bound, When it arrives, Then it is read as a line, not refused as too large', async () => {
    // Arrange
    const layout = env.layout();
    await env.start(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    const sut = sendRaw;
    // Act
    const result = await sut(join(layout.sockDir, 'a.sock'), [`${'x'.repeat(MAX_REQUEST_BYTES)}\n`]);
    // Assert
    assert.deepEqual(JSON.parse(result), { ok: false, reason: 'not JSON' });
  });

  it('Given a client still waiting for its answer, When close is called, Then close resolves and the client sees its connection closed', async () => {
    // Arrange
    const layout = env.layout();
    const { result: daemon } = await env.start(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    const sut = daemon.close;
    const client = connect(join(layout.sockDir, 'a.sock'));
    const clientClosed = new Promise((resolve) => client.on('close', () => resolve('client closed')));
    client.write(`${JSON.stringify(questionAsk('sid:waiting'))}\n`);
    await waitFor(() => existsSync(join(layout.state, 'relay.log')) && logOf(layout).includes(' post key=sid:waiting '));
    const deadline = new Promise((resolve) => setTimeout(() => resolve('still pending'), POLL_DEADLINE_MS).unref());
    try {
      // Act
      const result = await Promise.race([sut().then(() => 'closed'), deadline]);
      // Assert
      assert.equal(result, 'closed');
      assert.equal(await Promise.race([clientClosed, deadline]), 'client closed');
      await new Promise((resolve) => setImmediate(resolve));
      assert.doesNotMatch(logOf(layout), / orphaned key=sid:waiting/);
    } finally {
      client.destroy();
    }
  });
});

describe('handle', () => {
  const fakeSocket = () => Object.assign(new EventEmitter(), { destroyed: false, setEncoding() {}, resume() {}, end() {}, write() {}, destroySoon() {} });
  const contextWith = (relay) => {
    const lines = [];
    return { lines, context: { relay, lane: { id: 'a' }, log: (line) => lines.push(line), sockets: new Set() } };
  };

  it('Given a connection that errors, When the error is emitted, Then it is logged with its lane and nothing throws', () => {
    // Arrange
    const { lines, context } = contextWith({});
    const socket = fakeSocket();
    const sut = handle(context);
    sut(socket);
    // Act
    socket.emit('error', new Error('reset by peer'));
    // Assert
    assert.deepEqual(lines, ['socket-error lane=a error=reset by peer']);
  });

  it('Given a waiter whose socket was destroyed before its answer, When the answer is delivered, Then it is logged undelivered and nothing is written', async () => {
    // Arrange
    const socket = fakeSocket();
    const written = [];
    socket.write = (text) => written.push(text);
    const relay = {
      ask: async (lane, request, waiter) => {
        socket.destroyed = true;
        waiter.deliver({ ok: true, answers: {} });
      },
    };
    const { lines, context } = contextWith(relay);
    const sut = handle(context);
    sut(socket);
    // Act
    socket.emit('data', `${JSON.stringify(pickAsk('sid:gone'))}\n`);
    await new Promise((resolve) => setImmediate(resolve));
    // Assert
    assert.deepEqual(lines, ['undelivered key=sid:gone (waiter gone; decision dropped)']);
    assert.deepEqual(written, []);
  });

  it('Given an open connection, When it closes, Then it is no longer tracked for the daemon to drop', () => {
    // Arrange
    const { context } = contextWith({});
    const socket = fakeSocket();
    const sut = handle(context);
    sut(socket);
    const whileOpen = context.sockets.has(socket);
    // Act
    socket.emit('close');
    // Assert
    assert.equal(whileOpen, true);
    assert.equal(context.sockets.size, 0);
  });
});

describe('main start-up side effects', () => {
  const env = sandbox();
  afterEach(env.cleanup);
  const cannedArgs = (layout) => env.argvOf(layout, ['--adapter', 'canned']);

  it('Given a state dir under missing parents, When the daemon has started, Then the state dir exists with mode 0700', async () => {
    // Arrange
    const layout = env.layout();
    const state = join(layout.dir, 'parent', 'state');
    const sut = env.start;
    // Act
    const { result } = await sut(cannedArgs({ ...layout, state }), { createAdapter: fakeAdapter().create });
    // Assert
    assert.equal(result.code, 0);
    assert.equal(statSync(state).mode & 0o777, 0o700);
  });

  it('Given a socket dir under missing parents, When the daemon has started, Then the socket dir exists', async () => {
    // Arrange
    const layout = env.layout();
    const sockDir = join(layout.dir, 'parent', 'sock');
    const sut = env.start;
    // Act
    const { result } = await sut(cannedArgs({ ...layout, sockDir }), { createAdapter: fakeAdapter().create });
    // Assert
    assert.equal(result.code, 0);
    assert.equal(statSync(sockDir).mode & 0o777, 0o700);
  });

  it('Given a socket dir that already exists with mode 0755, When the daemon has started, Then it is narrowed to mode 0700', async () => {
    // Arrange
    const layout = env.layout();
    mkdirSync(layout.sockDir);
    chmodSync(layout.sockDir, 0o755);
    const sut = env.start;
    // Act
    const { result } = await sut(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    // Assert
    assert.equal(result.code, 0);
    assert.equal(statSync(layout.sockDir).mode & 0o777, 0o700);
  });

  it('Given a started daemon, When it has logged, Then relay.log has mode 0600', async () => {
    // Arrange
    const layout = env.layout();
    const sut = env.start;
    // Act
    await sut(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    // Assert
    assert.equal(statSync(join(layout.state, 'relay.log')).mode & 0o777, 0o600);
  });

  it('Given a lane socket path held by a symlink loop, When the daemon starts, Then it refuses naming the lane and stops the adapter', async () => {
    // Arrange
    const layout = env.layout();
    mkdirSync(layout.sockDir);
    symlinkSync('a.sock', join(layout.sockDir, 'a.sock'));
    const fake = fakeAdapter();
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(cannedArgs(layout), { createAdapter: fake.create });
    // Assert
    assert.equal(result.code, 1);
    assert.match(stderr, /^relay: refused to start: lane a: .+\n$/);
    assert.equal(fake.calls.stop, 1);
  });

  it('Given an adapter without a stop and a lane that cannot listen, When the daemon starts, Then it still refuses naming the lane', async () => {
    // Arrange
    const layout = env.layout();
    mkdirSync(join(layout.sockDir, 'a.sock', 'inner'), { recursive: true });
    const fake = fakeAdapter({ stop: undefined });
    const sut = env.start;
    // Act
    const { result, stderr } = await sut(cannedArgs(layout), { createAdapter: fake.create });
    // Assert
    assert.equal(result.code, 1);
    assert.match(stderr, /^relay: refused to start: lane a: .+\n$/);
  });

  it('Given a heartbeat flag of 7 seconds, When the daemon starts, Then the heartbeat interval is 7000 ms', async () => {
    // Arrange
    const layout = env.layout();
    const intervals = [];
    const timers = { setTimeout, clearTimeout, setInterval: (callback, ms) => intervals.push(ms), clearInterval: () => {} };
    const sut = env.start;
    // Act
    await sut(env.argvOf(layout, ['--adapter', 'canned', '--heartbeat-s', '7']), { createAdapter: fakeAdapter().create, timers });
    // Assert
    assert.deepEqual(intervals, [7000]);
  });

  it('Given a client that drops while its ask waits for an answer, When the connection closes, Then the ask is logged orphaned', async () => {
    // Arrange
    const layout = env.layout();
    await env.start(cannedArgs(layout), { createAdapter: fakeAdapter().create });
    const client = connect(join(layout.sockDir, 'a.sock'));
    client.write(`${JSON.stringify(questionAsk('sid:left'))}\n`);
    await waitFor(() => existsSync(join(layout.state, 'relay.log')) && logOf(layout).includes(' post key=sid:left '));
    // Act
    client.destroy();
    const orphaned = await waitFor(() => logOf(layout).includes(' orphaned key=sid:left'));
    // Assert
    assert.equal(orphaned, true);
  });
});

describe('main default adapters', () => {
  const env = sandbox();
  afterEach(env.cleanup);

  it('Given a canned delay of 7 seconds, When an ask arrives, Then the canned adapter waits 7000 ms', async () => {
    // Arrange
    const layout = env.layout();
    const realSetTimeout = globalThis.setTimeout;
    const delays = [];
    globalThis.setTimeout = (callback, ms, ...rest) => {
      delays.push(ms);
      return realSetTimeout(callback, ms === 7000 ? 0 : ms, ...rest);
    };
    try {
      await env.start(env.argvOf(layout, ['--adapter', 'canned', '--canned-delay-s', '7']));
      // Act
      await sendLine(join(layout.sockDir, 'a.sock'), pickAsk('sid:delay'));
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
    // Assert
    assert.ok(delays.includes(7000));
  });

  it('Given the slack adapter and a valid config, When the daemon starts, Then the slack adapter is built with that config', async () => {
    // Arrange
    const layout = env.layout();
    const configDir = join(layout.dir, 'cfg');
    mkdirSync(configDir, { mode: 0o700 });
    const config = join(configDir, 'relay.json');
    writeFileSync(config, JSON.stringify({ appToken: 'xapp-test', botToken: 'xoxb-test', allowList: ['U1'] }), { mode: 0o600 });
    const realFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), authorization: init.headers.Authorization });
      throw new Error('recorded chat call');
    };
    let outcome;
    try {
      // Act
      outcome = await env.start(env.argvOf(layout, ['--config', config]));
    } finally {
      globalThis.fetch = realFetch;
    }
    // Assert
    assert.equal(outcome.result.code, 1);
    assert.match(outcome.stderr, /recorded chat call/);
    assert.match(calls[0].url, /^https:\/\/slack\.com\/api\//);
    assert.match(calls[0].authorization, /^Bearer xo?x[ab]p?-test$/);
  });
});

describe('handle one request per connection', () => {
  it('Given a first line already served, When a second line arrives on the same connection, Then it is not served', async () => {
    // Arrange
    const socket = Object.assign(new EventEmitter(), { destroyed: false, setEncoding() {}, resume() {}, end() {}, write() {}, destroySoon() {} });
    const asked = [];
    const relay = { ask: async (lane, request) => asked.push(request.key) };
    const lines = [];
    const context = { relay, lane: { id: 'a' }, log: (line) => lines.push(line), sockets: new Set() };
    const sut = handle(context);
    sut(socket);
    // Act
    socket.emit('data', `${JSON.stringify(pickAsk('sid:first'))}\n`);
    socket.emit('data', `${JSON.stringify(pickAsk('sid:second'))}\n`);
    await new Promise((resolve) => setImmediate(resolve));
    // Assert
    assert.deepEqual(asked, ['sid:first']);
    assert.deepEqual(lines, []);
    assert.equal(socket.listenerCount('data'), 0);
  });
});
