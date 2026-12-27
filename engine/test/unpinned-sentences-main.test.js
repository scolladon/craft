import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { ChildProcess, execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { constants, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Writable } from 'node:stream';
import { seeded } from '../test-helpers/seeded-random.js';
import { main } from '../src/unpinned-sentences-main.js';

const PINNED_ENV = Object.freeze({
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
});
const IDENTITY = ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', '-c', 'commit.gpgsign=false'];
const DEADLINE_MS = 60_000;
const POLL_MS = 20;
// Longer than the deadline, so a fixture process that nothing kills still ends by itself.
const FIXTURE_LIFE_MS = 90_000;
/** The code of a process that leaves a file only when nothing killed it. */
const tellsItsEnd = (file) => `setTimeout(() => require('node:fs').writeFileSync(${JSON.stringify(file)}, ''), ${FIXTURE_LIFE_MS});`;

const AGENT = 'agents/fixer.md';
const PINNED = 'Run no wider gate.';
const UNPINNED = 'So does a HIGH or CRITICAL security class you found.';
const BASE_TEXT = '# Fixer\n\nYou fix the findings.\n';
const HEAD_TEXT = `${BASE_TEXT}\n- ${PINNED}\n- ${UNPINNED}\n`;
const PROSE_TEST = `
const fs = require('node:fs');
if (!fs.readFileSync('${AGENT}', 'utf8').includes('${PINNED}')) process.exit(1);
`;

// A base whose only test is green whatever the agent file says.
const GREEN_BASE = Object.freeze({ [AGENT]: BASE_TEXT, 'test/green.test.js': '// agents' });

const scratchFolders = [];

afterEach(() => {
  for (const folder of scratchFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function scratch() {
  const folder = mkdtempSync(join(tmpdir(), 'craft-unpinned-test-'));
  scratchFolders.push(folder);
  return folder;
}

const git = (root, ...args) =>
  execFileSync('git', [...IDENTITY, ...args], { cwd: root, env: PINNED_ENV, encoding: 'utf8', stdio: 'pipe' }).trim();

function commitFiles(root, files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(root, dirname(file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'fixture');
  return git(root, 'rev-parse', 'HEAD');
}

/** A repository of two commits: the base holds `baseFiles`, the head adds `headFiles`. */
function fixtureRepository(headFiles, baseFiles = { [AGENT]: BASE_TEXT, 'test/fixer-prose.test.js': PROSE_TEST }) {
  const root = join(scratch(), 'repo');
  mkdirSync(root);
  git(root, 'init', '-q', '-b', 'main');
  const base = commitFiles(root, baseFiles);
  const head = commitFiles(root, headFiles);
  return { root, base, head, commits: `(base ${base.slice(0, 7)}, head ${head.slice(0, 7)})` };
}

const stateOf = (root) => ({
  status: git(root, 'status', '--porcelain'),
  refs: git(root, 'for-each-ref'),
  head: git(root, 'rev-parse', 'HEAD'),
  stash: git(root, 'stash', 'list'),
  index: git(root, 'ls-files', '--stage'),
  config: readFileSync(join(root, '.git/config'), 'utf8'),
  objects: readdirSync(join(root, '.git/objects'), { recursive: true }).sort(),
  damage: git(root, 'fsck', '--no-progress', '--no-dangling'),
  text: readFileSync(join(root, AGENT), 'utf8'),
});

/** As a closed pipe does. */
const failsWrite = (done) => done(new Error('write EPIPE'));
/** As a full pipe that nobody reads does. */
const stallsWrite = () => {};

/** A stream that keeps what it gets, and ends each write with `endWrite`. */
function outputStream(endWrite = (done) => done()) {
  const written = [];
  const write = (chunk, _encoding, done) => {
    if (endWrite !== failsWrite) written.push(chunk);
    endWrite(done);
  };
  return Object.assign(new Writable({ decodeStrings: false, write }), { joined: () => written.join('') });
}

function start(repository, { argv = [repository.base], env = PINNED_ENV, writes = {}, ...surroundings } = {}) {
  const io = { stdout: outputStream(writes.stdout), stderr: outputStream(writes.stderr) };
  const temp = scratch();
  const code = main(argv, io, { cwd: repository.root, env, temp, ...surroundings });
  return { io, temp, code };
}

async function run(repository, options) {
  const { io, temp, code: ended } = start(repository, options);
  const code = await ended;
  // A failed write is told after the call: its error must reach the test that caused it.
  await new Promise((resolve) => setImmediate(resolve));
  return { code, stdout: io.stdout.joined(), stderr: io.stderr.joined(), left: readdirSync(temp) };
}

async function until(isTrue, label) {
  const deadline = Date.now() + DEADLINE_MS;
  while (!isTrue()) {
    if (Date.now() > deadline) throw new Error(`waited too long for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** What `code` gives, or a failure of this test alone when the run never ends. */
async function inTime(code) {
  let ended = false;
  code.finally(() => { ended = true; });
  await until(() => ended, 'the end of the run');
  return code;
}

// ─── complete runs ──────────────────────────────────────────────────────────

test('Given one pinned and one unpinned sentence, when the branch is judged, then only the unpinned one is printed and the repository is unchanged', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });
  const before = stateOf(repository.root);

  const result = await run(repository);

  assert.deepEqual(result, {
    code: 0,
    stdout: `${AGENT}:6 | ${UNPINNED}\nUNPINNED: 1 of 2 added sentences survive ${repository.commits}\n`,
    stderr: '',
    left: [],
  });
  assert.deepEqual(stateOf(repository.root), before);
});

test('Given only a pinned sentence, when the branch is judged from a subfolder, then the count is zero', async () => {
  const repository = fixtureRepository({ [AGENT]: `${BASE_TEXT}\n- ${PINNED}\n` });

  const result = await run(repository, { cwd: join(repository.root, 'agents') });

  assert.deepEqual([result.code, result.stdout], [0, `UNPINNED: 0 of 1 added sentences survive ${repository.commits}\n`]);
});

test('Given uncommitted text and a base ahead of the branch point, when the branch is judged, then only the commits of the branch count', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });
  git(repository.root, 'checkout', '-q', '-b', 'ahead', repository.base);
  commitFiles(repository.root, { 'agents/other.md': UNPINNED });
  git(repository.root, 'checkout', '-q', 'main');
  writeFileSync(join(repository.root, AGENT), `${HEAD_TEXT}- One more rule here.\n`);

  const result = await run(repository, { argv: ['ahead'] });

  assert.equal(result.stdout.split('\n').at(-2), `UNPINNED: 1 of 2 added sentences survive ${repository.commits}`);
});

test('Given no added sentence, when the branch is judged, then it says so and runs no test', async () => {
  const marker = join(scratch(), 'ran');
  const leavesMarker = `// agents\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, '');`;
  const repository = fixtureRepository({ 'README.md': 'A sentence of the readme.', 'test/marker.test.js': leavesMarker });

  const result = await run(repository);

  assert.deepEqual(result, { code: 0, stdout: `UNPINNED: no added sentence ${repository.commits}\n`, stderr: '', left: [] });
  assert.equal(existsSync(marker), false);
});

test('Given a hook sentence that only a slow test reads, when the branch is judged, then that test pins it', async () => {
  const hook = "printf 'Read %s right now.\nTell the owner now.\n' \"$1\"\n";
  const slowTest = "if (!require('node:fs').readFileSync('hooks/h.sh', 'utf8').includes('right now')) process.exit(1);";
  const repository = fixtureRepository({ 'hooks/h.sh': hook, 'test/hooks.test.js': slowTest }, GREEN_BASE);

  const result = await run(repository);

  assert.equal(result.stdout, `hooks/h.sh:2 | Tell the owner now.\nUNPINNED: 1 of 2 added sentences survive ${repository.commits}\n`);
});

test('Given a survivor that holds a control character, when it is printed, then the character is escaped', async () => {
  const repository = fixtureRepository({ [AGENT]: `${BASE_TEXT}\n- One \u001b[31m rule here.\n` }, GREEN_BASE);

  const result = await run(repository);

  assert.equal(result.stdout.split('\n')[0], `${AGENT}:5 | One \\x1b[31m rule here.`);
});

test('Given file names that hold a control character, when a survivor and a flake are told, then it is escaped in both', async () => {
  const marker = join(scratch(), 'ran');
  const files = { 'agents/a\u001bb.md': 'One rule here.\n', 'test/a\u001bb.test.js': redOnFirstRun(marker) };
  const repository = fixtureRepository(files, GREEN_BASE);

  const result = await run(repository);

  assert.equal(result.stdout.split('\n')[0], 'agents/a\\x1bb.md:1 | One rule here.');
  assert.equal(result.stderr, 'unpinned-sentences: test/a\\x1bb.test.js went red, then green on a second run\n');
});

test('Given a red test whose name holds a control character, when the clean copy is refused, then it is escaped', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/a\u001bb.test.js': '// agents\nprocess.exit(1);' });

  const result = await run(repository);

  assert.equal(result.stderr, 'unpinned-sentences: the clean copy is red, nothing judged: test/a\\x1bb.test.js\n');
});

test('Given a rule file that is a link to a file outside, when the branch is judged, then the link is not read', async () => {
  const outside = join(scratch(), 'outside.md');
  writeFileSync(outside, 'A rule of the outside file.');
  const repository = fixtureRepository({});
  symlinkSync(outside, join(repository.root, 'agents/link.md'));
  const head = commitFiles(repository.root, {});

  const result = await run(repository);

  assert.equal(result.stdout, `UNPINNED: no added sentence (base ${repository.base.slice(0, 7)}, head ${head.slice(0, 7)})\n`);
});

test('Given a test that needs an installed dependency, when the branch is judged, then the clone reaches it and the source keeps it', async () => {
  const files = {
    '.gitignore': 'node_modules/\n',
    [AGENT]: `${BASE_TEXT}\n- ${UNPINNED}\n`,
    'engine/test/needs-dependency.test.js': "// agents\nrequire('installed');",
  };
  const repository = fixtureRepository(files, GREEN_BASE);
  const dependency = join(repository.root, 'engine/node_modules/installed/index.js');
  mkdirSync(dirname(dependency), { recursive: true });
  writeFileSync(dependency, '');

  const result = await run(repository);

  assert.deepEqual([result.code, result.stderr, result.left], [0, '', []]);
  assert.equal(existsSync(dependency), true);
});

// ─── a red file and a flake ─────────────────────────────────────────────────

const redOnFirstRun = (marker) => `// agents
const fs = require('node:fs');
if (!fs.existsSync(${JSON.stringify(marker)})) { fs.writeFileSync(${JSON.stringify(marker)}, ''); process.exit(1); }`;

test('Given a test that is red on its first run only, when the branch is judged, then it counts as green and stderr names it', async () => {
  const marker = join(scratch(), 'ran');
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/flaky.test.js': redOnFirstRun(marker) });

  const result = await run(repository);

  assert.equal(result.code, 0);
  assert.match(result.stdout, /^UNPINNED: 1 of 2 /m);
  assert.equal(result.stderr, 'unpinned-sentences: test/flaky.test.js went red, then green on a second run\n');
});

test('Given more tests than processes, when they run, then four run at once and never five', async () => {
  const folder = scratch();
  const countsItself = `// agents
const fs = require('node:fs');
const own = ${JSON.stringify(folder)} + '/on-' + process.pid;
fs.writeFileSync(own, '');
const seen = fs.readdirSync(${JSON.stringify(folder)}).filter((name) => name.startsWith('on-')).length;
fs.appendFileSync(${JSON.stringify(folder)} + '/seen', seen + '\\n');
setTimeout(() => fs.unlinkSync(own), 300);`;
  const tests = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`test/t${index}.test.js`, countsItself]));
  const repository = fixtureRepository({ [AGENT]: `${BASE_TEXT}\n- ${UNPINNED}\n`, ...tests }, GREEN_BASE);

  await run(repository);

  const seen = readFileSync(join(folder, 'seen'), 'utf8').trim().split('\n').map(Number);
  assert.equal(Math.max(...seen), 4);
});

test('Given a sentence whose first test is red, when it is judged, then no waiting test starts', async () => {
  const folder = scratch();
  const countsRuns = (name) => `// agents\nrequire('node:fs').appendFileSync(${JSON.stringify(join(folder, name))}, 'x');`;
  const slowRed = (name) => `${countsRuns(name)}\n${PROSE_TEST.replace('process.exit(1)', 'setTimeout(() => process.exit(1), 50)')}`;
  const tests = Object.fromEntries(['a', 'b', 'c', 'd'].map((name) => [`test/${name}.test.js`, slowRed(name)]));
  const files = { [AGENT]: `${BASE_TEXT}\n- ${PINNED}\n`, ...tests, 'test/z.test.js': countsRuns('z') };
  const repository = fixtureRepository(files, { [AGENT]: BASE_TEXT });

  await run(repository);

  assert.equal(readFileSync(join(folder, 'z'), 'utf8'), 'x');
});

// ─── runs that judge nothing ────────────────────────────────────────────────

test('Given a clean copy with two red tests, when the branch is judged, then it stops and names both', async () => {
  const red = '// agents\nprocess.exit(1);';
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/b.test.js': red, 'test/a.test.js': red });

  const result = await run(repository);

  assert.deepEqual(result, {
    code: 1,
    stdout: '',
    stderr: 'unpinned-sentences: the clean copy is red, nothing judged: test/a.test.js, test/b.test.js\n',
    left: [],
  });
});

test('Given a test that never ends, when the time limit passes, then it counts as red', async () => {
  const files = { [AGENT]: HEAD_TEXT, 'test/hangs.test.js': `// agents\nsetTimeout(() => {}, ${FIXTURE_LIFE_MS});` };
  const repository = fixtureRepository(files, { [AGENT]: BASE_TEXT });

  const result = await run(repository, { timeoutMs: 300 });

  assert.equal(result.stderr, 'unpinned-sentences: the clean copy is red, nothing judged: test/hangs.test.js\n');
});

const NO_TEST_FILE = 'unpinned-sentences: no test file reads skills, agents, contracts or hooks\n';

test('Given no test that reads rule text, when the branch is judged, then it stops with that cause', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT }, { [AGENT]: BASE_TEXT, 'test/a.test.js': '' });

  const result = await run(repository);

  assert.deepEqual(result, { code: 1, stdout: '', stderr: NO_TEST_FILE, left: [] });
});

