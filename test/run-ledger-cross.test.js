'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { LEDGER_SCRIPT, runsDirOf, runLedger, writeTranscript, bindRun } = require('./helpers/craft-run');

const BOUNDARY_LINE = 'demo implementation BOUNDARY(implementation): compact';
const CROSSED_LINE = 'demo implementation BOUNDARY-CROSSED(implementation): compacted 412000->81000';
const VALID_OUTCOME = 'compacted 412000->81000';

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

    const result = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);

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

    const result = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);

    assert.strictEqual(result.status, 3);
    assert.strictEqual(fs.readFileSync(run.ledgerPath, 'utf8'), before);
    assert.strictEqual(fs.existsSync(crossingsOf(run.main)), false);
  });
});

test('Given a boundary already crossed, when cross runs a second time, then it exits 3 and the ledger holds one crossing line', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    sut(run.main, ['cross', 'demo'], VALID_OUTCOME);

    const result = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);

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

      const result = sut(run.main, ['cross', 'demo'], outcome);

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

      const result = sut(run.main, ['cross', 'demo'], outcome);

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
  'continued in the yielding session',
];

for (const outcome of ACCEPTED_OUTCOMES) {
  test(`Given the outcome ${outcome}, when cross runs, then it exits 0 and ledgers that outcome`, () => {
    withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
      const sut = runLedger;

      const result = sut(run.main, ['cross', 'demo'], outcome);

      assert.strictEqual(result.status, 0);
      assert.strictEqual(linesOf(run.ledgerPath).pop(), `demo implementation BOUNDARY-CROSSED(implementation): ${outcome}`);
    });
  });
}

test('Given a valid outcome and a second argument, when cross runs, then it exits 2 with the usage', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;

    const result = sut(run.main, ['cross', 'demo', '0a1b2c3d'], VALID_OUTCOME);

    assert.strictEqual(result.status, 2);
    assert.ok(result.stderr.includes('usage:'), result.stderr);
    assert.strictEqual(crossingLines(run.ledgerPath).length, 0);
  });
});

const PAST_SECONDS = 1767225600;

test('Given a pointer dated in the past, when cross succeeds, then the pointer text is byte-equal and its mtime is later', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const pointer = pointerOf(run.main);
    const text = fs.readFileSync(pointer, 'utf8');
    fs.utimesSync(pointer, PAST_SECONDS, PAST_SECONDS);

    const result = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);

    assert.strictEqual(result.status, 0);
    assert.strictEqual(fs.readFileSync(pointer, 'utf8'), text);
    assert.ok(fs.statSync(pointer).mtimeMs > PAST_SECONDS * 1000);
  });
});

test('Given a transcript holding only the cross stdout, when locate --transcript runs, then it binds the run', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    const crossed = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);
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

    const result = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);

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
      failed = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);
      leftBehind = fs.readdirSync(crossingsOf(run.main));
    } finally {
      fs.chmodSync(run.ledgerPath, WRITABLE_FILE_MODE);
    }

    const result = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);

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
      result = sut(run.main, ['cross', 'demo'], VALID_OUTCOME);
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
  return { ...process.env, PATH: `${stubDir}${path.delimiter}${process.env.PATH}` };
}

test('Given a pointer whose date cannot move, when cross runs, then it exits 0 with a warning and prints the run key', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = [LEDGER_SCRIPT, 'cross', 'demo'];
    const env = withFailingTouch(run.parent);

    const result = spawnSync('bash', sut, { cwd: run.main, input: VALID_OUTCOME, encoding: 'utf8', env });

    assert.strictEqual(result.status, 0);
    assert.strictEqual(result.stdout, `${run.runKey} ${run.ledgerPath}\n`);
    assert.strictEqual(result.stderr, 'run-ledger: cross: cannot move the pointer date of demo\n');
    assert.strictEqual(crossingLines(run.ledgerPath).length, 1);
  });
});

test('Given a crossed boundary, when close runs, then the crossings directory is removed', () => {
  withRun({ ledgerLines: [BOUNDARY_LINE] }, (run) => {
    const sut = runLedger;
    sut(run.main, ['cross', 'demo'], VALID_OUTCOME);

    const result = sut(run.main, ['close', 'demo']);

    assert.strictEqual(result.status, 0);
    assert.strictEqual(fs.existsSync(crossingsOf(run.main)), false);
  });
});

const PINNED_GIT_ENV = {
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

function crossAsync(cwd, outcome) {
  return new Promise((resolve) => {
    const child = spawn('bash', [LEDGER_SCRIPT, 'cross', 'demo'], { cwd, env: PINNED_GIT_ENV });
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
