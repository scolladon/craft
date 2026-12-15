import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readOptInWith, runAskHook } from '../src/ask-hook-main.js';
import { shortTempDir } from './relay/helpers/short-temp.js';

const realLoader = () => import('../src/frontmatter.js');
const UNPRINTABLE = new RegExp('[\\p{Cc}\\p{Cf}\\u2028\\u2029]', 'u');
const SOURCE_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ask-hook-main.js');

describe('readOptInWith', () => {
  it('Given a parser that fails to load with ERR_MODULE_NOT_FOUND, When read, Then the problem is manifest parser unavailable (ERR_MODULE_NOT_FOUND)', async () => {
    // Arrange
    const failing = () => Promise.reject(Object.assign(new Error('gone'), { code: 'ERR_MODULE_NOT_FOUND' }));
    const sut = readOptInWith(failing);

    // Act
    const result = await sut('---\nrelay: slack\n---\n');

    // Assert
    assert.deepEqual(result, { problem: 'manifest parser unavailable (ERR_MODULE_NOT_FOUND)' });
  });

  it('Given a duplicated relay key whose body holds a secret, When read, Then the problem names the reason and never the secret', async () => {
    // Arrange
    const sut = readOptInWith(realLoader);

    // Act
    const result = await sut('---\nrelay: slack\nrelay: slack\n---\nSECRET\n');

    // Assert
    assert.deepEqual(result, { problem: 'manifest unparseable: duplicated mapping key (2:1)' });
    assert.ok(!JSON.stringify(result).includes('SECRET'));
  });

  it('Given a fence-less prose file, When read, Then it is not opted in', async () => {
    // Arrange
    const sut = readOptInWith(realLoader);

    // Act
    const result = await sut('We use craft.');

    // Assert
    assert.deepEqual(result, { optedIn: false });
  });

  it('Given an unknown relay, When read, Then the problem is prefixed relay refused', async () => {
    // Arrange
    const sut = readOptInWith(realLoader);

    // Act
    const result = await sut('---\nrelay: zulip\n---\n');

    // Assert
    assert.deepEqual(result, { problem: 'relay refused: unknown relay: zulip (expected slack)' });
  });

  it('Given relay: slack, When read, Then it is opted in', async () => {
    // Arrange
    const sut = readOptInWith(realLoader);

    // Act
    const result = await sut('---\nrelay: slack\n---\n');

    // Assert
    assert.deepEqual(result, { optedIn: true });
  });

  it('Given a manifest that does not parse, When read, Then the problem holds the first line of the parser message only', async () => {
    // Arrange
    const loadParser = async () => ({ parseManifestContent: () => { throw new Error('bad tag (1:2)\n quoted file text'); } });
    const sut = readOptInWith(loadParser);

    // Act
    const result = await sut('anything');

    // Assert
    assert.deepEqual(result, { problem: 'manifest unparseable: bad tag (1:2)' });
  });
});

const BLOB_LINE = `${'a'.repeat(40)} blob 20\n`;
const capture = () => ({ out: '', write(s) { this.out += s; } });