test('Given a hook sentence, an agent sentence and only a slow test, when the branch is judged, then it stops with that cause', async () => {
  const files = { [AGENT]: HEAD_TEXT, 'hooks/h.sh': "printf 'Read it right now.'", 'test/hooks.test.js': '// hooks' };
  const repository = fixtureRepository(files, { [AGENT]: BASE_TEXT });

  const result = await run(repository);

  assert.deepEqual(result, { code: 1, stdout: '', stderr: NO_TEST_FILE, left: [] });
});

test('Given an unknown base, when the branch is judged, then git tells the cause', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });

  const result = await run(repository, { argv: ['no-such-ref'] });

  assert.deepEqual(result, { code: 1, stdout: '', stderr: 'unpinned-sentences: fatal: Needed a single revision\n', left: [] });
});

test('Given a base with no common commit, when the branch is judged, then the failed step is named', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });
  git(repository.root, 'checkout', '-q', '--orphan', 'apart');
  commitFiles(repository.root, {});
  git(repository.root, 'checkout', '-q', 'main');

  const result = await run(repository, { argv: ['apart'] });

  assert.deepEqual(result, { code: 1, stdout: '', stderr: 'unpinned-sentences: git merge-base failed: 1\n', left: [] });
});

test('Given a folder outside any repository, when the branch is judged, then git tells the cause', async () => {
  const result = await run({ root: scratch(), base: 'HEAD' });

  assert.deepEqual([result.code, result.stdout, result.left], [1, '', []]);
  assert.match(result.stderr, /^unpinned-sentences: fatal: not a git repository/);
});

