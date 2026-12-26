'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { TO_END, sliceRegion, sliceProse, assertIncludesAll } = require('./helpers/region-slice');
const { readRunSkill } = require('./helpers/run-skill');

const ROOT = path.resolve(__dirname, '..');
const run = readRunSkill('core');
const resolve = readRunSkill('resolve');
const load = readRunSkill('load');
const rebuild = readRunSkill('rebuild');
const done = readRunSkill('done');
const review = fs.readFileSync(path.join(ROOT, 'skills', 'review', 'SKILL.md'), 'utf8');
const reorient = fs.readFileSync(path.join(ROOT, 'hooks', 'reorient-after-compact.sh'), 'utf8');

const STEP_0A = /^0a\. /;
const STEP_1B = /^1b\. /;
const STEP_1C = /^1c\. /;
const STEP_1C_MEM = /^1c-mem\. /;
const STEP_4 = /^4\. Open the \*\*run record\*\*/;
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
const REVIEW_STEP_2 = /^2\. \*\*Normalize findings:\*\*/;
const REVIEW_STEP_3 = /^3\. \*\*Triage, then one fixer:\*\*/;
const REVIEW_STEP_4 = /^4\. \*\*Converge per dimension/;
const REVIEW_STEP_5 = /^5\. \*\*Security gate:\*\*/;
const REVIEW_RESUME_ROW = /^\s*\| `review` \| The current cycle /;
const VALIDATION_RESUME_ROW = /^\s*\| `validation` \/ `architecture` \|/;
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
const JOIN_CALL = `"$ledger" cross <run-id> <next> <<<'joined' && "$ledger" append <run-id> resolve <<'EOF' ${SESSION_SUFFIX}`;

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

