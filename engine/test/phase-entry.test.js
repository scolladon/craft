/**
 * In-process unit tests for the phase entry judgment. Views come from the real
 * ledger projection, so a row reads as the ledger that produces it.
 * Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePipeline } from '../src/descriptor.js';
import { hintsOf, judgeEntry } from '../src/phase-entry.js';
import { projectProgress } from '../src/run-progress.js';

const RUN_ID = 'demo';
const CALLER = 'aaaa1111';
const OTHER = 'bbbb2222';
const EFFECTIVE = 'demo resolve EFFECTIVE: design,decisions,planning';

const DEFAULT_PIPELINE = new URL('../../pipeline/default.yml', import.meta.url);
const LESSONS_ONLY = ['lessons'];
const WITH_RULINGS = ['lessons', 'rulings'];
const WITH_OWNER = ['lessons', 'rulings', 'owner'];
const EXPECTED_HINTS = {
  workspace: LESSONS_ONLY,
  requirements: WITH_OWNER,
  design: WITH_OWNER,
  decisions: WITH_RULINGS,
  planning: WITH_RULINGS,
  implementation: LESSONS_ONLY,
  review: LESSONS_ONLY,
  refactoring: LESSONS_ONLY,
  validation: LESSONS_ONLY,
  architecture: LESSONS_ONLY,
  documentation: LESSONS_ONLY,
  lessons: LESSONS_ONLY,
  'impact-triage': LESSONS_ONLY,
  propose: LESSONS_ONLY,
  integrate: LESSONS_ONLY,
};

function viewOf(...lines) {
  return projectProgress([EFFECTIVE, ...lines], RUN_ID);
}

test('Given every phase of the default pipeline, when hintsOf runs, then each gets its hints', () => {
  const sut = hintsOf;
  const phases = parsePipeline(readFileSync(DEFAULT_PIPELINE, 'utf8')).map(({ id }) => id);

  const result = Object.fromEntries(phases.map((phase) => [phase, sut(phase)]));

  assert.deepEqual(result, EXPECTED_HINTS);
});

for (const phase of ['my-phase', 'constructor']) {
  test(`Given the unknown phase ${phase}, when hintsOf runs, then it gets lessons only`, () => {
    const sut = hintsOf;

    const result = sut(phase);

    assert.deepEqual(result, LESSONS_ONLY);
  });
}

test('Given a phase that has not started, when judgeEntry runs, then it starts', () => {
  const sut = judgeEntry;
  const view = viewOf();

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'start' });
});

test('Given a phase in flight, when judgeEntry runs, then it resumes', () => {
  const sut = judgeEntry;
  const view = viewOf('demo design PHASE-START(design): 2026-12-25T10:00:00Z');

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'resume' });
});

for (const mode of ['compact', 'split']) {
  test(`Given a ${mode} boundary as the last record, when judgeEntry runs, then it refuses at the boundary`, () => {
    const sut = judgeEntry;
    const view = viewOf(`demo design BOUNDARY(planning): ${mode}`);

    const result = sut(view, 'planning', CALLER);

    assert.deepEqual(result, { kind: 'refused', reason: 'the run waits at the boundary before planning' });
  });
}

test('Given a closed phase, when judgeEntry runs, then it refuses as already closed', () => {
  const sut = judgeEntry;
  const view = viewOf('demo design PHASE-DONE(design): ok');

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'refused', reason: 'design is already closed' });
});

test('Given an auto-skipped phase, when judgeEntry runs, then it refuses as already closed', () => {
  const sut = judgeEntry;
  const view = viewOf('demo decisions auto-skip: decisions (none)');

  const result = sut(view, 'decisions', CALLER);

  assert.deepEqual(result, { kind: 'refused', reason: 'decisions is already closed' });
});

test('Given a run that another session holds, when judgeEntry runs, then it refuses for the session', () => {
  const sut = judgeEntry;
  const view = viewOf(`demo resolve SESSION: ${OTHER}`);

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'refused', reason: 'another session holds the run' });
});

test('Given a run that the caller session holds, when judgeEntry runs, then it starts', () => {
  const sut = judgeEntry;
  const view = viewOf(`demo resolve SESSION: ${CALLER}`);

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'start' });
});

test('Given a run held by a session and a caller with no id, when judgeEntry runs, then it refuses for the session', () => {
  const sut = judgeEntry;
  const view = viewOf(`demo resolve SESSION: ${OTHER}`);

  const result = sut(view, 'design', '');

  assert.deepEqual(result, { kind: 'refused', reason: 'another session holds the run' });
});

test('Given a run with an empty SESSION line, when judgeEntry runs, then it starts', () => {
  const sut = judgeEntry;
  const view = viewOf('demo resolve SESSION: ');

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'start' });
});

test('Given a phase outside the effective list, when judgeEntry runs, then the phase is unknown', () => {
  const sut = judgeEntry;
  const view = viewOf();

  const result = sut(view, 'review', CALLER);

  assert.deepEqual(result, { kind: 'unknown-phase', reason: 'review is not in the effective list of the run' });
});

test('Given a run held by the caller and a SESSION line of another phase, when judgeEntry runs, then it starts', () => {
  const sut = judgeEntry;
  const view = viewOf(`demo resolve SESSION: ${CALLER}`, `demo review SESSION: ${OTHER}`);

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'start' });
});

test('Given a run held by another session and a malformed SESSION line of another phase, when judgeEntry runs, then it refuses for the session', () => {
  const sut = judgeEntry;
  const view = viewOf(`demo resolve SESSION: ${OTHER}`, 'demo review SESSION: the id');

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'refused', reason: 'another session holds the run' });
});

test('Given a closed phase in a run that waits at a boundary, when judgeEntry runs, then the boundary reason wins', () => {
  const sut = judgeEntry;
  const view = viewOf('demo design PHASE-DONE(design): ok', 'demo design BOUNDARY(decisions): compact');

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'refused', reason: 'the run waits at the boundary before decisions' });
});

test('Given a closed phase in a run that another session holds, when judgeEntry runs, then the session reason wins', () => {
  const sut = judgeEntry;
  const view = viewOf(`demo resolve SESSION: ${OTHER}`, 'demo design PHASE-DONE(design): ok');

  const result = sut(view, 'design', CALLER);

  assert.deepEqual(result, { kind: 'refused', reason: 'another session holds the run' });
});

test('Given a run that waits and that another session holds, when judgeEntry runs, then the boundary reason wins', () => {
  const sut = judgeEntry;
  const view = viewOf(`demo resolve SESSION: ${OTHER}`, 'demo design BOUNDARY(decisions): split');

  const result = sut(view, 'decisions', CALLER);

  assert.deepEqual(result, { kind: 'refused', reason: 'the run waits at the boundary before decisions' });
});

test('Given a ledger with no effective list, when judgeEntry runs on an unseen phase, then it starts', () => {
  const sut = judgeEntry;
  const view = projectProgress(['demo design PHASE-DONE(design): ok'], RUN_ID);

  const result = sut(view, 'review', CALLER);

  assert.deepEqual(result, { kind: 'start' });
});