for (const argv of [[], ['main', 'other']]) {
  test(`Given ${argv.length} arguments, when the check is called, then it prints its usage and exits 2`, async () => {
    const result = await run({ root: scratch() }, { argv });

    assert.deepEqual(result, { code: 2, stdout: '', stderr: 'usage: unpinned-sentences.sh <base-ref>\n', left: [] });
  });
}

// ─── the surroundings of the run ────────────────────────────────────────────

/** Every variable that sends git to a repository, an object store or an index, each naming a part of `root`. */
function redirectionsTo({ root, head }) {
  const gitFolder = join(root, '.git');
  const commitList = join(scratch(), 'commits');
  writeFileSync(commitList, `${head}\n`);
  return {
    GIT_DIR: gitFolder,
    GIT_COMMON_DIR: gitFolder,
    GIT_WORK_TREE: root,
    GIT_IMPLICIT_WORK_TREE: 'false',
    GIT_PREFIX: 'agents/',
    GIT_INDEX_FILE: join(gitFolder, 'index'),
    GIT_OBJECT_DIRECTORY: join(gitFolder, 'objects'),
    GIT_ALTERNATE_OBJECT_DIRECTORIES: join(gitFolder, 'objects'),
    GIT_QUARANTINE_PATH: join(gitFolder, 'objects'),
    GIT_REFERENCE_BACKEND: `files://${gitFolder}`,
    GIT_NAMESPACE: 'elsewhere',
    GIT_SHALLOW_FILE: commitList,
    GIT_GRAFT_FILE: commitList,
    GIT_REPLACE_REF_BASE: 'refs/heads/',
    GIT_NO_REPLACE_OBJECTS: '1',
  };
}

