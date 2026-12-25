/**
 * The `phase-enter` bin over a real ledger in a throwaway repository.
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

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'phase-enter.js');
const SESSION = 'aaaa1111';
const REFUSED_EXIT = 3;
const START_LINE = /^demo design PHASE-START\(design\): .+$/gm;

const home = mkdtempSync(join(tmpdir(), 'craft-enter-home-'));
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

const enter = (cwd, args) => spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', env: PINNED_ENV });

test('Given a real ledger, when the same phase is entered twice, then one start is on record with its first time', () => {
  const repo = craftRun.bindRun({ worktree: false });
  try {
    const sut = enter;
    const first = sut(repo.main, ['demo', 'design']);
    const recorded = readFileSync(repo.ledgerPath, 'utf8').match(START_LINE);

    const result = sut(repo.main, ['demo', 'design']);

    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /^craft-enter: demo design started\n/);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^craft-enter: demo design resumed\n/);
    assert.equal(recorded.length, 1);
    assert.deepEqual(readFileSync(repo.ledgerPath, 'utf8').match(START_LINE), recorded);
  } finally {
    repo.cleanup();
  }
});

test('Given a close and a boundary as the last record, when the next phase is entered, then it exits 3 and writes nothing', () => {
  const ledgerLines = ['demo design PHASE-DONE(design): ok', 'demo design BOUNDARY(decisions): compact'];
  const repo = craftRun.bindRun({ worktree: false, ledgerLines });
  try {
    const sut = enter;
    const before = readFileSync(repo.ledgerPath, 'utf8');

    const result = sut(repo.main, ['demo', 'decisions']);

    assert.equal(result.status, REFUSED_EXIT, result.stderr);
    assert.equal(result.stderr, 'craft-enter: the run waits at the boundary before decisions\n');
    assert.equal(result.stdout, '');
    assert.equal(readFileSync(repo.ledgerPath, 'utf8'), before);
  } finally {
    repo.cleanup();
  }
});
