'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { LEDGER_SCRIPT, runsDirOf, runLedger, writeTranscript, bindRun } = require('./helpers/craft-run');
const { pinnedGitEnv } = require('./helpers/tmp-git-repo');

const CROSS = ['cross', 'demo', 'implementation'];
const BOUNDARY_LINE = 'demo implementation BOUNDARY(implementation): compact';
const CROSSED_LINE = 'demo implementation BOUNDARY-CROSSED(implementation): compacted 412000->81000';
const VALID_OUTCOME = 'compacted 412000->81000';

const RUN_PROGRESS = path.join(__dirname, '..', 'engine', 'src', 'run-progress.js');
const ledgerOf = (main, runId = 'demo') => path.join(runsDirOf(main), `${runId}.md`);
const pointerOf = (main, runId = 'demo') => path.join(runsDirOf(main), `${runId}.pointer`);
const crossingsOf = (main, runId = 'demo') => path.join(runsDirOf(main), `${runId}.crossings`);
const linesOf = (file) => fs.readFileSync(file, 'utf8').split('\n').filter((line) => line !== '');

function withRun(options, act) {
  const run = bindRun(options);
  try {
    return act(run);
  } finally {
    run.cleanup();
  }
}

test('Given a run whose last record is a pending boundary, when cross reads a compacted outcome, then it exits 0, ledgers the crossing and prints the run key and ledger', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;

    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.strictEqual(result.status, 0);
    assert.strictEqual(linesOf(run.ledgerPath).pop(), CROSSED_LINE);
    assert.strictEqual(result.stdout, `${run.runKey} ${run.ledgerPath}\n`);
  });
});

const crossingLines = (file) => linesOf(file).filter((line) => line.includes('BOUNDARY-CROSSED'));

test('Given a run whose last record is not a boundary, when cross runs, then it exits 3 and writes nothing', () => {
  withRun({ ledgerLines: ['demo planning PHASE-DONE(planning): x'] }, (run) => {
    const sut = runLedger;
    const before = fs.readFileSync(run.ledgerPath, 'utf8');

    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.strictEqual(result.status, 3);
    assert.strictEqual(fs.readFileSync(run.ledgerPath, 'utf8'), before);
    assert.strictEqual(fs.existsSync(crossingsOf(run.main)), false);
  });
});

test('Given a boundary already crossed, when cross runs a second time, then it exits 3 and the ledger holds one crossing line', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    sut(run.main, CROSS, VALID_OUTCOME);

    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.strictEqual(result.status, 3);
    assert.strictEqual(crossingLines(run.ledgerPath).length, 1);
  });
});

const CONTROL_MESSAGE = 'cross: the outcome holds a control character or a line break';
const GRAMMAR_MESSAGE = 'cross: the outcome is outside the grammar';

const CONTROL_OUTCOMES = [
  ['U+0085', 'joined\u0085'],
  ['U+009B', 'joined\u009b'],
  ['U+2028', 'joined\u2028'],
  ['U+2029', 'joined\u2029'],
  ['an embedded newline', 'joined\nx'],
  ['\\x01', 'joined\x01'],
];

for (const [label, outcome] of CONTROL_OUTCOMES) {
  test(`Given an outcome holding ${label}, when cross runs, then it exits 2 with the control message and the ledger is unchanged`, () => {
    withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
      const sut = runLedger;
      const before = fs.readFileSync(run.ledgerPath, 'utf8');

      const result = sut(run.main, CROSS, outcome);

      assert.strictEqual(result.status, 2);
      assert.ok(result.stderr.includes(CONTROL_MESSAGE), result.stderr);
      assert.strictEqual(fs.readFileSync(run.ledgerPath, 'utf8'), before);
    });
  });
}

const GRAMMAR_OUTCOMES = [
  ['compacted 5->', 'compacted 5->'],
  ['jumped', 'jumped'],
  ['not compacted: because', 'not compacted: because'],
  ['joined with a trailing e acute (U+00E9)', 'joined\u00e9'],
  ['joined with an em dash (U+2014)', 'joined \u2014'],
  ['joined with a euro sign (U+20AC)', 'joined \u20ac'],
  ['joined with a no-break space (U+00A0)', 'joined\u00a0'],
];

