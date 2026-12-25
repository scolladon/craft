'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SHIPPED_DIRS = [
  'agents',
  'adapters',
  'contracts',
  'engine/bin',
  'engine/src',
  'hooks',
  'pipeline',
  'scripts',
  'skills',
  'templates',
];
const BIN_NAME = 'owner-hint.js';
const VARIABLE = 'CRAFT_USER_DOCTRINE';
const SHELL_READS = [`$${VARIABLE}`, `\${${VARIABLE}`, `printenv ${VARIABLE}`];
const CALL = 'node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/owner-hint.js"';
const DECISIONS_SKILL = 'skills/decisions/SKILL.md';
const RUN_SKILL = 'skills/run/SKILL.md';
const READER_MODULE = 'engine/src/owner-hint-main.js';
const ENTRY_MODULE = 'engine/src/phase-enter-main.js';
const ENTRY_CALL = "const OWNER_BIN = join(BIN_DIR, 'owner-hint.js');";

function listFiles(relativeDir) {
  return fs.readdirSync(path.join(ROOT, relativeDir), { withFileTypes: true })
    .filter((entry) => entry.name !== 'node_modules')
    .flatMap((entry) => {
      const relativePath = `${relativeDir}/${entry.name}`;
      if (entry.isDirectory()) return listFiles(relativePath);
      return entry.isFile() ? [relativePath] : [];
    });
}

function readShipped(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function linesNaming(relativePath, needle) {
  return readShipped(relativePath)
    .split('\n')
    .filter((line) => line.includes(needle))
    .map((line) => [relativePath, line.trim()]);
}

test('Given the shipped tree, when searched for the owner hint bin, then only the phase entry and the two skills name it, and the skills pass it nothing', () => {
  const sut = SHIPPED_DIRS.flatMap(listFiles);

  const result = sut.flatMap((file) => linesNaming(file, BIN_NAME));

  assert.deepStrictEqual(result, [[ENTRY_MODULE, ENTRY_CALL], [DECISIONS_SKILL, CALL], [RUN_SKILL, CALL]]);
});

test('Given the shipped tree, when searched for the user doctrine variable, then only the reader module and the two skills name it', () => {
  const sut = SHIPPED_DIRS.flatMap(listFiles);

  const result = sut.filter((file) => readShipped(file).includes(VARIABLE));

  assert.deepStrictEqual(result, [READER_MODULE, DECISIONS_SKILL, RUN_SKILL]);
});

test('Given the shipped tree, when searched for a shell read of the user doctrine variable, then no file holds one', () => {
  const sut = SHIPPED_DIRS.flatMap(listFiles);

  const result = sut.filter((file) => SHELL_READS.some((form) => readShipped(file).includes(form)));

  assert.deepStrictEqual(result, []);
});
