/**
 * `unpinned-sentences-main` — deletes each sentence a branch adds to the rule files, one at a
 * time and in a throwaway clone, and prints those whose loss leaves the tests green.
 */

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text as textOf } from 'node:stream/consumers';
import { EXIT_ERR, EXIT_OK, safeLabel } from './cli-io.js';
import { addedSentences, isRuleFile, isTestFile, selectTests, withoutSentence } from './unpinned-sentences.js';

const EXIT_USAGE = 2;
const USAGE = 'usage: unpinned-sentences.sh <base-ref>\n';
const LABEL = 'unpinned-sentences';
const NO_TEST_FILE = 'no test file reads skills, agents, contracts or hooks';

const TEMP_PREFIX = 'craft-unpinned-';
const DEPENDENCIES = 'engine/node_modules';
// equivalent mutant (no `^`): the mode is the only place of a row where these digits can stand before ` blob `
const REGULAR_FILE_ROW = /^100\d{3} blob (\S+)\t([^]+)/;
const SHORT_SHA_LENGTH = 7;
const MAX_REMOVE_RETRIES = 5;

const MAX_TEST_PROCESSES = 4;
const TEST_TIMEOUT_MS = 120_000;
// The longest delay that a timer takes, 24 days.
const NO_TIME_LIMIT_MS = 2 ** 31 - 1;
const STOP_SIGNALS = Object.freeze(['SIGINT', 'SIGTERM', 'SIGHUP']);
// The first makes a test file run nothing. Each other one aims git at a repository, an object store or an
// index that is not the one of its working directory. A clone would then write into the user's repository.
const AMBIENT_KEYS = Object.freeze([
  'NODE_TEST_CONTEXT',
  'GIT_DIR',
  'GIT_COMMON_DIR',
  'GIT_WORK_TREE',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_PREFIX',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_QUARANTINE_PATH',
  'GIT_REFERENCE_BACKEND',
  'GIT_NAMESPACE',
  'GIT_SHALLOW_FILE',
  'GIT_GRAFT_FILE',
  'GIT_REPLACE_REF_BASE',
  'GIT_NO_REPLACE_OBJECTS',
]);
// macOS answers EPERM, not ESRCH, for a group that ended and is not reaped yet.
const GROUP_ENDED_CODES = Object.freeze(['ESRCH', 'EPERM']);

const stoppedBy = (cause) => new Error(`stopped by ${cause}`);

/** Settles as `work` does, and fails at once when the run is stopped: no wait outlives a stop. */
function untilStopped(signal, work) {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop);
    if (signal.aborted) stop();
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/** Writes and waits for the outcome, so nothing runs on behind a closed output. */
function print({ signal }, stream, text) {
  const written = new Promise((resolve, reject) => {
    stream.write(text, (err) => (err ? reject(stoppedBy(err.message)) : resolve()));
  });
  return untilStopped(signal, written);
}

/** Ends a child with every process it started. One that could not start has no group. */
function killGroup(child) {
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (err) {
    if (!GROUP_ENDED_CODES.includes(err.code)) throw err;
  }
}

/**
 * Runs a command and gives its exit code and the text of its pipes. It leads its own process group, which is
 * killed when it exits, when the run is stopped and at the time limit. No failure is told before it exits.
 */
async function runGroup({ env, signal }, command, args, { timeoutMs = NO_TIME_LIMIT_MS, ...options }) {
  signal.throwIfAborted();
  const child = spawn(command, args, { ...options, env, detached: true });
  const kill = () => killGroup(child);
  const timer = setTimeout(kill, timeoutMs);
  signal.addEventListener('abort', kill);
  const release = () => {
    clearTimeout(timer);
    signal.removeEventListener('abort', kill);
  };
  const exited = once(child, 'exit').finally(release).then(([code]) => {
    kill();
    return code;
  });
  // A host with no free file descriptor gives a child with no `stdio`: a throw here would leave `exited` unhandled.
  const pipes = (child.stdio ?? []).filter((stream) => stream !== null);
  try {
    const [code, ...texts] = await untilStopped(signal, Promise.all([exited, ...pipes.map(textOf)]));
    return { code, texts };
  } finally {
    await exited;
  }
}

