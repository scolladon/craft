import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  discoverRegistration,
  gitEnvOf,
  MAX_MANIFEST_BYTES,
  RUN_LEDGER,
  SPAWN_TIMEOUT_MS,
  manifestEntryOf,
} from '../../src/relay/discover.js';
import { registerProblem } from '../../src/relay/lanes.js';
import { repoKeyOf } from '../../src/relay/project.js';

const SHA = 'a'.repeat(40);
const SHA_64 = 'b'.repeat(64);
const MANIFEST_TEXT = '---\nrelay: slack\n---\n';
const OVER = { reason: 'manifest refused: over 65536 bytes' };
const NOT_A_FILE = { reason: 'manifest refused: not a file' };

const tmpDirs = [];
afterEach(() => {
  while (tmpDirs.length) rmSync(tmpDirs.pop(), { recursive: true, force: true });
});
const tmp = (prefix = 'discover-') => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  tmpDirs.push(dir);
  return dir;
};

const realCommon = (projectName = 'tsgit') => {
  const root = join(tmp(), projectName);
  const common = join(root, '.git');
  mkdirSync(common, { recursive: true });
  return { root, common };
};

const stubRun = (responder) => {
  const calls = [];
  const run = (command, args, options) => {
    calls.push({ command, args, options });
    return responder(args);
  };
  return { run, calls };
};

const optedInResponder = (common, overrides = {}) => (args) => {
  const key = args.includes('rev-parse')
    ? 'rev-parse'
    : args.includes('--batch-check')
      ? 'batch-check'
      : args.includes('blob')
        ? 'blob'
        : 'locate';
  if (overrides[key]) return overrides[key];
  return {
    'rev-parse': { status: 0, stdout: `${common}\nfalse\n` },
    'batch-check': { status: 0, stdout: `${SHA} blob 20\n` },
    blob: { status: 0, stdout: MANIFEST_TEXT },
    locate: { status: 0, stdout: '' },
  }[key];
};

const readOptInStub = (verdict = { optedIn: true }) => {
  const received = [];
  const readOptIn = async (text) => {
    received.push(text);
    return verdict;
  };
  return { readOptIn, received };
};

const envOf = (root, extra = {}) => ({
  CLAUDE_PROJECT_DIR: root,
  CLAUDE_JOB_DIR: '/jobs/1f2e3d4c',
  ...extra,
});

const discover = async ({ env, payload = {}, overrides = {}, verdict, common, root }) => {
  const fixture = common ? { common, root } : realCommon();
  const { run, calls } = stubRun(optedInResponder(fixture.common, overrides));
  const opt = readOptInStub(verdict);
  const result = await discoverRegistration({
    env: env ?? envOf(fixture.root),
    payload,
    run,
    readOptIn: opt.readOptIn,
  });
  return { result, calls, received: opt.received, ...fixture };
};

describe('gitEnvOf', () => {
  it('Given GIT_DIR, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY, GIT_WORK_TREE and PATH, When filtered, Then only the non-git names remain and lazy fetches are off', () => {
    // Arrange
    const env = {
      GIT_DIR: '/x',
      GIT_COMMON_DIR: '/x',
      GIT_OBJECT_DIRECTORY: '/x',
      GIT_WORK_TREE: '/x',
      PATH: '/bin',
      HOME: '/h',
      GITHUB_TOKEN: 't',
    };
    const sut = gitEnvOf;

    // Act
    const result = sut(env);

    // Assert
    assert.deepEqual(result, { PATH: '/bin', HOME: '/h', GITHUB_TOKEN: 't', GIT_NO_LAZY_FETCH: '1' });
  });
});

