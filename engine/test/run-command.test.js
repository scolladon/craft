import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { run, scratchFolder } from '../src/run-command.js';
import { removeScratchOf } from '../test-helpers/remove-scratch.js';

const child = (script, ...args) => [process.execPath, ['-e', script, ...args]];
const prefixOf = (label) => `craft-scratch-test-${process.pid}-${label}.`;
const foldersOf = (prefix) => readdirSync(tmpdir()).filter((entry) => entry.startsWith(prefix));

test('Given a scratch folder, when nothing is saved, then no folder is created', () => {
  const prefix = prefixOf('unused');
  const sut = scratchFolder;

  sut(prefix);

  assert.deepEqual(foldersOf(prefix), []);
});

test('Given a scratch folder, when two texts are saved, then they share one folder', (t) => {
  const prefix = prefixOf('shared');
  const sut = scratchFolder(prefix);

  const result = [sut.save('first', 'one'), sut.save('second', 'two')];
  t.after(() => removeScratchOf(result[0], prefix));

  assert.equal(foldersOf(prefix).length, 1);
  assert.equal(dirname(result[0]), dirname(result[1]));
  assert.deepEqual(result.map((path) => readFileSync(path, 'utf8')), ['one', 'two']);
});

test('Given a saved text, when its path is compared with the stand-in, then both have the same length', (t) => {
  const prefix = prefixOf('length');
  const sut = scratchFolder(prefix);

  const result = sut.save('contract', 'text');
  t.after(() => removeScratchOf(result, prefix));

  assert.equal(result.length, `${sut.standIn}/contract.txt`.length);
});

test('Given a child that writes and exits, when it is run, then its code, stdout and stderr come back', () => {
  const script = 'process.stdout.write("out"); process.stderr.write("err"); process.exitCode = 3;';
  const sut = run;

  const result = sut(...child(script));

  assert.deepEqual(result, { code: 3, stdout: 'out', stderr: 'err' });
});

test('Given an input, when a child is run, then the input reaches it', () => {
  const sut = run;

  const result = sut(...child('process.stdin.pipe(process.stdout);'), 'fed in');

  assert.equal(result.stdout, 'fed in');
});

test('Given a file that does not exist, when it is run, then the code is 1 and stderr gives the reason', () => {
  const sut = run;

  const result = sut('/no-such-folder/no-such-command', []);

  assert.equal(result.code, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^\/no-such-folder\/no-such-command: .*ENOENT/);
});

test('Given no input, when a child copies its stdin, then it reads nothing', () => {
  const sut = run;

  const result = sut(...child('process.stdin.pipe(process.stdout);'));

  assert.equal(result.stdout, '');
});

test('Given a child that writes four mebibytes, when it is run, then all of it comes back', () => {
  const size = 4 * 1024 * 1024;
  const sut = run;

  const result = sut(...child(`process.stdout.write("x".repeat(${size}));`));

  assert.equal(result.code, 0);
  assert.equal(result.stdout.length, size);
});

test('Given a child killed by a signal, when it is run, then the code is 1 and stderr names the signal', () => {
  const sut = run;

  const result = sut(...child('process.kill(process.pid, "SIGKILL");'));

  assert.equal(result.code, 1);
  assert.match(result.stderr, /SIGKILL/);
});

test('Given an argument holding a shell separator, when a child is run, then it arrives whole', () => {
  const sut = run;

  const result = sut(...child('process.stdout.write(process.argv[1]);', 'a;b'));

  assert.equal(result.stdout, 'a;b');
});
