import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { shortTempDir } from './relay/helpers/short-temp.js';

const BIN = fileURLToPath(new URL('../bin/ask-hook.js', import.meta.url));
const DAEMON = fileURLToPath(new URL('../bin/relay-daemon.js', import.meta.url));
const SOCKET_DEADLINE_MS = 15000;
const PINNED_PATH = '/usr/bin:/bin';
const GIT_ENV = {
  PATH: PINNED_PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};
const GIT_IDENTITY = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false'];

const git = (cwd, ...args) => {
  const result = spawnSync('/usr/bin/git', [...GIT_IDENTITY, ...args], { cwd, env: GIT_ENV, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
};

const untilExists = async (path) => {
  const deadline = Date.now() + SOCKET_DEADLINE_MS;
  while (!existsSync(path)) {
    if (Date.now() > deadline) throw new Error(`${path} never appeared`);
    await wait(20);
  }
};

const askPayload = {
  session_id: 'sid-1',
  hook_event_name: 'PreToolUse',
  tool_name: 'AskUserQuestion',
  tool_use_id: 'toolu_1',
  tool_input: {
    questions: [
      { question: 'Pick one?', header: 'H', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }], multiSelect: false },
    ],
  },
};

const runBin = (payload, env) =>
  spawnSync(process.execPath, [BIN], { input: JSON.stringify(payload), env, encoding: 'utf8', timeout: SOCKET_DEADLINE_MS });

describe('ask-hook bin', () => {
  let tmp;
  let repo;
  let home;
  let daemon;

  before(async () => {
    tmp = shortTempDir();
    repo = join(tmp, 'repo');
    home = join(tmp, 'home');
    mkdirSync(join(repo, '.claude'), { recursive: true });
    mkdirSync(home);
    writeFileSync(join(repo, '.claude', 'workflow.md'), '---\nrelay: slack\n---\n');
    git(repo, 'init', '-q');
    git(repo, 'add', '.claude/workflow.md');
    git(repo, 'commit', '-q', '-m', 'manifest');
    daemon = spawn(process.execPath, [
      DAEMON, '--adapter', 'canned', '--canned-delay-s', '0', '--lanes', join(home, 'lanes'),
      '--sock-dir', join(home, 'sock'), '--state', join(home, 'state'),
    ], { stdio: 'ignore', env: { PATH: PINNED_PATH, HOME: tmp } });
    try {
      await untilExists(join(home, 'sock', '_register.sock'));
    } catch (error) {
      daemon.kill('SIGKILL');
      throw error;
    }
  });

  after(() => {
    daemon?.kill('SIGKILL');
    rmSync(tmp, { recursive: true, force: true });
  });

  it('Given a payload for another tool, When the bin runs, Then it exits 0 and prints nothing', () => {
    // Arrange
    const env = { PATH: PINNED_PATH, HOME: tmp, CRAFT_RELAY_HOME: home, CLAUDE_JOB_DIR: '/jobs/1f2e3d4c', CLAUDE_PROJECT_DIR: repo };
    const payload = { ...askPayload, tool_name: 'Bash' };

    // Act
    const sut = runBin(payload, env);

    // Assert
    assert.equal(sut.status, 0);
    assert.equal(sut.stdout, '');
    assert.equal(sut.stderr, '');
  });

  it('Given an opted-in repository and a canned daemon, When the bin runs on an ask, Then stdout holds the answers', () => {
    // Arrange
    const env = { PATH: PINNED_PATH, HOME: tmp, CRAFT_RELAY_HOME: home, CLAUDE_JOB_DIR: '/jobs/1f2e3d4c', CLAUDE_PROJECT_DIR: repo };

    // Act
    const sut = runBin(askPayload, env);

    // Assert
    assert.equal(sut.status, 0, sut.stderr);
    assert.equal(sut.stderr, '');
    const output = JSON.parse(sut.stdout);
    assert.deepEqual(output.hookSpecificOutput.updatedInput.answers, { 'Pick one?': 'A' });
  });
});