describe('manifestEntryOf', () => {
  const rows = [
    ['a missing path', 'HEAD:.claude/workflow.md missing', { missing: true }],
    ['a 40-hex blob at the limit', `${SHA} blob ${MAX_MANIFEST_BYTES}`, { sha: SHA }],
    ['a blob over the limit', `${SHA} blob ${MAX_MANIFEST_BYTES + 1}`, OVER],
    ['a 64-hex blob', `${SHA_64} blob 12`, { sha: SHA_64 }],
    ['a tree', `${SHA} tree 12`, NOT_A_FILE],
    ['a commit', `${SHA} commit 3`, NOT_A_FILE],
    ['a submodule, which has no size', `${SHA} submodule`, NOT_A_FILE],
    ['garbage', 'garbage', null],
    ['trailing words', `${SHA} blob 12 extra`, null],
    ['two lines', `${SHA} blob 12\n${SHA} blob 12`, null],
  ];
  for (const [label, line, expected] of rows) {
    it(`Given ${label}, When read, Then the entry is ${JSON.stringify(expected)}`, () => {
      // Arrange
      const sut = manifestEntryOf;

      // Act
      const result = sut(line);

      // Assert
      assert.deepEqual(result, expected);
    });
  }
});

describe('discoverRegistration', () => {
  it('Given CLAUDE_PROJECT_DIR unset, When discovered, Then it is silent and runs nothing', async () => {
    // Arrange
    const { run, calls } = stubRun(() => ({ status: 0, stdout: '' }));
    const sut = discoverRegistration;

    // Act
    const result = await sut({ env: {}, payload: {}, run, readOptIn: readOptInStub().readOptIn });

    // Assert
    assert.deepEqual(result, { silent: true });
    assert.equal(calls.length, 0);
  });

  it('Given an empty CLAUDE_PROJECT_DIR, When discovered, Then it is silent and runs nothing', async () => {
    // Arrange
    const { run, calls } = stubRun(() => ({ status: 0, stdout: '' }));
    const sut = discoverRegistration;

    // Act
    const result = await sut({
      env: { CLAUDE_PROJECT_DIR: '' },
      payload: {},
      run,
      readOptIn: readOptInStub().readOptIn,
    });

    // Assert
    assert.deepEqual(result, { silent: true });
    assert.equal(calls.length, 0);
  });

  it('Given rev-parse, When discovered, Then git runs with safe.bareRepository=explicit, -C the project dir and no GIT_ variable', async () => {
    // Arrange
    const fixture = realCommon();
    const env = envOf(fixture.root, { GIT_DIR: '/elsewhere', PATH: '/bin' });

    // Act
    const { calls } = await discover({ env, ...fixture });

    // Assert
    assert.equal(calls[0].command, 'git');
    assert.deepEqual(calls[0].args, [
      '-c',
      'safe.bareRepository=explicit',
      '-C',
      fixture.root,
      'rev-parse',
      '--path-format=absolute',
      '--git-common-dir',
      '--is-inside-git-dir',
    ]);
  });

  it('Given an inherited GIT_DIR and GIT_OBJECT_DIRECTORY, When discovered, Then every spawn runs without them, without lazy fetches and with a timeout', async () => {
    // Arrange
    const fixture = realCommon();
    const env = envOf(fixture.root, { GIT_DIR: '/elsewhere', GIT_OBJECT_DIRECTORY: '/elsewhere', PATH: '/bin' });
    const gitNamesOf = (options) => Object.keys(options.env).filter((name) => name.startsWith('GIT_'));

    // Act
    const { calls } = await discover({ env, ...fixture });

    // Assert
    assert.deepEqual(calls.map(({ args }) => args.find((arg) => ['rev-parse', '--batch-check', 'blob', 'locate'].includes(arg))), ['rev-parse', '--batch-check', 'blob', 'locate']);
    assert.deepEqual(calls.map(({ options }) => gitNamesOf(options)), calls.map(() => ['GIT_NO_LAZY_FETCH']));
    assert.deepEqual(calls.map(({ options }) => options.timeout), calls.map(() => SPAWN_TIMEOUT_MS));
  });

  it('Given a project dir inside the git dir itself, When discovered, Then it is silent and the manifest is never looked up', async () => {
    // Arrange
    const fixture = realCommon();
    const overrides = { 'rev-parse': { status: 0, stdout: `${fixture.common}\ntrue\n` } };

    // Act
    const { result, calls } = await discover({ overrides, ...fixture });

    // Assert
    assert.deepEqual(result, { silent: true });
    assert.equal(calls.length, 1);
  });

  const silentRows = [
    ['rev-parse fails', { 'rev-parse': { status: 128, stdout: '' } }],
    ['the manifest is missing', { 'batch-check': { status: 0, stdout: 'HEAD:.claude/workflow.md missing\n' } }],
    ['the manifest does not opt in', {}, { optedIn: false }],
  ];
  for (const [label, overrides, verdict] of silentRows) {
    it(`Given ${label}, When discovered, Then it is silent`, async () => {
      // Arrange
      const sut = discover;

      // Act
      const { result } = await sut({ overrides, verdict });

      // Assert
      assert.deepEqual(result, { silent: true });
    });
  }

  it('Given rev-parse that exits 1 after printing a repository, When discovered, Then it is silent and the manifest is never looked up', async () => {
    // Arrange
    const fixture = realCommon();
    const overrides = { 'rev-parse': { status: 1, stdout: `${fixture.common}\nfalse\n` } };

    // Act
    const { result, calls } = await discover({ overrides, ...fixture });

    // Assert
    assert.deepEqual(result, { silent: true });
    assert.equal(calls.length, 1);
  });

  it('Given a common dir that does not exist, When discovered, Then it is silent', async () => {
    // Arrange
    const root = join(tmp(), 'tsgit');
    const common = join(root, '.git');

    // Act
    const { result } = await discover({ common, root });

    // Assert
    assert.deepEqual(result, { silent: true });
  });

  it('Given a missing manifest, When discovered, Then readOptIn is never called', async () => {
    // Arrange
    const overrides = { 'batch-check': { status: 0, stdout: 'HEAD:.claude/workflow.md missing\n' } };

    // Act
    const { received } = await discover({ overrides });

    // Assert
    assert.deepEqual(received, []);
  });

  const lookupRows = [
    ['batch-check exit 1', { status: 1, stdout: '' }, { reason: 'manifest lookup failed (exit 1)' }],
    ['a tree entry', { status: 0, stdout: `${SHA} tree 4\n` }, NOT_A_FILE],
    ['an oversized blob', { status: 0, stdout: `${SHA} blob 65537\n` }, OVER],
    ['garbage output', { status: 0, stdout: 'garbage\n' }, { reason: 'manifest lookup failed (exit 0)' }],
    ['batch-check exit 1 with a blob line', { status: 1, stdout: `${SHA} blob 20\n` }, { reason: 'manifest lookup failed (exit 1)' }],
    ['a blob line led by a newline', { status: 0, stdout: `\n${SHA} blob 20` }, { reason: 'manifest lookup failed (exit 0)' }],
  ];
  for (const [label, response, expected] of lookupRows) {
    it(`Given ${label}, When discovered, Then the reason is ${expected.reason}`, async () => {
      // Arrange
      const overrides = { 'batch-check': response };

      // Act
      const { result } = await discover({ overrides });

      // Assert
      assert.deepEqual(result, expected);
    });
  }

  it('Given the manifest lookup, When discovered, Then batch-check gets --git-dir <common> and the HEAD path as input', async () => {
    // Arrange
    const fixture = realCommon();

    // Act
    const { calls } = await discover(fixture);

    // Assert
    const call = calls.find(({ args }) => args.includes('--batch-check'));
    assert.deepEqual(call.args, ['--git-dir', fixture.common, 'cat-file', '--batch-check']);
    assert.equal(call.options.input, 'HEAD:.claude/workflow.md\n');
  });

  it('Given a blob entry, When discovered, Then the blob is read by sha with a capped buffer', async () => {
    // Arrange
    const fixture = realCommon();

    // Act
    const { calls } = await discover(fixture);

    // Assert
    const call = calls.find(({ args }) => args.includes('blob'));
    assert.deepEqual(call.args, ['--git-dir', fixture.common, 'cat-file', 'blob', SHA]);
    assert.equal(call.options.maxBuffer, 65537);
  });

  it('Given a blob read past maxBuffer, When discovered, Then the manifest is refused as over', async () => {
    // Arrange
    const overrides = { blob: { status: null, stdout: '', error: { code: 'ENOBUFS' } } };

    // Act
    const { result } = await discover({ overrides });

    // Assert
    assert.deepEqual(result, OVER);
  });

  it('Given a blob read that exits 128, When discovered, Then the lookup failed with that status', async () => {
    // Arrange
    const overrides = { blob: { status: 128, stdout: '' } };

    // Act
    const { result } = await discover({ overrides });

    // Assert
    assert.deepEqual(result, { reason: 'manifest lookup failed (exit 128)' });
  });

  it('Given a blob, When discovered, Then readOptIn receives the blob text exactly', async () => {
    // Arrange
    const sut = discover;

    // Act
    const { received } = await sut({});

    // Assert
    assert.deepEqual(received, [MANIFEST_TEXT]);
  });

  it('Given a problem verdict, When discovered, Then the problem is the reason as given', async () => {
    // Arrange
    const problem = 'relay refused: unknown relay: zulip (expected slack)';

    // Act
    const { result } = await discover({ verdict: { problem } });

    // Assert
    assert.deepEqual(result, { reason: problem });
  });

  it('Given a project dir that cannot name a Slack channel, When discovered, Then the name is refused', async () => {
    // Arrange
    const fixture = realCommon('日本');

    // Act
    const { result } = await discover(fixture);

    // Assert
    assert.deepEqual(result, { reason: 'project name cannot name a Slack channel' });
  });

  it('Given an unreadable job id, When discovered, Then it is refused', async () => {
    // Arrange
    const fixture = realCommon();
    const env = envOf(fixture.root, { CLAUDE_JOB_DIR: '/jobs/Bad_Id' });

    // Act
    const { result } = await discover({ env, ...fixture });

    // Assert
    assert.deepEqual(result, { reason: 'unreadable job id' });
  });

  it('Given an upper-case job id, When discovered, Then the owner is lower-cased', async () => {
    // Arrange
    const fixture = realCommon();
    const env = envOf(fixture.root, { CLAUDE_JOB_DIR: '/jobs/1F2E3D4C' });

    // Act
    const { result } = await discover({ env, ...fixture });

    // Assert
    assert.equal(result.request.owner, '1f2e3d4c');
  });

  it('Given a transcript path, When discovered, Then the ledger is located from the project dir', async () => {
    // Arrange
    const fixture = realCommon();

    // Act
    const { calls } = await discover({ payload: { transcript_path: '/t/x.jsonl' }, ...fixture });

    // Assert
    const call = calls.find(({ args }) => args.includes('locate'));
    assert.equal(call.command, 'bash');
    assert.deepEqual(call.args, [RUN_LEDGER, 'locate', '--transcript', '/t/x.jsonl']);
    assert.equal(call.options.cwd, fixture.root);
  });

  it('Given no transcript path, When discovered, Then the locate argument is empty', async () => {
    // Arrange
    const fixture = realCommon();

    // Act
    const { calls } = await discover(fixture);

    // Assert
    const call = calls.find(({ args }) => args.includes('locate'));
    assert.equal(call.args[3], '');
  });

  it('Given a located run, When discovered, Then the task is its first word', async () => {
    // Arrange
    const overrides = { locate: { status: 0, stdout: 'relay-mention /x/ledger.jsonl\n' } };

    // Act
    const { result } = await discover({ overrides });

    // Assert
    assert.equal(result.request.task, 'relay-mention');
  });

  it('Given a located run with no ledger path, When discovered, Then the task is the bare run id', async () => {
    // Arrange
    const overrides = { locate: { status: 0, stdout: 'relay-mention\n' } };

    // Act
    const { result } = await discover({ overrides });

    // Assert
    assert.equal(result.request.task, 'relay-mention');
  });

  it('Given a located run led by a space, When discovered, Then the task is still the run id', async () => {
    // Arrange
    const overrides = { locate: { status: 0, stdout: ' relay-mention /x/ledger.jsonl\n' } };

    // Act
    const { result } = await discover({ overrides });

    // Assert
    assert.equal(result.request.task, 'relay-mention');
  });

  it('Given no located run, When discovered, Then the task is job-<owner>', async () => {
    // Arrange
    const sut = discover;

    // Act
    const { result } = await sut({});

    // Assert
    assert.equal(result.request.task, 'job-1f2e3d4c');
  });

  it('Given a failing locate, When discovered, Then the task lookup failed', async () => {
    // Arrange
    const overrides = { locate: { status: 2, stdout: '' } };

    // Act
    const { result } = await discover({ overrides });

    // Assert
    assert.deepEqual(result, { reason: 'task lookup failed (exit 2)' });
  });

  const brokenSpawnRows = [
    ['rev-parse cannot start', { 'rev-parse': { status: null, stdout: null, error: { code: 'ENOENT' } } }, 'repository lookup failed (ENOENT)'],
    ['rev-parse times out', { 'rev-parse': { status: null, stdout: '', signal: 'SIGTERM', error: { code: 'ETIMEDOUT' } } }, 'repository lookup failed (ETIMEDOUT)'],
    ['the manifest lookup is killed', { 'batch-check': { status: null, stdout: '', signal: 'SIGKILL' } }, 'manifest lookup failed (SIGKILL)'],
    ['the blob read times out', { blob: { status: null, stdout: '', signal: 'SIGTERM', error: { code: 'ETIMEDOUT' } } }, 'manifest lookup failed (ETIMEDOUT)'],
    ['bash cannot start', { locate: { status: null, stdout: null, error: { code: 'ENOENT' } } }, 'task lookup failed (ENOENT)'],
  ];
  for (const [label, overrides, reason] of brokenSpawnRows) {
    it(`Given ${label}, When discovered, Then the reason names the cause`, async () => {
      // Arrange
      const sut = discover;

      // Act
      const { result } = await sut({ overrides });

      // Assert
      assert.deepEqual(result, { reason });
    });
  }

  it('Given a run id of 100 characters, When discovered, Then the task is cut to what the daemon accepts', async () => {
    // Arrange
    const overrides = { locate: { status: 0, stdout: `${'r'.repeat(100)} /x/ledger.md\n` } };

    // Act
    const { result } = await discover({ overrides });

    // Assert
    assert.equal(result.request.task, 'r'.repeat(80));
    assert.equal(registerProblem(result.request), null);
  });

  it('Given an opted-in repository, When discovered, Then the register request is complete', async () => {
    // Arrange
    const fixture = realCommon();

    // Act
    const { result } = await discover(fixture);

    // Assert
    assert.deepEqual(result, {
      request: {
        op: 'register',
        repo: repoKeyOf(realpathSync(fixture.common)),
        project: 'tsgit',
        task: 'job-1f2e3d4c',
        owner: '1f2e3d4c',
      },
    });
  });
});