const REDIRECTING_KEYS = Object.keys(redirectionsTo({ root: '', head: '' }));

/** What a run under `pickEnv` gives, beside what it must give: a plain result and two untouched repositories. */
async function runRedirected(pickEnv) {
  const [own, other] = [fixtureRepository({}), fixtureRepository({ 'README.md': 'another head' })];
  const states = () => [own, other].map(({ root }) => stateOf(root));
  const before = states();
  const result = await run(own, { env: { ...PINNED_ENV, ...pickEnv(redirectionsTo(own), redirectionsTo(other)) } });
  const plain = { code: 0, stdout: `UNPINNED: no added sentence ${own.commits}\n`, stderr: '', left: [] };
  return { result: { ...result, states: states() }, expected: { ...plain, states: before } };
}

// The variables that break a run or a repository when a child keeps them, each with the target that shows it.
const REDIRECTION_ROWS = [
  ['GIT_DIR', 'other'],
  ['GIT_COMMON_DIR', 'own'],
  ['GIT_COMMON_DIR', 'other'],
  ['GIT_WORK_TREE', 'other'],
  ['GIT_INDEX_FILE', 'other'],
  ['GIT_OBJECT_DIRECTORY', 'other'],
  ['GIT_QUARANTINE_PATH', 'own'],
  ['GIT_REFERENCE_BACKEND', 'other'],
  ['GIT_NAMESPACE', 'own'],
  ['GIT_SHALLOW_FILE', 'own'],
  ['GIT_GRAFT_FILE', 'own'],
];

for (const [key, target] of REDIRECTION_ROWS) {
  test(`Given an ambient ${key} that names the ${target} repository, when the branch is judged, then the result is the same and both repositories are unchanged`, async () => {
    const pickEnv = (own, other) => ({ [key]: { own, other }[target][key] });

    const { result, expected } = await runRedirected(pickEnv);

    assert.deepEqual(result, expected);
  });
}

test('Given seeded mixes of ambient git variables, when the branch is judged, then the result is the same and both repositories are unchanged', async () => {
  const random = seeded(20261227);
  for (let drawn = 0; drawn < 8; drawn += 1) {
    const picks = REDIRECTING_KEYS.filter(() => random() < 0.5).map((key) => [key, random() < 0.5 ? 0 : 1]);
    const pickEnv = (...targets) => Object.fromEntries(picks.map(([key, target]) => [key, targets[target][key]]));

    const { result, expected } = await runRedirected(pickEnv);

    assert.deepEqual(result, expected, JSON.stringify(picks));
  }
});

