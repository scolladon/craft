'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { TO_END, sliceRegion, sliceProse, normaliseWhitespace, assertIncludesAll } = require('./helpers/region-slice.js');

const ROOT = path.join(__dirname, '..');
const PRODUCER_CONTRACT = 'contracts/producer.md';
const TEMPLATES = ['templates/design.md', 'templates/requirements.md'];
const AUTHOR_AGENTS = ['agents/designer.md', 'agents/requirements-writer.md'];
const VERDICT_FORMS = ['Basis: <basis>', 'ASK(<a|b|c>): <reason>'];
const PRODUCER_LINE_COUNT = 5;
const RUN_SKILL = 'skills/run/SKILL.md';
const AUTHOR_SKILLS = [
  { file: 'skills/design/SKILL.md', descriptorId: 'design', hintsItem: 5 },
  { file: 'skills/requirements/SKILL.md', descriptorId: 'requirements', hintsItem: 3 },
];

function readRaw(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

function read(file) {
  return normaliseWhitespace(readRaw(file));
}

function assertContains(file, phrase) {
  assert.ok(read(file).includes(phrase), `${file} lacks: ${phrase}`);
}

function assertLacks(file, phrase) {
  assert.ok(!read(file).includes(phrase), `${file} still holds: ${phrase}`);
}

test('Given the producer contract and the design template, When read, Then neither forbids the author to decide', () => {
  assertLacks(PRODUCER_CONTRACT, 'never decide those yourself');
  assertLacks('templates/design.md', 'NEVER decides these');
});

for (const file of [PRODUCER_CONTRACT, ...TEMPLATES]) {
  test(`Given ${file}, When read, Then it states both verdict forms of a candidate row`, () => {
    for (const form of VERDICT_FORMS) assertContains(file, form);
  });
}

const LEVEL_FORMS = [
  'Level: <story|contract|mechanics>. Trade-off: <key> -> <pick>. Basis: <basis>.',
  'Level: <level>. ASK(<a|b|c>): <reason>',
];
for (const file of [PRODUCER_CONTRACT, ...TEMPLATES]) {
  test(`Given ${file}, When read, Then each row form states its level before its closing token`, () => {
    for (const form of LEVEL_FORMS) assertContains(file, form);
  });
}

const PRODUCER_RULES = [
  ['the sources include the pinned reference', "Resolve each row from the sources — rulings, precedents, doctrine, a pinned reference behaviour, the owner principles, the code's own patterns — and end its Why with"],
  ['an ask needs the escalation test', 'instead only when the escalation test in this contract block fires'],
  ['the letters are options and the reason opens with the case', 'the letters in `ASK(` are the options, and the reason opens with the case that fires, as in `case (d)`.'],
  ['a missing source is never a reason to ask', 'A choice no source covers, or a source you were not given, is never by itself a reason to ask.'],
];
for (const [name, sentence] of PRODUCER_RULES) {
  test(`Given the producer contract, When read, Then ${name}`, () => {
    assertContains(PRODUCER_CONTRACT, sentence);
  });
}

for (const file of TEMPLATES) {
  test(`Given ${file}, When read, Then the decisions phase checks the level of each row`, () => {
    assertContains(file, 'when the owner must choose: the letters are the options. The decisions phase checks each level and verdict and records it.');
  });
}

test('Given the producer contract, When read, Then the candidate line applies only to a template that carries the section', () => {
  assertContains(PRODUCER_CONTRACT, 'when the template carries one');
});

test('Given the producer contract, When read, Then asking is gated on the escalation test of the same block', () => {
  assertContains(PRODUCER_CONTRACT, 'the escalation test in this contract block');
});

test('Given the producer contract, When its lines are counted, Then the cited lines keep their positions', () => {
  const sut = readRaw(PRODUCER_CONTRACT).split('\n').filter((line) => line.trim() !== '');

  assert.strictEqual(sut.length, PRODUCER_LINE_COUNT);
  assert.ok(sut[2].startsWith('Every part carries a pre-chewed context block'));
});

for (const file of AUTHOR_AGENTS) {
  test(`Given ${file}, When read, Then it resolves each row and reports its basis or its ask`, () => {
    assertContains(file, 'Resolve, do not list');
    assertContains(file, 'each row with its basis or its `ASK(` line');
  });
}

test('Given the designer, When read, Then its sources include the precedent index and the owner principles', () => {
  assertContains('agents/designer.md', 'the rulings hint with its precedent index');
  assertContains('agents/designer.md', 'the owner principles you were given');
});

function runSkillRegion(start, end) {
  return sliceProse(readRaw(RUN_SKILL), start, end);
}

function assembleStep() {
  return runSkillRegion(/^4\. \*\*Assemble the injected block\*\*/, /^5\. \*\*Execute\*\*/);
}

test('Given the run skill assembly step, When read, Then a phase with no role is assembled inline and loaded into the session', () => {
  const sut = assembleStep();

  assert.ok(sut.includes(
    'A phase with no `role` is assembled with `--inline` too, and its block is loaded into the session, whatever `phase.execution` says.',
  ));
});

test('Given the run skill assembly step, When read, Then the owner hint is bounded and never committed', () => {
  const sut = assembleStep();

  assert.ok(sut.includes('**Owner hint (advisory).** For the `requirements` and `design` phases only'));
  assert.ok(sut.includes('at most 20'));
  assert.ok(sut.includes('never committed'));
});

const OWNER_HINT_RULES = [
  ['the bin lines lead the owner hint', 'The lines of the `owner` block come first, unchanged.'],
  ['a bin note is never a rule of the owner hint', 'A line that starts with `craft-owner-hint:` is a message on stderr for the owner, never a rule: keep it out of the hint.'],
  ['an owner line is never composed', 'Never compose or rephrase an `OWNER` line.'],
  ['a repeated rule is left out of the owner hint', 'leaves out an instruction or a note that an `OWNER` line already states'],
  ['the user doctrine file is neither printed nor opened', 'Never print `CRAFT_USER_DOCTRINE` and never open the file it names'],
  ['empty bin output leaves the session lines', 'With no `owner` block, write the hint from the instructions and the notes alone.'],
  ['the decisions phase runs the bin itself', 'that phase runs the bin itself'],
];
for (const [name, sentence] of OWNER_HINT_RULES) {
  test(`Given the run skill assembly step, When read, Then ${name}`, () => {
    const sut = assembleStep();

    assert.ok(sut.includes(sentence));
  });
}

test('Given the run skill assembly step, When read, Then nothing says the decisions phase needs no owner hint', () => {
  const sut = assembleStep();

  assert.ok(!sut.includes('`decisions` needs none'));
});

test('Given the run skill assembly step, When read, Then the rulings hint also reaches the requirements phase', () => {
  const sut = assembleStep();

  assert.ok(sut.includes('**Rulings hint (advisory).** For the `requirements`, `design`, `decisions` and `planning` phases only'));
});

test('Given the run skill assembly step, When read, Then the rulings hint is a path read whole before any choice', () => {
  const sut = assembleStep();

  assertIncludesAll(sut, ['to be read whole before any choice', 'a phase with no role reads it itself']);
});

test('Given the run skill spawn invariant, When read, Then the injected block carries the owner hint', () => {
  const sut = runSkillRegion(/^- \*\*Agent spawns\*\*/, /^ +2\. \*\*Working directory\*\*/);

  assert.ok(sut.includes('**plus the owner hint**'));
});

function decisionsAutoSkipRow() {
  return runSkillRegion(/^ +\| `decisions` \|/, /^ +\| `review` \|/);
}

test('Given the decisions auto-skip row, When read, Then a pending doctrine note or a lint finding keeps the phase', () => {
  const sut = decisionsAutoSkipRow();

  assert.ok(sut.includes('and `doctrine-lint` exits 0 and prints no note'));
  assert.ok(sut.includes('a finding, or a `DUE(` or `COUNTER(` note, means the phase runs'));
});

test('Given the decisions auto-skip row, When read, Then a candidate row of the requirements doc keeps the phase', () => {
  const sut = decisionsAutoSkipRow();

  assert.ok(sut.includes("so is the requirements doc's when this run produced one"));
});

function preambleOf(file) {
  return sliceProse(readRaw(file), /^## Preamble/, /^## Procedure/);
}

function procedureStep(file, start, end) {
  const procedure = sliceRegion(readRaw(file), /^## Procedure/, TO_END);
  return sliceProse(procedure, start, end);
}

for (const { file, descriptorId, hintsItem } of AUTHOR_SKILLS) {
  test(`Given the preamble of ${file}, When read, Then it surfaces the owner sources and assembles its own contract block`, () => {
    const sut = preambleOf(file);

    assert.ok(sut.includes('Owner sources surface'));
    assert.ok(sut.includes('Contract block'));
    assert.ok(sut.includes('contract-assemble.js'));
    assert.ok(sut.includes(`--descriptor-id ${descriptorId}`));
    assert.ok(sut.includes('a non-zero exit stops the phase'));
  });

  test(`Given the spawn step of ${file}, When read, Then the author receives the doctrine path and both hints`, () => {
    const sut = procedureStep(file, /^1\. Spawn/, /^2\. When/);

    assert.ok(sut.includes('the resolved doctrine path'));
    assert.ok(sut.includes(`the two hints of Preamble ${hintsItem}`));
  });

  test(`Given the return step of ${file}, When read, Then each candidate row is checked for its verdict`, () => {
    const sut = procedureStep(file, /^2\. When/, /^3\. /);

    assert.ok(sut.includes('`Basis:`'));
    assert.ok(sut.includes('`ASK(`'));
  });

  test(`Given the return step of ${file}, When read, Then each candidate row is checked for its level`, () => {
    const sut = procedureStep(file, /^2\. When/, /^3\. /);

    assertIncludesAll(sut, [
      'that each row holds `Level:` and ends with `Basis:` or `ASK(`.',
      'A row that lacks one is triaged from its prose.',
    ]);
  });
}

for (const { file } of AUTHOR_SKILLS) {
  test(`Given the carry-forward step of ${file}, When read, Then the candidates go to the decisions phase and nothing asks about them`, () => {
    const sut = procedureStep(file, /^3\. /, /^4\. /);

    assert.ok(sut.includes('decision candidates forward to the decisions phase'));
    assert.ok(sut.includes('nothing is asked in this phase'));
  });
}

test('Given the decisions triage step, When read, Then the candidates come from the design doc and the requirements doc', () => {
  const sut = procedureStep('skills/decisions/SKILL.md', /^1\. \*\*Triage/, /^2\. \*\*Escalated/);

  assert.ok(sut.includes("the design doc's Decision-candidates section and, when this run produced a requirements doc, of that doc's section"));
});