describe('runAskHook', () => {
  let dir;
  let common;
  let parserLoads;

  beforeEach(() => {
    dir = shortTempDir();
    common = join(dir, 'tsgit', '.git');
    mkdirSync(common, { recursive: true });
    parserLoads = 0;
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const askPayload = JSON.stringify({
    session_id: 'sid-1',
    hook_event_name: 'PreToolUse',
    tool_name: 'AskUserQuestion',
    tool_use_id: 'toolu_1',
    tool_input: { questions: [{ question: 'Pick one?', header: 'H', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }], multiSelect: false }] },
  });

  const env = (extra = {}) => ({
    CLAUDE_JOB_DIR: '/jobs/1f2e3d4c',
    CLAUDE_PROJECT_DIR: join(dir, 'tsgit'),
    CRAFT_RELAY_HOME: dir,
    ...extra,
  });

  const stubRun = ({ revParse, batch = BLOB_LINE, manifest = '---\nrelay: slack\n---\n' } = {}) => (command, args) => {
    if (command === 'bash') return { status: 0, stdout: '' };
    if (args.includes('rev-parse')) return revParse ?? { status: 0, stdout: `${common}\nfalse\n` };
    if (args.includes('--batch-check')) return { status: 0, stdout: batch };
    return { status: 0, stdout: manifest };
  };

  const countingLoader = (loader) => () => {
    parserLoads += 1;
    return loader();
  };

  const hook = async (environment, run) => {
    const stdout = capture();
    const stderr = capture();
    await runAskHook({
      stdin: askPayload,
      env: environment,
      stdout,
      stderr,
      connect,
      run,
      home: '/unused-home',
      loadParser: countingLoader(realLoader),
    });
    return { stdout: stdout.out, stderr: stderr.out };
  };

  const silentCases = {
    'interactive': () => hook(env({ CLAUDE_JOB_DIR: undefined }), stubRun()),
    'a launcher session': () => hook(env({ RELAY_SOCKET: '/tmp/none.sock' }), stubRun()),
    'no repository': () => hook(env(), stubRun({ revParse: { status: 128, stdout: '' } })),
    'no manifest': () => hook(env(), stubRun({ batch: 'HEAD:.claude/workflow.md missing\n' })),
  };

  for (const [name, act] of Object.entries(silentCases)) {
    it(`Given ${name}, When the ask hook runs, Then the parser is never loaded and nothing is printed`, async () => {
      // Arrange
      const sut = act;

      // Act
      const result = await sut();

      // Assert
      assert.equal(parserLoads, 0);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr, '');
    });
  }

  it('Given an opted-in manifest and the default parser, When the ask hook runs, Then it reaches the relay instead of failing on the manifest', async () => {
    // Arrange
    const stderr = capture();
    const stdout = capture();
    const sut = runAskHook;

    // Act
    await sut({ stdin: askPayload, env: env(), stdout, stderr, connect, run: stubRun(), home: '/unused-home' });

    // Assert
    assert.equal(stdout.out, '');
    assert.equal(stderr.out, 'relay-hook: relay not running (ENOENT); falling back to the session prompt\n');
  });

  it('Given a found manifest and a parser that cannot load, When the ask hook runs, Then it falls back and says why', async () => {
    // Arrange
    const stderr = capture();
    const failing = () => Promise.reject(Object.assign(new Error('gone'), { code: 'ERR_MODULE_NOT_FOUND' }));
    const sut = runAskHook;

    const stdout = capture();

    // Act
    await sut({ stdin: askPayload, env: env(), stdout, stderr, connect, run: stubRun(), home: '/unused-home', loadParser: failing });

    // Assert
    assert.equal(stdout.out, '');
    assert.equal(stderr.out, 'relay-hook: manifest parser unavailable (ERR_MODULE_NOT_FOUND); falling back to the session prompt\n');
  });

  for (const [label, manifest] of [
    ['an unknown tag holding a terminal escape', '---\nrelay: !<tag:x\u001b[31m> v\n---\n'],
    ['an unknown alias holding a terminal escape', '---\nrelay: *a\u001b[31mb\n---\n'],
    ['a relay value holding escaped controls and a direction override', '---\nrelay: "\\x9b2J\\x85next\\u2028line\\u202egnp"\n---\n'],
  ]) {
    it(`Given ${label}, When the ask hook runs, Then stderr is one line of printable text`, async () => {
      // Arrange
      const sut = hook;

      // Act
      const result = await sut(env(), stubRun({ manifest }));

      // Assert
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /^relay-hook: (manifest unparseable|relay refused): .+; falling back to the session prompt\n$/);
      assert.doesNotMatch(result.stderr.slice(0, -1), UNPRINTABLE);
    });
  }
});

describe('runAskHook register deadline', () => {
  const LANE = 'p_0123456789abcdef';
  const REPLY_DELAY_MS = 100;
  let dir;
  let server;

  beforeEach(() => {
    dir = shortTempDir();
    mkdirSync(join(dir, 'sock'));
  });

  afterEach(() => {
    server?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('Given a control socket that replies after a short delay, When the ask hook runs, Then it waits for the reply instead of falling back', async () => {
    // Arrange
    server = createServer((socket) => {
      socket.on('data', () => setTimeout(() => socket.end(`${JSON.stringify({ ok: true, lane: LANE })}\n`), REPLY_DELAY_MS));
    });
    await new Promise((done) => server.listen(join(dir, 'sock', '_register.sock'), done));
    const stderr = capture();
    const run = (command, args) => {
      if (command === 'bash') return { status: 0, stdout: '' };
      if (args.includes('rev-parse')) return { status: 0, stdout: `${dir}\nfalse\n` };
      if (args.includes('--batch-check')) return { status: 0, stdout: BLOB_LINE };
      return { status: 0, stdout: '---\nrelay: slack\n---\n' };
    };
    const payload = JSON.stringify({ session_id: 's', hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_use_id: 't', tool_input: { questions: [{ question: 'Q?', header: 'H', options: [{ label: 'A', description: 'a' }], multiSelect: false }] } });
    const env = { CLAUDE_JOB_DIR: '/jobs/1f2e3d4c', CLAUDE_PROJECT_DIR: dir, CRAFT_RELAY_HOME: dir };
    const sut = runAskHook;

    // Act
    await sut({ stdin: payload, env, stdout: capture(), stderr, connect, run, home: '/unused-home', loadParser: realLoader });

    // Assert
    assert.equal(stderr.out, 'relay-hook: daemon unreachable (ENOENT); falling back to the session prompt\n');
  });
});

describe('ask-hook-main imports', () => {
  const FROM = /from\s+['"]([^'"]+)['"]/g;
  const SIDE_EFFECT = /import\s+['"]([^'"]+)['"]/g;
  const DYNAMIC = /import\(\s*['"]([^'"]+)['"]\s*\)/g;
  const specifiers = (patterns, text) => patterns.flatMap((pattern) => [...text.matchAll(pattern)]).map((match) => match[1]);

  it('Given ask-hook-main.js, When its import specifiers are read, Then frontmatter.js is reached only through a dynamic import', () => {
    // Arrange
    const text = readFileSync(resolve(SOURCE_FILE), 'utf8');

    // Act
    const statics = specifiers([FROM, SIDE_EFFECT], text);
    const dynamics = specifiers([DYNAMIC], text);

    // Assert
    assert.deepEqual([...statics].sort(), ['./relay-opt-in.js', './relay/hook-main.js']);
    assert.deepEqual(dynamics, ['./frontmatter.js']);
  });
});