test('Given every ambient git and test-runner variable, when the tests of the branch run, then they see none of them and keep the rest', async () => {
  const dropped = ['NODE_TEST_CONTEXT', ...REDIRECTING_KEYS];
  const seesEnvironment = `// agents
const { KEPT, GIT_CONFIG_GLOBAL } = process.env;
const isRedirected = ${JSON.stringify(dropped)}.some((key) => key in process.env);
if (KEPT !== 'yes' || GIT_CONFIG_GLOBAL !== '/dev/null' || isRedirected) process.exit(1);`;
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/env.test.js': seesEnvironment });
  const env = { ...PINNED_ENV, KEPT: 'yes', NODE_TEST_CONTEXT: 'child-v8', ...redirectionsTo(fixtureRepository({})) };

  const result = await run(repository, { env });

  assert.deepEqual([result.code, result.stderr], [0, '']);
  assert.equal(result.stdout.split('\n').at(-2), `UNPINNED: 1 of 2 added sentences survive ${repository.commits}`);
});

const CLOSED_ROWS = [
  ['stdout', { stdout: failsWrite }, 'unpinned-sentences: stopped by write EPIPE\n'],
  ['stdout and stderr', { stdout: failsWrite, stderr: failsWrite }, ''],
];

for (const [label, writes, stderr] of CLOSED_ROWS) {
  test(`Given a closed ${label}, when the last line is written, then the run fails and leaves no clone`, async () => {
    const repository = fixtureRepository({});

    const result = await run(repository, { writes });

    assert.deepEqual(result, { code: 1, stdout: '', stderr, left: [] });
  });
}

test('Given a closed stderr and a test that is running, when a flake is told, then the running test is killed and no clone is left', async () => {
  const [marker, ended] = ['ran', 'ended'].map((name) => join(scratch(), name));
  const outlivesTheRun = `// agents\n${tellsItsEnd(ended)}`;
  const files = { [AGENT]: HEAD_TEXT, 'test/flaky.test.js': redOnFirstRun(marker), 'test/runs.test.js': outlivesTheRun };
  const repository = fixtureRepository(files);

  const result = await run(repository, { writes: { stderr: failsWrite } });

  assert.deepEqual(result, { code: 1, stdout: '', stderr: '', left: [] });
  assert.equal(existsSync(ended), false);
});

test('Given a closed stderr, when the check is called without a base, then it still exits 2', async () => {
  const result = await run({ root: scratch() }, { argv: [], writes: { stderr: failsWrite } });

  assert.deepEqual(result, { code: 2, stdout: '', stderr: '', left: [] });
});

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Ends the processes of a fixture that the run under test left behind. */
function killLeftOver(pidFile) {
  if (!existsSync(pidFile)) return;
  const pids = readFileSync(pidFile, 'utf8').trim().split('\n').map(Number);
  for (const pid of pids.filter(isRunning)) process.kill(pid, 'SIGKILL');
}

const redTest = '// agents\nprocess.exit(1);';
const STALLED_ROWS = [
  ['stdout', 'the last line', () => ({})],
  ['stderr', 'a flake', () => ({ [AGENT]: HEAD_TEXT, 'test/flaky.test.js': redOnFirstRun(join(scratch(), 'ran')) })],
  ['stderr', 'the cause of a failure', () => ({ [AGENT]: HEAD_TEXT, 'test/red.test.js': redTest })],
];

for (const [name, text, headFiles] of STALLED_ROWS) {
  test(`Given a ${name} that nobody reads, when SIGTERM arrives while ${text} is written, then the run fails and leaves no clone`, async () => {
    const signals = new EventEmitter();
    const { io, temp, code } = start(fixtureRepository(headFiles()), { signals, writes: { [name]: stallsWrite } });
    await until(() => io[name].joined() !== '', text);

    signals.emit('SIGTERM', 'SIGTERM');

    assert.equal(await inTime(code), 1);
    assert.deepEqual(readdirSync(temp), []);
    if (name === 'stdout') assert.equal(io.stderr.joined(), 'unpinned-sentences: stopped by SIGTERM\n');
  });
}

test('Given a slow reader of stderr, when the run fails, then it ends once the cause is written', async () => {
  let isWritten = false;
  const writesLate = (done) => setTimeout(() => { isWritten = true; done(); }, 50);

  const result = await start({ root: scratch(), base: 'HEAD' }, { writes: { stderr: writesLate } }).code;

  assert.deepEqual([result, isWritten], [1, true]);
});

