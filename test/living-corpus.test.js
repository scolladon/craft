'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'living-corpus.sh');

// Pinned live corpus:
// verified with `bash scripts/living-corpus.sh` against this branch's docs tree.
const EXPECTED = new Set([
  'BACKLOG.md',
  'docs/contributing/DOD.md',
  'docs/contributing/prd/DESIGN-customizable-engine.md',
  'docs/contributing/prd/DESIGN-history.md',
  'docs/contributing/prd/DESIGN-nested-insert-fail-loud.md',
  'docs/contributing/prd/DESIGN-portable-named-configs.md',
  'docs/contributing/prd/DESIGN-shrink-core-prune-guardrails.md',
  'docs/contributing/specs/aider-poc-record.md',
  'docs/contributing/specs/antigravity-poc-record.md',
  'docs/contributing/specs/auto-compaction-poc-record.md',
  'docs/contributing/specs/backlog.md',
  'docs/contributing/specs/codex-poc-record.md',
  'docs/contributing/specs/copilot-poc-record.md',
  'docs/contributing/specs/cursor-poc-record.md',
  'docs/contributing/specs/driver.md',
  'docs/contributing/specs/execution.md',
  'docs/contributing/specs/gate.md',
  'docs/contributing/specs/intention.md',
  'docs/contributing/specs/memory.md',
  'docs/contributing/specs/model.md',
  'docs/contributing/specs/opencode-poc-record.md',
  'docs/contributing/specs/pi-poc-record.md',
  'docs/contributing/specs/policy.md',
  'docs/contributing/specs/relay.md',
  'docs/contributing/specs/run-record.md',
  'docs/contributing/specs/telemetry.md',
  'docs/contributing/specs/vcs.md',
  'docs/guides/concepts.md',
  'docs/guides/customizing.md',
]);

test('Given the repo root, when living-corpus.sh runs, then it emits exactly the pinned corpus as a set', () => {
  const out = execFileSync('bash', [SCRIPT], { cwd: ROOT, encoding: 'utf8' });

  const lines = out.split('\n').filter(Boolean);
  const result = new Set(lines);

  assert.strictEqual(lines.length, EXPECTED.size, 'expected no duplicate emission');
  assert.deepStrictEqual(result, EXPECTED);
});

test('Given the pinned corpus output, when read as LC_ALL=C-sorted lines, then it matches sort -c', () => {
  const out = execFileSync('bash', [SCRIPT], { cwd: ROOT, encoding: 'utf8' });

  const result = spawnSync('sort', ['-c'], {
    input: out,
    encoding: 'utf8',
    env: { ...process.env, LC_ALL: 'C' },
  });

  assert.strictEqual(result.status, 0, `expected LC_ALL=C-sorted output; sort -c stderr: ${result.stderr}`);
});

test('Given an empty directory with no living pages, when living-corpus.sh runs, then it exits non-zero with a stderr message', () => {
  const emptyDir = mkdtempSync(path.join(os.tmpdir(), 'living-corpus-empty-'));

  try {
    const result = spawnSync('bash', [SCRIPT], { cwd: emptyDir, encoding: 'utf8' });

    assert.notStrictEqual(result.status, 0, 'expected non-zero exit on zero-file enumeration');
    assert.ok(
      (result.stderr || '').includes('enumerated zero living pages'),
      `expected the zero-page stderr message; got: ${result.stderr}`
    );
  } finally {
    rmSync(emptyDir, { recursive: true, force: true });
  }
});