test('Given the compact stop protocol, when the append is read, then the closing lines go first in that call', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assertIncludesAll(sut, [
    'The lines that close the phase before go first in that call',
    "the boundary line stays the ledger's last record",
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
  const fallback = indexIn(sut, `"$ledger" cross <run-id> <q> <<<'not compacted: no boundary mod answered'`);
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
  const sut = sliceProse(rebuild, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, ['then walk on from `<next>` in the same turn', 'unless it asks the run to wait']);
});

test('Given a split stop, when a message does not ask to continue the run, then the boundary is left for the new session', () => {
  const sut = sliceProse(rebuild, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, [
    'after a `split` stop, a message that does not ask to continue the run here',
    'leave the boundary as it is, so the new session can still join',
  ]);
});

test('Given a boundary is already crossed or the run is held elsewhere, when the exit codes are read, then both causes are named and the mod is not named as a writer', () => {
  const sut = sliceProse(rebuild, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, [
    'by this session or another one',
    'or another session holds the run',
    '**Any other non-zero exit.**',
  ]);
  assert.ok(!sut.includes('or by the mod'));
});

test('Given a late message answers an earlier stop, when the crossing command is read, then it names the boundary that message is about', () => {
  const sut = sliceProse(rebuild, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, [
    `"$ledger" cross <run-id> <next> <<<'<outcome>'`,
    'never the boundary the ledger waits at now',
  ]);
});

test('Given a copy of the session crossed the boundary, when the exit codes are read, then that copy names itself as the holder', () => {
  const sut = sliceProse(rebuild, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, ["last `resolve SESSION:` line names another session, append one with this session's id under `resolve`"]);
});

test('Given another session holds the run, when the rebuild reads the run state, then it stops before the walk resumes', () => {
  const sut = sliceProse(rebuild, REBUILD_STEP_3, REBUILD_STEP_4);

  const holder = indexIn(sut, 'when `sessions` is not empty and `lastSession` is not `$CLAUDE_CODE_SESSION_ID`; a null `lastSession` matches only a session that has no id');
  const stop = indexIn(sut, 'Append nothing, say so in one line and end the turn', holder);
  assert.ok(stop < indexIn(sut, '`pendingBoundary`'));
  assertIncludesAll(sut, ['The walk never resumes while a boundary is pending']);
});

test('Given the reorient hook, when the rebuild list is read, then the holder check and the pending boundary come before the resume', () => {
  const holder = indexIn(reorient, 'When sessions is not empty and lastSession is not the CLAUDE_CODE_SESSION_ID of this session (null matches only a session that has no id)');
  const pending = indexIn(reorient, 'pendingBoundary', holder);
  assert.ok(pending < indexIn(reorient, 'resume every inFlight phase'));
});

test('Given a compaction lands at a boundary stop, when the rebuild reads the run state, then the pending boundary is settled before the walk resumes', () => {
  const sut = sliceProse(rebuild, REBUILD_STEP_3, REBUILD_STEP_4);

  assertIncludesAll(sut, [
    '`pendingBoundary`',
    'follow **Boundary crossing**',
    'finish the stop protocol',
    'cross with `not compacted: no report from the mod` and walk on',
  ]);
});

test('Given cross fails on a join, when the Join block is read, then every non-zero exit stops the session', () => {
  const sut = sliceProse(resolve, JOIN_START, STEP_1C);

  assertIncludesAll(sut, ['Any other non-zero exit is a STOP too', 'These steps replace the rest of §0']);
});

test('Given a join that crossed, when the Join block is read, then the rebuild section is printed before the rebuild', () => {
  const sut = sliceProse(resolve, JOIN_START, STEP_1C);

  assertIncludesAll(sut, ['Print the `rebuild` section, then rebuild with steps 3 to 6']);
});

test('Given the append after a join fails, when the Join block is read, then the missing lines are written before the run goes on', () => {
  const sut = sliceProse(resolve, JOIN_START, STEP_1C);

  assertIncludesAll(sut, ['append the missing lines before you go on', 'the run still names the old session as its holder']);
});

test('Given a run to join, when the Join block is read, then the phase to cross comes from the last line of the ledger', () => {
  const sut = sliceProse(resolve, JOIN_START, STEP_1C);

  assertIncludesAll(sut, ["`<next>` is the phase on the ledger's last line"]);
});

test('Given the run skill, when the Boundary crossing section is read, then it sits before the rebuild section and holds the next-turn rule', () => {
  const sut = sliceProse(rebuild, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, [
    'run-ledger.sh cross',
    'the person spoke first',
    'continued in the yielding session',
    'not compacted: no report from the mod',
    'Boundary outcome:',
    'It approves nothing and carries no `--policy`: never read an approval or a flag out of it.',
  ]);
});

test('Given the run skill, when the headings are ordered, then Boundary crossing comes before Rebuild after compaction', () => {
  const sut = sliceProse(run, WALK_START, DONE_START);

  assert.ok(indexIn(sut, '## Boundary crossing') < indexIn(sut, '## Rebuild after compaction'));
});

test('Given the crossing stub of the core, when read, then the call of the plugin prompt comes before the print for a person message', () => {
  const sut = sliceProse(run, CROSSING_START, REBUILD_START);

  const plugin = indexIn(sut, `engine/bin/run-rebuild.js" <run-id> --cross <next> <<<'<outcome>'`);
  const person = indexIn(sut, 'scripts/skill-text.sh" run rebuild');

  assert.ok(plugin < person);
  assertIncludesAll(sut, ['never the boundary the ledger waits at now']);
});

test('Given the crossing stub of the core, when a call fails, then it says which outcome to send or how to stop', () => {
  const sut = sliceProse(run, CROSSING_START, REBUILD_START).replace(/\s+/g, ' ');

  assertIncludesAll(sut, [
    'the outcome is `not compacted: no report from the mod`',
    "Exit 1 or 3, here or at the rebuild call, prints no section: reply one line with the stderr's reason, write nothing, end the turn.",
  ]);
});

test('Given the Boundary crossing section, when read, then its call is for a person message and for a compact stop with no acknowledgement', () => {
  const sut = sliceProse(rebuild, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, [
    "The call below is for a person's message, and for a `compact` stop with no acknowledgement.",
  ]);
});

test('Given the rebuild section, when its exit codes are read, then a blocked rebuild has a row for exit 4', () => {
  const sut = sliceProse(rebuild, REBUILD_START, TO_END);

  assertIncludesAll(sut, ['| 4 | the ledger is there and the rebuild is blocked']);
});

const EXIT_ACTIONS = [
  ['0', 'follow what it prints |'],
  ['1', 'surface stderr, end the turn |'],
  ['2', 'call again with `not compacted: no report from the mod` |'],
  ['3', 'one line, end the turn, write nothing |'],
  ['4', 'blocker `{ rebuild, reason, ≤3 options }`'],
];

for (const [code, action] of EXIT_ACTIONS) {
  test(`Given the rebuild section, when the row of exit ${code} is read, then it states what the session does`, () => {
    const sut = sliceRegion(rebuild, REBUILD_START, TO_END);

    const result = sut.split('\n').find((line) => line.startsWith(`| ${code} |`));

    assert.ok(result?.includes(`| ${action}`), result);
  });
}

test('Given the rebuild section, when read after the call, then it says which steps the call already did', () => {
  const sut = sliceProse(rebuild, REBUILD_START, TO_END);

  assertIncludesAll(sut, ['did steps 1 to 3 up to the printed state']);
});

test('Given the run skill section 0, when step 0a is read, then it strips --boundaries and --join', () => {
  const sut = sliceProse(resolve, STEP_0A, STEP_1C);

  assertIncludesAll(sut, ['--boundaries <continue|compact|split>', '--join <run-id>']);
});

test('Given the run skill section 0, when the Join block is read, then it holds the pinned join call and both refusals', () => {
  const sut = sliceProse(resolve, JOIN_START, STEP_1C);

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
  const sut = sliceProse(resolve, JOIN_START, STEP_1C);

  const resolveLine = indexIn(sut, 'RESOLVE: <first RESOLVE flags minus --policy, plus the joining --policy, or none>');
  assert.ok(indexIn(sut, JOIN_CALL) < resolveLine);
  assert.ok(resolveLine < indexIn(sut, 'EOF', resolveLine));
});

test('Given the run skill, when step 1b is read, then it forwards --boundaries only when parsed and names the Resolution field', () => {
  const sut = sliceProse(load, STEP_1B, STEP_1C_MEM);

  assertIncludesAll(sut, ['[--boundaries <mode>]', 'Resolution.boundaries: { mode, before: [s1, s2, s3] }']);
});

test('Given the run skill, when step 4 is read, then it appends SESSION: for a mode other than continue and nothing in continue', () => {
  const sut = sliceProse(resolve, STEP_4, TO_END);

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
  const sut = sliceProse(rebuild, REBUILD_STEP_2, REBUILD_STEP_3);

  assert.ok(sut.includes('last `resolve RESOLVE:` line'));
});

test('Given the Join block, when the flags to re-read are named, then it takes the last RESOLVE line', () => {
  const sut = sliceProse(resolve, JOIN_START, STEP_1C);

  assertIncludesAll(sut, ['Take the last `resolve RESOLVE:` line']);
});

test('Given the reorient hook, when the rebuild list is read, then it names the last RESOLVE line', () => {
  assert.ok(reorient.includes('last resolve RESOLVE: line'));
});

test('Given the Done section, when the metrics call is read, then it calls once per session id from sessions[]', () => {
  const sut = sliceProse(done, DONE_START, TO_END);

  assertIncludesAll(sut, ['sessions[]', '--session <sid>', 'once per id']);
});

test('Given the phase walk, when step 0 is read, then it takes a size cut only for this run, the next work and no live agent', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assertIncludesAll(sut, [
    '**Size cut, `compact` only.** Away from the slots you check nothing and you write nothing',
    'the mod adds one line to a tool result, normally that of a ledger append: `BOUNDARY-DUE(<key>): run <run-id> — context <n>`',
    '`review-c<N>`, the start of review cycle N',
    'Take the offer when the line names this run, `<key>` is the work you start next, and no agent you spawned is still out: in the very next call, run the stop protocol of `compact` with `<key>` as `<q>`',
    'Otherwise ignore the line',
  ]);
});

