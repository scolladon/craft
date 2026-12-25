'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { assertIncludesAll, sliceProse } = require('./helpers/region-slice');

const ROOT = path.join(__dirname, '..');
const HOME_SKILL = 'skills/decisions/SKILL.md';
const HOME_POINTER = `\`${HOME_SKILL}\` Preamble 3`;
const HINT_CALLS = [
  '(git diff --no-ext-diff --name-only <base>...HEAD; echo <design-doc-path>) | node',
  'engine/bin/rulings-hint.js" --register "<rulings-file>"',
  'engine/bin/owner-hint.js"',
];
const STANDALONE_HINTS = /build both\s+hints/;
const SOURCES_START = /^3\. \*\*Sources\.\*\*/;
const BLOCK_START = /^4\. \*\*Contract block\.\*\*/;
const STANDALONE_SENTENCE = /Standalone, build both hints[^]*?An absent/;

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const POINTING_SKILLS = fs.readdirSync(path.join(ROOT, 'skills'))
  .map((name) => `skills/${name}/SKILL.md`)
  .filter((file) => fs.existsSync(path.join(ROOT, file)) && STANDALONE_HINTS.test(read(file)));

test('Given the skills folder, when it is searched for standalone hints, then at least one skill builds them', () => {
  const sut = POINTING_SKILLS;

  assert.notStrictEqual(sut.length, 0);
});

test('Given the home of the hint commands, when its sources item is read, then it holds both calls', () => {
  const sut = sliceProse(read(HOME_SKILL), SOURCES_START, BLOCK_START);

  assertIncludesAll(sut, HINT_CALLS);
});

for (const file of POINTING_SKILLS) {
  test(`Given ${file}, when it runs standalone, then it names the text that holds the hint calls`, () => {
    const sut = read(file).match(STANDALONE_SENTENCE);

    assert.ok(sut, `no standalone sentence in ${file}`);
    assert.ok(sut[0].replace(/\s+/g, ' ').includes(HOME_POINTER), sut[0]);
  });
}
