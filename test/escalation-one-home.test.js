'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { normaliseWhitespace } = require('./helpers/region-slice');

const ROOT = path.join(__dirname, '..');
const SHIPPED_DIRS = ['agents', 'adapters', 'contracts', 'engine/src', 'pipeline', 'skills', 'templates'];
const SENTENCE_OPENING = 'Escalation test: a choice goes to the owner only when';
const CONDITIONS = [
  '(a) the recommendation conflicts with a ruling, a precedent, a doctrine entry or a pinned reference behaviour',
  '(b) the choice is irreversible: reverting the pull request would not undo it',
  '(c) on a `story` row, each option wins on a different value the owner holds and no source ranks those values',
  '(d) on a `story` or `contract` row, the choice changes a contract others consume and no source ranks the options',
];
const LEVEL_RULES = [
  ['the first level that fits is taken', 'Level of a row, the first that fits:'],
  ['a contract row is the shape of a public surface', '`contract` is the shape of a public surface (a name, a type, an error kind, a result field, the breaking mark)'],
  ['a story row is what the feature does or includes', '`story` is what the feature does for its user, or what the change includes and leaves out'],
  ['a mechanics row is what no consumer observes', '`mechanics` is what no consumer can observe (where the code lives, an algorithm, the width of a test matrix, the form of a performance gate)'],
  ['a public change is never mechanics', 'A row that changes a public surface is never `mechanics`.'],
  ['no line means no reference', 'With no `Reference:` line in this block, there is no pinned reference behaviour.'],
];
const LEVEL_DEFINITIONS = ['`contract` is', '`story` is', '`mechanics` is'];
const AUTHORS = ['agents/designer.md', 'agents/requirements-writer.md'];
const AUTHOR_DUTY = 'state its level and its basis in its row';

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

for (const [name, sentence] of LEVEL_RULES) {
  test(`Given the escalation bundle, when read, then ${name}`, () => {
    const sut = fs.readFileSync(path.join(ROOT, 'contracts/escalation.md'), 'utf8');

    const result = sut.includes(sentence);

    assert.ok(result);
  });
}

test('Given the escalation bundle, when read, then it defines contract, story and mechanics in that order', () => {
  const sut = fs.readFileSync(path.join(ROOT, 'contracts/escalation.md'), 'utf8');

  const result = LEVEL_DEFINITIONS.map((definition) => sut.indexOf(definition));

  assert.ok(result[0] !== -1 && result[0] < result[1] && result[1] < result[2], `positions: ${result}`);
});

for (const author of AUTHORS) {
  test(`Given ${author}, when read, then the author states the level and the basis of a row`, () => {
    const sut = normaliseWhitespace(fs.readFileSync(path.join(ROOT, author), 'utf8'));

    const result = sut.includes(AUTHOR_DUTY);

    assert.ok(result);
  });
}
