'use strict';
// Shared setup for run-ledger.sh specs: a throwaway git checkout plus (optionally)
// a linked worktree, wired through the script's own verbs — never by
// hand-crafting pointer/ledger files, so the fixture stays honest to the CLI it
// is testing.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { UNSIGNED_COMMIT_CONFIG } = require('./commit-signing');
const { pinnedGitEnv } = require('./tmp-git-repo');

const LEDGER_SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'run-ledger.sh');
const LEDGER_HEADER = '# craft run record (append-only)';
const IMPACTS_HEADER = '# craft discovered impacts (append-only)';

const REPO_LOCATING_VARS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY'];

// The ambient config stays, because specs break it on purpose. What would aim git at another
// repository goes: a git hook sets GIT_DIR, and a fixture must never be written there.
function envAimedAtFixture() {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !REPO_LOCATING_VARS.includes(name)));
}

function git(cwd, args) {
  return execFileSync(
    'git',
    ['-C', cwd, ...UNSIGNED_COMMIT_CONFIG, '-c', 'user.email=craft-run@example.com', '-c', 'user.name=craft-run', ...args],
    { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: envAimedAtFixture() },
  );
}

// The root is realpath'd for the same reason test/helpers/tmp-git-repo.js is:
// macOS `$TMPDIR` is itself a symlink, and the script under test compares its
// own physical `git rev-parse` output against this directory.
function createRunRepo() {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'craft-run-')));
  const main = path.join(parent, 'repo');
  const cleanup = () => fs.rmSync(parent, { recursive: true, force: true });
  // A half-built repo never reaches the caller, so no caller's finally can remove it.
  try {
    fs.mkdirSync(main);
    git(main, ['init', '-q']);
    git(main, ['commit', '--allow-empty', '-q', '-m', 'init']);
  } catch (error) {
    cleanup();
    throw error;
  }
  return { parent, main, cleanup };
}

// Run files live in the git common dir, where no commit can write.
function runsDirOf(main) {
  return path.join(main, '.git', 'craft-runs');
}

function addWorktree(main, dirName = 'repo-demo', branch = 'feat/demo') {
  const worktreePath = path.join(path.dirname(main), dirName);
  git(main, ['worktree', 'add', '-q', '-b', branch, worktreePath]);
  return worktreePath;
}

function runLedger(cwd, args, input = '', env = {}) {
  const result = spawnSync('bash', [LEDGER_SCRIPT, ...args], { cwd, input, encoding: 'utf8', env: { ...pinnedGitEnv(), ...env } });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// Mimics how a Bash call's stdout lands in a Claude transcript: one JSONL line
// per tool_result text.
function writeTranscript(dir, texts) {
  fs.mkdirSync(dir, { recursive: true });
  const transcriptPath = path.join(dir, 'transcript.jsonl');
  const lines = texts.map((text) =>
    JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: text }] } }),
  );
  fs.writeFileSync(transcriptPath, lines.join('\n') + '\n');
  return transcriptPath;
}

// Binds a run end to end through the script's own verbs, so every fixture
// ledger is one the script itself produced; a worktree is added when asked,
// since the ledger lives in the git common dir whatever the tree. `ledgerLines`
// emulates an already-running session's prior records via a direct append —
// test setup, not the production write path (that path is `append`, exercised
// on its own).
function bindRun({ runId = 'demo', ledgerLines = [], worktree = true } = {}) {
  const { parent, main, cleanup } = createRunRepo();
  const openResult = runLedger(main, ['open', runId]);
  const [runKey, ledgerPath] = openResult.stdout.trim().split(' ');
  const worktreePath = worktree ? addWorktree(main) : null;

  for (const line of ledgerLines) {
    fs.appendFileSync(ledgerPath, `${line}\n`);
  }

  const transcriptPath = writeTranscript(parent, [openResult.stdout]);

  return { parent, main, worktree: worktreePath, ledgerPath, runKey, transcriptPath, cleanup };
}

module.exports = {
  LEDGER_SCRIPT,
  LEDGER_HEADER,
  IMPACTS_HEADER,
  git,
  runsDirOf,
  createRunRepo,
  addWorktree,
  runLedger,
  writeTranscript,
  bindRun,
};