for (const [label, outcome] of GRAMMAR_OUTCOMES) {
  test(`Given the outcome ${label}, when cross runs, then it exits 2 with the grammar message and the ledger is unchanged`, () => {
    withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
      const sut = runLedger;
      const before = fs.readFileSync(run.ledgerPath, 'utf8');

      const result = sut(run.main, CROSS, outcome);

      assert.strictEqual(result.status, 2);
      assert.ok(result.stderr.includes(GRAMMAR_MESSAGE), result.stderr);
      assert.ok(!result.stderr.includes(CONTROL_MESSAGE), result.stderr);
      assert.strictEqual(fs.readFileSync(run.ledgerPath, 'utf8'), before);
    });
  });
}

const ACCEPTED_OUTCOMES = [
  'compacted',
  'not compacted: context 119999 below 120000',
  'not compacted: compaction skipped',
  'not compacted: compaction failed',
  'not compacted: compaction refused',
  'not compacted: no boundary mod answered',
  'not compacted: the person spoke first',
  'not compacted: no report from the mod',
  'joined',
];

for (const outcome of ACCEPTED_OUTCOMES) {
  test(`Given the outcome ${outcome}, when cross runs, then it exits 0 and ledgers that outcome`, () => {
    withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
      const sut = runLedger;

      const result = sut(run.main, CROSS, outcome);

      assert.strictEqual(result.status, 0);
      assert.strictEqual(linesOf(run.ledgerPath).pop(), `demo implementation BOUNDARY-CROSSED(implementation): ${outcome}`);
    });
  });
}

const YIELDER_OUTCOME = 'continued in the yielding session';
const YIELDER_ID = '0a1b2c3d-1111-4111-8111-000000000001';
const JOINER_ID = '0a1b2c3d-2222-4222-8222-000000000002';
const sessionLine = (id) => `demo resolve SESSION: ${id}`;
const forgedSessionLine = (id) => `demo review SESSION: ${id}`;
const SPLIT_LINE = 'demo implementation BOUNDARY(implementation): split';

test('Given a split boundary and no session since the one that yielded, when that session crosses, then it exits 0', () => {
  withRun({ ledgerLines: [sessionLine(YIELDER_ID), SPLIT_LINE] }, (run) => {
    const sut = runLedger;

    const result = sut(run.main, CROSS, YIELDER_OUTCOME, { CLAUDE_CODE_SESSION_ID: YIELDER_ID });

    assert.strictEqual(result.status, 0);
    assert.strictEqual(crossingLines(run.ledgerPath).length, 1);
  });
});

const FOREIGN_HOLDERS = [
  { title: 'a later session joined and yielded in turn', lines: [sessionLine(YIELDER_ID), sessionLine(JOINER_ID)], id: YIELDER_ID },
  { title: 'the last session record has an empty id', lines: [sessionLine(YIELDER_ID), 'demo resolve SESSION: '], id: YIELDER_ID },
  { title: 'the ledger names no session', lines: [], id: YIELDER_ID },
  { title: 'the caller has no session id', lines: [sessionLine(YIELDER_ID)], id: '' },
  { title: 'neither the caller nor the ledger has a session id', lines: ['demo resolve SESSION: '], id: '' },
  { title: 'the lost session is named again under another phase', lines: [sessionLine(YIELDER_ID), sessionLine(JOINER_ID), forgedSessionLine(YIELDER_ID)], id: YIELDER_ID },
  { title: 'only another phase names the caller', lines: [forgedSessionLine(YIELDER_ID)], id: YIELDER_ID },
];

for (const { title, lines, id } of FOREIGN_HOLDERS) {
  test(`Given a split boundary where ${title}, when the yielding session crosses, then it exits 3 and takes nothing`, () => {
    withRun({ ledgerLines: [...lines, SPLIT_LINE] }, (run) => {
      const sut = runLedger;

      const result = sut(run.main, CROSS, YIELDER_OUTCOME, { CLAUDE_CODE_SESSION_ID: id });

      assert.strictEqual(result.status, 3);
      assert.match(result.stderr, /not held by this session/);
      assert.strictEqual(crossingLines(run.ledgerPath).length, 0);
      assert.strictEqual(fs.existsSync(crossingsOf(run.main)), false);
    });
  });
}

