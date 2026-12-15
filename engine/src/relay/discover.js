import { realpathSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OWNER_ID } from './lanes.js';
import { CHANNEL_NAME, projectOf, repoKeyOf } from './project.js';

export const MANIFEST_PATH = '.claude/workflow.md';
export const MAX_MANIFEST_BYTES = 65536;
export const RUN_LEDGER = fileURLToPath(
  new URL('../../../scripts/run-ledger.sh', import.meta.url),
);

const SILENT = { silent: true };
const GIT_ENV_PREFIX = 'GIT_';
const MISSING_LINE = `HEAD:${MANIFEST_PATH} missing`;
const BLOB_LINE = /^([0-9a-f]{40,64}) blob ([0-9]+)$/;
const OTHER_LINE = /^[0-9a-f]{40,64} [a-z]+ [0-9]+$/;
const NO_BUFFER_LEFT = 'ENOBUFS';
const OVER_REASON = `manifest refused: over ${MAX_MANIFEST_BYTES} bytes`;
const NOT_A_FILE_REASON = 'manifest refused: not a file';

export const gitEnvOf = (env) =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith(GIT_ENV_PREFIX)));

export const manifestEntryOf = (line) => {
  if (line === MISSING_LINE) return { missing: true };
  const blob = BLOB_LINE.exec(line);
  if (blob) {
    if (Number(blob[2]) > MAX_MANIFEST_BYTES) return { reason: OVER_REASON };
    return { sha: blob[1] };
  }
  if (OTHER_LINE.test(line)) return { reason: NOT_A_FILE_REASON };
  return null;
};

const lookupFailed = (status) => ({ reason: `manifest lookup failed (exit ${status})` });

const commonDirOf = (run, env, projectDir) => {
  const probe = run(
    'git',
    [
      '-c',
      'safe.bareRepository=explicit',
      '-C',
      projectDir,
      'rev-parse',
      '--path-format=absolute',
      '--git-common-dir',
      '--is-inside-git-dir',
    ],
    { env: gitEnvOf(env) },
  );
  if (probe.status !== 0) return null;
  const [common, insideGitDir] = probe.stdout.split('\n');
  if (insideGitDir !== 'false') return null;
  try {
    return realpathSync(common);
  } catch {
    return null;
  }
};

const manifestSha = (run, env, common) => {
  const listed = run('git', ['--git-dir', common, 'cat-file', '--batch-check'], {
    env: gitEnvOf(env),
    input: `HEAD:${MANIFEST_PATH}\n`,
  });
  if (listed.status !== 0) return lookupFailed(listed.status);
  return manifestEntryOf(listed.stdout.replace(/\n$/, '')) ?? lookupFailed(0);
};

const manifestText = (run, env, common, sha) => {
  const blob = run('git', ['--git-dir', common, 'cat-file', 'blob', sha], {
    env: gitEnvOf(env),
    maxBuffer: MAX_MANIFEST_BYTES + 1,
  });
  if (blob.error?.code === NO_BUFFER_LEFT) return { reason: OVER_REASON };
  if (blob.status !== 0) return lookupFailed(blob.status);
  return { text: blob.stdout };
};

const optedInManifest = async ({ run, env, common, readOptIn }) => {
  const entry = manifestSha(run, env, common);
  if (entry.missing) return SILENT;
  if (!entry.sha) return entry;
  const read = manifestText(run, env, common, entry.sha);
  if (read.reason) return read;
  const verdict = await readOptIn(read.text);
  if (verdict.problem) return { reason: verdict.problem };
  return verdict.optedIn === true ? { optedIn: true } : SILENT;
};

const taskOf = (run, env, payload, owner) => {
  const located = run('bash', [RUN_LEDGER, 'locate', '--transcript', payload.transcript_path ?? ''], {
    env: gitEnvOf(env),
    cwd: env.CLAUDE_PROJECT_DIR,
  });
  if (located.status !== 0) return { reason: `task lookup failed (exit ${located.status})` };
  const [word] = located.stdout.trim().split(' ');
  return { task: word || `job-${owner}` };
};

export const discoverRegistration = async ({ env, payload, run, readOptIn }) => {
  const projectDir = env.CLAUDE_PROJECT_DIR;
  if (!projectDir) return SILENT;
  const common = commonDirOf(run, env, projectDir);
  if (!common) return SILENT;
  const manifest = await optedInManifest({ run, env, common, readOptIn });
  if (!manifest.optedIn) return manifest;
  const project = projectOf(common);
  if (!CHANNEL_NAME.test(project)) return { reason: 'project name cannot name a Slack channel' };
  const owner = basename(env.CLAUDE_JOB_DIR ?? '').toLowerCase();
  if (!OWNER_ID.test(owner)) return { reason: 'unreadable job id' };
  const located = taskOf(run, env, payload, owner);
  if (located.reason) return located;
  return {
    request: { op: 'register', repo: repoKeyOf(common), project, task: located.task, owner },
  };
};