test('Given the phase walk, when a size cut gets no acknowledgement, then the walk crosses and goes on with the work of that key', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assertIncludesAll(sut, [
    'With no acknowledgement, cross as above, then go on with the work of `<key>`: for `review-c<N>`, the fan-out of cycle N.',
  ]);
});

test('Given the phase walk, when step 0 is read, then a review cut first writes the cycle line', () => {
  const sut = sliceProse(run, WALK_STEP_0, WALK_STEP_1);

  assertIncludesAll(sut, [
    'For `review-c<N>`, the same append first writes `CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>`',
    'the `HEAD` the reviewers of the previous cycle read',
  ]);
});

test('Given the run-record tokens, when the list is read, then it names the cycle line and keeps the offer out of the ledger', () => {
  const sut = sliceProse(run, TOKENS_START, WALK_START);

  assertIncludesAll(sut, [
    '| `CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>` |',
    '`BOUNDARY-DUE(<key>):` is never one either: it appears only in a tool result, normally that of a ledger append',
  ]);
});

test('Given the Boundary crossing section, when a size cut inside review is walked on from, then review re-enters at that cycle', () => {
  const sut = sliceProse(rebuild, CROSSING_START, REBUILD_START);

  assertIncludesAll(sut, [
    'After a size cut inside `review`, `<next>` is `review-c<N>`',
    're-enter the in-flight `review` phase at the fan-out of cycle N',
  ]);
});

