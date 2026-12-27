import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WRAPPER = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'unpinned-sentences.sh');
const DEADLINE_MS = 60_000;
const POLL_MS = 20;
const PINNED_ENV = Object.freeze({
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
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

test('Given a test that is running, when the script gets SIGTERM, then it exits 1, names the signal and leaves no clone', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'craft-unpinned-bin-'));
  const [root, temp, marker] = ['repo', 'temp', 'ran'].map((name) => join(scratch, name));
  mkdirSync(root);
  mkdirSync(temp);
  execFileSync('git', ['init', '-q'], { cwd: root, env: PINNED_ENV });
  commit(root, { 'agents/a.md': 'You fix the findings.\n' });
  const hangs = `// agents\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, '');\nsetInterval(() => {}, 1000);`;
  commit(root, { 'agents/a.md': 'Run no wider gate.\n', 'test/hangs.test.js': hangs });
  const sut = spawn('bash', [WRAPPER, 'HEAD~1'], { cwd: root, env: { ...PINNED_ENV, TMPDIR: temp }, stdio: ['ignore', 'pipe', 'pipe'] });
  const output = { stdout: '', stderr: '' };
  sut.stdout.on('data', (chunk) => { output.stdout += chunk; });
  sut.stderr.on('data', (chunk) => { output.stderr += chunk; });
  const closed = once(sut, 'close');
  try {
    await until(() => existsSync(marker) || sut.exitCode !== null);

    sut.kill('SIGTERM');

    const [code] = await closed;
    assert.equal(code, 1);
    assert.equal(output.stdout, '');
    assert.match(output.stderr, /^unpinned-sentences: stopped by SIGTERM$/m);
    assert.deepEqual(readdirSync(temp), []);
  } finally {
    sut.kill('SIGKILL');
    rmSync(scratch, { recursive: true, force: true });
  }
});
