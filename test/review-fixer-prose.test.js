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
const STEP_1 = /^1\. \*\*Round 1 — full scope:\*\*/;
const STEP_2 = /^2\. \*\*Normalize findings:\*\*/;
const STEP_3 = /^3\. \*\*Triage, then one fixer:\*\*/;
const STEP_4 = /^4\. \*\*Converge per dimension/;
const STEP_5 = /^5\. \*\*Security gate:\*\*/;
const STEP_6 = /^6\. Record per-dimension/;
const GATES_INVARIANT = /^- \*\*Gates\*\*:/;
const SPAWNS_INVARIANT = /^- \*\*Agent spawns\*\*:/;

test('Given the review skill, when its description is read, then a fixer applies the fixes', () => {
  const sut = sliceProse(review, DESCRIPTION_START, FRONTMATTER_END);

  assertIncludesAll(sut, ['one fixer sub-agent applies the fixes']);
  assert.ok(!sut.includes('the session applies every fix'));
});

test('Given step 1, when a reviewer is spawned in any cycle, then it carries a brief with the three parts', () => {
  const sut = sliceProse(review, STEP_1, STEP_2);

  assertIncludesAll(sut, [
    'Every reviewer, of this round and of each later cycle, also carries a brief that you write for this change.',
    'The brief says what the change does, in one or two sentences.',
    'It names the files and functions that carry the change.',
    'It names the limits that the design doc and its rulings already accept, so that no reviewer raises one again.',
  ]);
});

test('Given step 1, when the change has no design doc, then the brief says that no accepted limit is known', () => {
  const sut = sliceProse(review, STEP_1, STEP_2);

  assertIncludesAll(sut, ['With no design doc, it says that no accepted limit is known.']);
});

test('Given step 1, when the session writes the brief, then it does no review of its own', () => {
  const sut = sliceProse(review, STEP_1, STEP_2);

  assertIncludesAll(sut, [
    'Write it from the diff, the design doc and its rulings.',
    'Open no file to look for a defect, and name no finding of your own in it.',
  ]);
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
    'Held files: <path> <path>',
    'every HIGH or CRITICAL security finding',
    '`Held files` is there only for a later fixer of the round',
    'the files of a held fix that still waits, and of the security fixes the user approved in this round',
    '`models.fixer`, else the agent\'s own pin',
    'restate the invariant yourself before the spawn',
  ]);
});

test('Given step 3, when the contract call is read, then it rides with the last findings append and prints once', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    'Chain it to the call that appends the last `FINDINGS` line of the cycle.',
    'One print serves every fixer of the phase.',
  ]);
});

test('Given step 3, when the check is read, then every condition of the hand-back is stated', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    '`<before>` is `HEAD` before the first spawn of the round',
    '**Check the hand-back** in one Bash call',
    'git status --porcelain --untracked-files=all',
    'git log --format=\'%h %G? %s\' --name-only <before>..HEAD',
    'git merge-base --is-ancestor <before> HEAD',
    '`git merge-base --is-ancestor <sha> HEAD` for a sha the log does not list',
    'All of these must hold: every finding handed over has its line',
    'every `FIXED` sha is an ancestor of `HEAD`, and so is `<before>`',
    'every commit of the range is named by a line, and none is unsigned where the repo signs its commits',
    'an `N` is unsigned only when `git cat-file commit <sha>` shows no `gpgsig` header',
    'no HIGH or CRITICAL security finding reads `FIXED` with a commit the user has not approved',
    'the changed files of the tree are exactly the files of the `HELD` lines that still wait',
    'no commit of a later fixer touches a file of its `Held files` line',
    'A second fixer or a gate fixer is checked the same way, over the commits since its own spawn',
  ]);
});