test('Given a test file that leaves a process that ignores SIGTERM, when it exits, then that process ends and the file stays green', async (t) => {
  const [pidFile, ended, ready] = ['pid', 'ended', 'ready'].map((file) => join(scratch(), file));
  // The file exits only once its child ignores SIGTERM.
  const leavesChild = `// agents
const fs = require('node:fs');
const ready = ${JSON.stringify(ready)} + process.pid;
const life = "process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(" + JSON.stringify(ready) + ", '');" + ${JSON.stringify(tellsItsEnd(ended))};
const child = require('node:child_process').spawn(process.execPath, ['-e', life], { stdio: 'ignore' });
fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
const wait = () => (fs.existsSync(ready) ? child.unref() : setTimeout(wait, ${POLL_MS}));
wait();`;
  t.after(() => killLeftOver(pidFile));
  const files = { [AGENT]: `${BASE_TEXT}\n- ${UNPINNED}\n`, 'test/leaves.test.js': leavesChild };
  const repository = fixtureRepository(files, GREEN_BASE);

  const result = await run(repository);

  assert.equal(result.stdout.split('\n').at(-2), `UNPINNED: 1 of 1 added sentences survive ${repository.commits}`);
  await until(() => !isRunning(Number(readFileSync(pidFile, 'utf8'))), 'the process left behind to end');
  assert.equal(existsSync(ended), false);
});

test('Given a git hook that is running, when SIGTERM arrives, then its processes end and no clone is left', async () => {
  const hooks = scratch();
  const [pidFile, ended, config] = ['pid', 'ended', 'config'].map((file) => join(scratch(), file));
  writeFileSync(join(hooks, 'child.js'), tellsItsEnd(ended));
  const startsChild = `#!/bin/sh\n'${process.execPath}' '${join(hooks, 'child.js')}' &\necho $! > '${pidFile}'\nwait\n`;
  writeFileSync(join(hooks, 'post-checkout'), startsChild, { mode: 0o755 });
  writeFileSync(config, `[core]\n\thooksPath = ${hooks}\n`);
  const signals = new EventEmitter();
  const { io, temp, code } = start(fixtureRepository({}), { signals, env: { ...PINNED_ENV, GIT_CONFIG_GLOBAL: config } });
  await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8').endsWith('\n'), 'the git hook');

  signals.emit('SIGTERM', 'SIGTERM');

  assert.equal(await code, 1);
  assert.equal(io.stderr.joined(), 'unpinned-sentences: stopped by SIGTERM\n');
  assert.deepEqual(readdirSync(temp), []);
  await until(() => !isRunning(Number(readFileSync(pidFile, 'utf8'))), 'the child of the hook to end');
  assert.equal(existsSync(ended), false);
});

test('Given a git hook whose process left the group and holds the pipes, when SIGTERM arrives, then the run ends before that process', async (t) => {
  const [hooks, home] = [scratch(), scratch()];
  const [pidFile, config] = ['pid', 'config'].map((file) => join(home, file));
  const startsEscapedChild = `#!${process.execPath}
const life = 'setTimeout(() => {}, ${FIXTURE_LIFE_MS});';
const child = require('node:child_process').spawn(process.execPath, ['-e', life], { detached: true, stdio: 'inherit' });
require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, child.pid + '\\n');`;
  writeFileSync(join(hooks, 'post-checkout'), startsEscapedChild, { mode: 0o755 });
  writeFileSync(config, `[core]\n\thooksPath = ${hooks}\n`);
  const signals = new EventEmitter();
  const { code } = start(fixtureRepository({}), { signals, env: { ...PINNED_ENV, GIT_CONFIG_GLOBAL: config } });
  await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8').endsWith('\n'), 'the git hook');
  const escaped = Number(readFileSync(pidFile, 'utf8'));
  t.after(() => process.kill(escaped, 'SIGKILL'));

  signals.emit('SIGTERM', 'SIGTERM');

  assert.equal(await inTime(code), 1);
  assert.equal(isRunning(escaped), true);
});