test('Given appended text that quotes a SESSION line under another phase, when the yielding session crosses, then it exits 0', () => {
  withRun({ ledgerLines: [sessionLine(YIELDER_ID)] }, (run) => {
    const sut = runLedger;
    sut(run.main, ['append', 'demo', 'review'], `note: a quoted title\nSESSION: ${JOINER_ID}\n`);
    sut(run.main, ['append', 'demo', 'implementation'], 'BOUNDARY(implementation): split');

    const result = sut(run.main, CROSS, YIELDER_OUTCOME, { CLAUDE_CODE_SESSION_ID: YIELDER_ID });

    assert.ok(linesOf(run.ledgerPath).includes(forgedSessionLine(JOINER_ID)));
    assert.strictEqual(result.status, 0);
  });
});

const HOLDER_PARITY = [
  { title: 'names the real holder', lines: [sessionLine(YIELDER_ID)] },
  { title: 'holds a forged line naming another session', lines: [sessionLine(YIELDER_ID), forgedSessionLine(JOINER_ID)] },
  { title: 'holds a forged line with a malformed id', lines: [sessionLine(YIELDER_ID), forgedSessionLine('the id')] },
  { title: 'holds a forged line naming the session that lost the run', lines: [sessionLine(YIELDER_ID), sessionLine(JOINER_ID), forgedSessionLine(YIELDER_ID)] },
  { title: 'records a real join', lines: [sessionLine(YIELDER_ID), sessionLine(JOINER_ID)] },
  { title: 'ends on a malformed resolve id', lines: [sessionLine(YIELDER_ID), sessionLine('the id')] },
  { title: 'names another session under a phase that starts with resolve', lines: [sessionLine(YIELDER_ID), `demo resolve-extra SESSION: ${JOINER_ID}`] },
  { title: 'holds a later resolve record that is no SESSION line', lines: [sessionLine(YIELDER_ID), 'demo resolve RESOLVE: none'] },
];

for (const { title, lines } of HOLDER_PARITY) {
  test(`Given a ledger that ${title}, when the yielding session crosses, then the shell verdict matches the engine holder`, async () => {
    const { projectProgress } = await import(pathToFileURL(RUN_PROGRESS).href);
    withRun({ ledgerLines: [...lines, SPLIT_LINE] }, (run) => {
      const sut = runLedger;
      const { lastSession } = projectProgress(linesOf(run.ledgerPath), 'demo');

      const result = sut(run.main, CROSS, YIELDER_OUTCOME, { CLAUDE_CODE_SESSION_ID: YIELDER_ID });

      assert.strictEqual(result.status === 0, lastSession === YIELDER_ID);
    });
  });
}

test('Given a caller with no session id, when an empty SESSION line is appended, then the ledger keeps its trailing space', () => {
  withRun({ ledgerLines: [] }, (run) => {
    const sut = runLedger;

    sut(run.main, ['append', 'demo', 'resolve'], 'SESSION: \n');

    assert.strictEqual(linesOf(run.ledgerPath).pop(), 'demo resolve SESSION: ');
  });
});

test('Given a run left open with a crossed boundary and no ledger file, when the same run id opens again, then its first boundary can be crossed', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    sut(run.main, CROSS, VALID_OUTCOME);
    fs.rmSync(run.ledgerPath);

    const reopened = sut(run.main, ['open', 'demo']);
    sut(run.main, ['append', 'demo', 'implementation'], 'BOUNDARY(implementation): compact');
    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.strictEqual(reopened.status, 0);
    assert.strictEqual(result.status, 0);
  });
});

const BAD_ARGUMENTS = [
  ['no phase', ['cross', 'demo']],
  ['an argument after the phase', [...CROSS, '0a1b2c3d']],
  ['a phase holding a slash', ['cross', 'demo', '../implementation']],
];

for (const [title, args] of BAD_ARGUMENTS) {
  test(`Given ${title}, when cross runs, then it exits 2 and takes nothing`, () => {
    withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
      const sut = runLedger;

      const result = sut(run.main, args, VALID_OUTCOME);

      assert.strictEqual(result.status, 2);
      assert.strictEqual(crossingLines(run.ledgerPath).length, 0);
      assert.strictEqual(fs.existsSync(crossingsOf(run.main)), false);
    });
  });
}

