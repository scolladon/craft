/**
 * `run-rebuild` — rebuild a run in one call: cross the boundary it is told to, judge who
 * holds the ledger, resolve the pipeline as the run did, then print what the walk needs.
 */

import { readFileSync } from 'node:fs';
import { composeOutput, printCallLine } from './bounded-output.js';
import { isRegularFile, safeLabel } from './cli-io.js';
import {
  CallStop, LEDGER_SCRIPT, OUTPUT_LIMIT, PHASE_ID_PATTERN, RUN_ID_PATTERN, SHELL, SKILL_SCRIPT,
  binPath, child, craftPath, ledgerPathOf, locateRun, noteOf, piece, scriptPath, withoutFinalNewline,
} from './merged-call.js';
import { parseResolveFlags } from './resolve-flags.js';
import { run, scratchFolder } from './run-command.js';
import { RESOLVE_PHASE, recordsForRun, sessionRecords } from './run-state.js';

const EXIT_OK = 0;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
const EXIT_REFUSED = 3;
const EXIT_BLOCKED = 4;

const LABEL = 'craft-rebuild';
const BLOCKED_LINE = `${LABEL}: blocked, do steps 1 to 3 by hand: the reason is on stderr`;
const KEPT_BLOCKED_LINE = `${LABEL}: blocked, the reason is on stderr. When you do not hold the rebuild section, print it with the call below, then follow its exit table`;
const LINT_SCRIPT = scriptPath('manifest-lint.sh');
const DRIVER_SCRIPT = scriptPath('driver-state.sh');
const CONFIG_BIN = binPath('config-resolve.js');
const RESOLVE_BIN = binPath('pipeline-resolve.js');
const STATE_BIN = binPath('run-state.js');
const DEFAULT_PIPELINE = craftPath('pipeline', 'default.yml');
const DEFAULT_MANIFEST = '.claude/workflow.md';
const DRIVER_DRIVEN = 0;
const DRIVER_NOT_DRIVEN = 1;
const RESOLVE_PREFIX = 'RESOLVE:';
const REBUILD_TEXT = ['run', 'rebuild', 'load'];
const FOLDER_PREFIX = 'craft-rebuild.';
const CROSS_FLAG = '--cross';
const SESSION_PREFIX = 'SESSION:';
const KEPT_OUTCOME_PATTERN = /^not compacted: (?!no report from the mod)/;

const DEFAULT_DEPS = Object.freeze({
  run,
  scratchFolder,
  readFile: (path) => readFileSync(path, 'utf8'),
  isFile: isRegularFile,
  env: process.env,
});

const USAGE = 'usage: run-rebuild <run-id> [--cross <next>]\n';

// equivalent mutant (`''` default -> another string): an absent run id is refused by the pattern either way
function parseRequest([runId = '', ...rest]) {
  if (!RUN_ID_PATTERN.test(runId)) return null;
  if (rest.length === 0) return { runId, next: null };
  const [flag, next] = rest;
  const isCross = rest.length === 2 && flag === CROSS_FLAG && PHASE_ID_PATTERN.test(next);
  return isCross ? { runId, next } : null;
}

const note = noteOf(LABEL);

const ledgerChild = (ports, verb, args, input) =>
  child(ports, SHELL, [LEDGER_SCRIPT, verb, ...args], input);

const exitOfCross = (code) => (code === EXIT_USAGE || code === EXIT_REFUSED ? code : EXIT_FAILED);

function cross({ runId, next }, ports) {
  const outcome = ports.io.readStdin();
  const { code, stdout } = ledgerChild(ports, 'cross', [runId, next], outcome);
  if (code !== EXIT_OK) throw new CallStop(`nothing crossed (exit ${code})`, exitOfCross(code));
  return { outcome: withoutFinalNewline(outcome), located: withoutFinalNewline(stdout) };
}

const callerOf = ({ env }) => env.CLAUDE_CODE_SESSION_ID ?? '';

