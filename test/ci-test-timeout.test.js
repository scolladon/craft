'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CI_SCRIPT = path.join(__dirname, '..', 'scripts', 'ci.sh');
const TEN_MINUTES_MS = 600000;

const ciLines = () => fs.readFileSync(CI_SCRIPT, 'utf8').split('\n');
const isTestInvocation = (line) => /\bnode --test\s/.test(line) && !/^\s*(#|echo\b)/.test(line);

// A test that awaits a promise that never settles would hang the gate for ever: every
// test run the gate starts must carry a bound, far above a healthy run.
describe('ci.sh test timeout', () => {
  it('Given scripts/ci.sh, When its test invocations are read, Then each one passes the named test timeout', () => {
    // Arrange
    const sut = ciLines;

    // Act
    const result = sut().filter(isTestInvocation);

    // Assert
    assert.ok(result.length > 0);
    for (const line of result) assert.ok(line.includes('node --test --test-timeout="$TEST_TIMEOUT_MS"'), line);
  });

  it('Given scripts/ci.sh, When the timeout constant is read, Then it is ten minutes in milliseconds', () => {
    // Arrange
    const sut = ciLines;

    // Act
    const result = sut().filter((line) => line.startsWith('TEST_TIMEOUT_MS='));

    // Assert
    assert.deepEqual(result, [`TEST_TIMEOUT_MS=${TEN_MINUTES_MS}`]);
  });
});