test('Given the resume table, when the review row is read, then it resumes the highest cycle from its cycle line', () => {
  const sut = sliceProse(rebuild, REVIEW_RESUME_ROW, VALIDATION_RESUME_ROW);

  assertIncludesAll(sut, [
    'the highest `c<N>` on a `CYCLE(review):` or `FINDINGS` line',
    'the `dims` of its `CYCLE` line, or all of them when it has none',
    'A dimension of that cycle with no `FINDINGS` line for it is re-spawned',
    'With a trusted `since`, it reads `<since>..HEAD`, its last findings file and the `RULED-OUT` lines',
    'For the others, reload `findings[]`, the fix commits of `git log` and the `RULED-OUT` lines',
  ]);
});

test('Given the resume table, when the review row is read, then a cycle line it cannot trust re-spawns every dimension on the full scope', () => {
  const sut = sliceProse(rebuild, REVIEW_RESUME_ROW, VALIDATION_RESUME_ROW);

  assertIncludesAll(sut, [
    'Trust a `CYCLE` line only when `since` matches `^[0-9a-f]{7,40}$`, `git merge-base --is-ancestor <since> HEAD` exits 0, `<since>..HEAD` holds a commit, and `dims` names at least one dimension and only dimensions of `phase.harness`',
    'Otherwise ignore the line: the dimensions of the cycle are all of them, and each one re-spawned reads the full scope of round 1',
  ]);
});

test('Given the review skill, when step 2 is read, then a lost dimension of the current cycle is re-spawned from its cycle line', () => {
  const sut = sliceProse(review, REVIEW_STEP_2, REVIEW_STEP_3);

  assertIncludesAll(sut, [
    'a dimension of the current cycle with no `FINDINGS` line for it is re-spawned',
    'the `dims` of its `CYCLE(review):` line, or all of them when it has none or when the run skill\'s resume table does not trust it',
  ]);
});

test('Given the review skill, when step 3 is read, then the round gate is ledgered at once', () => {
  const sut = sliceProse(review, REVIEW_STEP_3, REVIEW_STEP_4);

  assertIncludesAll(sut, ['`GATE(review):` line in the gate\'s own call or in the next one']);
});

test('Given the review skill, when step 4 is read, then a cycle offer is taken before the fan-out only when a cycle follows', () => {
  const sut = sliceProse(review, REVIEW_STEP_4, REVIEW_STEP_5);

  assertIncludesAll(sut, ['`BOUNDARY-DUE(review-c<N>):`', 'before the fan-out of cycle N', 'ignore it when no cycle follows']);
});

const SPEC_DIR = path.join(ROOT, 'docs', 'contributing', 'specs');
const GUIDE_DIR = path.join(ROOT, 'docs', 'guides');
const runRecordSpec = fs.readFileSync(path.join(SPEC_DIR, 'run-record.md'), 'utf8');
const driverSpec = fs.readFileSync(path.join(SPEC_DIR, 'driver.md'), 'utf8');
const customizingGuide = fs.readFileSync(path.join(GUIDE_DIR, 'customizing.md'), 'utf8');

