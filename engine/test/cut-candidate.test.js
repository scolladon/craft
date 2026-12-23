/**
 * In-process unit tests for the pure "where could a compact run be cut now"
 * projection. Ledgers go through the real run-state derivation.
 * Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutCandidate } from '../src/cut-candidate.js';
import { boundaryCuts } from '../src/boundaries.js';
import { deriveRunState, recordsForRun } from '../src/run-state.js';
import { oneOf, seeded } from '../test-helpers/seeded-random.js';

const RUN_ID = 'demo';
const IDS = [
  'workspace', 'requirements', 'design', 'decisions', 'planning', 'implementation',
  'review', 'refactoring', 'validation', 'architecture', 'documentation', 'lessons',
  'impact-triage', 'propose', 'integrate',
];
const COMPACT = 'BOUNDARIES: compact before=implementation,review,validation';

function candidateOf(sut, records, ids = IDS) {
  const lines = records.map((record) => `${RUN_ID} x ${record}`);
  const { state } = deriveRunState(lines, RUN_ID, { effective: ids.map((id) => ({ id })) });
  return sut(ids, recordsForRun(lines, RUN_ID), state);
}

function doneBefore(next, ids = IDS) {
  return ids.slice(0, ids.indexOf(next)).map((id) => `PHASE-DONE(${id}): ok`);
}

function between(next, ids = IDS) {
  return [COMPACT, ...doneBefore(next, ids)];
}

test('Given a compact run between two phases, when cutCandidate runs, then the next phase is the candidate', () => {
  const sut = cutCandidate;

  const result = candidateOf(sut, between('decisions'));

  assert.equal(result, 'decisions');
});

test('Given an auto-skip as the last record, when cutCandidate runs, then the phase after it is the candidate', () => {
  const sut = cutCandidate;
  const records = [...between('architecture'), 'auto-skip: architecture — evaluated unnecessary (no edits)'];

  const result = candidateOf(sut, records);

  assert.equal(result, 'documentation');
});

test('Given every phase done, when cutCandidate runs, then there is no candidate', () => {
  const sut = cutCandidate;
  const records = [COMPACT, ...IDS.map((id) => `PHASE-DONE(${id}): ok`)];

  const result = candidateOf(sut, records);

  assert.equal(result, null);
});

test('Given a phase started right after another is done, when cutCandidate runs, then that phase is the candidate', () => {
  const sut = cutCandidate;
  const records = [...between('lessons'), 'PHASE-START(lessons): 2026-10-27T09:00:00Z'];

  const result = candidateOf(sut, records);

  assert.equal(result, 'lessons');
});

const NOT_JUST_STARTED_CASES = [
  ['a note after the PHASE-START', [...between('lessons'), 'PHASE-START(lessons): 2026-10-27T09:00:00Z', 'NOTE: working']],
  ['two phases in flight, the earlier in ids started last', [
    ...between('architecture'),
    'PHASE-START(documentation): 2026-10-27T09:00:00Z',
    'PHASE-START(architecture): 2026-10-27T09:01:00Z',
  ]],
  ['two phases in flight, the later in ids started last', [
    ...between('architecture'),
    'PHASE-START(architecture): 2026-10-27T09:00:00Z',
    'PHASE-START(documentation): 2026-10-27T09:01:00Z',
  ]],
];

for (const [name, records] of NOT_JUST_STARTED_CASES) {
  test(`Given ${name}, when cutCandidate runs, then there is no candidate`, () => {
    const sut = cutCandidate;

    const result = candidateOf(sut, records);

    assert.equal(result, null);
  });
}

const GREEN_GATE = 'GATE(review): green';

function findings(cycle, dimension = 'code') {
  return `FINDINGS(${dimension}): c${cycle} /f/${dimension}.c${cycle}.json n=1`;
}

function inReview(...records) {
  return [...between('review'), 'PHASE-START(review): 2026-10-27T09:00:00Z', ...records];
}

const CLOSED_ROUND_CASES = [
  ['findings then a green gate', [findings(1), GREEN_GATE], 'review-c2'],
  ['a note after the green gate', [findings(1), GREEN_GATE, 'NOTE: working'], 'review-c2'],
  ['a note quoting findings after the green gate', [findings(1), GREEN_GATE, `NOTE: saw ${findings(9)}`], 'review-c2'],
  ['another phase red gate after the green gate', [findings(1), GREEN_GATE, 'GATE(design): red'], 'review-c2'],
  ['nine cycles then a green gate', [...Array.from({ length: 9 }, (_, i) => findings(i + 1)), GREEN_GATE], 'review-c10'],
  ['findings recorded out of order', [findings(2), findings(1), GREEN_GATE], 'review-c3'],
];

for (const [name, records, expected] of CLOSED_ROUND_CASES) {
  test(`Given ${name} inside review, when cutCandidate runs, then the next cycle is the candidate`, () => {
    const sut = cutCandidate;

    const result = candidateOf(sut, inReview(...records));

    assert.equal(result, expected);
  });
}

const OPEN_ROUND_CASES = [
  ['a red gate after a green one', inReview(findings(1), GREEN_GATE, 'GATE(review): red')],
  ['findings after the green gate', inReview(findings(1), GREEN_GATE, findings(2))],
  ['a green gate with no findings', inReview(GREEN_GATE)],
  ['findings with no gate', inReview(findings(1))],
  ['another phase green gate after the findings', inReview(findings(1), 'GATE(design): green')],
  ['a note quoting the green gate', inReview(findings(1), `NOTE: saw ${GREEN_GATE}`)],
  ['a green gate with trailing text', inReview(findings(1), `${GREEN_GATE} after a re-run`)],
  ['a gate that is not green yet', inReview(findings(1), 'GATE(review): not green yet')],
  ['refactoring in flight after a closed round', [
    ...between('review'),
    'PHASE-START(review): 2026-10-27T09:00:00Z',
    findings(1),
    GREEN_GATE,
    'PHASE-DONE(review): ok',
    'PHASE-START(refactoring): 2026-10-27T10:00:00Z',
    'NOTE: working',
  ]],
];

for (const [name, records] of OPEN_ROUND_CASES) {
  test(`Given ${name}, when cutCandidate runs, then there is no candidate`, () => {
    const sut = cutCandidate;

    const result = candidateOf(sut, records);

    assert.equal(result, null);
  });
}

const WITH_BENCH = IDS.toSpliced(IDS.indexOf('design'), 0, 'bench');
const WITH_BENCH_BEFORE_REVIEW = IDS.toSpliced(IDS.indexOf('review'), 0, 'bench');
const WITHOUT_DESIGN = IDS.filter((id) => id !== 'design');
const WITHOUT_PLANNING = IDS.filter((id) => id !== 'planning');
const WITHOUT_BRIEF_AFTER_WORKSPACE = IDS.filter((id) => id !== 'requirements' && id !== 'design');

const DROPPED_KEY_CASES = [
  ['the implementation slot', between('implementation'), IDS],
  ['the review slot', between('review'), IDS],
  ['the validation slot', between('validation'), IDS],
  ['planning, just before a slot', between('planning'), IDS],
  ['refactoring, just before a slot', between('refactoring'), IDS],
  ['decisions, just before a slot with no planning', between('decisions', WITHOUT_PLANNING), WITHOUT_PLANNING],
  ['an inserted phase just before a slot', between('bench', WITH_BENCH_BEFORE_REVIEW), WITH_BENCH_BEFORE_REVIEW],
  ['workspace, in the brief', between('workspace'), IDS],
  ['requirements, in the brief', between('requirements'), IDS],
  ['design, in the brief', between('design'), IDS],
  ['an inserted phase inside the brief', between('bench', WITH_BENCH), WITH_BENCH],
  ['requirements with no design phase', between('requirements', WITHOUT_DESIGN), WITHOUT_DESIGN],
  ['workspace with no requirements and no design', between('workspace', WITHOUT_BRIEF_AFTER_WORKSPACE), WITHOUT_BRIEF_AFTER_WORKSPACE],
  ['lessons already crossed', [...between('lessons'), 'BOUNDARY-CROSSED(lessons): joined'], IDS],
  ['lessons already passed', [...between('lessons'), 'BOUNDARY-PASSED(lessons): no offer'], IDS],
  ['lessons crossed, then started', [
    ...between('lessons'), 'BOUNDARY-CROSSED(lessons): joined', 'PHASE-START(lessons): 2026-10-27T09:00:00Z',
  ], IDS],
  ['review-c2 already crossed', inReview(findings(1), GREEN_GATE, 'BOUNDARY-CROSSED(review-c2): joined'), IDS],
  ['review-c2 crossed, then a note', inReview(
    findings(1), GREEN_GATE, 'BOUNDARY-CROSSED(review-c2): joined', 'NOTE: working',
  ), IDS],
];

for (const [name, records, ids] of DROPPED_KEY_CASES) {
  test(`Given a position on ${name}, when cutCandidate runs, then there is no candidate`, () => {
    const sut = cutCandidate;

    const result = candidateOf(sut, records, ids);

    assert.equal(result, null);
  });
}

const FROM_DECISIONS = IDS.slice(IDS.indexOf('decisions'));
const ENDING_IN_IMPLEMENTATION = [...IDS.slice(0, IDS.indexOf('review')), 'bench', 'report'];
const COMPACT_TO_THE_END = 'BOUNDARIES: compact before=implementation,end,end';

const KEPT_KEY_CASES = [
  [
    'a later cycle after a crossed review-c2',
    inReview(findings(1), GREEN_GATE, 'BOUNDARY-CROSSED(review-c2): joined', findings(2), GREEN_GATE),
    IDS,
    'review-c3',
  ],
  ['a note quoting a crossed record', [...between('lessons'), 'NOTE: saw BOUNDARY-CROSSED(lessons): joined'], IDS, 'lessons'],
  [
    'ids that start after the brief',
    [...between('decisions', FROM_DECISIONS), 'PHASE-START(decisions): 2026-10-27T09:00:00Z'],
    FROM_DECISIONS,
    'decisions',
  ],
  [
    'slots with no phase left after them',
    [COMPACT_TO_THE_END, ...doneBefore('bench', ENDING_IN_IMPLEMENTATION)],
    ENDING_IN_IMPLEMENTATION,
    'bench',
  ],
];

for (const [name, records, ids, expected] of KEPT_KEY_CASES) {
  test(`Given ${name}, when cutCandidate runs, then the position stays the candidate`, () => {
    const sut = cutCandidate;

    const result = candidateOf(sut, records, ids);

    assert.equal(result, expected);
  });
}

const SAMPLE_SIZE = 3000;
const SAMPLE_SEED = 20261223;
const SKIP_RATE = 0.15;
const MAX_TAIL = 5;
const STAMP = '2026-10-27T09:00:00Z';
const PHASE_KEY_RE = /^[a-z][a-z0-9-]*$/;
const CYCLE_KEY_RE = /^review-c(\d+)$/;

function randomIds(random) {
  const kept = IDS.filter(() => random() > SKIP_RATE);
  return kept.toSpliced(Math.floor(random() * (kept.length + 1)), 0, 'bench');
}

function walkedPrefix(ids, random) {
  const walked = ids.slice(0, Math.floor(random() * (ids.length + 1)));
  return walked.flatMap((id) => [`PHASE-START(${id}): ${STAMP}`, `PHASE-DONE(${id}): ok`]);
}

function randomRecord(ids, random) {
  const id = oneOf(ids, random);
  const cycle = 1 + Math.floor(random() * 3);
  return oneOf([
    `PHASE-START(${id}): ${STAMP}`,
    `PHASE-START(review): ${STAMP}`,
    `PHASE-DONE(${id}): ok`,
    findings(cycle),
    GREEN_GATE,
    'GATE(review): red',
    `BOUNDARY-CROSSED(${id}): joined`,
    `BOUNDARY-PASSED(review-c${cycle + 1}): no offer`,
    'NOTE: working',
  ], random);
}

function randomLedger(random) {
  const ids = randomIds(random);
  const mode = oneOf(['compact', 'compact', 'compact', 'split'], random);
  const slots = boundaryCuts(ids);
  const tail = Array.from({ length: Math.floor(random() * (MAX_TAIL + 1)) }, () => randomRecord(ids, random));
  const records = [`BOUNDARIES: ${mode} before=${slots.join(',')}`, ...walkedPrefix(ids, random), ...tail];
  return { ids, mode, slots, records };
}

function kindOf(key) {
  if (key === null) return 'none';
  return CYCLE_KEY_RE.test(key) ? 'cycle' : 'phase';
}

function highestCycle(records) {
  return Math.max(0, ...records.map((record) => Number(/^FINDINGS\(code\): c(\d+) /.exec(record)?.[1] ?? 0)));
}

function isSettled(key, records) {
  return records.some((record) => /^BOUNDARY-(?:CROSSED|PASSED)\(/.test(record) && record.includes(`(${key}):`));
}

function isFreePhase(key, { ids, slots }) {
  const isBeforeSlot = slots.includes(ids[ids.indexOf(key) + 1]);
  return ids.includes(key) && !slots.includes(key) && !isBeforeSlot;
}

function assertWellFormed(key, ledger) {
  const context = JSON.stringify({ key, records: ledger.records });
  if (ledger.mode === 'split') assert.equal(key, null, context);
  if (key === null) return;
  assert.match(key, PHASE_KEY_RE, context);
  assert.ok(!isSettled(key, ledger.records), context);
  const cycle = CYCLE_KEY_RE.exec(key);
  assert.ok(cycle ? Number(cycle[1]) > highestCycle(ledger.records) : isFreePhase(key, ledger), context);
}

test('Given seeded random ledgers, when cutCandidate runs, then every result is null, a free phase or a new cycle, never one already settled', () => {
  const sut = cutCandidate;
  const random = seeded(SAMPLE_SEED);
  const ledgers = Array.from({ length: SAMPLE_SIZE }, () => randomLedger(random));

  const result = ledgers.map((ledger) => candidateOf(sut, ledger.records, ledger.ids));

  result.forEach((key, index) => assertWellFormed(key, ledgers[index]));
  assert.deepEqual([...new Set(result.map(kindOf))].sort(), ['cycle', 'none', 'phase']);
});

const NOT_COMPACT_CASES = [
  ['no BOUNDARIES record', []],
  ['a split record', ['BOUNDARIES: split before=implementation,review,validation']],
  ['a note quoting the compact record', [`NOTE: the ledger said ${COMPACT}`]],
  ['the compact record with trailing text', [`${COMPACT} and more`]],
];

for (const [name, records] of NOT_COMPACT_CASES) {
  test(`Given ${name}, when cutCandidate runs, then there is no candidate`, () => {
    const sut = cutCandidate;

    const result = candidateOf(sut, [...records, ...doneBefore('decisions')]);

    assert.equal(result, null);
  });
}
