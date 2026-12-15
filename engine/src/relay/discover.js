import { realpathSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_TASK_LENGTH, OWNER_ID } from './lanes.js';
import { CHANNEL_NAME, projectOf, repoKeyOf } from './project.js';

export const MANIFEST_PATH = '.claude/workflow.md';
export const MAX_MANIFEST_BYTES = 65536;
// A git directory that blocks a read must not hold the session for the hook's whole day.
export const SPAWN_TIMEOUT_MS = 30000;
export const RUN_LEDGER = fileURLToPath(
  new URL('../../../scripts/run-ledger.sh', import.meta.url),
);

const SILENT = { silent: true };
const GIT_ENV_PREFIX = 'GIT_';
const MISSING_LINE = `HEAD:${MANIFEST_PATH} missing`;
const BLOB_LINE = /^([0-9a-f]{40,64}) blob ([0-9]+)$/;
// A submodule line carries no size.
const OTHER_LINE = /^[0-9a-f]{40,64} [a-z]+( [0-9]+)?$/;
const NO_BUFFER_LEFT = 'ENOBUFS';
const OVER_REASON = `manifest refused: over ${MAX_MANIFEST_BYTES} bytes`;
const NOT_A_FILE_REASON = 'manifest refused: not a file';

// A repository can name the command that fetches its missing objects: reading the manifest must not run it.
export const gitEnvOf = (env) => ({
  ...Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith(GIT_ENV_PREFIX))),
  GIT_NO_LAZY_FETCH: '1',
});

const spawnerOf = (run, env) => {
  const guarded = { env: gitEnvOf(env), timeout: SPAWN_TIMEOUT_MS };
  return (command, args, options = {}) => run(command, args, { ...guarded, ...options });
};

// A child that never started or was killed has no exit status: its error code or signal says why.
const causeOf = ({ status, signal, error }) => (status === null ? (error?.code ?? signal) : `exit ${status}`);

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

const lookupFailed = (child) => ({ reason: `manifest lookup failed (${causeOf(child)})` });

const COMMON_DIR_QUERY = ['rev-parse', '--path-format=absolute', '--git-common-dir', '--is-inside-git-dir'];

const commonDirOf = (spawn, projectDir) => {
  const probe = spawn('git', ['-c', 'safe.bareRepository=explicit', '-C', projectDir, ...COMMON_DIR_QUERY]);
  if (probe.status === null) return { reason: `repository lookup failed (${causeOf(probe)})` };
  if (probe.status !== 0) return SILENT;
  const [common, insideGitDir] = probe.stdout.split('\n');
  if (insideGitDir !== 'false') return SILENT;
  try {
    return { common: realpathSync(common) };
  } catch {
    // The directory went away between the two calls: there is no repository left to opt in.
    return SILENT;
  }
};

const manifestSha = (spawn, common) => {
  const listed = spawn('git', ['--git-dir', common, 'cat-file', '--batch-check'], { input: `HEAD:${MANIFEST_PATH}\n` });
  if (listed.status !== 0) return lookupFailed(listed);
  return manifestEntryOf(listed.stdout.replace(/\n$/, '')) ?? lookupFailed(listed);
};

const manifestText = (spawn, common, sha) => {
  const blob = spawn('git', ['--git-dir', common, 'cat-file', 'blob', sha], { maxBuffer: MAX_MANIFEST_BYTES + 1 });
  if (blob.error?.code === NO_BUFFER_LEFT) return { reason: OVER_REASON };
  if (blob.status !== 0) return lookupFailed(blob);
  return { text: blob.stdout };
};

const optedInManifest = async ({ spawn, common, readOptIn }) => {
  const entry = manifestSha(spawn, common);
  if (entry.missing) return SILENT;
  if (!entry.sha) return entry;
  const read = manifestText(spawn, common, entry.sha);
  if (read.reason) return read;
  const verdict = await readOptIn(read.text);
  if (verdict.problem) return { reason: verdict.problem };
  return verdict.optedIn === true ? { optedIn: true } : SILENT;
};

// A run id has no length limit of its own, while the daemon bounds a task.
const taskOf = ({ spawn, projectDir, payload, owner }) => {
  const located = spawn('bash', [RUN_LEDGER, 'locate', '--transcript', payload.transcript_path ?? ''], { cwd: projectDir });
  if (located.status !== 0) return { reason: `task lookup failed (${causeOf(located)})` };
  const [runId] = located.stdout.trim().split(' ');
  return { task: runId.slice(0, MAX_TASK_LENGTH) || `job-${owner}` };
};

const requestFor = ({ spawn, env, payload, common }) => {
  const project = projectOf(common);
  if (!CHANNEL_NAME.test(project)) return { reason: 'project name cannot name a Slack channel' };
  const owner = basename(env.CLAUDE_JOB_DIR).toLowerCase();
  if (!OWNER_ID.test(owner)) return { reason: 'unreadable job id' };
  const located = taskOf({ spawn, projectDir: env.CLAUDE_PROJECT_DIR, payload, owner });
  if (located.reason) return located;
  return { request: { op: 'register', repo: repoKeyOf(common), project, task: located.task, owner } };
};

// The caller has checked that env.CLAUDE_JOB_DIR is set: that is what makes the session a background one.
export const discoverRegistration = async ({ env, payload, run, readOptIn }) => {
  const projectDir = env.CLAUDE_PROJECT_DIR;
  if (!projectDir) return SILENT;
  const spawn = spawnerOf(run, env);
  const found = commonDirOf(spawn, projectDir);
  if (!found.common) return found;
  const { common } = found;
  const manifest = await optedInManifest({ spawn, common, readOptIn });
  if (!manifest.optedIn) return manifest;
  return requestFor({ spawn, env, payload, common });
};