const R4_START = /^\*\*R4 — one writer\.\*\*/;
const SPEC_NEXT_H2 = /^## /;
const DRIVER_LAYOUT_START = /^## State dir layout/;
const DRIVER_GRAMMAR_START = /^## Status grammar/;
const DRIVER_WRITE_ORDER_START = /^## Write order and atomicity/;
const DRIVER_EXIT_START = /^## Exit codes/;
const DRIVER_STRIP_START = /^## Strip rule/;
const BOUNDARIES_GUIDE_START = /^### Phase boundaries/;
const PROGRESS_GUIDE_START = /^### Run progress/;
const PER_INVOCATION_FLAGS = /^- \*\*Per-invocation flags\*\*/;
const CONFIG_FLAG = /^- \*\*`--config/;
const DRIVER_RUN_END_PARAGRAPH = [
  "A run's end is its `status` file, never a turn end or an idle session. With `compact`",
  'boundaries, the default, a driven session ends a turn at each boundary with no `status`; the craft',
  'plugin compacts the session and starts the next turn itself. Keep waiting while no `status` exists.',
  "A session idle with no `status` whose ledger's last record is `BOUNDARY(<next>): compact` has",
  'stalled at that boundary: any message sent to it continues the run uncompacted.',
].join(' ');

test('Given the run-record spec, when the single-writer rule and the run directory are read, then the mod still only reads and the crossings directory is named', () => {
  const sut = sliceProse(runRecordSpec, R4_START, SPEC_NEXT_H2);

  assert.ok(sut.includes('The compaction hooks only read.'));
  assert.ok(runRecordSpec.includes('<run-id>.crossings/'));
});

test('Given the driver spec, when the write order region is read, then it holds the run-end paragraph', () => {
  const sut = sliceProse(driverSpec, DRIVER_WRITE_ORDER_START, DRIVER_EXIT_START);

  assert.ok(sut.includes(DRIVER_RUN_END_PARAGRAPH));
});

test('Given a yielded entry, when the write order region is read, then it says how the driver starts the next session', () => {
  const sut = sliceProse(driverSpec, DRIVER_WRITE_ORDER_START, DRIVER_EXIT_START);

  assertIncludesAll(sut, [
    'in the same directory',
    'the text of `resume.prompt`',
    'removes `status` and `resume.prompt`',
  ]);
});

test('Given the driver spec, when the strip rule is read, then it covers the resume prompt', () => {
  const sut = sliceProse(driverSpec, DRIVER_STRIP_START, SPEC_NEXT_H2);

  assert.ok(sut.includes('`next.prompt` or `resume.prompt`'));
});

test('Given the driver spec, when the layout and the grammar are read, then they name the resume prompt and the YIELDED line', () => {
  const layout = sliceProse(driverSpec, DRIVER_LAYOUT_START, DRIVER_GRAMMAR_START);
  const grammar = sliceProse(driverSpec, DRIVER_GRAMMAR_START, DRIVER_WRITE_ORDER_START);

  assert.ok(layout.includes('resume.prompt'));
  assert.ok(grammar.includes('"YIELDED " run-id " " phase'));
});

test('Given the driver spec, when the exit codes are read, then they name the yielded verb', () => {
  const sut = sliceProse(driverSpec, DRIVER_EXIT_START, DRIVER_STRIP_START);

  assert.ok(sut.includes('yielded <run-id> <next> --prompt <file>'));
  assert.ok(sut.includes('`finished`, `yielded`'));
  assert.ok(sut.includes('`finished`, `blocked`, `yielded`'));
});

test('Given the customizing guide, when the boundaries section is read, then it names the flag, the manifest key, the floor, the headless case and the join command', () => {
  const sut = sliceProse(customizingGuide, BOUNDARIES_GUIDE_START, PROGRESS_GUIDE_START);

  assertIncludesAll(sut, [
    '--boundaries',
    'pipeline.boundaries',
    '120000',
    'claude -p',
    '/craft:run --join',
    'continued in the yielding session',
    'Once another session has joined, the old one can no longer take the run back',
    'boundary before <next> — type to continue',
  ]);
});

const TOKEN_VOCABULARY_START = /^## Token vocabulary/;
const GREPPABLE_ONLY_START = /^The tokens below are greppable only/;

test('Given the run-record spec, when the token vocabulary is read, then both tool-result tokens stay out of the ledger and a boundary may name a review cycle', () => {
  const sut = sliceProse(runRecordSpec, TOKEN_VOCABULARY_START, SPEC_NEXT_H2);

  assertIncludesAll(sut, [
    '`BOUNDARY-ACK(<next>):` and `BOUNDARY-DUE(<key>):` live only in a tool result, never in the ledger.',
    'In the `BOUNDARY` and `BOUNDARY-CROSSED` rows, `<next>` is a phase id of the run, or `review-c<N>`',
  ]);
});

const FIELD_SHAPE_START = /^## Field shape/;

test('Given the run-record spec, when the field shape is read, then a cut inside review puts its cycle key in the phase column', () => {
  const sut = sliceProse(runRecordSpec, FIELD_SHAPE_START, SPEC_NEXT_H2);

  assertIncludesAll(sut, ['On the lines of a size cut inside `review`, field 2 is `review-c<N>`']);
});

test('Given the run-record spec, when the greppable-only tokens are read, then they give the shape of the review cycle line', () => {
  const sut = sliceProse(runRecordSpec, GREPPABLE_ONLY_START, SPEC_NEXT_H2);

  assertIncludesAll(sut, [
    '`CYCLE(review): c<N> dims=<d1>,<d2> since=<sha>`',
    'the line just before that append\'s `BOUNDARY(review-c<N>): compact`, which stays the last record',
    'the `HEAD` that the reviewers of cycle N−1 read, so the delta of cycle N is `<sha>..HEAD`',
    'says when not to trust it: the dimensions of the cycle are then all of them, on the full scope',
  ]);
});

const WRITE_CADENCE_START = /^## Write cadence/;

test('Given the run-record spec, when the write cadence is read, then cross runs at a fixed slot or at a size cut', () => {
  const sut = sliceProse(runRecordSpec, WRITE_CADENCE_START, SPEC_NEXT_H2);

  assertIncludesAll(sut, [
    '**`cross <run-id> <next>`, at a boundary.**',
    'one of the three slots or a size cut',
  ]);
});

test('Given the customizing guide, when the boundaries section is read, then it says when compact cuts away from the fixed boundaries', () => {
  const sut = sliceProse(customizingGuide, BOUNDARIES_GUIDE_START, PROGRESS_GUIDE_START);

  assertIncludesAll(sut, [
    'A run has three fixed boundaries',
    'A `compact` run can also be cut elsewhere, where its context is large',
    'At the three fixed boundaries, `compact` compacts from 120000 context tokens up',
    'Elsewhere, `compact` also cuts the run where it holds 250000 context tokens or more',
    'at the entry of a phase after `design`',
    'at the start of a review cycle after the first',
    'The entry of the phase just before a fixed boundary is left out',
    'Below that nothing shows',
    '`continue` and `split` runs get no size cut',
    '`autoCompactWindow: 233000`',
  ]);
});

const RUN_PROGRESS_END = /^---$/;

test('Given the customizing guide, when the run progress section is read, then it says what the mod adds to a tool result and when it acts on the session', () => {
  const sut = sliceProse(customizingGuide, PROGRESS_GUIDE_START, RUN_PROGRESS_END);

  assertIncludesAll(sut, [
    'adds one line to a tool result',
    'It acts on the session only at a `compact` boundary',
  ]);
});

const boundaryModeRow = (mode) =>
  sliceRegion(customizingGuide, BOUNDARIES_GUIDE_START, PROGRESS_GUIDE_START)
    .split('\n')
    .find((line) => line.startsWith(`| \`${mode}\` |`));

