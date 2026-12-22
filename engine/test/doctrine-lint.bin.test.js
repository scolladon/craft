import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'doctrine-lint.js');
const CITING = '- R-901 [] Line. Trade-off: a-key -> x-pick. Adopted: OWNER(invented unheld rule).';

const VALID_DOCTRINE = [
  '# Doctrine',
  '',
  '## D-1 — A title',
  '- **Trigger:** a trigger',
  '- **Rule:** a rule',
  '- **Evidence:** R-546 — why',
  '- **Counter-cases:** none',
  '',
].join('\n');

function runWithDoctrine(content, { env = {}, ruling = '- R-546 [] A statement.' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'doctrinelint-bin-'));
  try {
    writeFileSync(join(root, 'register.md'), `# Rulings\n\n${ruling}\n`);
    writeFileSync(join(root, 'doctrine.md'), content);
    return spawnSync(process.execPath, [BIN, 'doctrine.md', 'register.md'], { encoding: 'utf8', cwd: root, env });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function outputsWithVariable(lint) {
  const dir = mkdtempSync(join(tmpdir(), 'doctrinelint-env-'));
  try {
    const file = join(dir, 'user-doctrine.md');
    writeFileSync(file, 'PUBLIC: types over runtime checks\n');
    const environments = [{}, { CRAFT_USER_DOCTRINE: file }, { CRAFT_USER_DOCTRINE: join(dir, 'missing.md') }];
    return environments.map((env) => lint(env)).map(({ status, stdout, stderr }) => ({ status, stdout, stderr }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('Given a valid doctrine and register, when the doctrine-lint bin is spawned, then it exits 0 with the OK line', () => {
  const sut = runWithDoctrine;

  const result = sut(VALID_DOCTRINE);

  assert.equal(result.status, 0, `stderr: ${result.stderr}`);
  assert.equal(result.stdout, 'doctrine-lint: 1 entries, 1 ruling citations — OK\n');
});

test('Given an invalid doctrine, when the doctrine-lint bin is spawned, then it exits 2', () => {
  const sut = runWithDoctrine;

  const result = sut('## nonsense\n');

  assert.equal(result.status, 2);
  assert.equal(result.stdout, 'doctrine-lint: doctrine.md:1: heading must be "## D-<n> — <title>"\n');
});

test('Given the bin imported as a module, when loaded, then main does not run', () => {
  const sut = pathToFileURL(BIN).href;

  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(sut)})`], { encoding: 'utf8', env: {} });

  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('Given a register citing an owner rule, when the variable is unset, names a file or names none, then the doctrine-lint bin output is the same', () => {
  const sut = outputsWithVariable;

  const [unset, valid, missing] = sut((env) => runWithDoctrine(VALID_DOCTRINE, { env, ruling: `- R-546 [] A statement.\n${CITING}` }));

  assert.equal(unset.status, 0, `stderr: ${unset.stderr}`);
  assert.deepEqual([valid, missing], [unset, unset]);
});
