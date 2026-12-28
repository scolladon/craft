import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, constants, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WRAPPER = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'unpinned-sentences.sh');
const DEADLINE_MS = 60_000;
const POLL_MS = 20;
// Longer than the deadline, so a fixture process that nothing kills still ends by itself.
const FIXTURE_LIFE_MS = 90_000;
const PINNED_ENV = Object.freeze({
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
});

const cleanUps = [];

afterEach(() => {
  for (const cleanUp of cleanUps.splice(0).reverse()) cleanUp();
});

function commit(root, files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(root, dirname(file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  const identity = ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', '-c', 'commit.gpgsign=false'];
  const options = { cwd: root, env: PINNED_ENV, stdio: 'pipe' };
  execFileSync('git', ['add', '-A'], options);
  execFileSync('git', [...identity, 'commit', '-q', '-m', 'fixture'], options);
}

async function until(isTrue) {
  const deadline = Date.now() + DEADLINE_MS;
  while (!isTrue()) {
    if (Date.now() > deadline) throw new Error('waited too long for the running test');
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** A repository, an empty temp folder and the path of a file that does not exist yet. */
function fixture(headFiles) {
  const scratch = mkdtempSync(join(tmpdir(), 'craft-unpinned-bin-'));
  cleanUps.push(() => rmSync(scratch, { recursive: true, force: true }));
  const [root, temp, marker] = ['repo', 'temp', 'marker'].map((name) => join(scratch, name));
  mkdirSync(root);
  mkdirSync(temp);
  execFileSync('git', ['init', '-q'], { cwd: root, env: PINNED_ENV });
  commit(root, { 'agents/a.md': 'You fix the findings.\n' });
  commit(root, headFiles(JSON.stringify(marker)));
  return { root, temp, marker };
}

function startScript({ root, temp }) {
  const sut = spawn('bash', [WRAPPER, 'HEAD~1'], { cwd: root, env: { ...PINNED_ENV, TMPDIR: temp }, stdio: ['ignore', 'pipe', 'pipe'] });
  cleanUps.push(() => sut.kill('SIGKILL'));
  const output = { stdout: '', stderr: '' };
  sut.stdout.on('data', (chunk) => { output.stdout += chunk; });
  sut.stderr.on('data', (chunk) => { output.stderr += chunk; });
  return { sut, output, closed: once(sut, 'close') };
}

test('Given a test that is running, when the script gets SIGTERM, then it exits 1, names the signal and leaves no clone', async () => {
  const repository = fixture((marker) => ({
    'agents/a.md': 'Run no wider gate.\n',
    'test/hangs.test.js': `// agents
const fs = require('node:fs');
fs.writeFileSync(${marker}, '');
setTimeout(() => fs.writeFileSync(${marker} + '-ended', ''), ${FIXTURE_LIFE_MS});`,
  }));
  const { sut, output, closed } = startScript(repository);
  await until(() => existsSync(repository.marker) || sut.exitCode !== null);

  sut.kill('SIGTERM');

  const [code] = await closed;
  assert.equal(code, 1);
  assert.equal(output.stdout, '');
  assert.match(output.stderr, /^unpinned-sentences: stopped by SIGTERM$/m);
  assert.equal(existsSync(`${repository.marker}-ended`), false);
  assert.deepEqual(readdirSync(repository.temp), []);
});

/** The script with a stdout that nobody reads. Only its exit is awaited: an unread pipe never closes. */
function startUnread({ root, temp }, stderr) {
  const sut = spawn('bash', [WRAPPER, 'HEAD~1'], { cwd: root, env: { ...PINNED_ENV, TMPDIR: temp }, stdio: ['ignore', 'pipe', stderr] });
  cleanUps.push(() => sut.kill('SIGKILL'));
  return { sut, exited: once(sut, 'exit', { signal: AbortSignal.timeout(DEADLINE_MS) }) };
}

/** Opens a named pipe that nobody reads. Each call gives its own descriptor, so a child changes the mode of its own only. */
function openPipe(path) {
  const descriptor = openSync(path, constants.O_RDWR | constants.O_NONBLOCK);
  cleanUps.push(() => closeSync(descriptor));
  return descriptor;
}

/** Writes until the pipe takes no more byte. */
function fill(descriptor) {
  try {
    while (true) writeSync(descriptor, 'x');
  } catch (err) {
    if (err.code !== 'EAGAIN') throw err;
  }
}

// Above what a pipe and the buffer of its reader hold together.
const MORE_THAN_A_PIPE_HOLDS = 300_000;

test('Given a stdout that nobody reads, when SIGTERM arrives while a survivor is written, then the script exits 1 and leaves no clone', async () => {
  const repository = fixture(() => ({
    'agents/a.md': `One rule of ${'y'.repeat(MORE_THAN_A_PIPE_HOLDS)} here.\n`,
    'test/green.test.js': '// agents',
  }));
  const { sut, exited } = startUnread(repository, 'pipe');
  let stderr = '';
  sut.stderr.on('data', (chunk) => { stderr += chunk; });
  await until(() => sut.stdout.readableLength > 0 || sut.exitCode !== null);

  sut.kill('SIGTERM');

  const [code] = await exited;
  assert.equal(code, 1);
  await until(() => stderr.endsWith('unpinned-sentences: stopped by SIGTERM\n'));
  assert.deepEqual(readdirSync(repository.temp), []);
});

test('Given a full stderr that nobody reads, when SIGTERM arrives, then the script exits 1 and leaves no clone', async () => {
  const repository = fixture((marker) => ({
    'agents/a.md': 'Run no wider gate.\n',
    'test/hangs.test.js': `// agents\nrequire('node:fs').writeFileSync(${marker}, '');\nsetTimeout(() => {}, ${FIXTURE_LIFE_MS});`,
  }));
  const pipe = `${repository.temp}-pipe`;
  execFileSync('mkfifo', [pipe]);
  const { sut, exited } = startUnread(repository, openPipe(pipe));
  await until(() => existsSync(repository.marker) || sut.exitCode !== null);
  // Filled only now: a host that refuses the lower priority makes `nice` write there first.
  fill(openPipe(pipe));

  sut.kill('SIGTERM');

  const [code] = await exited;
  assert.equal(code, 1);
  assert.deepEqual(readdirSync(repository.temp), []);
});

test('Given the script, when it starts the check, then it asks for the lowest priority', () => {
  const stubs = mkdtempSync(join(tmpdir(), 'craft-unpinned-nice-'));
  cleanUps.push(() => rmSync(stubs, { recursive: true, force: true }));
  writeFileSync(join(stubs, 'nice'), '#!/bin/sh\nprintf \'%s \' "$1" "$2" "$3"\n', { mode: 0o755 });

  const result = execFileSync('bash', [WRAPPER, 'HEAD'], { env: { ...PINNED_ENV, PATH: `${stubs}:${PINNED_ENV.PATH}` }, encoding: 'utf8' });

  assert.equal(result, '-n 19 node ');
});

test('Given a reader that closes stdout after the first survivor, when the next one is printed, then the script exits 1 and leaves no clone', async () => {
  const waitsOnSecondDeletion = (marker) => `// agents
const fs = require('node:fs');
const deadline = Date.now() + ${FIXTURE_LIFE_MS};
const wait = () => { if (!fs.existsSync(${marker}) && Date.now() < deadline) setTimeout(wait, ${POLL_MS}); };
if (!fs.readFileSync('agents/a.md', 'utf8').includes('Two rules here.')) wait();`;
  const repository = fixture((marker) => ({
    'agents/a.md': 'One rule here. Two rules here.\n',
    'test/waits.test.js': waitsOnSecondDeletion(marker),
  }));
  const { sut, output, closed } = startScript(repository);
  await until(() => output.stdout.endsWith('\n') || sut.exitCode !== null);

  sut.stdout.destroy();
  await once(sut.stdout, 'close');
  writeFileSync(repository.marker, '');

  const [code] = await closed;
  assert.equal(code, 1);
  assert.equal(output.stdout, 'agents/a.md:1 | One rule here.\n');
  assert.match(output.stderr, /^(?:nice: .*\n)?unpinned-sentences: stopped by write EPIPE\n$/);
  assert.deepEqual(readdirSync(repository.temp), []);
});
