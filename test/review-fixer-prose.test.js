'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { FROM_TOP, sliceProse, normaliseWhitespace, assertIncludesAll } = require('./helpers/region-slice');
const { readRunSkill } = require('./helpers/run-skill');

const ROOT = path.resolve(__dirname, '..');
const review = fs.readFileSync(path.join(ROOT, 'skills', 'review', 'SKILL.md'), 'utf8');
const runCore = readRunSkill('core');
const refactoring = fs.readFileSync(path.join(ROOT, 'skills', 'refactoring', 'SKILL.md'), 'utf8');

const RESOLVE_HEADING = /^## 0 — Resolve/;
const FIXER_APPLIES = '`craft:fixer` applies ALL accepted findings';
const ARCHETYPE_LINES_WITH_FINDINGS = 2;

const DESCRIPTION_START = /^description:/;
const FRONTMATTER_END = /^---$/;
const STEP_3 = /^3\. \*\*Triage, then one fixer:\*\*/;
const STEP_4 = /^4\. \*\*Converge per dimension/;
const STEP_5 = /^5\. \*\*Security gate:\*\*/;
const STEP_6 = /^6\. Record per-dimension/;

test('Given the review skill, when its description is read, then a fixer applies the fixes', () => {
  const sut = sliceProse(review, DESCRIPTION_START, FRONTMATTER_END);

  assertIncludesAll(sut, ['one fixer sub-agent applies the fixes']);
  assert.ok(!sut.includes('the session applies every fix'));
});

test('Given step 3, when the triage is read, then a finding is judged from its text', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    'Judge each finding from its text and from what you already hold',
    'Open no file to check one: the fixer does',
    'Edit no file of the change in this step',
  ]);
});

test('Given step 3, when the spawn is read, then one fixer takes every dimension under the implementation contract', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    'Spawn one `craft:fixer`',
    'for all dimensions of the round',
    'With zero findings to hand over, spawn none',
    '--descriptor-id implementation',
    'never copies their text',
    'Held: security#1',
    'every HIGH or CRITICAL security finding',
    '`models.fixer`, else the agent\'s own pin',
    'restate the invariant yourself before the spawn',
  ]);
});

test('Given step 3, when the check is read, then four things must hold', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    '`<before>` is `HEAD` before the first spawn of the round',
    '**Check the hand-back** in one Bash call',
    'git status --porcelain',
    'git log --format=\'%h %s\' <before>..HEAD',
    'git diff --no-ext-diff --stat <before>..HEAD',
    'every finding handed over has its line',
    'every `FIXED` sha is an ancestor of `HEAD`',
    'every commit of the range is named by a line',
    'the tree is clean but for the files of the `HELD` lines',
  ]);
});

const ANSWER_RULES = [
  ['a finding has no line or a sha that is not in HEAD',
    'A finding with no line, or `FIXED` with a sha that is not in `HEAD`, is not done, and never reads as fixed'],
  ['a refuted finding is accepted', 'it gets its `RULED-OUT` record and stops counting for convergence'],
  ['a serious finding is refuted', 'open the evidence yourself for a HIGH, a CRITICAL or a security finding'],
  ['a finding is blocked', 'Decide, or ask the user'],
  ['a probe finds a class', 'Append it at the end of the cycle\'s findings file: it counts for convergence'],
  ['a found class is named again', 'from then on its id is its place in that file'],
  ['a dirty file has no held line', 'never goes into a commit of yours'],
  ['the first fixer left something open', 'goes to one second fixer'],
  ['the second one did too', 'What is still open after it is a blocker'],
];

for (const [when, phrase] of ANSWER_RULES) {
  test(`Given step 3, when ${when}, then the rule is stated`, () => {
    const sut = sliceProse(review, STEP_3, STEP_4);

    assertIncludesAll(sut, [phrase]);
  });
}

test('Given step 3, when no cycle follows, then the session reads the round\'s diff before the gate', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    'When no cycle follows, read `git diff --no-ext-diff <before>..HEAD` before the gate',
    'each fix does what its line says',
    'no test a finding asked for is missing',
    'When a cycle follows, its reviewers read that delta',
  ]);
});

test('Given step 3, when the round gate is read, then the session runs it once and a red one goes to one fresh fixer', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    'Run `gates.phase` once',
    'The fixer never gets that command',
    'as the finding `gate#1`',
    'A second red is a blocker',
  ]);
});

test('Given step 3, when a resume is read, then a fixer on the same files answers for the work in the tree', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    'spawn a fixer on the same files',
    'It answers `FIXED` for what the tree already holds',
    'Uncommitted work found then is never committed as it is',
    'a held finding stays held',
    '`<before>` is then the commit the reviewers of the cycle read',
  ]);
});

test('Given step 3, when the execution is inline, then the session follows the fixer definition itself', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, ['With `inline` execution, follow `agents/fixer.md` yourself']);
});

test('Given step 3, when read, then the invariant procedure is no longer there', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assert.ok(!sut.includes('seeded property test'));
  assert.ok(!sut.includes('run its search first'));
});

test('Given step 5, when a HIGH or CRITICAL security fix comes back, then it is shown before the session commits it', () => {
  const sut = sliceProse(review, STEP_5, STEP_6);

  assertIncludesAll(sut, [
    'is never committed before the user has seen its diff',
    'uncommitted and green on the targeted check',
    'commit it yourself on approval, before the round gate',
    'another direction for the second fixer, or drop the change',
    'Never commit it without approval',
  ]);
});

test('Given the refactoring skill, when its re-review is read, then it runs the review procedure', () => {
  const sut = normaliseWhitespace(refactoring);

  assertIncludesAll(sut, ['**Re-review, scoped to the refactor diff only**, via craft:review\'s procedure']);
});

test('Given the opening of the run skill, when read, then the session judges the review findings', () => {
  const sut = sliceProse(runCore, FROM_TOP, RESOLVE_HEADING);

  assertIncludesAll(sut, ['judges review findings']);
  assert.ok(!sut.includes('applies review fixes'));
});

test('Given the archetype list, when read, then the fixer applies the accepted findings', () => {
  const sut = normaliseWhitespace(runCore);

  const result = sut.split(FIXER_APPLIES).length - 1;

  assert.strictEqual(result, ARCHETYPE_LINES_WITH_FINDINGS);
  assert.ok(!sut.includes('apply ALL findings'));
});
