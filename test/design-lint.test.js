'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'design-lint.sh');
const GOOD_FIXTURE = path.join(__dirname, 'fixtures', 'design-good.md');
const MISSING_FIXTURE = path.join(__dirname, 'fixtures', 'design-missing.md');
const MISSING_DC_FIXTURE = path.join(__dirname, 'fixtures', 'design-missing-dc.md');
const TABLE_SEPARATOR = '|---|---|---|---|---|\n';

const lintWithRow = (row) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'design-lint-'));
  try {
    const sut = path.join(dir, 'design.md');
    const good = fs.readFileSync(GOOD_FIXTURE, 'utf8');
    fs.writeFileSync(sut, good.replace(TABLE_SEPARATOR, `${TABLE_SEPARATOR}${row}\n`));
    assert.ok(fs.readFileSync(sut, 'utf8').includes(row), 'expected the row in the linted file');
    return execFileSync('bash', [SCRIPT, sut], { encoding: 'utf8' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test('Given a candidate row with no level, When the design is linted, Then it exits 0', () => {
  // Arrange
  const row = '| 1 | Where the cache lives | (a) memory; (b) disk | **(a)** | Less to clean up. |';

  // Act
  const result = lintWithRow(row);

  // Assert
  assert.ok(result.includes('6 required sections present'), `expected a passing lint; got: ${result}`);
});

test('Given a candidate row that states its level, When the design is linted, Then it exits 0', () => {
  // Arrange
  const row = '| 1 | Where the cache lives | (a) memory; (b) disk | **(a)** | Level: mechanics. Basis: no trade-off: no consumer can observe the pick. |';

  // Act
  const result = lintWithRow(row);

  // Assert
  assert.ok(result.includes('6 required sections present'), `expected a passing lint; got: ${result}`);
});

test('good design fixture exits 0', () => {
  execFileSync('bash', [SCRIPT, GOOD_FIXTURE], { encoding: 'utf8' });
});

test('section-missing design fixture exits 2', () => {
  let err;
  try {
    execFileSync('bash', [SCRIPT, MISSING_FIXTURE], { encoding: 'utf8' });
    assert.fail('expected non-zero exit');
  } catch (e) {
    err = e;
  }
  assert.strictEqual(err.status, 2, 'expected exit status 2');
});

test('good design fixture stdout carries the section count summary', () => {
  const stdout = execFileSync('bash', [SCRIPT, GOOD_FIXTURE], { encoding: 'utf8' });
  assert.ok(stdout.includes('6 required sections present'), `expected the section-count summary in stdout; got: ${stdout}`);
});

test('design fixture missing Decision candidates exits 2', () => {
  let err;
  try {
    execFileSync('bash', [SCRIPT, MISSING_DC_FIXTURE], { encoding: 'utf8' });
    assert.fail('expected non-zero exit');
  } catch (e) {
    err = e;
  }
  assert.strictEqual(err.status, 2, 'expected exit status 2');
  assert.ok((err.stderr || '').includes('Decision candidates'), 'expected the failure to name the missing section');
});
