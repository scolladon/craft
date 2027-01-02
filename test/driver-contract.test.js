'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { TO_END, sliceProse, sliceRegion } = require('./helpers/region-slice');
const { readRunSkill } = require('./helpers/run-skill');

const ROOT = path.resolve(__dirname, '..');
const run = readRunSkill('core');
const resolve = readRunSkill('resolve');
const rebuildSkill = readRunSkill('rebuild');
const done = readRunSkill('done');
const workspace = fs.readFileSync(path.join(ROOT, 'skills', 'workspace', 'SKILL.md'), 'utf8');

const DRIVER_PROBE_START = /^0-driver\. /;
const STEP_0A = /^0a\. /;
const DRIVEN_STOP_START = /^- \*\*Driven stop\*\*/;
const POLICY_CONSULT = /^- \*\*Policy consult\*\*/;
const DONE_START = /^## Done/;
const HANDOFF_START = /^\*\*Driver hand-off\.\*\*/;
const FINAL_MESSAGE = /^Final message:/;
const ELECTION_START = /^\*\*Election \(driven runs only\)\.\*\*/;
const REBUILD_START = /^## Rebuild after compaction/;
const REBUILD_STEP_1 = /^1\. \*\*The ledger outranks the summary\.\*\*/;
const REBUILD_STEP_2 = /^2\. \*\*Re-derive the Resolution\.\*\*/;
const REBUILD_STEP_3 = /^3\. \*\*Pipe that Resolution into/;
const REBUILD_STEP_5 = /^5\. \*\*Resume\.\*\*/;
const REBUILD_STEP_6 = /^6\. \*\*Walk from `next`\.\*\*/;
const WORKTREE_RULE_CALL = /^5\. \*\*Resume\.\*\* Whatever is in flight, first print how a session reaches the worktree[^]*?```\n(.+)\n\s+```/;
const CLOSED_RUN_START = /^\*\*Closed run\.\*\*/;
const CLOSE_LINE = /^`run-ledger\.sh close <run-id>`/;
const WRITE_CADENCE = /^## Write cadence and the single-writer rule/;
const WORKSPACE_STEP_5 = /^5\. All subsequent work/;
const WORKSPACE_STEP_2 = /^2\. \*\*Consult `isolate` action\*\*/;
const WORKSPACE_STEP_3 = /^3\. /;
const ACTIVATION = /^## Activation/;
const BACKGROUND_SESSIONS = /^## Background sessions/;
const NOT_FOUND = -1;
const PRE_APPROVAL_FLAG_VALUE = '=always';

