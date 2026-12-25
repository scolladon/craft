'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { FROM_TOP, TO_END, normaliseWhitespace, sliceProse, sliceRegion } = require('./helpers/region-slice');
const { readRunSkill, readWholeRunSkill } = require('./helpers/run-skill');

const ROOT = path.resolve(__dirname, '..');
const INTEGRATE_SKILL_PATH = path.join(ROOT, 'skills', 'integrate', 'SKILL.md');
const TEARDOWN_SCRIPT_PATH = path.join(ROOT, 'scripts', 'worktree-teardown.sh');
const RUN_RECORD_SPEC_PATH = path.join(ROOT, 'docs', 'contributing', 'specs', 'run-record.md');

const LEDGER_PATH = 'craft-runs/<run-id>.md';
const STORE_PATH = '.claude/craft-memory.md';
const METRICS_LEDGER_PATH = path.join(ROOT, '.claude', 'craft-metrics.md');
const BUFFERED_FLUSH_SENTENCE =
  'Writes are buffered all run and flushed once here, so a phase that blocked mid-run leaves the store unchanged';
const FLUSH_PER_LINE =
  "appended in the tool call that produces it or in the orchestrator's very next tool call";
const NEW_TOKENS = [
  'RESOLVE:',
  'AWAITING(propose):',
  'PHASE-START(',
  'PHASE-DONE(',
  'PART(',
  'FINDINGS(',
  'HARNESS-BG(',
  'BOUNDARIES:',
  'BOUNDARY(',
  'BOUNDARY-CROSSED(',
  'BOUNDARY-PASSED(',
  'SESSION:',
  'CYCLE(review):',
];
const RUN_SKILL_TOKENS = NEW_TOKENS.slice(0, 4);

const WORKSPACE_SKILL_PATH = path.join(ROOT, 'skills', 'workspace', 'SKILL.md');
const IMPLEMENTATION_SKILL_PATH = path.join(ROOT, 'skills', 'implementation', 'SKILL.md');
const REVIEW_SKILL_PATH = path.join(ROOT, 'skills', 'review', 'SKILL.md');
const VALIDATION_SKILL_PATH = path.join(ROOT, 'skills', 'validation', 'SKILL.md');

const PREAMBLE_OLD_WORDING = 'buffered to run record, flushed at run end';
const PREAMBLE_NEW_WORDING = 'appended to the run record as produced';
const PREAMBLE_SKILL_FILES = [
  'skills/workspace/SKILL.md',
  'skills/implementation/SKILL.md',
  'skills/review/SKILL.md',
  'skills/validation/SKILL.md',
];

const runSkill = readRunSkill('core');
const resolveSkill = readRunSkill('resolve');
const rebuildSkill = readRunSkill('rebuild');
const doneSkill = readRunSkill('done');
const wholeSkill = readWholeRunSkill();
const runRecordSpec = fs.readFileSync(RUN_RECORD_SPEC_PATH, 'utf8');

