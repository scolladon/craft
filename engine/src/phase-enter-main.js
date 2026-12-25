/**
 * `phase-enter` — enter one phase of a run in one call: judge the entry on the ledger,
 * gather what the phase reads, record the start, then print it all once.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBase } from './base-revision.js';
import { composeOutput, savedLine } from './bounded-output.js';
import { parseManifestContent } from './frontmatter.js';
import { hintsOf, judgeEntry } from './phase-entry.js';
import { run, scratchFolder } from './run-command.js';
import { projectProgress } from './run-progress.js';

const EXIT_OK = 0;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
const EXIT_REFUSED = 3;

const LABEL = 'craft-enter';
const CRAFT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPTS_DIR = join(CRAFT_ROOT, 'scripts');
const LEDGER_SCRIPT = join(SCRIPTS_DIR, 'run-ledger.sh');
const SHELL = 'bash';
const SKILL_SCRIPT = join(SCRIPTS_DIR, 'skill-text.sh');
const BIN_DIR = join(CRAFT_ROOT, 'engine', 'bin');
const CONTRACT_BIN = join(BIN_DIR, 'contract-assemble.js');
const LESSONS_BIN = join(BIN_DIR, 'lessons-hint.js');
const RULINGS_BIN = join(BIN_DIR, 'rulings-hint.js');
const OWNER_BIN = join(BIN_DIR, 'owner-hint.js');
const DEFAULT_MAX_LESSONS = 3;
const DEFAULT_LESSONS_DIR = 'docs/lessons';
const DEFAULT_REGISTER = 'docs/RULINGS.md';
const FOLDER_PREFIX = 'craft-enter.';
const OUTPUT_LIMIT = 28_000;
const STATUS_OF = Object.freeze({ start: 'started', resume: 'resumed' });

const DEFAULT_DEPS = Object.freeze({
  run,
  scratchFolder,
  readFile: (path) => readFileSync(path, 'utf8'),
  env: process.env,
});

const USAGE = 'usage: phase-enter <run-id> <phase-id> [--skill <id>] [--manifest <path>] [--inline]'
  + ' [--descriptor-json <path>] [--path <repo-path>]...\n';

const RUN_ID = /^[a-z0-9][a-z0-9-]*$/;
const PHASE_OR_SKILL_ID = /^[a-z][a-z0-9-]*$/;
const STDIN_PATH = '-';
const INLINE_FLAG = '--inline';
const PATH_FLAG = '--path';
const VALUE_FLAGS = Object.freeze({
  '--skill': 'skill',
  '--manifest': 'manifest',
  '--descriptor-json': 'descriptorJson',
  [PATH_FLAG]: 'paths',
});

const isValue = (value) => Boolean(value) && !value.startsWith('--');

function parseFlags(tokens, flags) {
  if (tokens.length === 0) return flags;
  const [flag, value] = tokens;
  if (flag === INLINE_FLAG) return parseFlags(tokens.slice(1), { ...flags, inline: true });
  if (!Object.hasOwn(VALUE_FLAGS, flag) || !isValue(value)) return null;
  const kept = flag === PATH_FLAG ? [...flags.paths, value] : value;
  return parseFlags(tokens.slice(2), { ...flags, [VALUE_FLAGS[flag]]: kept });
}

function parseRequest([runId = '', phase = '', ...tokens]) {
  if (!RUN_ID.test(runId) || !PHASE_OR_SKILL_ID.test(phase)) return null;
  const flags = parseFlags(tokens, { inline: false, paths: [] });
  if (!flags || flags.descriptorJson === STDIN_PATH) return null;
  if (flags.skill !== undefined && !PHASE_OR_SKILL_ID.test(flags.skill)) return null;
  return { runId, phase, ...flags };
}

class EntryStop extends Error {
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
  if (code !== 0) throw new EntryStop(`${name} failed (exit ${code})`, EXIT_FAILED);
  return stdout;
}

const ledgerPiece = (ports, verb, args, input) =>
  piece(ports, `run-ledger.sh ${verb}`, SHELL, [LEDGER_SCRIPT, verb, ...args], input);

// The ledger path follows the run id and may itself hold a blank.
function ledgerLines(runId, ports) {
  const located = ledgerPiece(ports, 'locate', ['--run', runId]).replace(/\n$/, '');
  if (located === '') throw new EntryStop(`no open run ${runId}`, EXIT_FAILED);
  return ports.readFile(located.slice(located.indexOf(' ') + 1)).split('\n');
}

function judge({ runId, phase }, ports) {
  const view = projectProgress(ledgerLines(runId, ports), runId);
  const verdict = judgeEntry(view, phase, ports.env.CLAUDE_CODE_SESSION_ID ?? '');
  if (verdict.kind === 'refused') throw new EntryStop(verdict.reason, EXIT_REFUSED);
  if (verdict.kind === 'unknown-phase') throw new EntryStop(verdict.reason, EXIT_USAGE);
  return verdict;
}

function contractArgs({ phase, manifest, inline, descriptorJson }) {
  return [
    CONTRACT_BIN, '--descriptor-id', phase,
    ...(manifest ? ['--manifest', manifest] : []),
    ...(inline ? [INLINE_FLAG] : []),
    ...(descriptorJson ? ['--descriptor-json', descriptorJson] : []),
  ];
}

const contractText = (request, ports) =>
  piece(ports, 'contract-assemble.js', process.execPath, contractArgs(request));

const skillText = ({ skill }, ports) =>
  (skill ? piece(ports, 'skill-text.sh', SHELL, [SKILL_SCRIPT, skill]) : '');

const gitOf = (ports) => (args) => {
  const { code, stdout, stderr } = ports.run('git', args);
  if (code !== 0) throw new Error(stderr.trim() || `git ${args[0]} exited ${code}`);
  return stdout;
};

function changedPaths(ports) {
  const git = gitOf(ports);
  try {
    const base = resolveBase(undefined, git);
    return git(['diff', '--no-ext-diff', '--name-only', `${base}...HEAD`]).split('\n').filter(Boolean);
  } catch (error) {
    note(ports, `touched paths not read from git: ${error.message}`);
    return [];
  }
}

// The contract assembly has already accepted the manifest at this point.
function settingsOf({ manifest }, ports) {
  const parsed = manifest ? parseManifestContent(ports.readFile(manifest)) : null;
  return {
    maxLessons: parsed?.lessons?.max_injected ?? DEFAULT_MAX_LESSONS,
    lessonsDir: parsed?.paths?.lessons ?? DEFAULT_LESSONS_DIR,
    register: parsed?.paths?.rulings ?? DEFAULT_REGISTER,
  };
}

function hintCall(name, phase, { maxLessons, lessonsDir, register }, scope) {
  if (name === 'owner') return { args: [OWNER_BIN], input: '' };
  if (name === 'rulings') return { args: [RULINGS_BIN, '--register', register], input: scope };
  if (maxLessons === 0) return null;
  const args = [LESSONS_BIN, '--phase', phase, '--max', String(maxLessons), '--dir', lessonsDir];
  return { args, input: scope };
}

// A hint is advisory: one that fails gives no text and never stops the entry.
function hintText(call, ports) {
  if (call === null) return '';
  const { code, stdout } = child(ports, process.execPath, call.args, call.input);
  return code === 0 ? stdout : '';
}

function hintTexts(request, ports) {
  const settings = settingsOf(request, ports);
  const touched = [...new Set([...changedPaths(ports), ...request.paths])];
  const scope = touched.map((path) => `${path}\n`).join('');
  const textOf = (name) => hintText(hintCall(name, request.phase, settings, scope), ports);
  return Object.fromEntries(hintsOf(request.phase).map((name) => [name, textOf(name)]));
}

const appendStart = ({ runId, phase }, ports) =>
  ledgerPiece(ports, 'append', [runId, phase], `PHASE-START(${phase}):\n`);

function blocksOf({ skill }, { contract, lessons = '', owner = '', skillBody }) {
  const blocks = [
    { name: 'contract', title: 'contract', text: contract },
    { name: 'lessons', title: 'lessons', text: lessons },
    { name: 'owner', title: 'owner', text: owner },
    { name: 'skill', title: `skill ${skill}`, text: skillBody, printCall: `skill-text.sh ${skill}` },
  ];
  return blocks.filter(({ text }) => text !== '');
}

// The rulings are never printed: a spawn takes them by path.
function rulingsLines(folder, text = '') {
  return text === '' ? [] : [savedLine(LABEL, 'rulings', folder.save('rulings', text), text)];
}

function print(request, ports, verdict, texts) {
  const folder = ports.scratchFolder(FOLDER_PREFIX);
  const status = `${LABEL}: ${request.runId} ${request.phase} ${STATUS_OF[verdict.kind]}`;
  const head = [status, ...rulingsLines(folder, texts.rulings)];
  ports.io.stdout.write(composeOutput({ label: LABEL, head }, blocksOf(request, texts), OUTPUT_LIMIT, folder));
}

// Nothing is written before every piece is in hand, and nothing is printed before the start is on record.
function enter(request, ports) {
  const verdict = judge(request, ports);
  const contract = contractText(request, ports);
  const skillBody = skillText(request, ports);
  const hints = hintTexts(request, ports);
  if (verdict.kind === 'start') appendStart(request, ports);
  print(request, ports, verdict, { contract, skillBody, ...hints });
  return EXIT_OK;
}

/**
 * @param {string[]} argv
 * @param {{ stdout: { write(s: string): void }, stderr: { write(s: string): void } }} io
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
  try {
    return enter(request, ports);
  } catch (error) {
    note(ports, error.message);
    return error.exitCode ?? EXIT_FAILED;
  }
}