test('Given the run skill §0, when the driver-probe step is read, then it calls driver-state.sh active and continues undriven on exit 2', () => {
  const sut = sliceProse(resolve, DRIVER_PROBE_START, STEP_0A);

  for (const phrase of ['driver-state.sh" active', 'CRAFT_DRIVER_STATE', 'continue undriven']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
});

test('Given the Rebuild section, when step 2 is read, then it re-runs driver-state.sh active', () => {
  const sut = sliceProse(rebuildSkill, REBUILD_STEP_2, REBUILD_STEP_3);

  assert.ok(sut.includes('`driver-state.sh active`'));
});

test('Given the cross-phase invariants, when the Driven stop bullet is read, then its last call writes BLOCKED through driver-state.sh blocked and §0 stops use phase id resolve', () => {
  const sut = sliceProse(run, DRIVEN_STOP_START, POLICY_CONSULT);

  for (const phrase of ['"$driver" blocked <phase-id> - <<\'REASON\'', 'active >/dev/null &&', 'never expanded by the shell', 'starts at column 0',
    'phase id `resolve`', 'degrade-to-blocker', 'workspace collision']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
});

test('Given the Done section, when read, then the ledger close precedes the hand-off which precedes the status write', () => {
  const sut = sliceProse(done, DONE_START, TO_END);

  const close = sut.indexOf('run-ledger.sh close');
  const handoff = sut.indexOf('Driver hand-off');
  const finished = sut.indexOf('"$driver" finished');
  assert.notEqual(close, NOT_FOUND, 'missing: run-ledger.sh close');
  assert.ok(close < handoff, 'the hand-off must follow the ledger close');
  assert.ok(handoff < finished, 'the status write must follow the hand-off heading');
  assert.ok(sut.includes('the last ledger action'));
  assert.ok(sut.includes('last tool call'));
});

test('Given the hand-off paragraph, when read, then it covers the no-merge status, the election files and the exit codes', () => {
  const sut = sliceProse(done, HANDOFF_START, FINAL_MESSAGE);

  for (const phrase of ['blocked integrate - <<\'REASON\'', 'not merged <pr-or-branch>', 'next.md', 'next.prompt',
    'mktemp -d', 'Exit 3', 'Exit 4']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
  assert.ok(!sut.includes(PRE_APPROVAL_FLAG_VALUE));
});

test('Given the election paragraph, when read, then it is driven-only, elects the first open unblocked file-backlog entry top-down, writes no election for custom or absent backlogs, and carries no pre-approval', () => {
  const sut = sliceProse(done, ELECTION_START, FINAL_MESSAGE);

  for (const phrase of ['driven runs only', 'source: file', 'first open entry', 'top-down',
    'unblocked', 'source: custom', 'no election']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
  assert.ok(!sut.includes(PRE_APPROVAL_FLAG_VALUE));
});

test('Given the workspace skill step 5, when read, then the worktree is reached by absolute path and EnterWorktree is never used', () => {
  const sut = sliceProse(workspace, WORKSPACE_STEP_5, TO_END);

  for (const phrase of ['absolute path', 'cd <abs-worktree-path> &&', 'EnterWorktree',
    'Never move the session']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
});

test('Given the resume step that a joining or a compacted session follows, when the print call it opens with is run, then it prints the workspace step that names the absolute path and forbids EnterWorktree, and nothing else', () => {
  const sut = sliceRegion(rebuildSkill, REBUILD_STEP_5, REBUILD_STEP_6).match(WORKTREE_RULE_CALL);
  const rule = sliceRegion(workspace, WORKSPACE_STEP_5, TO_END);

  assert.ok(sut, 'expected the resume step to open with the print call of the worktree rule');
  const result = execFileSync('bash', ['-c', sut[1]], { encoding: 'utf8', env: { PATH: process.env.PATH, CRAFT_ROOT: ROOT } });

  assert.strictEqual(result.trim(), rule.trim());
});

test('Given the resume step, when read, then the rule it prints holds from there on, for a session that joined the run and for one after a compaction', () => {
  const sut = sliceProse(rebuildSkill, REBUILD_STEP_5, REBUILD_STEP_6);

  for (const phrase of ['and follow it from here on', 'joined the run', 'one after a compaction']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
});

const DRIVER_SPEC = fs.readFileSync(path.join(ROOT, 'docs', 'contributing', 'specs', 'driver.md'), 'utf8');
const policySpec = fs.readFileSync(path.join(ROOT, 'docs', 'contributing', 'specs', 'policy.md'), 'utf8');
const ANY_H2 = /^## /;

test('Given the driver spec, when read, then it carries the status grammar lines and every exit-code row', () => {
  const grammar = sliceProse(DRIVER_SPEC, /^## Status grammar/, ANY_H2);
  const exits = sliceRegion(DRIVER_SPEC, /^## Exit codes/, ANY_H2);

  for (const phrase of ['finished = "FINISHED " url', 'phase = ^[a-z][a-z0-9-]*$', 'reason = 1..240 code points', 'truncated, not refused']) {
    assert.ok(grammar.includes(phrase), `missing: ${phrase}`);
  }
  for (const row of ['| 0 |', '| 1 |', '| 2 |', '| 3 |', '| 4 |', '| 5 |']) {
    assert.ok(exits.split('\n').some((line) => line.startsWith(row)), `missing row: ${row}`);
  }
  for (const phrase of ['CRAFT_DRIVER_STATE', '--resume', 'PermissionRequest', 'blocked <phase-id> -']) {
    assert.ok(DRIVER_SPEC.includes(phrase), `missing: ${phrase}`);
  }
});

test("Given the policy spec's Claude binding, when read, then it links the driver spec", () => {
  const sut = sliceRegion(policySpec, /^## Claude binding/, /^## Pi binding/);

  assert.ok(sut.includes('driver.md'));
  assert.ok(sut.includes('--policy'));
});

const runRecordSpec = fs.readFileSync(path.join(ROOT, 'docs', 'contributing', 'specs', 'run-record.md'), 'utf8');

test('Given the Rebuild section, when step 1 is read, then a locate that prints nothing routes to Closed run and never re-opens', () => {
  const sut = sliceProse(rebuildSkill, REBUILD_STEP_1, REBUILD_STEP_2);

  for (const phrase of ['prints nothing', 'never opened', '**Closed run**', 'Never re-`open`']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
});

test('Given the Closed run paragraph, when read, then a driven session writes one status from the PR state through driver-state.sh and re-elects only when merged', () => {
  const sut = sliceProse(rebuildSkill, CLOSED_RUN_START, TO_END);
  const rebuild = sliceProse(rebuildSkill, REBUILD_START, TO_END);

  for (const phrase of ['driver-state.sh active', 'VCS port', '<type>/<run-id>', 'Driver hand-off', 'print the `done` section',
    'Election (driven runs only)', '<main-repo-dir>',
    '"$driver" finished <pr-url> --election <tmp-dir>/next.md --prompt <tmp-dir>/next.prompt',
    '"$driver" finished <pr-url>', "blocked integrate - <<'REASON'", 'not merged <pr-or-branch>',
    'Exit 4', 'exit 3', 'last tool call']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
  assert.ok(!sut.includes(PRE_APPROVAL_FLAG_VALUE));
  assert.ok(rebuild.includes('**Closed run.**'));
});

test('Given the Closed run paragraph, when read, then only a sole same-repository PR on the head can yield finished and a reused head blocks', () => {
  const sut = sliceProse(rebuildSkill, CLOSED_RUN_START, TO_END);

  for (const phrase of ['same-repository', 'fork', 'any state', 'Exactly one such PR, merged',
    'More than one such PR', 'reused slug', 'ambiguous PR history <branch>', 'never `finished`']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
});

test('Given the Done close paragraph and the run-record write cadence, when read, then close on an already-closed run is a silent exit 0', () => {
  const sut = sliceProse(done, CLOSE_LINE, HANDOFF_START);
  const cadence = sliceProse(runRecordSpec, WRITE_CADENCE, ANY_H2);

  for (const region of [sut, cadence]) {
    for (const phrase of ['already-closed run', 'silent exit 0']) {
      assert.ok(region.includes(phrase), `missing: ${phrase}`);
    }
  }
});

test('Given the workspace skill step 2, when the in-place strategy is read, then a background session stops before git switch and the reason names worktree.bgIsolation', () => {
  const sut = sliceProse(workspace, WORKSPACE_STEP_2, WORKSPACE_STEP_3);

  for (const phrase of ['CLAUDE_JOB_DIR', 'STOP before `git switch`', '[ -n "${CLAUDE_JOB_DIR:-}" ]',
    'in-place strategy cannot run in a background session', 'worktree.bgIsolation',
    'Craft does not read that setting', 'not observable']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
  assert.ok(!sut.includes('run-lock location included'));
});

test('Given the workspace skill step 2, when the background STOP reason is read, then it offers only ways out that clear the STOP', () => {
  const sut = sliceProse(workspace, WORKSPACE_STEP_2, WORKSPACE_STEP_3);

  const result = sut.includes('set worktree.bgIsolation: none');

  assert.strictEqual(result, false);
  assert.ok(sut.includes('use strategy worktree or run attended'), 'missing: the two ways out');
});

test('Given the cross-phase invariants, when the Driven stop bullet is read, then it lists the workspace in-place background STOP', () => {
  const sut = sliceProse(run, DRIVEN_STOP_START, POLICY_CONSULT);

  for (const phrase of ['workspace in-place background STOP', 'workspace collision']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
});

test('Given the driver spec Activation section, when read, then the variable travels through --settings env and is never exported where the service may start', () => {
  const sut = sliceProse(DRIVER_SPEC, ACTIVATION, ANY_H2);

  for (const phrase of ['--settings', '{"env":{"CRAFT_DRIVER_STATE":"<abs-dir>"}}', '--resume',
    'Never export', 'leaks into every later background session']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
  assert.ok(!sut.includes('Only the launch path was probed'));
  assert.ok(!sut.includes('again on'));
});

test('Given the driver spec Background sessions section, when read, then it names CLAUDE_JOB_DIR, the short id for stop and attach, the live-resume fork, and the in-place stop', () => {
  const sut = sliceProse(DRIVER_SPEC, BACKGROUND_SESSIONS, TO_END);

  for (const phrase of ['CLAUDE_JOB_DIR', 'CLAUDE_CODE_SESSION_KIND', 'short id',
    'basename "$CLAUDE_JOB_DIR"', 'forks a copy', 'in-place', 'BLOCKED workspace']) {
    assert.ok(sut.includes(phrase), `missing: ${phrase}`);
  }
});
