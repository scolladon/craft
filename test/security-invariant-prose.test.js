'use strict';
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { sliceProse, assertIncludesAll } = require('./helpers/region-slice');

const ROOT = path.resolve(__dirname, '..');
const reviewer = fs.readFileSync(path.join(ROOT, 'agents', 'reviewer.md'), 'utf8');
const reviewSkill = fs.readFileSync(path.join(ROOT, 'skills', 'review', 'SKILL.md'), 'utf8');

const SECURITY_RULE_START = /^- If your dimension is security:/;
const SECURITY_RULE_END = /^- Tag each emitted finding/;
const FIX_STEP_START = /^3\. \*\*Fixes — session-owned:\*\*/;
const FIX_STEP_END = /^4\. \*\*Converge per dimension/;

test('Given the reviewer agent, when its security rule is read, then a hand-written reader is reviewed against an invariant', () => {
  const sut = sliceProse(reviewer, SECURITY_RULE_START, SECURITY_RULE_END);

  assertIncludesAll(sut, [
    'a parser, filter, guard or lint rule over input its author does not control',
    'is reviewed against its invariant, not against examples',
    'one sentence that must hold for every input',
  ]);
});

test('Given the reviewer agent, when its security rule is read, then the search is seeded, bounded, out of the tree and harmless', () => {
  const sut = sliceProse(reviewer, SECURITY_RULE_START, SECURITY_RULE_END);

  assertIncludesAll(sut, [
    'with a seeded script, in a throwaway directory under `${TMPDIR:-/tmp}`',
    'The script stops itself after one minute',
    'mix every construct of the grammar',
    'a benign marker, and a stub replaces any command they could run',
  ]);
});

test('Given the reviewer agent, when its security rule is read, then every class is reported at once behind the invariant token', () => {
  const sut = sliceProse(reviewer, SECURITY_RULE_START, SECURITY_RULE_END);

  assertIncludesAll(sut, [
    'Report every class of counter-example now, one finding per class',
    'Each finding opens with `INVARIANT: <the sentence>`',
  ]);
});

test('Given the reviewer agent, when its security rule is read, then a search that held or did not run leaves a record', () => {
  const sut = sliceProse(reviewer, SECURITY_RULE_START, SECURITY_RULE_END);

  assertIncludesAll(sut, [
    'an invariant that held is a `RULED-OUT` finding with the seed and the count of inputs',
    'a search that did not run is a `PROBE` finding with the reason',
  ]);
});

test('Given the review skill, when step 3 is read, then a failing property test pins the invariant before the fix and the next cycle', () => {
  const sut = sliceProse(reviewSkill, FIX_STEP_START, FIX_STEP_END);

  assertIncludesAll(sut, [
    'An actionable security finding that opens with `INVARIANT:` is fixed by class, not by input',
    'Before the fix, pin the invariant with a seeded property test beside one case row per reported class',
    'It must fail: one that passes does not reach the class',
    'prefer the rule that makes every bad shape harmless over one more refusal',
    'gate runs the search before the next cycle',
    'A `PROBE` one names no class yet: run its search first, then fix the classes it shows or record it as `RULED-OUT`',
  ]);
});