test('Given a test that is running, when SIGTERM arrives, then its process has ended before the run does', async () => {
  const pidFile = join(scratch(), 'pid');
  const tellsItsPid = `// agents
require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, process.pid + '\\n');
setTimeout(() => {}, ${FIXTURE_LIFE_MS});`;
  const signals = new EventEmitter();
  const { code } = start(fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/runs.test.js': tellsItsPid }), { signals });
  await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8').endsWith('\n'), 'the running test');

  signals.emit('SIGTERM', 'SIGTERM');

  await code;
  assert.equal(isRunning(Number(readFileSync(pidFile, 'utf8'))), false);
});

test('Given a host with no git, when the branch is judged, then the run fails and names git', async () => {
  const result = await run({ root: scratch(), base: 'HEAD' }, { env: { PATH: scratch() } });

  assert.deepEqual([result.code, result.stdout, result.left], [1, '', []]);
  assert.match(result.stderr, /^unpinned-sentences: .*\bgit\b.* ?ENOENT\n$/);
});

/** Makes the host refuse each child for whose arguments `refusalOf` names an error. Gives every child of the run. */
function refuseToStart(t, refusalOf) {
  const children = [];
  const { spawn } = ChildProcess.prototype;
  t.mock.method(ChildProcess.prototype, 'spawn', function (options) {
    children.push(this);
    const errorName = refusalOf(options.args);
    if (errorName) this._handle.spawn = () => -constants.errno[errorName];
    return spawn.call(this, options);
  });
  return children;
}

const isTestRun = (args) => args.at(-1).endsWith('.test.js');
// Node tells each of them in its own way: a child with no `stdio`, an `error` event alone, a throw.
const REFUSAL_ROWS = ['EMFILE', 'EAGAIN', 'ENOMEM'].flatMap((errorName) => [
  ['the first git command', errorName, (args) => args.includes('rev-parse') && errorName],
  ['one test file', errorName, (args) => args.at(-1) === 'test/refused.test.js' && errorName],
  ['every test file', errorName, (args) => isTestRun(args) && errorName],
]);
// The throw of the first file stops the run before the `error` events of the others.
const refusesInTwoWays = (args) => isTestRun(args) && (args.at(-1) === 'test/a-runs.test.js' ? 'ENOMEM' : 'EMFILE');
REFUSAL_ROWS.push(['every test file but the first with EMFILE, and that one', 'ENOMEM', refusesInTwoWays]);

for (const [label, errorName, refusalOf] of REFUSAL_ROWS) {
  test(`Given a host that refuses to start ${label} with ${errorName}, when the branch is judged, then the run fails with that cause, its other processes end and no clone is left`, async (t) => {
    const ended = join(scratch(), 'ended');
    const files = { [AGENT]: HEAD_TEXT, 'test/refused.test.js': '// agents', 'test/a-runs.test.js': `// agents\n${tellsItsEnd(ended)}` };
    const repository = fixtureRepository(files, GREEN_BASE);
    const children = refuseToStart(t, refusalOf);

    const result = await run(repository);

    assert.deepEqual([result.code, result.stdout, result.left], [1, '', []]);
    assert.match(result.stderr, new RegExp(`^unpinned-sentences: spawn .*${errorName}\\n$`));
    assert.deepEqual(children.filter(({ pid }) => pid !== undefined && isRunning(pid)), []);
    assert.equal(existsSync(ended), false);
  });
}

// No sentence is added, so no test run would notice the abort after the git steps.
test('Given a run in its git steps, when SIGTERM arrives, then it stops there and no clone is left', async () => {
  const signals = new EventEmitter();
  const { io, temp, code } = start(fixtureRepository({}), { signals });

  signals.emit('SIGTERM', 'SIGTERM');

  assert.equal(await code, 1);
  assert.equal(io.stdout.joined(), '');
  assert.equal(io.stderr.joined(), 'unpinned-sentences: stopped by SIGTERM\n');
  assert.deepEqual(readdirSync(temp), []);
});

test('Given a first sentence that survives, when SIGTERM arrives during the second one, then stdout holds the first survivor and no last line', async () => {
  const marker = join(scratch(), 'ran');
  const hangsOnSecondDeletion = `// agents
const fs = require('node:fs');
if (!fs.readFileSync('${AGENT}', 'utf8').includes('Two rules here.')) {
  fs.writeFileSync(${JSON.stringify(marker)}, '');
  setTimeout(() => {}, ${FIXTURE_LIFE_MS});
}`;
  const files = { [AGENT]: `${BASE_TEXT}\nOne rule here. Two rules here.\n`, 'test/hangs.test.js': hangsOnSecondDeletion };
  const repository = fixtureRepository(files, GREEN_BASE);
  const signals = new EventEmitter();
  const { io, code } = start(repository, { signals });
  await until(() => existsSync(marker), 'the test of the second sentence');

  signals.emit('SIGTERM', 'SIGTERM');

  assert.equal(await code, 1);
  assert.equal(io.stdout.joined(), `${AGENT}:5 | One rule here.\n`);
});

for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  test(`Given a test that is running, when ${name} arrives, then the run stops, its processes end and no clone is left`, async () => {
    const [pidFile, ended] = ['pid', 'ended'].map((file) => join(scratch(), file));
    const startsChild = `// agents
const child = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(tellsItsEnd(ended))}], { stdio: 'ignore' });
require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));`;
    const endsSoon = '// agents\nsetTimeout(() => {}, 300);';
    const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/ends.test.js': endsSoon, 'test/runs.test.js': startsChild });
    const signals = new EventEmitter();
    const { io, temp, code } = start(repository, { signals });
    await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8') !== '', 'the running test');
    const [clone] = readdirSync(temp);
    // Holds the event loop: a test that ends meanwhile is not reaped when the signal arrives.
    execFileSync('sleep', ['1']);

    signals.emit(name, name);

    assert.equal(await code, 1);
    assert.match(clone, /^craft-unpinned-/);
    assert.equal(io.stderr.joined(), `unpinned-sentences: stopped by ${name}\n`);
    assert.equal(io.stdout.joined(), '');
    assert.deepEqual(readdirSync(temp), []);
    assert.equal(signals.listenerCount(name), 0);
    await until(() => !isRunning(Number(readFileSync(pidFile, 'utf8'))), 'the child of the test to end');
    assert.equal(existsSync(ended), false);
  });
}

// ─── stops, refusals and clean-up ───────────────────────────────────────────