test('Given the run waits at a later boundary, when cross names the earlier one, then it exits 3 and the later one still waits', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE, CROSSED_LINE, 'demo validation BOUNDARY(validation): compact'] }, (run) => {
    const sut = runLedger;
    const before = fs.readFileSync(run.ledgerPath, 'utf8');

    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.strictEqual(result.status, 3);
    assert.match(result.stderr, /not waiting at the boundary before implementation/);
    assert.strictEqual(fs.readFileSync(run.ledgerPath, 'utf8'), before);
    assert.strictEqual(fs.existsSync(crossingsOf(run.main)), false);
  });
});

test('Given another caller holds the claim and has not written its line yet, when cross runs, then it exits 3 and writes nothing', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const before = fs.readFileSync(run.ledgerPath, 'utf8');
    fs.mkdirSync(crossingsOf(run.main));
    fs.writeFileSync(path.join(crossingsOf(run.main), 'implementation'), '');

    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.strictEqual(result.status, 3);
    assert.match(result.stderr, /already taken/);
    assert.strictEqual(fs.readFileSync(run.ledgerPath, 'utf8'), before);
  });
});

const PAST_SECONDS = 1767225600;

test('Given a pointer dated in the past, when cross succeeds, then the pointer text is byte-equal and its mtime is later', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const pointer = pointerOf(run.main);
    const text = fs.readFileSync(pointer, 'utf8');
    fs.utimesSync(pointer, PAST_SECONDS, PAST_SECONDS);

    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.strictEqual(result.status, 0);
    assert.strictEqual(fs.readFileSync(pointer, 'utf8'), text);
    assert.ok(fs.statSync(pointer).mtimeMs > PAST_SECONDS * 1000);
  });
});

test('Given a transcript holding only the cross stdout, when locate --transcript runs, then it binds the run', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const crossed = sut(run.main, CROSS, VALID_OUTCOME);
    const transcript = writeTranscript(run.parent, [crossed.stdout]);

    const result = sut(run.main, ['locate', '--transcript', transcript]);

    assert.strictEqual(result.stdout, `demo ${run.ledgerPath}\n`);
  });
});

test('Given a crossings directory that is a symlink, when cross runs, then it exits 1 and writes nothing through the link', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const target = fs.mkdtempSync(path.join(run.parent, 'target-'));
    fs.symlinkSync(target, crossingsOf(run.main));
    const before = fs.readFileSync(run.ledgerPath, 'utf8');

    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.strictEqual(result.status, 1);
    assert.deepStrictEqual(fs.readdirSync(target), []);
    assert.strictEqual(fs.readFileSync(run.ledgerPath, 'utf8'), before);
  });
});

const READ_ONLY_FILE_MODE = 0o444;
const WRITABLE_FILE_MODE = 0o644;

test('Given a read-only ledger, when cross fails then runs again after the ledger is writable, then no claim stays and the second call exits 0', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    fs.chmodSync(run.ledgerPath, READ_ONLY_FILE_MODE);
    let failed;
    let leftBehind;
    try {
      failed = sut(run.main, CROSS, VALID_OUTCOME);
      leftBehind = fs.readdirSync(crossingsOf(run.main));
    } finally {
      fs.chmodSync(run.ledgerPath, WRITABLE_FILE_MODE);
    }

    const result = sut(run.main, CROSS, VALID_OUTCOME);

    assert.notStrictEqual(failed.status, 0);
    assert.deepStrictEqual(leftBehind, []);
    assert.strictEqual(result.status, 0);
  });
});

const READ_ONLY_DIR_MODE = 0o555;
const WRITABLE_DIR_MODE = 0o755;

test('Given a run directory that takes no new file, when cross writes the crossing line, then it exits 0 and prints the run key', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    fs.mkdirSync(crossingsOf(run.main));
    fs.chmodSync(runsDirOf(run.main), READ_ONLY_DIR_MODE);
    let result;
    try {
      result = sut(run.main, CROSS, VALID_OUTCOME);
    } finally {
      fs.chmodSync(runsDirOf(run.main), WRITABLE_DIR_MODE);
    }

    assert.strictEqual(crossingLines(run.ledgerPath).length, 1);
    assert.strictEqual(result.status, 0);
    assert.strictEqual(result.stdout, `${run.runKey} ${run.ledgerPath}\n`);
  });
});

const EXECUTABLE_MODE = 0o755;

