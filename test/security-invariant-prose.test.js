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
    'For each such reader in the diff scope',
    'one sentence that must hold for every input',
  ]);
});

test('Given the reviewer agent, when its security rule is read, then the search is seeded, bounded and out of the tree', () => {
  const sut = sliceProse(reviewer, SECURITY_RULE_START, SECURITY_RULE_END);

  assertIncludesAll(sut, [
    'with a seeded script, in a throwaway directory under `${TMPDIR:-/tmp}`',
    'The script stops itself after one minute, and an input that hangs the reader is cut off and counts as a counter-example',
    'mix every construct of the grammar, and a reference reader judges them when one is installed',
  ]);
});

test('Given the reviewer agent, when its security rule is read, then a reader that runs its input cannot reach the host', () => {
  const sut = sliceProse(reviewer, SECURITY_RULE_START, SECURITY_RULE_END);

  assertIncludesAll(sut, [
    'The inputs carry a benign marker',
    'A reader that runs its input, such as a shell, parses without running when that is enough',
    'it starts by its full path with no startup file, in an environment that holds only a `PATH` of stubs',
    'its inputs name no path outside the throwaway',
  ]);
});

test('Given the reviewer agent, when its security rule is read, then every class is reported at once behind the invariant token', () => {
  const sut = sliceProse(reviewer, SECURITY_RULE_START, SECURITY_RULE_END);

  assertIncludesAll(sut, [
    'Report every class of counter-example now, one finding per class, with its smallest input',
    'Each finding opens with `INVARIANT: <the sentence>`',
    'Return a JSON array',
  ]);
});

test('Given the reviewer agent, when its security rule is read, then a search that held or did not run leaves a record', () => {
  const sut = sliceProse(reviewer, SECURITY_RULE_START, SECURITY_RULE_END);

  assertIncludesAll(sut, [
    'Leave a record in every case',
    'An invariant that held is a `RULED-OUT` finding with the seed, the count of inputs and the constructs they mixed, and it covers no other construct',
    'It held only if the same script finds a counter-example in a copy of the reader broken on purpose',
    'A search that fails this check or did not run is a `PROBE` finding with the reason',
    'Both open the same way',
  ]);
});

test('Given the review skill, when step 3 is read, then a failing property test pins the invariant before the fix and the next cycle', () => {
  const sut = sliceProse(reviewSkill, FIX_STEP_START, FIX_STEP_END);

  assertIncludesAll(sut, [
    'An actionable security finding that opens with `INVARIANT:` is fixed by class, not by input',
    'Before the fix, pin the invariant with a seeded property test beside one case row per reported class',
    'It must fail: one that passes does not reach the class',
    'It runs a fixed count of inputs that keeps the gate fast, never a fixed time',
    'prefer the rule that makes every bad shape harmless over one more refusal',
    'The test lands in the fix commit, so the round\'s gate runs the search before the next cycle',
  ]);
});

test('Given the review skill, when step 3 is read, then a search the session runs is bounded, rated and never forced', () => {
  const sut = sliceProse(reviewSkill, FIX_STEP_START, FIX_STEP_END);

  assertIncludesAll(sut, [
    'First read the security rule in `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/agents/reviewer.md"`',
    'a search you run for it keeps those bounds, and a test you write keeps its containment',
    'A `PROBE` one names no class yet: run its search first',
    'Each class it shows becomes a finding of this cycle with its own severity, before any fix',
    'An invariant that holds is recorded as `RULED-OUT`, as the reviewer would',
    'A search that the host refuses is a blocker, never forced',
  ]);
});
