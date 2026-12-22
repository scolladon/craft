'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { normaliseWhitespace } = require('./helpers/region-slice.js');

const ROOT = path.join(__dirname, '..');
const PRODUCER_CONTRACT = 'contracts/producer.md';
const TEMPLATES = ['templates/design.md', 'templates/requirements.md'];
const AUTHOR_AGENTS = ['agents/designer.md', 'agents/requirements-writer.md'];
const VERDICT_FORMS = ['Basis: <basis>', 'ASK(<a|b|c>): <reason>'];
const PRODUCER_LINE_COUNT = 5;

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
