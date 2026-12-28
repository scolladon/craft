'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { TO_END, sliceProse } = require('./helpers/region-slice');

const ROOT = path.join(__dirname, '..');
const TEMPLATE = fs.readFileSync(path.join(ROOT, 'templates', 'pr-body.md'), 'utf8');
const DOCUMENTATION = fs.readFileSync(path.join(ROOT, 'skills', 'documentation', 'SKILL.md'), 'utf8');
const TRAILER_HEADING = /^### Provenance & verification/;
const PR_BODY_STEP = /^ {3}No findings/;
const PROPOSE = fs.readFileSync(path.join(ROOT, 'skills', 'propose', 'SKILL.md'), 'utf8');
const PROPOSE_STEP = /^3\. \*\*Consult .propose/;
const REFRESH_LINES = 'Refresh the Decisions, Questions, Doctrine and Veto lines first, as the documentation phase writes them: a gap found after the draft can add a ruling, a question or a doctrine entry.';
const OBEY_SURFACE = 'Obey the returned surface:';
const PROSE_LINT = '**Prose-lint the drafted body';
const INTEGRATE = fs.readFileSync(path.join(ROOT, 'skills', 'integrate', 'SKILL.md'), 'utf8');
const MERGE_STEP = /^2\. \*\*Consult `integrate`/;
const TEARDOWN_STEP = /^3\. /;
const OVERTURN_ROUTE = 'goes through `craft:decisions` step 5 before the merge';
const ADOPTED_SEGMENT = '`Adopted: <basis>.` segment';
const BASIS_RULE = 'listed `R-NNN <key> -> <pick> (<basis>)`';
const RULED_SEGMENT = '`Ruled: <how>.` segment';
const DOCTRINE_DIFF = 'The Doctrine line comes from the same diff over the doctrine file';
const VETO_RULE = 'Keep the Veto line';
const DECISIONS_LINE = '- **Decisions:** <ratified: R-NNN <key> -> <pick> (with the recommendation | against the recommendation | no recommendation) …; adopted, contract changes first: R-NNN <key> -> <pick> (<basis>) [contract: <what changes>] …, R-NNN <key> -> <pick> (<basis>) …; or none>';
const QUESTIONS_LINE = '- **Questions:** <n asked: a <n>, b <n>, c <n>, d <n>; or none>';
const DOCTRINE_LINE = '- **Doctrine:** <D-n added from R-NNN: <title> …; D-n counter-case R-NNN …; D-n withdrawn …; not kept: <key> (<check>: <why>) …; or none>';
const REJECTED_RULE_ENTRY = '`not kept: <key> (<check>: <why>)` for each `RULE(<key>): rejected <check> — <why>` line of this run';
const ONLY_TOKEN_READ = 'For these three lines, `RULE(<key>):`, `COVERED(<key>):` and `ESCALATED(<key>):` are the only run-record tokens read.';
const COVERED_MARK = 'an adopted line whose key has a `COVERED(<key>): <level> — <what changes>` line comes first and ends with `[contract: <what changes>]`;';
const QUESTIONS_COUNT = "The Questions line counts this run's `ESCALATED(<key>):` lines per case, or reads `none`.";
const NO_TOKEN_READ = 'No run-record token is read for it';
const VETO_LINE = '- **Veto:** append ` Rejected: <reason>.` to a ruling\'s line, never delete the line; or set an entry\'s Rule to `withdrawn — <reason>`';

test('Given the PR-body template, when the Provenance & verification region is read, then the Decisions line lists each trade-off with how it was settled', () => {
  const sut = sliceProse(TEMPLATE, TRAILER_HEADING, TO_END);

  assert.ok(sut.includes(DECISIONS_LINE));
});

test('Given the PR-body template, when the Provenance & verification region is read, then the Questions line follows the Decisions line', () => {
  const sut = sliceProse(TEMPLATE, TRAILER_HEADING, TO_END);

  assert.ok(sut.includes(`${DECISIONS_LINE} ${QUESTIONS_LINE}`));
});

test('Given the PR-body template, when the Provenance & verification region is read, then the Doctrine line lists what the run changed in the doctrine', () => {
  const sut = sliceProse(TEMPLATE, TRAILER_HEADING, TO_END);

  assert.ok(sut.includes(DOCTRINE_LINE));
});

test('Given the PR-body template, when the Provenance & verification region is read, then the Veto line says how to veto a ruling or an entry', () => {
  const sut = sliceProse(TEMPLATE, TRAILER_HEADING, TO_END);

  assert.ok(sut.includes(VETO_LINE));
});

test('Given the documentation skill, when the PR-body step is read, then it derives the split from the register lines carrying an Adopted segment', () => {
  const sut = sliceProse(DOCUMENTATION, PR_BODY_STEP, TO_END);

  assert.ok(sut.includes(ADOPTED_SEGMENT));
  assert.ok(sut.includes(BASIS_RULE));
  assert.match(sut, /ratified/);
});

test('Given the documentation skill, when the PR-body step is read, then it lists a ratified ruling from the line carrying a Ruled segment', () => {
  const sut = sliceProse(DOCUMENTATION, PR_BODY_STEP, TO_END);

  assert.ok(sut.includes(RULED_SEGMENT));
});

test('Given the documentation skill, when the PR-body step is read, then it fills the Doctrine line from the doctrine file diff', () => {
  const sut = sliceProse(DOCUMENTATION, PR_BODY_STEP, TO_END);

  assert.ok(sut.includes(DOCTRINE_DIFF));
});

test('Given the documentation skill, when the PR-body step is read, then it says when the Veto line stays', () => {
  const sut = sliceProse(DOCUMENTATION, PR_BODY_STEP, TO_END);

  assert.ok(sut.includes(VETO_RULE));
});

test('Given the documentation skill, when the PR-body step is read, then it lists each rejected rule from its run-record token', () => {
  const sut = sliceProse(DOCUMENTATION, PR_BODY_STEP, TO_END);

  assert.ok(sut.includes(REJECTED_RULE_ENTRY));
  assert.ok(sut.includes(ONLY_TOKEN_READ));
  assert.ok(!sut.includes(NO_TOKEN_READ));
});

test('Given the documentation skill, when the PR-body step is read, then an adopted contract change comes first and is marked', () => {
  const sut = sliceProse(DOCUMENTATION, PR_BODY_STEP, TO_END);

  assert.ok(sut.includes(COVERED_MARK));
});

test('Given the documentation skill, when the PR-body step is read, then it counts the questions per case', () => {
  const sut = sliceProse(DOCUMENTATION, PR_BODY_STEP, TO_END);

  assert.ok(sut.includes(QUESTIONS_COUNT));
});

test('Given the propose skill, when the propose step is read, then the Decisions, Questions, Doctrine and Veto lines are refreshed before the body is shown or linted', () => {
  const sut = sliceProse(PROPOSE, PROPOSE_STEP, TO_END);

  const result = sut.indexOf(REFRESH_LINES);

  assert.notStrictEqual(result, -1);
  assert.ok(result < sut.indexOf(OBEY_SURFACE));
  assert.ok(result < sut.indexOf(PROSE_LINT));
});

test('Given the integrate skill, when the merge step is read, then an overturned ruling goes through the decisions skill before the merge', () => {
  const sut = sliceProse(INTEGRATE, MERGE_STEP, TEARDOWN_STEP);

  assert.ok(sut.includes(OVERTURN_ROUTE));
});