test('Given the customizing guide, when the boundary modes table is read, then compact is the default and continue is not', () => {
  const sut = { compactRow: boundaryModeRow('compact'), continueRow: boundaryModeRow('continue') };

  assert.ok(sut.compactRow.includes('This is the default.'));
  assert.ok(!sut.continueRow.includes('This is the default.'));
});

test('Given the customizing guide, when the boundaries section is read, then it gives the line that keeps a run in the same uncompacted session', () => {
  const sut = sliceProse(customizingGuide, BOUNDARIES_GUIDE_START, PROGRESS_GUIDE_START);

  assertIncludesAll(sut, [
    'pipeline: { boundaries: continue }',
    '/craft:run --boundaries continue',
  ]);
});

test('Given the customizing guide, when the compact mode is explained, then the session continues by itself and the status line shown meanwhile is named', () => {
  const sut = sliceProse(customizingGuide, BOUNDARIES_GUIDE_START, PROGRESS_GUIDE_START);

  assertIncludesAll(sut, [
    'continues by itself after the compaction',
    'While it compacts, the status line reads `waiting on you — <phase>`',
  ]);
});

test('Given the customizing guide, when the precedence list is read, then the per-invocation flags name --boundaries', () => {
  const sut = sliceProse(customizingGuide, PER_INVOCATION_FLAGS, CONFIG_FLAG);

  assert.ok(sut.includes('--boundaries'));
});

test('Given the run-record token table, when its SESSION row is read, then it allows an empty id for a session with none', () => {
  const sut = runRecordSpec.split('\n').find((line) => line.startsWith('| `SESSION:'));

  assertIncludesAll(sut, ['{7,63})?$', 'empty for a session with no id', 'counts only under phase `resolve`']);
});

test('Given the Done section, when it states the single metrics call, then it covers a run whose sessions have no id', () => {
  const sut = sliceProse(done, DONE_START, TO_END);

  assert.ok(sut.includes('a run whose sessions have no id'));
});
