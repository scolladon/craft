import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'owner-hint.js');

const tmpDirs = [];
after(() => tmpDirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function temporaryDir() {
  const dir = mkdtempSync(join(tmpdir(), 'owner-hint-bin-'));
  tmpDirs.push(dir);
  return dir;
}

function run({ args = [], env = {} } = {}) {
  return spawnSync(process.execPath, [BIN, ...args], { env, encoding: 'utf8' });
}

test('Given an empty environment, When the bin runs, Then it is silent and exits 0', () => {
  const sut = run;

  const result = sut();

  assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
});

test('Given a variable naming a doctrine, When the bin runs, Then it prints the hint and exits 0', () => {
  const sut = run;
  const file = join(temporaryDir(), 'doctrine.md');
  writeFileSync(file, 'PUBLIC: types over runtime checks\n');

  const result = sut({ env: { CRAFT_USER_DOCTRINE: file } });

  assert.deepEqual(
    [result.status, result.stdout, result.stderr],
    [0, 'Owner principles (rank options with these):\n- OWNER(types over runtime checks)\n', ''],
  );
});

test('Given a variable naming a missing file, When the bin runs, Then it exits 0 and prints no part of the path', () => {
  const sut = run;
  const file = join(temporaryDir(), 'zzsentinelword.md');

  const result = sut({ env: { CRAFT_USER_DOCTRINE: file } });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, 'craft-owner-hint: CRAFT_USER_DOCTRINE names no readable file; ignored\n');
  assert.ok(!`${result.stdout}${result.stderr}`.includes('zzsentinelword'));
});

test('Given an argument, When the bin runs, Then it exits 2 with usage on stderr and nothing on stdout', () => {
  const sut = run;

  const result = sut({ args: ['extra'] });

  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^usage: owner-hint/);
});

test('Given the bin imported as a module, when loaded, then main does not run', () => {
  const sut = pathToFileURL(BIN).href;

  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(sut)})`], { env: {}, encoding: 'utf8' });

  assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
});
