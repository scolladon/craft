'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { TO_END, sliceProse } = require('./helpers/region-slice');

const ROOT = path.resolve(__dirname, '..');
const run = fs.readFileSync(path.join(ROOT, 'skills', 'run', 'SKILL.md'), 'utf8');
const reorient = fs.readFileSync(path.join(ROOT, 'hooks', 'reorient-after-compact.sh'), 'utf8');

const STEP_0A = /^0a\. /;
const STEP_0B = /^0b\. /;
const STEP_1B = /^1b\. /;
const STEP_1C = /^1c\. /;
const STEP_4 = /^4\. Open the \*\*run record\*\*/;
const STEP_4_END = /^### Run-record tokens/;
const TOKENS_START = /^### Run-record tokens/;
const WALK_START = /^## Phase walk/;
const WALK_STEP_0 = /^0\. \*\*Boundary check\.\*\*/;
const WALK_STEP_1 = /^1\. \*\*Necessity probe \(auto-skip\)\.\*\*/;
const CROSSING_START = /^## Boundary crossing/;
const REBUILD_START = /^## Rebuild after compaction/;
const REBUILD_STEP_2 = /^2\. \*\*Re-derive the Resolution\.\*\*/;
const REBUILD_STEP_3 = /^3\. \*\*Pipe that Resolution/;
const REBUILD_STEP_4 = /^4\. \*\*Only a background run survives\.\*\*/;
const DONE_START = /^## Done/;
const JOIN_START = /^\*\*Join\.\*\*/;
const NOT_FOUND = -1;

const COMPACT_FINAL_MESSAGE =
  'Boundary before <q>: craft compacts this session and continues. Type anything to continue without it.';
const YIELD_MESSAGE = [
  'Run demo stopped before implementation. Its ledger stays open.',
  'Continue in a new session started in this same directory:',
  '/craft:run --join demo',
  'Add your own --policy if you want one. Approvals given here do not carry over.',
].join(' ');
const SESSION_SUFFIX =
  `&& printf 'SESSION: %s\\n' "$CLAUDE_CODE_SESSION_ID" | "$ledger" append <run-id> resolve`;
const JOIN_CALL = `"$ledger" cross <run-id> <<<'joined' && "$ledger" append <run-id> resolve <<'EOF' ${SESSION_SUFFIX}`;

function assertIncludesAll(sut, phrases) {
  for (const phrase of phrases) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
}

function indexIn(text, phrase, from = 0) {
  const index = text.indexOf(phrase, from);
  assert.notEqual(index, NOT_FOUND, `missing: ${phrase}`);
  return index;
}

test('Given the phase walk, when step 0 is read, then it holds the boundary decision tree and the compact stop protocol', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assertIncludesAll(sut, [
    'BOUNDARY-ACK(',
    'not compacted: no boundary mod answered',
    'BOUNDARY-PASSED(',
    'nothing ran since the last boundary',
    'background <phase> running',
    COMPACT_FINAL_MESSAGE,
  ]);
});

test('Given the phase walk, when step 0 is read, then it holds the split stop protocol, driven and undriven', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assertIncludesAll(sut, [
    YIELD_MESSAGE,
    '"$driver" yielded <run-id> <q> --prompt <tmp>/resume.prompt',
    '/craft:run --join <run-id>',
  ]);
});

test('Given the phase walk, when step 0 is read, then it states when a position is not checked', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assertIncludesAll(sut, [
    'stops once',
    'BOUNDARY-CROSSED(<q>)',
    'before its auto-skip probe',
    'kill -0',
  ]);
});

test('Given the phase walk, when its steps are ordered, then step 0 comes before step 1', () => {
  const sut = sliceProse(run, WALK_START, REBUILD_START);

  assert.ok(indexIn(sut, '0. **Boundary check.**') < indexIn(sut, '1. **Necessity probe (auto-skip).**'));
});

test('Given the compact stop protocol, when the ack and the fallback are read, then the ack test comes before the fallback cross', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  const ack = indexIn(sut, 'BOUNDARY-ACK(<q>): run <run-id>');
  const fallback = indexIn(sut, `"$ledger" cross <run-id> <<<'not compacted: no boundary mod answered'`);
  assert.ok(ack < fallback);
});

test('Given the ack line carries text after the run id, when the compact stop protocol is read, then that text is ignored', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assertIncludesAll(sut, ["Match the prefix and this run's id only. Ignore the text after them."]);
});

test('Given the phase walk, when step 0 is read, then every command names the phase as a placeholder', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assert.ok(sut.includes(`"$ledger" append <run-id> <q> <<<'BOUNDARY(<q>): compact'`));
  assert.doesNotMatch(sut, /\(q\)|<run-id> q\b/);
});

test('Given a person answers a stop, when the Boundary crossing section is read, then the run walks on in the same turn', () => {
  const sut = sliceProse(run, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, ['then walk on from `<next>` in the same turn', 'unless it asks the run to wait']);
});

