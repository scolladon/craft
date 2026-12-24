'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const RUN_SKILL_PATH = path.join('skills', 'run', 'SKILL.md');
const RUN_RECORD_SPEC_PATH = path.join('docs', 'contributing', 'specs', 'run-record.md');
const DECISIONS_SKILL_PATH = path.join('skills', 'decisions', 'SKILL.md');
const REVIEW_SKILL_PATH = path.join('skills', 'review', 'SKILL.md');
const DOCUMENTATION_SKILL_PATH = path.join('skills', 'documentation', 'SKILL.md');

const NEW_TOKENS = ['DECISION-REVERSAL(', 'MEMORY-RETRACT('];
const RULE_TOKEN = 'RULE(<key>):';
const RULE_RESUME_PHRASE = 'is not tested again';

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

test('Given skills/decisions/SKILL.md, when scanned, then it pins RULE(<key>):', () => {
  const result = grepCount(RULE_TOKEN, DECISIONS_SKILL_PATH);

  assert.ok(result > 0, 'Expected literal RULE(<key>): in skills/decisions/SKILL.md');
});

test('Given skills/run/SKILL.md, when scanned, then it pins RULE(<key>):', () => {
  const result = grepCount(RULE_TOKEN, RUN_SKILL_PATH);

  assert.ok(result > 0, 'Expected literal RULE(<key>): in skills/run/SKILL.md');
});

test('Given the run-record spec, when scanned, then it pins RULE(<key>):', () => {
  const result = grepCount(RULE_TOKEN, RUN_RECORD_SPEC_PATH);

  assert.ok(result > 0, 'Expected literal RULE(<key>): in the run-record spec');
});

test('Given skills/documentation/SKILL.md, when scanned, then it pins RULE(<key>):', () => {
  const result = grepCount(RULE_TOKEN, DOCUMENTATION_SKILL_PATH);

  assert.ok(result > 0, 'Expected literal RULE(<key>): in skills/documentation/SKILL.md');
});

test('Given skills/run/SKILL.md, when its decisions resume row is read, then a key with a recorded outcome is not tested again', () => {
  const result = grepCount(RULE_RESUME_PHRASE, RUN_SKILL_PATH);

  assert.ok(result > 0, 'Expected the resume rule in skills/run/SKILL.md');
});

test('Given skills/run/SKILL.md, when its Done section is read, then it carries the MEMORY-RETRACT derivation rule', () => {
  const content = fs.readFileSync(RUN_SKILL_PATH, 'utf8');
  const done = content.slice(content.indexOf('\n## Done'));
  assert.ok(done.includes('MEMORY-RETRACT(') && done.includes('retract:'), 'Expected the MEMORY-RETRACT derivation rule in the Done section');
});
