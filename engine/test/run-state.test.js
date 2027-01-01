/**
 * In-process unit tests for the pure ledger→state derivation. No I/O beyond
 * reading the shared fixture ledgers as plain strings; the function under
 * test never touches the filesystem itself.
 * Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { deriveRunState } from '../src/run-state.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RUN_ID = 'demo';

const DEFAULT_IDS = [
  'workspace', 'design', 'decisions', 'planning', 'implementation',
  'review', 'refactoring', 'validation', 'documentation', 'propose', 'integrate',
];

const ARCHITECTURE_IDS = [
  'workspace', 'design', 'decisions', 'planning', 'implementation',
  'review', 'refactoring', 'validation', 'architecture', 'documentation', 'propose', 'integrate',
];

function makeResolution(ids, awaiting) {
  return {
    effective: ids.map((id) => ({ id })),
    gateDecisions: [{ phaseId: 'propose', awaitingHarnesses: awaiting }],
  };
}

function readFixture(name) {
  return readFileSync(join(HERE, 'fixtures', 'run-ledger', name), 'utf8').split('\n');
}

const DEFAULT_RESOLUTION = makeResolution(DEFAULT_IDS, ['validation']);
const ARCHITECTURE_RESOLUTION = makeResolution(ARCHITECTURE_IDS, ['validation', 'architecture']);

test('Given mid-review.md and the default resolution, when deriveRunState runs for demo, then completed, inFlight and next are the fixture expected values', () => {
  const sut = deriveRunState;

  const result = sut(readFixture('mid-review.md'), RUN_ID, DEFAULT_RESOLUTION);

  assert.equal(result.kind, 'state');
  assert.deepEqual(result.state.completed, ['workspace', 'design', 'decisions', 'planning', 'implementation']);
  assert.deepEqual(result.state.inFlight, [{ phase: 'review', since: '2026-09-22T10:40:00Z' }]);
  assert.equal(result.state.next, 'refactoring');
});

test('Given design-revision.md, when deriveRunState runs for demo, then design is in flight since its last start and absent from completed', () => {
  const sut = deriveRunState;

  const result = sut(readFixture('design-revision.md'), RUN_ID, DEFAULT_RESOLUTION);

  assert.deepEqual(result.state.completed, ['workspace', 'decisions']);
  assert.deepEqual(result.state.inFlight, [{ phase: 'design', since: '2026-09-22T10:30:00Z' }]);
  assert.equal(result.state.next, 'planning');
});

test('Given parallel.md, when deriveRunState runs for demo, then inFlight lists validation then documentation and next is propose', () => {
  const sut = deriveRunState;

  const result = sut(readFixture('parallel.md'), RUN_ID, DEFAULT_RESOLUTION);

  assert.deepEqual(result.state.inFlight, [
    { phase: 'validation', since: '2026-09-22T11:00:00Z' },
    { phase: 'documentation', since: '2026-09-22T11:02:00Z' },
  ]);
  assert.equal(result.state.next, 'propose');
});

const AWAITING_VALIDATION_LINE = 'demo resolve AWAITING(propose): validation';

const RELEASED_CASES = [
  ['an auto-skip marker', 'demo validation auto-skip: validation — evaluated unnecessary (no boundary change)'],
  ['an exact NO-OP(validation) marker', 'demo validation NO-OP(validation): released manually'],
  ['a green GATE(validation) marker', 'demo validation GATE(validation): green'],
];

for (const [title, line] of RELEASED_CASES) {
  test(`Given ${title}, when deriveRunState runs for demo, then awaitingHarnesses is empty`, () => {
    const sut = deriveRunState;

    const result = sut([AWAITING_VALIDATION_LINE, line], RUN_ID, DEFAULT_RESOLUTION);

    assert.deepEqual(result.state.awaitingHarnesses, []);
  });
}

const NOT_RELEASED_CASES = [
  ['a technique-scoped NO-OP(validation:sample-technique) marker', ['demo validation NO-OP(validation:sample-technique): declined']],
  ['an unrelated NO-OP(verify) marker', ['demo validation NO-OP(verify): no DoD declared']],
  ['a green GATE(validation) followed by a red one', ['demo validation GATE(validation): green', 'demo validation GATE(validation): red']],
  ['a DEFERRED record whose title quotes auto-skip: validation', ['demo review DEFERRED(skills/run/SKILL.md): I1 the row `auto-skip: validation` is evaluated before the wait']],
  ['a TRIAGED record whose rationale quotes auto-skip: validation', ['demo impact-triage TRIAGED(I1): reject — the auto-skip: validation row is already covered']],
  ['an auto-skip of decisions whose signal quotes auto-skip: validation', ['demo decisions auto-skip: decisions — evaluated unnecessary (unlike auto-skip: validation)']],
];

for (const [title, lines] of NOT_RELEASED_CASES) {
  test(`Given ${title}, when deriveRunState runs for demo, then awaitingHarnesses still holds validation`, () => {
    const sut = deriveRunState;

    const result = sut([AWAITING_VALIDATION_LINE, ...lines], RUN_ID, DEFAULT_RESOLUTION);

    assert.deepEqual(result.state.awaitingHarnesses, ['validation']);
  });
}

test('Given a record that quotes auto-skip: planning mid-text, when deriveRunState runs, then planning is not completed and stays next', () => {
  const sut = deriveRunState;
  const lines = [
    AWAITING_VALIDATION_LINE,
    'demo workspace PHASE-DONE(workspace): ready',
    'demo design PHASE-DONE(design): written',
    'demo decisions PHASE-DONE(decisions): ruled',
    'demo decisions DEFERRED(skills/run/SKILL.md): I1 the row `auto-skip: planning` fires early',
  ];

  const result = sut(lines, RUN_ID, DEFAULT_RESOLUTION);

  assert.deepEqual(result.state.completed, ['workspace', 'design', 'decisions']);
  assert.equal(result.state.next, 'planning');
});

test('Given a ledger awaiting validation and a resolution awaiting validation and architecture, when deriveRunState runs, then kind is awaiting-mismatch with both sets', () => {
  const sut = deriveRunState;

  const result = sut([AWAITING_VALIDATION_LINE], RUN_ID, makeResolution(DEFAULT_IDS, ['validation', 'architecture']));

  assert.deepEqual(result, { kind: 'awaiting-mismatch', ledger: ['validation'], resolution: ['validation', 'architecture'] });
});

test('Given a ledger awaiting two harnesses and a resolution awaiting a one-element subset of them, when deriveRunState runs, then it is still a mismatch', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve AWAITING(propose): validation,architecture'],
    RUN_ID,
    makeResolution(DEFAULT_IDS, ['validation']),
  );

  assert.deepEqual(result, {
    kind: 'awaiting-mismatch',
    ledger: ['validation', 'architecture'],
    resolution: ['validation'],
  });
});

test('Given a ledger and a resolution awaiting the same ids in a different order, when deriveRunState runs, then kind is state', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve AWAITING(propose): architecture, validation'],
    RUN_ID,
    makeResolution(ARCHITECTURE_IDS, ['validation', 'architecture']),
  );

  assert.equal(result.kind, 'state');
});

test('Given no AWAITING line and a non-empty resolved set, when deriveRunState runs, then kind is awaiting-mismatch with a null ledger side', () => {
  const sut = deriveRunState;

  const result = sut([], RUN_ID, DEFAULT_RESOLUTION);

  assert.deepEqual(result, { kind: 'awaiting-mismatch', ledger: null, resolution: ['validation'] });
});

test('Given no AWAITING line and an empty resolved set, when deriveRunState runs, then kind is state with a missing-AWAITING warning and no awaiting harnesses', () => {
  const sut = deriveRunState;

  const result = sut([], RUN_ID, makeResolution(DEFAULT_IDS, []));

  assert.equal(result.kind, 'state');
  assert.deepEqual(result.state.warnings, ['no AWAITING(propose) line for run demo']);
  assert.deepEqual(result.state.awaitingHarnesses, []);
});

test('Given mixed-runs.md, when deriveRunState runs for demo, then only demo lines count', () => {
  const sut = deriveRunState;

  const result = sut(readFixture('mixed-runs.md'), RUN_ID, DEFAULT_RESOLUTION);

  assert.deepEqual(result.state.completed, ['workspace', 'design']);
  assert.deepEqual(result.state.inFlight, [{ phase: 'decisions', since: '2026-09-22T10:15:00Z' }]);
  assert.equal(result.state.next, 'planning');
  assert.deepEqual(result.state.awaitingHarnesses, ['validation']);
});

test('Given mid-review.md, when deriveRunState runs for demo, then parts and findings hold the recorded entries', () => {
  const sut = deriveRunState;

  const result = sut(readFixture('mid-review.md'), RUN_ID, DEFAULT_RESOLUTION);

  assert.deepEqual(result.state.parts, [{ n: 1, sha: 'abc1234', size: 'pure-module', outcome: 'pass' }]);
  assert.deepEqual(result.state.findings, [
    { dimension: 'code', cycle: 1, path: '/tmp/craft-review.fixture/code.c1.json', count: 3 },
  ]);
});

test('Given two PART(1) lines with different outcomes, when deriveRunState runs, then the last one wins', () => {
  const sut = deriveRunState;

  const result = sut(
    [
      'demo implementation PART(1): abc1234 size=pure-module outcome=pass',
      'demo implementation PART(1): def5678 size=pure-module outcome=blocked',
    ],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.parts, [{ n: 1, sha: 'def5678', size: 'pure-module', outcome: 'blocked' }]);
});

test('Given a FINDINGS record whose path contains a space, when deriveRunState runs, then it adds a warning and no findings entry', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve AWAITING(propose): none', 'demo review FINDINGS(code): c1 /tmp/a b.json n=2'],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.findings, []);
  assert.deepEqual(result.state.warnings, ['malformed FINDINGS record: FINDINGS(code): c1 /tmp/a b.json n=2']);
});

test('Given a PHASE-START for a phase absent from effective, when deriveRunState runs, then it adds a warning and the phase is not in flight', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve AWAITING(propose): none', 'demo bench PHASE-START(bench): 2026-09-22T10:00:00Z'],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.inFlight, []);
  assert.deepEqual(result.state.warnings, ['phase bench is not in the effective pipeline']);
});

test('Given mid-validation.md and the enable-architecture resolution, when deriveRunState runs for demo, then next is propose, awaitingHarnesses is validation, and background holds the harness pid as a number', () => {
  const sut = deriveRunState;

  const result = sut(readFixture('mid-validation.md'), RUN_ID, ARCHITECTURE_RESOLUTION);

  assert.equal(result.kind, 'state');
  assert.equal(result.state.next, 'propose');
  assert.deepEqual(result.state.awaitingHarnesses, ['validation']);
  assert.deepEqual(result.state.background, [
    {
      phase: 'validation',
      technique: 'sample-technique',
      pid: 4242,
      out: '/tmp/craft-validation.fixture/out',
      spec: '/tmp/craft-validation.fixture/spec',
    },
  ]);
});

const MALFORMED_TIMELINE_RECORDS = [
  {
    label: 'a PHASE-START whose timestamp holds a space',
    line: 'demo design PHASE-START(design): 2026-09-22 10:05:00',
    warning: 'malformed PHASE-START record: PHASE-START(design): 2026-09-22 10:05:00',
  },
  {
    label: 'a PHASE-DONE with no outcome separator',
    line: 'demo review PHASE-DONE(review):',
    warning: 'malformed PHASE-DONE record: PHASE-DONE(review):',
  },
];

for (const { label, line, warning } of MALFORMED_TIMELINE_RECORDS) {
  test(`Given ${label}, when deriveRunState runs, then it adds exactly one malformed-record warning`, () => {
    const sut = deriveRunState;

    const result = sut(['demo resolve AWAITING(propose): none', line], RUN_ID, makeResolution(DEFAULT_IDS, []));

    assert.deepEqual(result.state.warnings, [warning]);
  });
}

test('Given FINDINGS and HARNESS-BG ids outside the lowercase slug charset, when deriveRunState runs, then both are collected without a warning', () => {
  const sut = deriveRunState;

  const result = sut(
    [
      'demo resolve AWAITING(propose): none',
      'demo review FINDINGS(Code_Style): c1 /tmp/code.c1.json n=2',
      'demo validation HARNESS-BG(validation:sample_technique): pid=42 out=/tmp/out.log spec=none',
    ],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.equal(result.state.findings.length, 1);
  assert.equal(result.state.findings[0].dimension, 'Code_Style');
  assert.equal(result.state.background.length, 1);
  assert.deepEqual(result.state.warnings, []);
});

test('Given an AWAITING line of "none" with a trailing space, when deriveRunState runs against an empty resolved set, then it is not a mismatch', () => {
  const sut = deriveRunState;

  const result = sut(['demo resolve AWAITING(propose): none '], RUN_ID, makeResolution(DEFAULT_IDS, []));

  assert.equal(result.kind, 'state');
});

test('Given an AWAITING list with a trailing comma, when deriveRunState runs, then the empty id is dropped', () => {
  const sut = deriveRunState;

  const result = sut(['demo resolve AWAITING(propose): validation,'], RUN_ID, makeResolution(DEFAULT_IDS, ['validation']));

  assert.equal(result.kind, 'state');
  assert.deepEqual(result.state.awaitingHarnesses, ['validation']);
});

// ── LINE_RE anchoring: a line reaching parseRecord's regex must match in full ──

test('Given a ledger line with leading whitespace before the run id, when deriveRunState runs, then the line is rejected, not parsed from its first non-space token', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve AWAITING(propose): none', ' demo workspace PHASE-START(workspace): 2026-09-22T10:00:00Z'],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.inFlight, []);
  assert.deepEqual(result.state.completed, []);
});

test('Given a ledger line carrying an embedded newline after its record, when deriveRunState runs, then the whole line is rejected, not matched up to the newline', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve AWAITING(propose): none', 'demo workspace PHASE-START(workspace): 2026-09-22T10:00:00Z\nEXTRA'],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.inFlight, []);
  assert.deepEqual(result.state.completed, []);
});

// ── AWAITING_RE anchoring: the token must open the record, not merely appear in it ──

test('Given an AWAITING(propose) token that is not at the start of its record, when deriveRunState runs, then it is not recognized as the run\'s awaiting line', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve junk AWAITING(propose): validation'],
    RUN_ID,
    makeResolution(DEFAULT_IDS, ['validation']),
  );

  assert.deepEqual(result, { kind: 'awaiting-mismatch', ledger: null, resolution: ['validation'] });
});

// ── PART_RE anchoring and digit width ──

test('Given a PART record with trailing content after its outcome, when deriveRunState runs, then it is rejected as malformed, not matched up to the outcome', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve AWAITING(propose): none', 'demo implementation PART(1): abc1234 size=pure-module outcome=pass extra'],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.parts, []);
  assert.deepEqual(result.state.warnings, [
    'malformed PART record: PART(1): abc1234 size=pure-module outcome=pass extra',
  ]);
});

test('Given a malformed PART prefix followed by a well-formed PART record later in the same string, when deriveRunState runs, then the whole record is rejected, not salvaged from its later match', () => {
  const sut = deriveRunState;

  const result = sut(
    [
      'demo resolve AWAITING(propose): none',
      'demo implementation PART(x): abc1234 size=pure-module outcome=pass PART(1): def5678 size=pure-module outcome=pass',
    ],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.parts, []);
  assert.equal(result.state.warnings.length, 1);
});

test('Given a PART record with a two-digit part number, when deriveRunState runs, then parts[0].n is the full number, not just its first digit', () => {
  const sut = deriveRunState;

  const result = sut(
    ['demo resolve AWAITING(propose): none', 'demo implementation PART(12): abc1234 size=pure-module outcome=pass'],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.parts, [{ n: 12, sha: 'abc1234', size: 'pure-module', outcome: 'pass' }]);
});

// ── lastPartPerNumber sorts ascending, not just deduplicates ──

test('Given PART records for three different part numbers submitted out of order, when deriveRunState runs, then parts sort ascending by number', () => {
  const sut = deriveRunState;

  const result = sut(
    [
      'demo implementation PART(3): abc1234 size=pure-module outcome=pass',
      'demo implementation PART(1): def5678 size=pure-module outcome=pass',
      'demo implementation PART(2): fed4321 size=pure-module outcome=pass',
    ],
    RUN_ID,
    makeResolution(DEFAULT_IDS, []),
  );

  assert.deepEqual(result.state.parts.map((part) => part.n), [1, 2, 3]);
});

// ── checkMalformedPrefixes: the AWAITING(propose) prefix check itself ──

test('Given a malformed AWAITING(propose) record whose paren content is not "propose", when deriveRunState runs, then it adds a malformed AWAITING(propose) warning', () => {
  const sut = deriveRunState;

  const result = sut(['demo resolve AWAITING(something): x'], RUN_ID, makeResolution(DEFAULT_IDS, []));

  assert.equal(result.kind, 'state');
  assert.ok(
    result.state.warnings.includes('malformed AWAITING(propose) record: AWAITING(something): x'),
    `expected a malformed AWAITING(propose) warning, got: ${JSON.stringify(result.state.warnings)}`,
  );
});

// ── resolvedAwaiting: gateDecisions lookup edge cases ──

test('Given a resolution with no gateDecisions field, when deriveRunState runs, then it resolves to no awaiting harnesses without throwing', () => {
  const sut = deriveRunState;
  const resolution = { effective: DEFAULT_IDS.map((id) => ({ id })) };

  const result = sut([], RUN_ID, resolution);

  assert.equal(result.kind, 'state');
  assert.deepEqual(result.state.awaitingHarnesses, []);
});

test('Given gateDecisions with no propose entry, when deriveRunState runs, then it resolves to no awaiting harnesses without throwing', () => {
  const sut = deriveRunState;
  const resolution = {
    effective: DEFAULT_IDS.map((id) => ({ id })),
    gateDecisions: [{ phaseId: 'review', awaitingHarnesses: ['decoy'] }],
  };

  const result = sut([], RUN_ID, resolution);

  assert.equal(result.kind, 'state');
  assert.deepEqual(result.state.awaitingHarnesses, []);
});

test('Given gateDecisions with a non-propose entry listed before the propose entry, when deriveRunState runs, then only the propose entry\'s awaitingHarnesses is used', () => {
  const sut = deriveRunState;
  const resolution = {
    effective: DEFAULT_IDS.map((id) => ({ id })),
    gateDecisions: [
      { phaseId: 'review', awaitingHarnesses: ['decoy'] },
      { phaseId: 'propose', awaitingHarnesses: ['validation'] },
    ],
  };

  const result = sut(['demo resolve AWAITING(propose): validation'], RUN_ID, resolution);

  assert.equal(result.kind, 'state');
});

test('Given a propose gate decision with no awaitingHarnesses field, when deriveRunState runs against a ledger with no AWAITING line, then it resolves to no awaiting harnesses, not a mismatch', () => {
  const sut = deriveRunState;
  const resolution = {
    effective: DEFAULT_IDS.map((id) => ({ id })),
    gateDecisions: [{ phaseId: 'propose' }],
  };

  const result = sut([], RUN_ID, resolution);

  assert.equal(result.kind, 'state');
  assert.deepEqual(result.state.warnings, ['no AWAITING(propose) line for run demo']);
});

test('Given planning-no-op.md, when deriveRunState runs for demo, then planning and implementation complete and review is next with no parts and no warnings', () => {
  const sut = deriveRunState;

  const result = sut(readFixture('planning-no-op.md'), RUN_ID, DEFAULT_RESOLUTION);

  assert.equal(result.kind, 'state');
  assert.deepEqual(result.state.completed, ['workspace', 'design', 'decisions', 'planning', 'implementation']);
  assert.deepEqual(result.state.inFlight, []);
  assert.equal(result.state.next, 'review');
  assert.deepEqual(result.state.awaitingHarnesses, ['validation']);
  assert.deepEqual(result.state.parts, []);
  assert.deepEqual(result.state.warnings, []);
});

const IMPLEMENTATION_START_RECORD = 'PHASE-START(implementation)';

test('Given planning-no-op.md cut after PHASE-START(implementation), when deriveRunState runs for demo, then implementation is in flight and review is next', () => {
  const sut = deriveRunState;
  const lines = readFixture('planning-no-op.md');
  const cut = lines.findIndex((line) => line.includes(IMPLEMENTATION_START_RECORD));

  const result = sut(lines.slice(0, cut + 1), RUN_ID, DEFAULT_RESOLUTION);

  assert.deepEqual(result.state.completed, ['workspace', 'design', 'decisions', 'planning']);
  assert.deepEqual(result.state.inFlight, [{ phase: 'implementation', since: '2026-10-18T10:12:00Z' }]);
  assert.equal(result.state.next, 'review');
  assert.deepEqual(result.state.warnings, []);
});

test('Given DEFERRED, TRIAGED and FILED lines and impact-triage in effective, when deriveRunState runs, then warnings is empty and impact-triage is in flight', () => {
  const sut = deriveRunState;

  const result = sut(
    [
      'demo resolve AWAITING(propose): validation',
      'demo review DEFERRED(engine/src/run-state.js): I1 stale doc',
      'demo impact-triage PHASE-START(impact-triage): 2026-10-26T10:00:00Z',
      'demo impact-triage TRIAGED(I1): backlog:ready — reproduced at HEAD',
      'demo impact-triage FILED(engine/src/run-state.js): I1 stale doc — not folded: out of scope',
    ],
    RUN_ID,
    makeResolution([...DEFAULT_IDS.slice(0, -2), 'impact-triage', 'propose', 'integrate'], ['validation']),
  );

  assert.deepEqual(result.state.warnings, []);
  assert.deepEqual(result.state.inFlight.map((entry) => entry.phase), ['impact-triage']);
});

test('Given with-effective.md, when deriveRunState runs with and without its EFFECTIVE line, then both states are deep-equal', () => {
  const sut = deriveRunState;
  const lines = readFixture('with-effective.md');
  const withoutEffective = lines.filter((line) => !line.includes('EFFECTIVE:'));
  const resolution = makeResolution(
    ['workspace', 'design', 'decisions', 'planning', 'implementation', 'review', 'validation', 'propose', 'integrate'],
    ['validation'],
  );

  const result = sut(lines, RUN_ID, resolution);

  assert.deepEqual(result, sut(withoutEffective, RUN_ID, resolution));
});

const BOUNDARY_LINE = 'demo implementation BOUNDARY(implementation): compact';
const NO_AWAITING_RESOLUTION = makeResolution(DEFAULT_IDS, []);

test('Given a ledger whose last record is a compact boundary, when deriveRunState runs, then pendingBoundary holds the next phase and the mode', () => {
  const sut = deriveRunState;

  const result = sut([BOUNDARY_LINE], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.pendingBoundary, { next: 'implementation', mode: 'compact' });
});

test('Given a boundary followed by BOUNDARY-CROSSED, when deriveRunState runs, then pendingBoundary is null', () => {
  const sut = deriveRunState;

  const result = sut([BOUNDARY_LINE, 'demo implementation BOUNDARY-CROSSED(implementation): joined'], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.equal(result.state.pendingBoundary, null);
});

test('Given a boundary followed by a PHASE-START record, when deriveRunState runs, then pendingBoundary is null', () => {
  const sut = deriveRunState;

  const result = sut([BOUNDARY_LINE, 'demo implementation PHASE-START(implementation): 2026-09-22T10:00:00Z'], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.equal(result.state.pendingBoundary, null);
});

test('Given a split boundary followed by a line of another run, when deriveRunState runs, then the boundary is still pending', () => {
  const lines = ['demo review BOUNDARY(review): split', 'other review PHASE-START(review): 2026-09-22T10:00:00Z'];
  const sut = deriveRunState;

  const result = sut(lines, RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.pendingBoundary, { next: 'review', mode: 'split' });
});

test('Given a last record BOUNDARY(review): continue, when deriveRunState runs, then pendingBoundary is null and a warning names the record', () => {
  const sut = deriveRunState;

  const result = sut(['demo review BOUNDARY(review): continue'], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.equal(result.state.pendingBoundary, null);
  assert.ok(result.state.warnings.includes('malformed BOUNDARY record: BOUNDARY(review): continue'));
});

test('Given a cut between two review cycles, when deriveRunState runs, then the cycle key is the pending boundary and review stays in flight', () => {
  const sut = deriveRunState;
  const beforeReview = DEFAULT_IDS.slice(0, DEFAULT_IDS.indexOf('review'));
  const lines = [
    'demo resolve AWAITING(propose): none',
    ...beforeReview.map((id) => `demo ${id} PHASE-DONE(${id}): ok`),
    'demo review PHASE-START(review): 2026-10-27T09:00:00Z',
    'demo review FINDINGS(code): c1 /x/code.c1.json n=1',
    'demo review GATE(review): green',
    'demo review-c2 CYCLE(review): c2 dims=code since=abc1234',
    'demo review-c2 BOUNDARY(review-c2): compact',
  ];

  const result = sut(lines, RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.pendingBoundary, { next: 'review-c2', mode: 'compact' });
  assert.deepEqual(result.state.inFlight.map((entry) => entry.phase), ['review']);
  assert.equal(result.state.next, 'refactoring');
  assert.deepEqual(result.state.warnings, []);
});

const SESSION_8 = 'a1b2c3d4';
const SESSION_64 = 'f'.repeat(64);

function sessionLine(id) {
  return `demo resolve SESSION: ${id}`;
}

test('Given SESSION lines of 8 and 64 characters, when deriveRunState runs, then both ids are kept in ledger order and the last is lastSession', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8), sessionLine(SESSION_64)], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.sessions, [SESSION_8, SESSION_64]);
  assert.equal(result.state.lastSession, SESSION_64);
});

const MALFORMED_SESSION_CASES = [
  ['7 characters', 'a'.repeat(7)],
  ['65 characters', 'a'.repeat(65)],
  ['an uppercase letter', 'A1b2c3d4'],
  ['a leading dash', '-1b2c3d4e'],
  ['a repeated SESSION prefix', 'SESSION: a1b2c3d4'],
];

for (const [title, id] of MALFORMED_SESSION_CASES) {
  test(`Given a SESSION id with ${title}, when deriveRunState runs, then it is dropped and a warning names the record`, () => {
    const sut = deriveRunState;

    const result = sut([sessionLine(SESSION_8), sessionLine(id)], RUN_ID, NO_AWAITING_RESOLUTION);

    assert.deepEqual(result.state.sessions, [SESSION_8]);
    assert.ok(result.state.warnings.includes(`malformed SESSION record: SESSION: ${id}`));
  });
}

test('Given no SESSION line, when deriveRunState runs, then sessions is empty and lastSession is null', () => {
  const sut = deriveRunState;

  const result = sut([], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.sessions, []);
  assert.equal(result.state.lastSession, null);
});

test('Given a valid SESSION line then a malformed one, when deriveRunState runs, then lastSession is null', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8), sessionLine('A1b2c3d4')], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.equal(result.state.lastSession, null);
});

test('Given a malformed SESSION line then a valid one, when deriveRunState runs, then lastSession is the valid id', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine('A1b2c3d4'), sessionLine(SESSION_8)], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.equal(result.state.lastSession, SESSION_8);
});

const hasSessionWarning = (warnings) => warnings.some((warning) => warning.startsWith('malformed SESSION'));

test('Given one SESSION line with an empty id, when deriveRunState runs, then sessions is empty, lastSession is null and no SESSION warning is given', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine('')], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.sessions, []);
  assert.equal(result.state.lastSession, null);
  assert.equal(hasSessionWarning(result.state.warnings), false);
});

test('Given a valid SESSION line then one with an empty id, when deriveRunState runs, then lastSession is null, the valid id is kept and no SESSION warning is given', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8), sessionLine('')], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.equal(result.state.lastSession, null);
  assert.deepEqual(result.state.sessions, [SESSION_8]);
  assert.equal(hasSessionWarning(result.state.warnings), false);
});

test('Given a SESSION record without its trailing space, when deriveRunState runs, then a warning names the record', () => {
  const sut = deriveRunState;

  const result = sut(['demo resolve SESSION:'], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.ok(result.state.warnings.includes('malformed SESSION record: SESSION:'));
});

function forgedSessionLine(id) {
  return `demo review SESSION: ${id}`;
}

test('Given a SESSION line of another phase after the holder, when deriveRunState runs, then only the resolve id is kept', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8), forgedSessionLine(SESSION_64)], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.sessions, [SESSION_8]);
  assert.equal(result.state.lastSession, SESSION_8);
});

test('Given a SESSION line of another phase and none of phase resolve, when deriveRunState runs, then sessions is empty and lastSession is null', () => {
  const sut = deriveRunState;

  const result = sut([forgedSessionLine(SESSION_64)], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.sessions, []);
  assert.equal(result.state.lastSession, null);
});

test('Given a malformed SESSION line of another phase after the holder, when deriveRunState runs, then the holder is unchanged', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8), forgedSessionLine('the id')], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.equal(result.state.lastSession, SESSION_8);
});

test('Given a resolve record that is no SESSION line after the holder, when deriveRunState runs, then the holder is unchanged', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8), 'demo resolve RESOLVE: none'], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(result.state.sessions, [SESSION_8]);
  assert.equal(result.state.lastSession, SESSION_8);
});

const sessionWarnings = (warnings) => warnings.filter((warning) => warning.includes('SESSION record'));

test('Given a SESSION line of another phase, when deriveRunState runs, then a warning says it is ignored', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8), forgedSessionLine(SESSION_64)], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(sessionWarnings(result.state.warnings), [`ignored SESSION record of phase review: SESSION: ${SESSION_64}`]);
});

test('Given a SESSION line with an empty id under another phase, when deriveRunState runs, then the holder is unchanged and a warning says it is ignored', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8), forgedSessionLine('')], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.equal(result.state.lastSession, SESSION_8);
  assert.deepEqual(sessionWarnings(result.state.warnings), ['ignored SESSION record of phase review: SESSION: ']);
});

test('Given a malformed SESSION line of another phase, when deriveRunState runs, then it is only reported as malformed', () => {
  const sut = deriveRunState;

  const result = sut([forgedSessionLine('the id')], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(sessionWarnings(result.state.warnings), ['malformed SESSION record: SESSION: the id']);
});

test('Given a SESSION line of phase resolve, when deriveRunState runs, then no SESSION warning is given', () => {
  const sut = deriveRunState;

  const result = sut([sessionLine(SESSION_8)], RUN_ID, NO_AWAITING_RESOLUTION);

  assert.deepEqual(sessionWarnings(result.state.warnings), []);
});

for (const separator of ['\u2028', '\u2029']) {
  test(`Given a PHASE-DONE outcome holding the code point ${separator.codePointAt(0).toString(16)}, when deriveRunState runs, then the phase still completes`, () => {
    const lines = [
      'demo resolve AWAITING(propose): validation',
      'demo workspace PHASE-START(workspace): 2026-09-22T10:00:00Z',
      `demo workspace PHASE-DONE(workspace): worktree${separator}ready`,
    ];
    const sut = deriveRunState;

    const result = sut(lines, RUN_ID, DEFAULT_RESOLUTION);

    assert.deepEqual(result.state.completed, ['workspace']);
  });
}