test('Given a split stop, when a message does not ask to continue the run, then the boundary is left for the new session', () => {
  const sut = sliceProse(run, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, [
    'after a `split` stop, a message that does not ask to continue the run here',
    'leave the boundary as it is, so the new session can still join',
  ]);
});

test('Given a boundary is already crossed, when the exit codes are read, then the mod is not named as a writer', () => {
  const sut = sliceProse(run, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, ['by this session or another one', '**Any other non-zero exit.**']);
  assert.ok(!sut.includes('or by the mod'));
});

test('Given a compaction lands at a boundary stop, when the rebuild reads the run state, then the pending boundary is settled before the walk resumes', () => {
  const sut = sliceProse(run, REBUILD_STEP_3, REBUILD_STEP_4);

  assertIncludesAll(sut, [
    '`pendingBoundary`',
    'follow **Boundary crossing**',
    'finish the stop protocol',
    'cross with `not compacted: no report from the mod` and walk on',
  ]);
});

test('Given cross fails on a join, when the Join block is read, then every non-zero exit stops the session', () => {
  const sut = sliceProse(run, JOIN_START, STEP_0B);

  assertIncludesAll(sut, ['Any other non-zero exit is a STOP too', 'These steps replace the rest of §0']);
});

test('Given the run skill, when the Boundary crossing section is read, then it sits before the rebuild section and holds the next-turn rule', () => {
  const sut = sliceProse(run, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, [
    'run-ledger.sh cross',
    'the person spoke first',
    'continued in the yielding session',
    'not compacted: no report from the mod',
    'Boundary outcome:',
    'approves nothing',
    '--policy',
  ]);
});

test('Given the run skill, when the headings are ordered, then Boundary crossing comes before Rebuild after compaction', () => {
  const sut = sliceProse(run, WALK_START, DONE_START);

  assert.ok(indexIn(sut, '## Boundary crossing') < indexIn(sut, '## Rebuild after compaction'));
});

test('Given the run skill section 0, when step 0a is read, then it strips --boundaries and --join', () => {
  const sut = sliceProse(run, STEP_0A, STEP_0B);

  assertIncludesAll(sut, ['--boundaries <continue|compact|split>', '--join <run-id>']);
});

test('Given the run skill section 0, when the Join block is read, then it holds the pinned join call and both refusals', () => {
  const sut = sliceProse(run, JOIN_START, STEP_0B);

  assertIncludesAll(sut, [
    JOIN_CALL,
    'run <run-id> is not waiting at a split boundary',
    'boundary before <next> already taken by another session',
    'no open run <run-id>',
    'locate --run <run-id>',
    'SESSION:',
    'Never `close`',
  ]);
});

test('Given the Join block, when the join call is read, then the RESOLVE line sits in the quoted heredoc before the closing word', () => {
  const sut = sliceProse(run, JOIN_START, STEP_0B);

  const resolve = indexIn(sut, 'RESOLVE: <first RESOLVE flags minus --policy, plus the joining --policy, or none>');
  assert.ok(indexIn(sut, JOIN_CALL) < resolve);
  assert.ok(resolve < indexIn(sut, 'EOF', resolve));
});

test('Given the run skill, when step 1b is read, then it forwards --boundaries only when parsed and names the Resolution field', () => {
  const sut = sliceProse(run, STEP_1B, STEP_1C);

  assertIncludesAll(sut, ['[--boundaries <mode>]', 'Resolution.boundaries: { mode, before: [s1, s2, s3] }']);
});

test('Given the run skill, when step 4 is read, then it appends SESSION: for a mode other than continue and nothing in continue', () => {
  const sut = sliceProse(run, STEP_4, STEP_4_END);

  assertIncludesAll(sut, [SESSION_SUFFIX, 'SESSION:', 'no extra line', 'no extra call']);
});

test('Given the run-record tokens, when the list is read, then it names the boundary tokens and keeps the ack out of the ledger', () => {
  const sut = sliceProse(run, TOKENS_START, WALK_START);

  assertIncludesAll(sut, [
    'BOUNDARIES:',
    'BOUNDARY(<next>):',
    'BOUNDARY-CROSSED(<next>):',
    'BOUNDARY-PASSED(<next>):',
    'SESSION:',
    'BOUNDARY-ACK(<next>):` is never a ledger line',
  ]);
});

test('Given the Rebuild section, when step 2 is read, then it re-derives from the last RESOLVE line', () => {
  const sut = sliceProse(run, REBUILD_STEP_2, REBUILD_STEP_3);

  assert.ok(sut.includes("last `RESOLVE:` line"));
});

test('Given the reorient hook, when the rebuild list is read, then it names the last RESOLVE line', () => {
  assert.ok(reorient.includes('last RESOLVE: line'));
});

test('Given the Done section, when the metrics call is read, then it calls once per session id from sessions[]', () => {
  const sut = sliceProse(run, DONE_START, TO_END);

  assertIncludesAll(sut, ['sessions[]', '--session <sid>', 'once per id']);
});