const recordsOf = ({ runId }, located, ports) =>
  recordsForRun(ports.readFile(ledgerPathOf(located)).split('\n'), runId);

// The text after the prefix on the last record that opens with it, or null.
function lastValueOf(records, prefix) {
  const last = records.findLast(({ record }) => record.startsWith(prefix));
  return last ? last.record.slice(prefix.length).trim() : null;
}

// No SESSION record holds for everyone. One with an empty id holds for a session with none.
function holds(request, located, ports) {
  const holder = lastValueOf(sessionRecords(recordsOf(request, located, ports)), SESSION_PREFIX);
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
  throw new CallStop(message, EXIT_REFUSED);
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

// Another phase may append quoted text that opens a line: its flags are never applied.
function flagsOf(request, located, ports) {
  const own = recordsOf(request, located, ports).filter(({ phase }) => phase === RESOLVE_PHASE);
  const text = lastValueOf(own, RESOLVE_PREFIX);
  if (text === null) throw new Error('no RESOLVE: line on the ledger');
  const flags = parseResolveFlags(text);
  if (!flags.ok) throw new Error(flags.reason);
  return { ...flags, shown: safeLabel(text) };
}

function manifestOf(config, ports) {
  if (config === null) return ports.isFile(DEFAULT_MANIFEST) ? DEFAULT_MANIFEST : null;
  const args = [CONFIG_BIN, config];
  return withoutFinalNewline(piece(ports, 'config-resolve.js', process.execPath, args));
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

// A crossing that did not compact left the rebuild text and the Resolution in the context.
// With no report nobody knows whether it did.
// equivalent mutant (`''` fallback -> another string): neither opens with "not compacted: "
const keptContext = (crossing) => KEPT_OUTCOME_PATTERN.test(crossing?.outcome ?? '');

const namedSection = () =>
  printCallLine(LABEL, 'rebuild', `skill-text.sh ${REBUILD_TEXT.join(' ')}`);

function printState(state, known, ports) {
  print(ports, [...headOf(known), namedSection()], [['state', compact(state)]]);
}

function printRebuild(state, resolution, known, ports) {
  const section = sectionText(ports);
  const blocks = [['state', compact(state)], ['rebuild', section], ['resolution', compact(resolution)]];
  print(ports, headOf(known), blocks);
}

// `known` collects the header lines as they become true.
function printOpen(request, crossing, known, ports) {
  const { located } = known;
  const { config, args, shown } = flagsOf(request, located, ports);
  const manifest = manifestOf(config, ports);
  known.flags = `${LABEL}: flags ${shown}, manifest ${manifest === null ? 'none' : safeLabel(manifest)}`;
  const resolution = resolutionOf(manifest, args, ports);
  const state = stateOf(request, located, resolution, ports);
  known.driven = `${LABEL}: ${drivenState(ports)}`;
  if (keptContext(crossing)) printState(state, known, ports);
  else printRebuild(state, resolution, known, ports);
  return EXIT_OK;
}

const titleOf = ({ runId, next }, crossing) =>
  `${LABEL}: ${runId} ${crossing ? `crossed ${next}: ${crossing.outcome}` : 'nothing crossed'}`;

function rebuild(request, crossing, known, ports) {
  const located = crossing ? crossing.located : locateRun(ports, request.runId);
  if (located === '') return printClosed(request, ports);
  known.located = located;
  if (crossing) takeRun(request, located, ports);
  else judgeHolder(request, located, ports);
  return printOpen(request, crossing, known, ports);
}

// The section still goes out, so the session can do the steps by hand. A context that kept it
// gets the call that prints it, not a second copy.
function printBlocked(crossing, known, ports) {
  if (keptContext(crossing)) {
    print(ports, [...headOf(known), KEPT_BLOCKED_LINE, namedSection()], []);
    return EXIT_BLOCKED;
  }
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
    if (error instanceof CallStop) return fail(error, ports);
    note(ports, error.message);
    return printBlocked(crossing, known, ports);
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