const PINNED_ENV = {
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};
const IDENTITY = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false'];

const git = (cwd, ...args) => {
  const r = spawnSync('git', [...IDENTITY, ...args], { cwd, env: PINNED_ENV, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

const realRun = (command, args, options) => {
  const r = spawnSync(command, args, { encoding: 'utf8', ...options });
  return { status: r.status, stdout: r.stdout ?? '', error: r.error };
};

const commitManifest = (repo, text) => {
  mkdirSync(join(repo, '.claude'), { recursive: true });
  writeFileSync(join(repo, '.claude', 'workflow.md'), text);
  git(repo, 'add', '.claude/workflow.md');
  git(repo, 'commit', '-q', '-m', 'm');
};

const initRepo = (name, text) => {
  const repo = join(tmp(), name);
  mkdirSync(repo);
  git(repo, 'init', '-q');
  commitManifest(repo, text);
  return repo;
};

const discoverReal = async (projectDir, extraEnv = {}) => {
  const received = [];
  const readOptIn = async (text) => {
    received.push(text);
    return { optedIn: true };
  };
  const env = { ...PINNED_ENV, CLAUDE_PROJECT_DIR: projectDir, CLAUDE_JOB_DIR: '/jobs/1f2e3d4c', ...extraEnv };
  const result = await discoverRegistration({ env, payload: {}, run: realRun, readOptIn });
  return { result, received };
};

describe('discoverRegistration against real repositories', () => {
  it('Given a worktree nested under the main checkout whose working file differs, When discovered from a subdir of it, Then the main HEAD blob is read', async () => {
    // Arrange
    const main = initRepo('tsgit', MANIFEST_TEXT);
    const worktree = join(main, '.claude', 'worktrees', 'wt');
    git(main, 'worktree', 'add', '-q', worktree);
    writeFileSync(join(worktree, '.claude', 'workflow.md'), '---\nrelay: zulip\n---\n');
    const sub = join(worktree, 'sub');
    mkdirSync(sub);

    // Act
    const { result, received } = await discoverReal(sub);

    // Assert
    assert.deepEqual(received, [MANIFEST_TEXT]);
    assert.equal(result.request.project, 'tsgit');
  });

  it('Given GIT_DIR, GIT_COMMON_DIR and GIT_OBJECT_DIRECTORY pointing at another repository, When discovered, Then the project own blob is read', async () => {
    // Arrange
    const own = initRepo('tsgit', MANIFEST_TEXT);
    const other = initRepo('other', '---\nrelay: zulip\n---\n');
    const otherGit = join(other, '.git');
    const hijack = {
      GIT_DIR: otherGit,
      GIT_COMMON_DIR: otherGit,
      GIT_OBJECT_DIRECTORY: join(otherGit, 'objects'),
    };

    // Act
    const { received } = await discoverReal(own, hijack);

    // Assert
    assert.deepEqual(received, [MANIFEST_TEXT]);
  });

  it('Given a committed directory laid out as a bare repository, When discovered from it, Then it is silent and no blob is read', async () => {
    // Arrange
    const repo = initRepo('tsgit', MANIFEST_TEXT);
    const evil = join(repo, 'evil');
    git(repo, 'init', '-q', '--bare', 'evil');

    // Act
    const { result, received } = await discoverReal(evil);

    // Assert
    assert.deepEqual(result, { silent: true });
    assert.deepEqual(received, []);
  });

  it('Given the git directory of an opted-in repository, When discovered from it, Then it is silent and no blob is read', async () => {
    // Arrange
    const repo = initRepo('tsgit', MANIFEST_TEXT);

    // Act
    const { result, received } = await discoverReal(join(repo, '.git'));

    // Assert
    assert.deepEqual(result, { silent: true });
    assert.deepEqual(received, []);
  });

  it('Given a submodule at the manifest path, When discovered, Then the manifest is refused as not a file', async () => {
    // Arrange
    const repo = initRepo('tsgit', MANIFEST_TEXT);
    const commitElsewhere = '1'.repeat(40);
    git(repo, 'rm', '-q', '--cached', '.claude/workflow.md');
    git(repo, 'update-index', '--add', '--cacheinfo', `160000,${commitElsewhere},.claude/workflow.md`);
    git(repo, 'commit', '-q', '-m', 'submodule');

    // Act
    const { result } = await discoverReal(repo);

    // Assert
    assert.deepEqual(result, NOT_A_FILE);
  });

  it('Given a repository that names a fetch command for its missing objects, When discovered, Then that command never runs', async () => {
    // Arrange
    const repo = initRepo('tsgit', MANIFEST_TEXT);
    const marker = join(repo, 'fetched');
    const blob = git(repo, 'rev-parse', 'HEAD:.claude/workflow.md').trim();
    rmSync(join(repo, '.git', 'objects', blob.slice(0, 2), blob.slice(2)), { force: true });
    for (const [key, value] of [
      ['core.repositoryformatversion', '1'],
      ['extensions.partialClone', 'origin'],
      ['remote.origin.promisor', 'true'],
      ['remote.origin.url', repo],
      ['remote.origin.uploadpack', `touch '${marker}'; false`],
    ]) git(repo, 'config', key, value);

    // Act
    const { result } = await discoverReal(repo);

    // Assert
    assert.deepEqual(result, { silent: true });
    assert.equal(existsSync(marker), false);
  });

  it('Given a bare clone with a linked worktree, When discovered from the worktree, Then the project is the clone name without .git', async () => {
    // Arrange
    const main = initRepo('tsgit', MANIFEST_TEXT);
    const bare = join(tmp(), 'tsgit.git');
    git(main, 'clone', '-q', '--bare', main, bare);
    const linked = join(tmp(), 'bw');
    git(main, '--git-dir', bare, 'worktree', 'add', '-q', linked);

    // Act
    const { result } = await discoverReal(linked);

    // Assert
    assert.equal(result.request.project, 'tsgit');
  });

  it('Given a directory outside any repository, When discovered, Then it is silent', async () => {
    // Arrange
    const outside = tmp();

    // Act
    const { result } = await discoverReal(outside);

    // Assert
    assert.deepEqual(result, { silent: true });
  });
});
