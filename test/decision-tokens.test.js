'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { TO_END, sliceProse } = require('./helpers/region-slice');
const { readRunSkill } = require('./helpers/run-skill');

const ROOT = path.resolve(__dirname, '..');

const RUN_SKILL_PATH = path.join('skills', 'run', 'SKILL.md');
const RUN_RECORD_SPEC_PATH = path.join('docs', 'contributing', 'specs', 'run-record.md');
const DECISIONS_SKILL_PATH = path.join('skills', 'decisions', 'SKILL.md');
const REVIEW_SKILL_PATH = path.join('skills', 'review', 'SKILL.md');
const DOCUMENTATION_SKILL_PATH = path.join('skills', 'documentation', 'SKILL.md');

const NEW_TOKENS = ['DECISION-REVERSAL(', 'MEMORY-RETRACT('];
const RULE_TOKEN = 'RULE(<key>):';
const RULE_RESUME_PHRASE = "A key with a `RULE(<key>):` line is not tested again: take its outcome, and the text of a survivor, from that line.";
const RULE_PER_KEY = 'one line per key of the answered questions';
const RULE_SURVIVOR_FORM = 'RULE(<key>): survived — Trigger: <trigger> Rule: <rule>';
const RULE_FORM_HOMES = [
  ['the token table of the run skill', RUN_SKILL_PATH, /^### Run-record tokens/, /^## Phase walk/],
  ['the decisions skill', DECISIONS_SKILL_PATH, /^## Procedure/, TO_END],
  ['the token vocabulary of the run-record spec', RUN_RECORD_SPEC_PATH, /^## Token vocabulary/, /^## Compaction survival/],
];
const readRegion = (file, start, end) => sliceProse(fs.readFileSync(path.join(ROOT, file), 'utf8'), start, end);

function grepCount(pattern, file) {
  try {
    const out = execFileSync('grep', ['-c', '-F', pattern, file], { cwd: ROOT, encoding: 'utf8' });
    return Number(out.trim());
  } catch (err) {
    if (err.status === 1) return 0; // grep: no match
    throw err;
  }
}

function presentSubset(file) {
  return NEW_TOKENS.filter((token) => grepCount(token, file) > 0);
}

test('Given the run skill and the run-record spec, when both are scanned for the new tokens, then each document names both', () => {
  const runSkillSubset = presentSubset(RUN_SKILL_PATH);
  const runRecordSpecSubset = presentSubset(RUN_RECORD_SPEC_PATH);

  assert.deepStrictEqual(runSkillSubset, NEW_TOKENS);
  assert.deepStrictEqual(runRecordSpecSubset, NEW_TOKENS);
});

test('Given the run skill and the run-record spec, when both are scanned, then neither names the retired DECISION-CITE-WAIVE token', () => {
  const retiredToken = 'DECISION-CITE-WAIVE(';

  const result = [RUN_SKILL_PATH, RUN_RECORD_SPEC_PATH].filter((file) => grepCount(retiredToken, file) > 0);

  assert.deepStrictEqual(result, []);
});

test('Given skills/decisions/SKILL.md, when scanned, then it pins DECISION-REVERSAL(', () => {
  const count = grepCount('DECISION-REVERSAL(', DECISIONS_SKILL_PATH);
  assert.ok(count > 0, 'Expected literal DECISION-REVERSAL( in skills/decisions/SKILL.md');
});

test('Given skills/review/SKILL.md, when scanned, then it pins MEMORY-RETRACT(', () => {
  const count = grepCount('MEMORY-RETRACT(', REVIEW_SKILL_PATH);
  assert.ok(count > 0, 'Expected literal MEMORY-RETRACT( in skills/review/SKILL.md');
});

for (const [name, file, start, end] of RULE_FORM_HOMES) {
  test(`Given ${name}, when read, then a survivor line holds its Trigger and its Rule`, () => {
    const sut = readRegion(file, start, end);

    assert.ok(sut.includes(RULE_SURVIVOR_FORM));
  });
}

for (const [name, file, start, end] of RULE_FORM_HOMES.filter(([, file]) => file !== DECISIONS_SKILL_PATH)) {
  test(`Given ${name}, when read, then it counts one line per key`, () => {
    const sut = readRegion(file, start, end);

    assert.ok(sut.includes(RULE_PER_KEY));
  });
}

test('Given the token vocabulary of the run-record spec, when read, then a rule line holds no private fact', () => {
  const sut = readRegion(RUN_RECORD_SPEC_PATH, /^## Token vocabulary/, /^## Compaction survival/);

  assert.ok(sut.includes('the line carries no name of a person or a client, no link, no absolute path, no path outside the repository and no private fact, no secret and no env assignment.'));
  assert.ok(sut.includes('After a failed replay, `<why>` names the pick, never the words of the user.'));
});

test('Given the phase walk of the run skill, when read, then the decisions phase spawns the rule-breaker at most once', () => {
  const sut = readRegion(RUN_SKILL_PATH, /^## Phase walk/, /^## Cross-phase invariants/);

  assert.ok(sut.includes('which spawns `craft:rule-breaker` at most once'));
});

test('Given skills/documentation/SKILL.md, when scanned, then it pins RULE(<key>):', () => {
  const result = grepCount(RULE_TOKEN, DOCUMENTATION_SKILL_PATH);

  assert.ok(result > 0, 'Expected literal RULE(<key>): in skills/documentation/SKILL.md');
});

test('Given skills/run/rebuild.md, when its decisions resume row is read, then a key with a recorded outcome is not tested again', () => {
  const sut = sliceProse(readRunSkill('rebuild'), /^## Rebuild after compaction/, TO_END);

  assert.ok(sut.includes(RULE_RESUME_PHRASE));
});

test('Given skills/run/done.md, when its Done section is read, then it carries the MEMORY-RETRACT derivation rule', () => {
  const done = sliceProse(readRunSkill('done'), /^## Done/, TO_END);
  assert.ok(done.includes('MEMORY-RETRACT(') && done.includes('retract:'), 'Expected the MEMORY-RETRACT derivation rule in the Done section');
});