function withFailingTouch(parent) {
  const stubDir = fs.mkdtempSync(path.join(parent, 'stub-'));
  fs.writeFileSync(path.join(stubDir, 'touch'), '#!/bin/sh\nexit 1\n', { mode: EXECUTABLE_MODE });
  return { PATH: `${stubDir}${path.delimiter}${process.env.PATH}` };
}

test('Given a pointer whose date cannot move, when cross runs, then it exits 0 with a warning and prints the run key', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const env = withFailingTouch(run.parent);

    const result = sut(run.main, CROSS, VALID_OUTCOME, env);

    assert.strictEqual(result.status, 0);
    assert.strictEqual(result.stdout, `${run.runKey} ${run.ledgerPath}\n`);
    assert.strictEqual(result.stderr, 'run-ledger: cross: cannot move the pointer date of demo\n');
    assert.strictEqual(crossingLines(run.ledgerPath).length, 1);
  });
});

test('Given a crossed boundary, when close runs, then the crossings directory is removed', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    sut(run.main, CROSS, VALID_OUTCOME);

    const result = sut(run.main, ['close', 'demo']);

    assert.strictEqual(result.status, 0);
    assert.strictEqual(fs.existsSync(crossingsOf(run.main)), false);
  });
});

const CYCLE_BOUNDARY_LINE = 'demo review-c2 BOUNDARY(review-c2): compact';
const CROSS_CYCLE = ['cross', 'demo', 'review-c2'];

test('Given a run cut inside review, when cross names the review phase, then it exits 3 and writes nothing', () => {
  withRun({ ledgerLines: [CYCLE_BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const before = fs.readFileSync(run.ledgerPath, 'utf8');

    const result = sut(run.main, ['cross', 'demo', 'review'], VALID_OUTCOME);

    assert.strictEqual(result.status, 3);
    assert.strictEqual(fs.readFileSync(run.ledgerPath, 'utf8'), before);
    assert.strictEqual(fs.existsSync(crossingsOf(run.main)), false);
  });
});

test('Given a run cut before a review cycle, when cross names that cycle twice, then only the first call takes it', () => {
  withRun({ ledgerLines: [CYCLE_BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const first = sut(run.main, CROSS_CYCLE, VALID_OUTCOME);

    const result = sut(run.main, CROSS_CYCLE, VALID_OUTCOME);

    assert.strictEqual(first.status, 0);
    assert.strictEqual(result.status, 3);
    assert.strictEqual(crossingLines(run.ledgerPath).length, 1);
    assert.deepStrictEqual(fs.readdirSync(crossingsOf(run.main)), ['review-c2']);
  });
});

test('Given a later review cycle cut waiting, when a late cross names the earlier one, then it exits 3 and the later one still waits', () => {
  withRun({ ledgerLines: [CYCLE_BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    sut(run.main, CROSS_CYCLE, VALID_OUTCOME);
    sut(run.main, ['append', 'demo', 'review-c3'], 'BOUNDARY(review-c3): compact');

    const result = sut(run.main, CROSS_CYCLE, VALID_OUTCOME);

    assert.strictEqual(result.status, 3);
    assert.strictEqual(linesOf(run.ledgerPath).pop(), 'demo review-c3 BOUNDARY(review-c3): compact');
  });
});

function crossAsync(cwd, outcome) {
  return new Promise((resolve) => {
    const child = spawn('bash', [LEDGER_SCRIPT, ...CROSS], { cwd, env: pinnedGitEnv() });
    child.on('error', () => resolve({ status: null }));
    child.on('close', (status) => resolve({ status }));
    child.stdin.end(outcome);
  });
}

const CONCURRENT_CROSSINGS = 6;

test('Given a pending boundary, when several cross calls run at once, then exactly one exits 0 and the ledger holds one crossing line', async () => {
  const run = bindRun({ ledgerLines: [BOUNDARY_LINE] });
  try {
    const sut = crossAsync;

    const results = await Promise.all(Array.from({ length: CONCURRENT_CROSSINGS }, () => sut(run.main, VALID_OUTCOME)));

    const statuses = results.map((result) => result.status).sort();
    assert.deepStrictEqual(statuses, [0, ...Array(CONCURRENT_CROSSINGS - 1).fill(3)]);
    assert.strictEqual(crossingLines(run.ledgerPath).length, 1);
  } finally {
    run.cleanup();
  }
});
