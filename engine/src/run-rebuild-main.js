/**
 * `run-rebuild` — rebuild a run in one call: cross the boundary it is told to, judge who
 * holds the ledger, resolve the pipeline as the run did, then print what the walk needs.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeOutput } from './bounded-output.js';
import { isRegularFile, safeLabel } from './cli-io.js';
import { parseResolveFlags } from './resolve-flags.js';
import { run, scratchFolder } from './run-command.js';
import { PHASE_ID, recordsForRun } from './run-state.js';

const EXIT_OK = 0;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
const EXIT_REFUSED = 3;
const EXIT_BLOCKED = 4;

const LABEL = 'craft-rebuild';
const BLOCKED_LINE = `${LABEL}: blocked, do steps 1 to 3 by hand: the reason is on stderr`;
const CRAFT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEDGER_SCRIPT = join(CRAFT_ROOT, 'scripts', 'run-ledger.sh');
const SKILL_SCRIPT = join(CRAFT_ROOT, 'scripts', 'skill-text.sh');
const LINT_SCRIPT = join(CRAFT_ROOT, 'scripts', 'manifest-lint.sh');
const DRIVER_SCRIPT = join(CRAFT_ROOT, 'scripts', 'driver-state.sh');
const BIN_DIR = join(CRAFT_ROOT, 'engine', 'bin');
const CONFIG_BIN = join(BIN_DIR, 'config-resolve.js');
const RESOLVE_BIN = join(BIN_DIR, 'pipeline-resolve.js');
const STATE_BIN = join(BIN_DIR, 'run-state.js');
const DEFAULT_PIPELINE = join(CRAFT_ROOT, 'pipeline', 'default.yml');
const DEFAULT_MANIFEST = '.claude/workflow.md';
const DRIVER_DRIVEN = 0;
const DRIVER_NOT_DRIVEN = 1;
const RESOLVE_PREFIX = 'RESOLVE:';
const SHELL = 'bash';
const REBUILD_TEXT = ['run', 'rebuild', 'load'];
const FOLDER_PREFIX = 'craft-rebuild.';
const OUTPUT_LIMIT = 28_000;
const CROSS_FLAG = '--cross';
const RESOLVE_PHASE = 'resolve';
const SESSION_PREFIX = 'SESSION:';

const DEFAULT_DEPS = Object.freeze({
  run,
  scratchFolder,
  readFile: (path) => readFileSync(path, 'utf8'),
  isFile: isRegularFile,
  env: process.env,
});

const USAGE = 'usage: run-rebuild <run-id> [--cross <next>]\n';

const RUN_ID = /^[a-z0-9][a-z0-9-]*$/;
const NEXT_PHASE = new RegExp(`^${PHASE_ID}$`);

function parseRequest([runId = '', ...rest]) {
  if (!RUN_ID.test(runId)) return null;
  if (rest.length === 0) return { runId, next: null };
  const [flag, next = ''] = rest;
  const isCross = rest.length === 2 && flag === CROSS_FLAG && NEXT_PHASE.test(next);
  return isCross ? { runId, next } : null;
}

class RebuildStop extends Error {
  constructor(message, exitCode) {
    super(message);
    this.exitCode = exitCode;
  }
}

const note = ({ io }, message) => io.stderr.write(`${LABEL}: ${message}\n`);

function child(ports, file, args, input) {
  const result = ports.run(file, args, input);
  if (result.stderr) ports.io.stderr.write(result.stderr);
  return result;
}

function piece(ports, name, file, args, input) {
  const { code, stdout } = child(ports, file, args, input);
  if (code !== EXIT_OK) throw new Error(`${name} failed (exit ${code})`);
  return stdout;
}

const ledgerChild = (ports, verb, args, input) =>
  child(ports, SHELL, [LEDGER_SCRIPT, verb, ...args], input);

const firstLine = (text) => text.replace(/\n$/, '');
const exitOfCross = (code) => (code === EXIT_USAGE || code === EXIT_REFUSED ? code : EXIT_FAILED);

function cross({ runId, next }, ports) {
  const outcome = ports.io.readStdin();
  const { code, stdout } = ledgerChild(ports, 'cross', [runId, next], outcome);
  if (code !== EXIT_OK) throw new RebuildStop(`nothing crossed (exit ${code})`, exitOfCross(code));
  return { outcome: firstLine(outcome), located: firstLine(stdout) };
}

function locate({ runId }, ports) {
  const { code, stdout } = ledgerChild(ports, 'locate', ['--run', runId]);
  if (code !== EXIT_OK) throw new Error(`run-ledger.sh locate failed (exit ${code})`);
  return firstLine(stdout);
}

const callerOf = ({ env }) => env.CLAUDE_CODE_SESSION_ID ?? '';

// The ledger path follows the run key and may itself hold a blank.
const ledgerPathOf = (located) => located.slice(located.indexOf(' ') + 1);

// The text after the prefix on the run's last record that opens with it, or null.
function lastValueOf({ runId }, located, prefix, ports) {
  const lines = ports.readFile(ledgerPathOf(located)).split('\n');
  const last = recordsForRun(lines, runId).findLast(({ record }) => record.startsWith(prefix));
  return last ? last.record.slice(prefix.length).trim() : null;
}

// No SESSION record holds for everyone. One with an empty id holds for a session with none.
function holds(request, located, ports) {
  const holder = lastValueOf(request, located, SESSION_PREFIX, ports);
  return holder === null || holder === callerOf(ports);
}

function takeRun(request, located, ports) {
  if (holds(request, located, ports)) return;
  const line = `${SESSION_PREFIX} ${callerOf(ports)}\n`;
  const { code } = ledgerChild(ports, 'append', [request.runId, RESOLVE_PHASE], line);
  if (code !== EXIT_OK) throw new Error(`run-ledger.sh append failed (exit ${code})`);
}

function judgeHolder(request, located, ports) {
  if (holds(request, located, ports)) return;
  const message = `another session holds the run ${request.runId}`;
  throw new RebuildStop(message, EXIT_REFUSED);
}

const sectionText = (ports) => piece(ports, 'skill-text.sh', SHELL, [SKILL_SCRIPT, ...REBUILD_TEXT]);

function print(ports, head, blocks) {
  const folder = ports.scratchFolder(FOLDER_PREFIX);
  const titled = blocks.map(([name, text]) => ({ name, title: name, text }));
  ports.io.stdout.write(composeOutput({ label: LABEL, head }, titled, OUTPUT_LIMIT, folder));
}

function printClosed({ runId }, ports) {
  const head = [`${LABEL}: ${runId} has no open ledger, follow Closed run`];
  print(ports, head, [['rebuild', sectionText(ports)]]);
  return EXIT_OK;
}

function flagsOf(request, located, ports) {
  const text = lastValueOf(request, located, RESOLVE_PREFIX, ports);
  if (text === null) throw new Error('no RESOLVE: line on the ledger');
  const flags = parseResolveFlags(text);
  if (!flags.ok) throw new Error(flags.reason);
  return { ...flags, shown: safeLabel(text) };
}

function manifestOf(config, ports) {
  if (config === null) return ports.isFile(DEFAULT_MANIFEST) ? DEFAULT_MANIFEST : null;
  const args = [CONFIG_BIN, config];
  return firstLine(piece(ports, 'config-resolve.js', process.execPath, args));
}

function resolutionOf(manifest, flagArgs, ports) {
  if (manifest !== null) piece(ports, 'manifest-lint.sh', SHELL, [LINT_SCRIPT, manifest]);
  const manifestArgs = manifest === null ? [] : [manifest];
  const args = [RESOLVE_BIN, DEFAULT_PIPELINE, ...manifestArgs, ...flagArgs];
  return piece(ports, 'pipeline-resolve.js', process.execPath, args);
}

function stateOf({ runId }, located, resolution, ports) {
  const args = [STATE_BIN, ledgerPathOf(located), '--run', runId];
  return piece(ports, 'run-state.js', process.execPath, args, resolution);
}

// Exit 1 is the plain answer "not driven": only another code has something to say.
function drivenState(ports) {
  const { code, stderr } = ports.run(SHELL, [DRIVER_SCRIPT, 'active']);
  if (code === DRIVER_DRIVEN) return 'driven';
  if (code !== DRIVER_NOT_DRIVEN) ports.io.stderr.write(stderr);
  return 'not driven';
}

const compact = (json) => JSON.stringify(JSON.parse(json));

const headOf = ({ title, located, driven, flags }) => [title, located, driven, flags].filter(Boolean);

// `known` collects the header lines as they become true.
function printOpen(request, located, known, ports) {
  const { config, args, shown } = flagsOf(request, located, ports);
  const manifest = manifestOf(config, ports);
  known.flags = `${LABEL}: flags ${shown}, manifest ${manifest === null ? 'none' : safeLabel(manifest)}`;
  const resolution = resolutionOf(manifest, args, ports);
  const state = stateOf(request, located, resolution, ports);
  known.driven = `${LABEL}: ${drivenState(ports)}`;
  const section = sectionText(ports);
  const blocks = [['state', compact(state)], ['rebuild', section], ['resolution', compact(resolution)]];
  print(ports, headOf(known), blocks);
  return EXIT_OK;
}

const titleOf = ({ runId, next }, crossing) =>
  `${LABEL}: ${runId} ${crossing ? `crossed ${next}: ${crossing.outcome}` : 'nothing crossed'}`;

function rebuild(request, crossing, known, ports) {
  const located = crossing ? crossing.located : locate(request, ports);
  if (located === '') return printClosed(request, ports);
  known.located = located;
  if (crossing) takeRun(request, located, ports);
  else judgeHolder(request, located, ports);
  return printOpen(request, located, known, ports);
}

// The section still goes out, so the session can do the steps by hand.
function printBlocked(known, ports) {
  const { code, stdout } = child(ports, SHELL, [SKILL_SCRIPT, ...REBUILD_TEXT]);
  const blocks = code === EXIT_OK ? [['rebuild', stdout]] : [];
  print(ports, [...headOf(known), BLOCKED_LINE], blocks);
  return EXIT_BLOCKED;
}

function fail(error, ports) {
  note(ports, error.message);
  return error.exitCode ?? EXIT_FAILED;
}

function rebuildOrBlock(request, crossing, ports) {
  const known = { title: titleOf(request, crossing) };
  try {
    return rebuild(request, crossing, known, ports);
  } catch (error) {
    if (error instanceof RebuildStop) return fail(error, ports);
    note(ports, error.message);
    return printBlocked(known, ports);
  }
}

/**
 * @param {string[]} argv
 * @param {{ stdout: { write(s: string): void }, stderr: { write(s: string): void }, readStdin: () => string }} io
 * @param {Partial<typeof DEFAULT_DEPS>} [deps]
 * @returns {number} exit code
 */
export function main(argv, io, deps = {}) {
  const request = parseRequest(argv);
  if (!request) {
    io.stderr.write(USAGE);
    return EXIT_USAGE;
  }
  const ports = { ...DEFAULT_DEPS, ...deps, io };
  let crossing = null;
  try {
    if (request.next !== null) crossing = cross(request, ports);
  } catch (error) {
    return fail(error, ports);
  }
  return rebuildOrBlock(request, crossing, ports);
}
