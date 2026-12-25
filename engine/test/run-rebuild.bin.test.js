/**
 * The `run-rebuild` bin over a real ledger in a throwaway repository.
 * Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import craftRun from '../../test/helpers/craft-run.js';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'run-rebuild.js');
const SESSION = 'aaaa1111';
const OUTCOME = 'compacted 251000->61000';
const REFUSED_EXIT = 3;
const OUTPUT_LIMIT = 28_000;
const CROSSED_LINES = /^demo implementation BOUNDARY-CROSSED\(implementation\): .+$/gm;
const EFFECTIVE = 'workspace,design,decisions,planning,implementation,review,refactoring,'
  + 'validation,documentation,lessons,impact-triage,propose,integrate';
const LEDGER_LINES = [
  'demo resolve RESOLVE: none',
  `demo resolve EFFECTIVE: ${EFFECTIVE}`,
  'demo resolve AWAITING(propose): validation',
  'demo implementation BOUNDARY(implementation): compact',
];

// The resolver reads a user policy file under the home folder, and the scratch files land there.
const home = mkdtempSync(join(tmpdir(), 'craft-rebuild-home-'));
after(() => rmSync(home, { recursive: true, force: true }));

// Allowlisted, never spread from process.env: an ambient GIT_DIR would aim the bin at
// another repository, and the owner's own settings must not reach it.
const PINNED_ENV = {
  PATH: process.env.PATH,
  HOME: home,
  TMPDIR: home,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  CLAUDE_CODE_SESSION_ID: SESSION,
};

const cross = (cwd) => spawnSync(process.execPath, [BIN, 'demo', '--cross', 'implementation'], {
  cwd,
  input: `${OUTCOME}\n`,
  encoding: 'utf8',
  env: PINNED_ENV,
});

const rebuild = (cwd) => spawnSync(process.execPath, [BIN, 'demo'], { cwd, encoding: 'utf8', env: PINNED_ENV });

test('Given a boundary that waits, when the run is rebuilt with no --cross, then the state names it and nothing is written', () => {
  const repo = craftRun.bindRun({ worktree: false, ledgerLines: LEDGER_LINES });
  try {
    const sut = rebuild;
    const before = readFileSync(repo.ledgerPath, 'utf8');

    const result = sut(repo.main);

    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes('"pendingBoundary":{"next":"implementation","mode":"compact"}'), result.stdout);
    assert.equal(readFileSync(repo.ledgerPath, 'utf8'), before);
  } finally {
    repo.cleanup();
  }
});

test('Given a waiting boundary on a real ledger, when the same crossing is called twice, then it is crossed once', () => {
  const repo = craftRun.bindRun({ worktree: false, ledgerLines: LEDGER_LINES });
  try {
    const sut = cross;
    const first = sut(repo.main);
    const recorded = readFileSync(repo.ledgerPath, 'utf8');

    const result = sut(repo.main);

    assert.equal(first.status, 0, first.stderr);
    assert.ok(first.stdout.startsWith(`craft-rebuild: demo crossed implementation: ${OUTCOME}\n`), first.stdout);
    assert.ok(first.stdout.includes('\ncraft-rebuild: flags none, manifest none\n'), first.stdout);
    assert.ok(first.stdout.includes('\n===== state =====\n{"run":"demo",'), first.stdout);
    assert.ok(first.stdout.length < OUTPUT_LIMIT, `stdout is ${first.stdout.length} characters`);
    assert.equal(result.status, REFUSED_EXIT, result.stderr);
    assert.equal(result.stdout, '');
    assert.equal(recorded.match(CROSSED_LINES).length, 1);
    assert.equal(readFileSync(repo.ledgerPath, 'utf8'), recorded);
  } finally {
    repo.cleanup();
  }
});