test('Given skills/run/SKILL.md §0, when the resolve region up to Phase walk is read, then it names the on-disk ledger path', () => {
  const result = sliceProse(runSkill, FROM_TOP, /^## Phase walk/);

  assert.ok(result.includes(LEDGER_PATH), `expected ${LEDGER_PATH} in the §0 region`);
});

test('Given skills/run/SKILL.md §0 step 4, when the open-record region is read, then it opens the ledger, flushes per line and seeds RESOLVE/AWAITING', () => {
  const result = sliceProse(resolveSkill, /^4\. Open the \*\*run record\*\*/, TO_END);
  const beforeWalk = sliceProse(runSkill, FROM_TOP, /^## Phase walk/);

  assert.match(result, /run-ledger\.sh"? open <run-id>/);
  assert.ok(beforeWalk.includes(FLUSH_PER_LINE), 'expected the flush-per-line sentence');
  assert.ok(result.includes('RESOLVE:'), 'expected the RESOLVE: token');
  assert.ok(result.includes('AWAITING(propose):'), 'expected the AWAITING(propose): token');
  assert.ok(!normaliseWhitespace(wholeSkill).includes('buffer the lines in-session'), 'the pre-worktree buffer wording must be gone');
});

test("Given skills/run/SKILL.md §0 step 4, when the open-record region is read, then a refused open is a STOP whose only discard path is close on the user's choice", () => {
  const sut = sliceProse;

  const result = sut(resolveSkill, /^4\. Open the \*\*run record\*\*/, TO_END);

  assert.ok(result.includes('**A refused `open` is a STOP.**'), 'expected the refused-open paragraph');
  assert.ok(result.includes('`open` exits 3'), 'expected the refusal exit code');
  assert.ok(result.includes("would append this run's lines to that run's ledger"), 'expected the reason a refused run cannot continue');
  assert.ok(result.includes('run-ledger.sh close <run-id>'), 'expected the discard path');
  assert.ok(result.includes('Never run `close` without the user choosing option 2'), 'expected the user-only discard rule');
  assert.ok(result.includes('append nothing for this run and never continue the walk'), 'expected the halt rule');
  assert.ok(result.includes('{ resolve, reason: "run-id <slug> already open since <iso>", options }'), 'expected the blocker shape');
  assert.ok(result.includes('"$ledger" open <run-id> && "$ledger" append <run-id> resolve'), 'expected the chain that keeps seeded lines out of a refused run');
});

test('Given the run-record spec, when normalised, then it states the flush-per-line rule and drops the buffered/phase-boundary wording', () => {
  const normalised = normaliseWhitespace(runRecordSpec);

  assert.ok(normalised.includes(FLUSH_PER_LINE), 'expected the flush-per-line sentence');
  assert.ok(!normalised.includes('buffered in-session'), 'the buffered-in-session wording must be gone');
  assert.ok(!normalised.includes('once per phase boundary'), 'the phase-boundary cadence wording must be gone');
});

test('Given skills/run/SKILL.md phase walk step 7, when the record-outcome region is read, then it names the on-disk ledger path', () => {
  const result = sliceProse(runSkill, /^## Phase walk/, /^## Cross-phase invariants/);

  assert.ok(result.includes(LEDGER_PATH), `expected ${LEDGER_PATH} in the phase-walk region`);
});

test('Given skills/run/SKILL.md phase walk step 4, when the assemble region is read, then it appends a PHASE-START marker at phase entry', () => {
  const result = sliceProse(runSkill, /^4\. \*\*Assemble the injected block\*\*/, /^5\. \*\*Execute\*\*/);

  assert.ok(result.includes('PHASE-START(<phase.id>):'));
});

test('Given skills/run/SKILL.md phase walk step 4, when the assemble region is read, then it no longer tells the orchestrator to compute the time and says append stamps it', () => {
  const result = sliceProse(runSkill, /^4\. \*\*Assemble the injected block\*\*/, /^5\. \*\*Execute\*\*/);

  assert.ok(!result.includes('date -u'));
  assert.ok(result.includes('stamps'));
});

test('Given skills/run/SKILL.md phase walk step 4, when the entry call is read, then the closed phase is appended before it and a failure appends nothing', () => {
  const sut = sliceProse(runSkill, /^4\. \*\*Assemble the injected block\*\*/, /^5\. \*\*Execute\*\*/);

  const closedAppend = sut.indexOf('"$ledger" append <run-id> <closed phase>');
  const entryCall = sut.indexOf('engine/bin/phase-enter.js" <run-id> <phase.id>');

  assert.ok(closedAppend >= 0, sut);
  assert.ok(entryCall > closedAppend, sut);
  assert.ok(sut.includes('On a non-zero exit nothing is appended for this phase'), sut);
});

test('Given skills/run/SKILL.md phase walk step 4, when the entry call is read, then it states the chain, the flags and what a failure or a saved block means', () => {
  const sut = sliceProse(runSkill, /^4\. \*\*Assemble the injected block\*\*/, /^5\. \*\*Execute\*\*/);

  const result = [
    "<closed phase> <<'EOF' &&",
    'STOP; surface stderr',
    '- `--inline`: when `phase.execution` is `inline`',
    '- `--descriptor-json`: for an inserted or registered phase',
    '- `--path`, repeated',
    'its header line says how to read it',
  ].filter((phrase) => !sut.includes(phrase));

  assert.deepStrictEqual(result, []);
});

test('Given the run-record spec, when the write-cadence section is read, then it names the entry bin', () => {
  const sut = sliceProse(runRecordSpec, /^## Write cadence/, /^## /);

  const result = sut.includes('phase-enter.js');

  assert.ok(result, sut);
});

test('Given the run-record spec token table, when the PHASE-START row is read, then it names run-ledger.sh append as the time writer', () => {
  const vocabulary = sliceRegion(runRecordSpec, /^## Token vocabulary/, /^## /);

  const result = vocabulary.split('\n').find((line) => line.startsWith('| `PHASE-START('));

  assert.ok(result);
  assert.ok(result.includes('run-ledger.sh append'));
});

test('Given skills/run/SKILL.md §Done, when read, then the --since iso is the one run-ledger.sh stamped', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.ok(result.includes('the iso `run-ledger.sh` stamped on that phase'));
});

test('Given skills/run/SKILL.md phase walk step 7, when the record-outcome region is read, then it appends a PHASE-DONE marker and drops the phase-boundary-flush wording', () => {
  const result = sliceProse(runSkill, /^7\. \*\*Record outcome\*\*/, /^8\. \*\*On blocker\*\*/);

  assert.ok(result.includes('PHASE-DONE(<phase.id>):'));
  assert.ok(!result.includes('phase-boundary flush'));
});

test('Given the run-record spec, when the token-vocabulary region is read, then it names every new ledger token', () => {
  const result = sliceProse(runRecordSpec, /^## Token vocabulary/, /^## /);

  for (const token of NEW_TOKENS) {
    assert.ok(result.includes(token), `expected ${token} in the Token vocabulary region`);
  }
});

test('Given skills/run/SKILL.md, when scanned whole, then it carries every run-skill-emitted ledger token', () => {
  for (const token of RUN_SKILL_TOKENS) {
    assert.ok(wholeSkill.includes(token), `expected ${token} in skills/run/SKILL.md`);
  }
});

test('Given the run-record spec, when read, then it names the run directory and the compaction-survival hooks', () => {
  assert.ok(runRecordSpec.includes('<git-common-dir>/craft-runs/'), 'expected the run directory inside the git common dir');

  const result = sliceProse(runRecordSpec, /^## Compaction survival/, /^## /);
  assert.ok(result.includes('hooks/reorient-after-compact.sh'));
  assert.ok(result.includes('hooks/steer-compact-summary.sh'));
});

test('Given skills/run/SKILL.md §Done, when the done region is read, then it names the on-disk ledger path', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.ok(result.includes(LEDGER_PATH), `expected ${LEDGER_PATH} in the §Done region`);
});

test('Given skills/run/SKILL.md, when scanned for section order, then Rebuild after compaction sits between Review cadence and Done', () => {
  const reviewIdx = runSkill.indexOf('## Review cadence — engine vs working-style');
  const rebuildIdx = runSkill.indexOf('## Rebuild after compaction');
  const doneIdx = runSkill.indexOf('## Done');

  assert.ok(reviewIdx !== -1 && rebuildIdx !== -1 && doneIdx !== -1, 'all three headings must exist');
  assert.ok(reviewIdx < rebuildIdx && rebuildIdx < doneIdx, 'Rebuild after compaction must sit between the other two');
});

test('Given skills/run/SKILL.md, when the Rebuild-after-compaction section is read, then it names the run-state derivation, the locate fallback and the resume table', () => {
  const result = sliceProse(rebuildSkill, /^## Rebuild after compaction/, TO_END);

  assert.ok(result.includes('run-state.js'));
  assert.ok(result.includes('locate --run'));
  assert.ok(result.includes('RESOLVE:'));
  assert.ok(result.includes('inFlight'));
  assert.match(result, /\|\s*`review`/);
});

test('Given skills/run/SKILL.md §Done, when read, then it derives the delta from the ledger, closes the run ledger and drops the residual-flush wording', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.ok(!result.includes('.delta.json'), 'no delta file: Done reads the ledger itself');
  assert.ok(result.includes('run-ledger.sh close'));
  assert.ok(result.includes('PHASE-START('));
  assert.ok(!result.includes('residual flush'));
});

test('Given the run-record spec, when read, then it carries no residual-flush wording', () => {
  assert.ok(!runRecordSpec.includes('residual flush'));
});

test('Given skills/run/SKILL.md §Done, when read, then save(repoRoot, view, delta, deps) is still called exactly once, atomically', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.ok(result.includes('save(repoRoot, view, delta, deps)'));
  assert.ok(result.includes('**once**, atomically'));
});

test('Given skills/run/SKILL.md §Done, when read, then the buffered-and-flushed-once anti-regression sentence survives verbatim', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.ok(result.includes(BUFFERED_FLUSH_SENTENCE));
});

test("Given skills/run/SKILL.md §Done, when read, then the delta is derived from the ledger's lines carrying this run's run-id", () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.ok(result.includes(LEDGER_PATH));
  assert.ok(/this run's run-id/i.test(result));
});

test('Given skills/run/SKILL.md §Done, when read, then the delta is derived there because the ledger outlives the worktree teardown', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.match(result, /outlives/i);
  assert.ok(result.includes('worktree-teardown.sh'));
});

test('Given the ledger and the memory store are distinct artifacts, when skills/run/SKILL.md is read, then both paths appear as separate literals', () => {
  assert.notStrictEqual(LEDGER_PATH, STORE_PATH);
  assert.ok(wholeSkill.includes(LEDGER_PATH));
  assert.ok(wholeSkill.includes(STORE_PATH));
});

test('Given the run-local ruling adds no ledger-preservation step, when scripts/worktree-teardown.sh is read, then it names neither the ledger file nor a ledger', () => {
  const result = fs.readFileSync(TEARDOWN_SCRIPT_PATH, 'utf8').toLowerCase();

  // Positive first: an empty or gutted script would satisfy the negatives below
  // without the negatives meaning anything.
  assert.ok(result.includes('worktree remove'), 'teardown must still remove the worktree');
  assert.ok(!result.includes('craft-run-record'));
  assert.ok(!result.includes('ledger'));
});

test('Given skills/integrate/SKILL.md step 3, when the step region is read, then it tears down without deriving or saving anything first, citing the ledger spec', () => {
  const integrateSkill = fs.readFileSync(INTEGRATE_SKILL_PATH, 'utf8');

  const result = sliceProse(integrateSkill, /^3\. \*\*Consult `teardown`/u, /^4\. /u);

  assert.ok(result.includes('worktree-teardown.sh'));
  assert.ok(!result.includes('.delta.json'), 'no delta file is written before teardown');
  assert.ok(!result.includes('snapshot'), 'no snapshot is taken before teardown');
  assert.ok(result.includes('run-record.md'), 'step 3 must cite the ledger spec');
});

test('Given the run-record spec, when the absent-file section is read, then it pins the header line the orchestrator writes', () => {
  const spec = fs.readFileSync(RUN_RECORD_SPEC_PATH, 'utf8');

  const shape = sliceProse(spec, /^## File shape and header/u, /^## /u);
  const result = sliceProse(spec, /^## The absent-file case/u, /^## /u);

  assert.ok(shape.includes('# craft run record (append-only)'),
    'the file-shape section must pin the exact header line');
  assert.match(result, /header line is appended first/u,
    'the absent-file section must state the header precedes the seeded lines');
});

test('Given the run-record spec, when the present-file section is read, then it states the append-never-rewrite rule', () => {
  const spec = fs.readFileSync(RUN_RECORD_SPEC_PATH, 'utf8');

  const result = sliceProse(spec, /^## The present-file case/u, /^## /u);

  assert.ok(result.includes('no header is re-written'), result);
  assert.ok(result.includes('`>>` semantics'), result);
});

test('Given the run-record spec, when the inherited-edges section is read, then the run-id-collision edge is documented there', () => {
  const spec = fs.readFileSync(RUN_RECORD_SPEC_PATH, 'utf8');

  const result = sliceProse(spec, /^## Inherited edges/u, /^## /u);

  assert.match(result, /collision/iu);
  // Both inherited edges live in this region; the earlier rewrite dropped this one.
  assert.match(result, /decay-merges against the run-start/u);
});

test('Given the run-record spec, when the inherited-edges section is read, then an open run-id is refused and only an untrusted leftover pointer is replaced', () => {
  const spec = fs.readFileSync(RUN_RECORD_SPEC_PATH, 'utf8');
  const sut = sliceProse;

  const result = sut(spec, /^## Inherited edges/u, /^## /u);

  assert.ok(!result.includes('a live run of that topic loses its ledger'), 'the discard wording must be gone');
  assert.ok(!result.includes("discards that id's ledger"), 'the discard wording must be gone');
  assert.ok(result.includes('refuses with exit 3 and touches neither file'), result);
  assert.ok(result.includes('can bind no run'), result);
});

test('Given the run-record spec, when the absent-file, write-cadence and failure-posture sections are read, then each states the refusal of an open run-id', () => {
  const spec = fs.readFileSync(RUN_RECORD_SPEC_PATH, 'utf8');
  const sut = (heading) => sliceProse(spec, heading, /^## /u);

  const absentFile = sut(/^## The absent-file case/u);
  const cadence = sut(/^## Write cadence/u);
  const posture = sut(/^## Failure posture/u);

  assert.ok(absentFile.includes('a leftover ledger with no open pointer'), absentFile);
  assert.ok(cadence.includes('exit 3, nothing written'), cadence);
  assert.ok(posture.includes('A refused `open` (exit 3) is not a write failure'), posture);
});

test('Given skills/run/SKILL.md §Done, when the metrics procedure is read, then it names the emitter wrapper and the run-id flag', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.ok(result.includes('scripts/emit-metrics.sh'), 'expected the emitter wrapper to be named');
  assert.ok(result.includes('--run'), 'expected the --run flag to be named');
});

test('Given skills/run/SKILL.md §Done, when the metrics procedure is read, then it carries no instruction to locate, open or fold a sub-agent transcript', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  for (const term of ['subagents/', 'toolUseId', 'message.id']) {
    assert.ok(!result.includes(term), `expected no "${term}" in the §Done region`);
  }
});

test('Given skills/run/SKILL.md §Done, when the metrics procedure is read, then it states the re-run obligation for a phase that ran twice in one session', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  assert.ok(result.includes('--phase'), 'expected the --phase flag to be named');
  assert.ok(result.includes('--since'), 'expected the --since flag to be named');
  assert.match(result, /re-counts the first/i);
});

test('Given skills/run/SKILL.md §Done, when the metrics procedure is read, then both emitter calls scope to this session', () => {
  const result = sliceProse(doneSkill, /^## Done/, TO_END);

  const sessionFlags = result.split('--session "$CLAUDE_CODE_SESSION_ID"').length - 1;
  assert.ok(sessionFlags >= 2, `expected the run-level and the --phase call to pass --session, found ${sessionFlags}`);
});

test('Given skills/run/SKILL.md §Done, when the final message is read, then it relays the Compactions line', () => {
  const result = sliceProse(doneSkill, /^Final message:/, TO_END);

  assert.ok(result.includes('`Compactions:` line verbatim'), 'expected the final message to relay the Compactions line');
});

// The ledger is append-only and a further format change is expected, so the
// marker COUNT and today's date are not the invariant — a test pinning them
// fails later for being right. What must hold is that the newest boundary
// states which columns changed and forbids comparison across itself.
test('Given the metrics ledger, when its newest format boundary is read, then it names the changed columns and forbids comparison across itself', () => {
  const ledger = fs.readFileSync(METRICS_LEDGER_PATH, 'utf8');
  const markers = ledger.split('\n').filter((line) => line.startsWith('--- format boundary'));

  assert.ok(markers.length >= 1, 'a ledger whose row format has changed must carry a boundary marker');
  const newest = markers[markers.length - 1];
  assert.match(newest, /\d{4}-\d{2}-\d{2}/, 'the boundary states when the format changed');
  assert.match(newest, /turns, tool_calls, output, avg_ctx and equiv/);
  assert.match(newest, /[Nn]ever compare a row above this line to a row below/);
});

for (const file of PREAMBLE_SKILL_FILES) {
  test(`Given ${file}, when the memory read/write preamble is read, then WRITES is stated as appended-as-produced, not buffered-to-run-end`, () => {
    const content = fs.readFileSync(path.join(ROOT, file), 'utf8');

    assert.ok(!content.includes(PREAMBLE_OLD_WORDING), `expected no buffered-to-run-end wording in ${file}`);
    assert.ok(content.includes(PREAMBLE_NEW_WORDING), `expected the appended-as-produced wording in ${file}`);
  });
}

test('Given skills/workspace/SKILL.md procedure step 2, when the worktree-strategy region is read, then worktree add precedes worktree-setup inside one fenced block and nothing moves the ledger', () => {
  const workspaceSkill = fs.readFileSync(WORKSPACE_SKILL_PATH, 'utf8');
  const result = sliceProse(workspaceSkill, /^2\. \*\*Consult `isolate` action\*\*/, /^3\. /);

  const fenceStart = result.indexOf('```');
  const fenceEnd = result.indexOf('```', fenceStart + 3);
  assert.notStrictEqual(fenceStart, -1, 'expected a fenced code block in step 2');
  assert.notStrictEqual(fenceEnd, -1, 'expected the fenced code block to close');
  const fenced = result.slice(fenceStart, fenceEnd);

  assert.ok(fenced.includes('git worktree add'), 'expected git worktree add inside the fenced block');
  assert.ok(fenced.includes('worktree-setup.sh'), 'expected worktree-setup.sh inside the fenced block');
  assert.ok(fenced.indexOf('git worktree add') < fenced.indexOf('worktree-setup.sh'), 'git worktree add must precede worktree-setup.sh');
  assert.ok(!result.includes('run-ledger.sh" move'), 'the ledger never moves');
});

test('Given skills/implementation/SKILL.md, when scanned for the PART ledger token, then it names the full literal shape', () => {
  const content = fs.readFileSync(IMPLEMENTATION_SKILL_PATH, 'utf8');

  assert.ok(content.includes('PART(<n>): <sha> size=<size> outcome=<pass|blocked>'));
});

test('Given skills/review/SKILL.md, when scanned for the FINDINGS ledger token, then it names the full literal shape plus the out-of-tree dir and the respawn rule', () => {
  const content = fs.readFileSync(REVIEW_SKILL_PATH, 'utf8');

  assert.ok(content.includes('FINDINGS(<dimension>): c<cycle> <path> n=<count>'));
  assert.ok(content.includes('mktemp -d'));
  assert.ok(content.includes('re-spawned'));
});

test('Given skills/validation/SKILL.md, when scanned for the HARNESS-BG ledger token, then it names the pid shape', () => {
  const content = fs.readFileSync(VALIDATION_SKILL_PATH, 'utf8');

  assert.ok(content.includes('HARNESS-BG(<phase>:<technique-id>): pid=<pid>'));
});


test('Given skills/*/SKILL.md, when scanned for the retired flushed-at-run-end wording, then none remain', () => {
  let result;
  try {
    result = execFileSync('grep', ['-rl', 'flushed at run end', path.join(ROOT, 'skills')], {
      encoding: 'utf8',
    });
  } catch (err) {
    // grep exits 1 for "no match"; any other failure (a missing path, no grep) must fail the test.
    if (err.status !== 1) throw err;
    result = '';
  }

  assert.strictEqual(result.trim(), '', `expected no file to carry 'flushed at run end':\n${result}`);
});

test('Given skills/integrate/SKILL.md step 3, when read, then the teardown consult precedes the teardown invocation', () => {
  const content = fs.readFileSync(INTEGRATE_SKILL_PATH, 'utf8');
  const result = sliceProse(content, /^3\. \*\*Consult `teardown`/, /^4\. /);

  const consultAt = result.indexOf('Consult the `teardown` action');
  const teardownAt = result.indexOf('worktree-teardown.sh" <main-repo-dir>');
  assert.ok(consultAt !== -1 && teardownAt !== -1 && consultAt < teardownAt);
});

test('Given skills/integrate/SKILL.md step 5, when read, then it no longer closes the run record and defers close to Done', () => {
  const content = fs.readFileSync(INTEGRATE_SKILL_PATH, 'utf8');
  const result = content.slice(content.indexOf('\n5. '));

  assert.ok(!result.includes('Close the run record'), 'step 5 must not read as run-ledger.sh close');
  assert.match(result, /`run-ledger\.sh close`\s+does\s+not\s+run\s+here/);
});

test('Given the run skill and the run-record spec, when read, then both place the ledger in the git common dir and the spec lists only the verbs the script has', () => {
  const spec = fs.readFileSync(RUN_RECORD_SPEC_PATH, 'utf8');

  assert.ok(wholeSkill.includes('<git-common-dir>/craft-runs/<run-id>.md'));
  assert.ok(spec.includes('<git-common-dir>/craft-runs/<run-id>.md'));
  assert.ok(spec.includes('`open`/`append`/`defer`/`verdict`/`cross`/`close`'));
  assert.ok(!spec.includes('snapshot') && !spec.includes('.delta.json'));
});

for (const [file, phase] of [['skills/validation/SKILL.md', 'validation'], ['skills/architecture/SKILL.md', 'architecture']]) {
  test(`Given ${file}, when every technique is declined, then the phase appends the exact NO-OP(${phase}): release line`, () => {
    const content = fs.readFileSync(path.join(ROOT, file), 'utf8');

    assert.ok(content.includes(`NO-OP(${phase}): all techniques declined`));
  });
}

test('Given skills/review/SKILL.md, when the findings file is described, then it holds the merged Finding[] of every pass', () => {
  const content = fs.readFileSync(REVIEW_SKILL_PATH, 'utf8');

  assert.match(content, /merged canonical `Finding\[\]` — all its passes/);
});

test('Given every run-ledger.sh invocation the skills, the spec and the hooks name, when compared with the verbs the script dispatches, then each is one the script has', () => {
  const script = fs.readFileSync(path.join(ROOT, 'scripts', 'run-ledger.sh'), 'utf8');
  const verbs = new Set([...script.matchAll(/^ {2}([a-z]+)\) (?:shift; )?cmd_/gm)].map((match) => match[1]));
  const skillsDir = path.join(ROOT, 'skills');
  const skillFiles = fs.readdirSync(skillsDir, { recursive: true }).filter((file) => /^[^/]+\/[^/]+\.md$/.test(file)).map((file) => path.join(skillsDir, file));
  const hookFiles = fs.readdirSync(path.join(ROOT, 'hooks')).filter((file) => file.endsWith('.sh')).map((file) => path.join(ROOT, 'hooks', file));
  const surfaces = [...skillFiles, RUN_RECORD_SPEC_PATH, ...hookFiles];

  const named = surfaces.flatMap((file) =>
    [...fs.readFileSync(file, 'utf8').matchAll(/run-ledger\.sh"?\)?"? ([a-z]+)\b/g)].map((match) => ({ file: path.relative(ROOT, file), verb: match[1] })),
  );

  assert.deepStrictEqual([...verbs].sort(), ['append', 'close', 'cross', 'defer', 'dir', 'locate', 'open', 'verdict']);
  assert.ok(named.length > 0, 'expected run-ledger.sh invocations in the prose');
  const unknown = named.filter(({ verb }) => !verbs.has(verb));
  assert.deepStrictEqual(unknown, [], `unknown run-ledger.sh verbs: ${JSON.stringify(unknown)}`);
});

test('Given skills/run/SKILL.md §0 step 4, when the open-record region is read, then the heredoc seeds EFFECTIVE between RESOLVE and AWAITING', () => {
  const result = sliceProse(resolveSkill, /^4\. Open the \*\*run record\*\*/, TO_END);

  const resolve = result.indexOf('RESOLVE: <craft flags');
  const effective = result.indexOf('EFFECTIVE: <Resolution.effective[].id comma-joined>');
  const awaiting = result.indexOf('AWAITING(propose): <ids');
  assert.ok(effective > resolve && resolve >= 0, 'expected EFFECTIVE after RESOLVE');
  assert.ok(effective < awaiting, 'expected EFFECTIVE before AWAITING');
});

test('Given the run-skill token sentence, when the region is read, then it names EFFECTIVE:', () => {
  const result = sliceProse(runSkill, /^### Run-record tokens/, /^\| Token \|/);

  assert.ok(result.includes('`EFFECTIVE:`'), 'expected the EFFECTIVE: token in the walk-token sentence');
});

test('Given the run-record spec token table, when the EFFECTIVE row is read, then it names run-progress as its reader', () => {
  const row = runRecordSpec.split('\n').find((line) => line.startsWith('|') && line.includes('`EFFECTIVE:'));

  assert.ok(row, 'expected an EFFECTIVE row in the token table');
  const words = row.replaceAll('`', '');
  assert.ok(words.includes('run-progress') && words.includes('not by run-state'));
});
