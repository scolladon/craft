'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SHIPPED_DIRS = ['agents', 'adapters', 'contracts', 'engine/src', 'pipeline', 'skills', 'templates'];
const SENTENCE_OPENING = 'Escalation test: a choice goes to the owner only when';
const CONDITIONS = [
  '(a) the recommendation conflicts with a ruling, a precedent or a doctrine entry',
  '(b) the choice is irreversible or outward-facing',
  '(c) each option wins on a different value the owner holds and no source ranks those values',
];

// Reads the disk, not the git index, so an unstaged copy is seen too.
function listFiles(relativeDir) {
  return fs.readdirSync(path.join(ROOT, relativeDir), { withFileTypes: true })
    .filter((entry) => entry.name !== 'node_modules')
    .flatMap((entry) => {
      const relativePath = `${relativeDir}/${entry.name}`;
      if (entry.isDirectory()) return listFiles(relativePath);
      return entry.isFile() ? [relativePath] : [];
    });
}

function holdsSentence(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8').includes(SENTENCE_OPENING);
}

test('Given the shipped tree, when searched for the escalation sentence, then only the escalation bundle holds it', () => {
  const sut = SHIPPED_DIRS.flatMap(listFiles);

  const result = sut.filter(holdsSentence);

  assert.deepStrictEqual(result, ['contracts/escalation.md']);
});

for (const condition of CONDITIONS) {
  test(`Given the escalation bundle, when read, then it asks under: ${condition}`, () => {
    const sut = fs.readFileSync(path.join(ROOT, 'contracts/escalation.md'), 'utf8');

    assert.ok(sut.includes(condition));
  });
}
