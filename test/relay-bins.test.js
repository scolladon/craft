'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OWNER_EXECUTE = 0o100;

// The generated session settings run the hook by its path, and people run relay.sh directly:
// both must be executable. Checked here, on the working tree, because a copy of the tree
// may not keep file modes.
describe('relay executables', () => {
  for (const [file, shebang] of [
    ['engine/bin/relay-hook.js', '#!/usr/bin/env node'],
    ['engine/bin/ask-hook.js', '#!/usr/bin/env node'],
    ['scripts/relay.sh', '#!/usr/bin/env bash'],
  ]) {
    it(`Given ${file}, When its mode and first line are read, Then it is executable by its owner and starts with its shebang`, () => {
      // Arrange
      const sut = path.join(ROOT, file);

      // Act
      const mode = fs.statSync(sut).mode;
      const firstLine = fs.readFileSync(sut, 'utf8').split('\n')[0];

      // Assert
      assert.equal(mode & OWNER_EXECUTE, OWNER_EXECUTE);
      assert.equal(firstLine, shebang);
    });
  }
});
