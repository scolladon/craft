import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import {
  CallStop, LEDGER_SCRIPT, PHASE_ID_PATTERN, RUN_ID_PATTERN, SKILL_SCRIPT,
  binPath, child, craftPath, ledgerPathOf, locateRun, noteOf, piece, scriptPath, withoutFinalNewline,
} from '../src/merged-call.js';

function makePorts(answer) {
  const calls = [];
  const written = [];
  const run = (file, args, input) => {
    calls.push({ file, args, input });
    return answer;
  };
  return { calls, written, run, io: { stderr: { write: (text) => written.push(text) } } };
}

test('Given a child that writes on stderr, when it runs, then its stderr is relayed and its result comes back', () => {
  // Arrange
  const answer = { code: 3, stdout: 'out\n', stderr: 'warned\n' };
  const ports = makePorts(answer);
  const sut = child;

  // Act
  const result = sut(ports, 'tool', ['a', 'b'], 'typed');

  // Assert
  assert.deepEqual(result, answer);
  assert.deepEqual(ports.written, ['warned\n']);
  assert.deepEqual(ports.calls, [{ file: 'tool', args: ['a', 'b'], input: 'typed' }]);
});

test('Given a child with an empty stderr, when it runs, then nothing is written', () => {
  // Arrange
  const ports = makePorts({ code: 0, stdout: 'out\n', stderr: '' });
  const sut = child;

  // Act
  sut(ports, 'tool', [], '');

  // Assert
  assert.deepEqual(ports.written, []);
});

test('Given a piece that exits 0, when it runs, then its stdout comes back', () => {
  // Arrange
  const ports = makePorts({ code: 0, stdout: 'text\n', stderr: '' });
  const sut = piece;

  // Act
  const result = sut(ports, 'lint', 'tool', ['a'], 'typed');

  // Assert
  assert.equal(result, 'text\n');
  assert.deepEqual(ports.calls, [{ file: 'tool', args: ['a'], input: 'typed' }]);
});

test('Given a piece that exits non-zero, when it runs, then the call stops on its name and its exit code', () => {
  // Arrange
  const ports = makePorts({ code: 2, stdout: 'partial', stderr: 'bad manifest\n' });
  const sut = piece;

  // Act
  const act = () => sut(ports, 'lint', 'tool', [], '');

  // Assert
  assert.throws(act, (error) => error.message === 'lint failed (exit 2)' && error.exitCode === undefined);
  assert.deepEqual(ports.written, ['bad manifest\n']);
});

test('Given a stop with an exit code, when it is thrown, then it is an error that carries both', () => {
  // Arrange
  const sut = new CallStop('the run waits', 3);

  // Act
  const result = { isError: sut instanceof Error, message: sut.message, exitCode: sut.exitCode };

  // Assert
  assert.deepEqual(result, { isError: true, message: 'the run waits', exitCode: 3 });
});

test('Given a label, when a note is written, then the line opens with the label and ends with a line break', () => {
  // Arrange
  const ports = makePorts({ code: 0, stdout: '', stderr: '' });
  const sut = noteOf('craft-demo');

  // Act
  sut(ports, 'no base revision');

  // Assert
  assert.deepEqual(ports.written, ['craft-demo: no base revision\n']);
});

test('Given a text of two lines, when its final newline is dropped, then the first break stays', () => {
  // Arrange
  const sut = withoutFinalNewline;

  // Act
  const result = sut('a\nb\n');

  // Assert
  assert.equal(result, 'a\nb');
});

test('Given an open run, when it is located, then the ledger command is asked and its line comes back bare', () => {
  // Arrange
  const ports = makePorts({ code: 0, stdout: 'demo@key /tmp/demo.md\n', stderr: '' });
  const sut = locateRun;

  // Act
  const result = sut(ports, 'demo');

  // Assert
  assert.equal(result, 'demo@key /tmp/demo.md');
  assert.deepEqual(ports.calls[0].args, [LEDGER_SCRIPT, 'locate', '--run', 'demo']);
});

test('Given a ledger path that holds a blank, when it is cut from the located line, then the whole path comes back', () => {
  // Arrange
  const located = 'demo@2026-01-01T00:00:00Z /tmp/my repo/.git/craft-runs/demo.md';
  const sut = ledgerPathOf;

  // Act
  const result = sut(located);

  // Assert
  assert.equal(result, '/tmp/my repo/.git/craft-runs/demo.md');
});

test('Given the commands of craft, when their paths are built, then each one points at a file of the tree', () => {
  // Arrange
  const sut = [
    LEDGER_SCRIPT,
    SKILL_SCRIPT,
    scriptPath('manifest-lint.sh'),
    binPath('contract-assemble.js'),
    craftPath('pipeline', 'default.yml'),
  ];

  // Act
  const result = sut.map((path) => existsSync(path));

  // Assert
  assert.deepEqual(result, [true, true, true, true, true]);
  assert.equal(LEDGER_SCRIPT, scriptPath('run-ledger.sh'));
  assert.equal(SKILL_SCRIPT, scriptPath('skill-text.sh'));
});

test('Given run ids, when they are held to the pattern, then only lower case, digits and inner dashes pass', () => {
  // Arrange
  const sut = RUN_ID_PATTERN;
  const ids = ['demo', '2026-run', 'a-b-1', '', '-demo', 'Demo', 'a b', 'a/b', 'a;b', 'demo\n'];

  // Act
  const result = ids.filter((id) => sut.test(id));

  // Assert
  assert.deepEqual(result, ['demo', '2026-run', 'a-b-1']);
});

test('Given phase ids, when they are held to the pattern, then one that opens with a digit is refused too', () => {
  // Arrange
  const sut = PHASE_ID_PATTERN;
  const ids = ['design', 'impact-triage', 'review-c2', '', '2design', 'Design', 'a b', 'a;b', '--skill', 'design\n'];

  // Act
  const result = ids.filter((id) => sut.test(id));

  // Assert
  assert.deepEqual(result, ['design', 'impact-triage', 'review-c2']);
});