const ANSWER_RULES = [
  ['a finding has no line or a sha that is not in HEAD',
    'A finding with no line, or `FIXED` with a sha that is not in `HEAD`, is not done, and never reads as fixed'],
  ['a refuted finding is accepted', 'it gets its `RULED-OUT` record and stops counting for convergence'],
  ['a serious finding is refuted', 'open the evidence yourself for a HIGH, a CRITICAL or a security finding'],
  ['a refutation is rejected', 'Rejected, it needs a direction'],
  ['a finding is blocked on a choice',
    '`BLOCKED`: when the fix needs a choice, triage it by **Found gap** of `craft:decisions`, printed with `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" decisions found-gap`.'],
  ['a blocked finding is deferred',
    'A finding deferred through **Found gap** is closed and leaves the set: no fixer gets it, it never becomes a blocker, and it does not count for convergence'],
  ['a deferred finding stays out of the next prompt', 'Not yours: tests#2 (RULED-OUT), code#4 (impact), code#5 (deferred)'],
  ['a finding is blocked for another reason', 'For any other reason, decide or ask the user.'],
  ['a probe finds a class', 'Append it at the end of the cycle\'s findings file: it counts for convergence'],
  ['a found class is named again', 'from then on its id is its place in that file'],
  ['the session raises a finding itself', 'A finding you raise yourself gets its scope verdict before any fixer gets it.'],
  ['a finding of the session sits inside the diff scope',
    'Judge it by the rule that **Impact** names, even when its locus is inside the diff scope.'],
  ['a finding of the session stays in the round', 'Inside that scope and not deferred, append it like a `FOUND` one.'],
  ['a finding of the session leaves the round', 'append it like a `FOUND` one. Any other is an impact.'],
  ['a dirty file has no held line', 'never goes into a commit of yours'],
  ['a fix is held', '`HELD`: step 5, before any other fixer of the round'],
  ['a serious security fix comes back committed',
    'A HIGH or CRITICAL security finding that reads `FIXED` with a commit the user has not approved: show the user that commit whole (`git show --no-ext-diff <sha>`) before anything else'],
  ['the user refuses that commit', 'Without approval, revert it, and the user chooses as in step 5'],
  ['a reverted commit held other fixes', 'Every other finding whose line names that commit is open again'],
  ['git refuses the revert', 'A revert that git refuses is a blocker'],
  ['the first fixer left something open', 'Everything left open then goes to one second fixer'],
  ['the user refused a held fix', 'a held fix the user refused stays on its `Held` line'],
  ['a later fix lands in a held file', 'a fix that lands in one comes back `HELD`'],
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
    'no phase, ruling or backlog reference sits in source or tests',
    'When a cycle follows, its reviewers read that delta',
  ]);
});

test('Given step 3, when the round gate is read, then the session runs it once and a red one goes to one fresh fixer', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    'Run `gates.phase` once',
    'The fixer never gets that command',
    'as the finding `gate#1`',
    'with the path of the gate\'s output file and its `Held files` line',
    'Check its hand-back the same way, and read its diff yourself when no cycle follows',
    'A second red is a blocker',
  ]);
});

test('Given step 3, when the brief or the repo asks for the full gate before a commit, then the fixer prompt never carries it', () => {
  const sut = sliceProse(review, STEP_3, STEP_4);

  assertIncludesAll(sut, [
    '`Gate` is the whole gate of the fixer',
    'A full gate that the run\'s brief, the ledger or the repo\'s docs ask for before a commit is the round gate below: it binds you, never a commit of the fixer, and no prompt line asks for it',
  ]);
});

test('Given the gates invariant, when the brief or the repo asks for the full gate before a commit, then it binds the session and no sub-agent', () => {
  const sut = sliceProse(runCore, GATES_INVARIANT, SPAWNS_INVARIANT);

  assertIncludesAll(sut, [
    'No spawn prompt adds the full gate, even when the brief, ledger or repo docs ask for it before a commit: that binds the session',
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

test('Given step 4, when a cycle follows, then the reviewer does not raise a closed finding again', () => {
  const sut = sliceProse(review, STEP_4, STEP_5);

  assertIncludesAll(sut, [
    'The prior-findings payload carries `RULED-OUT` and deferred records too, labelled: do not re-raise one of these claims unless the fix diff reintroduces the condition',
  ]);
});

test('Given step 5, when a HIGH or CRITICAL security fix comes back, then it is shown before the session commits it', () => {
  const sut = sliceProse(review, STEP_5, STEP_6);

  assertIncludesAll(sut, [
    'a HIGH or CRITICAL security fix is never committed before the user has seen its diff',
    'uncommitted and green on the targeted check',
    'Settle it before any other fixer of the round',
    'Show the user every file of the `HELD` line',
    '`git diff --no-ext-diff <before> -- <files>`, which also shows a part that is staged or already committed in the round',
    'the whole of a file git does not track yet (`git diff --no-ext-diff --no-index /dev/null <file>`)',
    'On approval, commit exactly the files shown yourself, by path, before the round gate',
    'Without approval the user chooses: another direction for the second fixer, or drop the change',
    'A refusal after the second fixer is a blocker',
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