function withoutAmbientKeys(env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !AMBIENT_KEYS.includes(key)));
}

/** Runs git in `cwd` and gives its output; a failure carries what git said. */
async function git(host, cwd, args) {
  const { code, texts } = await runGroup(host, 'git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const [stdout, stderr] = texts;
  if (code !== 0) throw new Error(stderr.trim() || `git ${args[0]} failed: ${code}`);
  return stdout;
}

const gitLine = async (host, cwd, args) => (await git(host, cwd, args)).trimEnd();

/** A clone of the head commit, linked to the dependencies of the tree it comes from. */
async function cloneHead(host, folder, base) {
  const root = await gitLine(host, host.cwd, ['rev-parse', '--show-toplevel']);
  const named = await gitLine(host, root, ['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`]);
  const tree = join(folder, 'tree');
  await git(host, root, ['clone', '--quiet', root, tree]);
  if (existsSync(join(root, DEPENDENCIES))) symlinkSync(join(root, DEPENDENCIES), join(tree, DEPENDENCIES));
  const head = await gitLine(host, tree, ['rev-parse', 'HEAD']);
  return { tree, head, base: await gitLine(host, root, ['merge-base', named, head]) };
}

/** The regular files of a commit that are wanted; a link is left out, so no write follows it. */
async function trackedFiles(host, tree, commit, isWanted) {
  const listing = await git(host, tree, ['ls-tree', '-r', '-z', commit]);
  return listing
    .split('\0')
    .map((row) => REGULAR_FILE_ROW.exec(row))
    .filter((match) => match !== null)
    .map(([, blob, file]) => ({ blob, file }))
    .filter(({ file }) => isWanted(file));
}

async function baseTexts(host, { tree, base }) {
  const texts = [];
  for (const { blob, file } of await trackedFiles(host, tree, base, isRuleFile)) {
    texts.push({ file, text: await git(host, tree, ['cat-file', 'blob', blob]) });
  }
  return texts;
}

const headTexts = (tree, files) => files.map(({ file }) => ({ file, text: readFileSync(join(tree, file), 'utf8') }));

/** Whether the test file exits 0. */
async function runsGreen(host, tree, file) {
  const { code } = await runGroup(host, process.execPath, [file], { cwd: tree, stdio: 'ignore', timeoutMs: host.timeoutMs });
  return code === 0;
}

/** Red twice is red. Red then green is a flake: it counts as green and is told on stderr. */
async function isRed(host, tree, file) {
  if (await runsGreen(host, tree, file)) return false;
  if (!(await runsGreen(host, tree, file))) return true;
  await print(host, host.io.stderr, `${LABEL}: ${safeLabel(file)} went red, then green on a second run\n`);
  return false;
}

/** The red ones of `files`, four at once. No other file starts once `limit` of them are red. */
async function redFiles(host, tree, files, limit) {
  const waiting = [...files];
  const red = [];
  const lane = async () => {
    while (waiting.length > 0 && red.length < limit) {
      const file = waiting.shift();
      if (await isRed(host, tree, file)) red.push(file);
    }
  };
  const stopAll = (err) => {
    host.stop(err);
    throw err;
  };
  // A lane that fails stops the others. Every lane ends before the failure is told, so no child outlives the clone.
  const lanes = await Promise.allSettled(Array.from({ length: MAX_TEST_PROCESSES }, () => lane().catch(stopAll)));
  const failed = lanes.find(({ status }) => status === 'rejected');
  if (failed) throw failed.reason;
  return red.sort();
}

/** Throws when the unchanged clone cannot judge every sentence. */
async function checkCleanCopy(host, tree, testFiles, sentences) {
  if (sentences.some((sentence) => selectTests(testFiles, [sentence]).length === 0)) throw new Error(NO_TEST_FILE);
  const red = await redFiles(host, tree, selectTests(testFiles, sentences), Infinity);
  if (red.length > 0) throw new Error(`the clean copy is red, nothing judged: ${red.join(', ')}`);
}

async function survives(host, tree, testFiles, sentence) {
  const path = join(tree, sentence.file);
  const source = readFileSync(path, 'utf8');
  try {
    writeFileSync(path, withoutSentence(source, sentence));
    const red = await redFiles(host, tree, selectTests(testFiles, [sentence]), 1);
    return red.length === 0;
  } finally {
    writeFileSync(path, source);
  }
}

async function printSurvivors(host, tree, testFiles, sentences) {
  let count = 0;
  for (const sentence of sentences) {
    if (!(await survives(host, tree, testFiles, sentence))) continue;
    await print(host, host.io.stdout, `${safeLabel(sentence.file)}:${sentence.line} | ${safeLabel(sentence.text)}\n`);
    count += 1;
  }
  return count;
}

async function judgeBranch(host, folder, baseRef) {
  const { tree, base, head } = await cloneHead(host, folder, baseRef);
  const commits = `(base ${base.slice(0, SHORT_SHA_LENGTH)}, head ${head.slice(0, SHORT_SHA_LENGTH)})`;
  const headRules = headTexts(tree, await trackedFiles(host, tree, head, isRuleFile));
  const sentences = addedSentences(await baseTexts(host, { tree, base }), headRules);
  if (sentences.length === 0) {
    await print(host, host.io.stdout, `UNPINNED: no added sentence ${commits}\n`);
    return;
  }
  const testFiles = headTexts(tree, await trackedFiles(host, tree, head, isTestFile));
  await checkCleanCopy(host, tree, testFiles, sentences);
  const count = await printSurvivors(host, tree, testFiles, sentences);
  await print(host, host.io.stdout, `UNPINNED: ${count} of ${sentences.length} added sentences survive ${commits}\n`);
}

async function inTempFolder(parent, act) {
  const folder = mkdtempSync(join(parent, TEMP_PREFIX));
  try {
    await act(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: MAX_REMOVE_RETRIES });
  }
}

/** Turns the stop signals into one abort; the returned function takes the listeners off. */
function abortOnSignals(signals, controller) {
  const stop = (name) => controller.abort(stoppedBy(name));
  for (const name of STOP_SIGNALS) signals.on(name, stop);
  return () => {
    for (const name of STOP_SIGNALS) signals.off(name, stop);
  };
}

/** Turns a failed write into the same abort. The listeners stay: the error of the last write comes after the run. */
function abortOnClosedOutput({ stdout, stderr }, controller) {
  const stop = (err) => controller.abort(stoppedBy(err.message));
  stdout.on('error', stop);
  stderr.on('error', stop);
}

/**
 * @param {string[]} argv the base ref, alone
 * @param {{ stdout: import('node:stream').Writable, stderr: import('node:stream').Writable }} io
 * @param {{ cwd?: string, env?: object, temp?: string, signals?: import('node:events').EventEmitter, timeoutMs?: number }} [surroundings]
 * @returns {Promise<number>} 0 for a complete run, 1 for one that judged nothing or not everything, 2 for a wrong call
 */
export async function main(argv, io, surroundings = {}) {
  const controller = new AbortController();
  abortOnClosedOutput(io, controller);
  if (argv.length !== 1) {
    io.stderr.write(USAGE);
    return EXIT_USAGE;
  }
  const { cwd = process.cwd(), env = process.env, temp = tmpdir(), signals = process, timeoutMs = TEST_TIMEOUT_MS } = surroundings;
  const { signal } = controller;
  const stop = (err) => controller.abort(err);
  const host = { io, cwd, env: withoutAmbientKeys(env), signal, stop, timeoutMs };
  const release = abortOnSignals(signals, controller);
  try {
    await inTempFolder(temp, (folder) => judgeBranch(host, folder, argv[0]));
    return EXIT_OK;
  } catch (err) {
    const cause = signal.aborted ? signal.reason : err;
    // The run has failed already: a stderr that cannot take the cause changes nothing.
    await Promise.allSettled([print(host, io.stderr, `${LABEL}: ${safeLabel(cause.message)}\n`)]);
    return EXIT_ERR;
  } finally {
    release();
  }
}