test('Given a stop signal that is pending when the run starts, when the branch is judged, then no process is started', async (t) => {
  const signals = { on: (name, stop) => name === 'SIGTERM' && stop(name), off: () => {} };
  const children = refuseToStart(t, () => false);

  const result = await run({ root: scratch(), base: 'HEAD' }, { signals });

  assert.deepEqual(result, { code: 1, stdout: '', stderr: 'unpinned-sentences: stopped by SIGTERM\n', left: [] });
  assert.deepEqual(children, []);
});

test('Given a complete run, when it ends, then no wait and no process still listens for a stop', async (t) => {
  const listening = new Set();
  const { addEventListener, removeEventListener } = EventTarget.prototype;
  t.mock.method(EventTarget.prototype, 'addEventListener', function (type, listener, options) {
    if (type === 'abort') listening.add(listener);
    return addEventListener.call(this, type, listener, options);
  });
  t.mock.method(EventTarget.prototype, 'removeEventListener', function (type, listener, options) {
    if (type === 'abort') listening.delete(listener);
    return removeEventListener.call(this, type, listener, options);
  });
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });

  const result = await run(repository);

  assert.equal(result.code, 0);
  assert.equal(listening.size, 0);
});

test('Given a host that cannot kill a process group for an unforeseen reason, when the branch is judged, then the run fails with that cause', async (t) => {
  const { kill } = process;
  t.mock.method(process, 'kill', (pid, name) => {
    if (pid < 0) throw Object.assign(new Error('kill EINVAL'), { code: 'EINVAL' });
    return kill.call(process, pid, name);
  });
  const repository = fixtureRepository({});

  const result = await run(repository);

  assert.deepEqual(result, { code: 1, stdout: '', stderr: 'unpinned-sentences: kill EINVAL\n', left: [] });
});

test('Given a test file whose detached process holds its output, when the branch is judged, then the run does not wait for that process', async (t) => {
  const pidFile = join(scratch(), 'pids');
  const leavesEscaped = `// agents
const life = 'setTimeout(() => {}, ${FIXTURE_LIFE_MS});';
const child = require('node:child_process').spawn(process.execPath, ['-e', life], { detached: true, stdio: 'inherit' });
require('node:fs').appendFileSync(${JSON.stringify(pidFile)}, child.pid + '\\n');
child.unref();`;
  const repository = fixtureRepository({ [AGENT]: `${BASE_TEXT}\n- ${UNPINNED}\n`, 'test/escapes.test.js': leavesEscaped }, GREEN_BASE);
  t.after(() => killLeftOver(pidFile));

  const code = await inTime(start(repository).code);

  assert.equal(code, 0);
  assert.equal(readFileSync(pidFile, 'utf8').trim().split('\n').map(Number).every(isRunning), true);
});

test('Given a hook sentence that no quick test reads, when the branch is judged, then the slow test is enough to judge it', async () => {
  const files = { 'hooks/h.sh': "printf 'Tell the owner now.'", 'test/hooks.test.js': '// hooks' };
  const repository = fixtureRepository(files, { [AGENT]: BASE_TEXT });

  const result = await run(repository);

  assert.deepEqual([result.code, result.stderr], [0, '']);
  assert.equal(result.stdout, `hooks/h.sh:1 | Tell the owner now.\nUNPINNED: 1 of 1 added sentences survive ${repository.commits}\n`);
});

test('Given a symlink whose name reads like a row of a regular file, when the branch is judged, then no file is taken from it', async () => {
  const repository = fixtureRepository({});
  const folder = join(repository.root, '100644 blob 0\tagents');
  mkdirSync(folder);
  symlinkSync('nowhere', join(folder, 'ghost.md'));
  const head = commitFiles(repository.root, {});

  const result = await run(repository);

  const commits = `(base ${repository.base.slice(0, 7)}, head ${head.slice(0, 7)})`;
  assert.deepEqual(result, { code: 0, stdout: `UNPINNED: no added sentence ${commits}\n`, stderr: '', left: [] });
});

test('Given a clone that something else removed, when the run ends, then it still succeeds', async () => {
  let temp;
  const removesTheClone = (done) => {
    for (const folder of readdirSync(temp)) rmSync(join(temp, folder), { recursive: true, force: true });
    done();
  };
  const repository = fixtureRepository({});

  const started = start(repository, { writes: { stdout: removesTheClone } });
  temp = started.temp;

  assert.equal(await started.code, 0);
  assert.equal(started.io.stderr.joined(), '');
});

test('Given a test that is running, when stdout fails with no write pending, then the run stops with that cause', async () => {
  const marker = join(scratch(), 'ran');
  const hangs = `// agents
require('node:fs').writeFileSync(${JSON.stringify(marker)}, '');
setTimeout(() => {}, ${FIXTURE_LIFE_MS});`;
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/hangs.test.js': hangs });
  // The time limit ends a run that does not stop, long before the deadline.
  const { io, temp, code } = start(repository, { timeoutMs: DEADLINE_MS / 3 });
  await until(() => existsSync(marker), 'the running test');

  io.stdout.destroy(new Error('read ECONNRESET'));

  assert.equal(await inTime(code), 1);
  assert.equal(io.stderr.joined(), 'unpinned-sentences: stopped by read ECONNRESET\n');
  assert.deepEqual(readdirSync(temp), []);
});
