/**
 * `owner-hint` — the publishable rules of the user-level doctrine that
 * `CRAFT_USER_DOCTRINE` names. The path and the file are private: neither is ever
 * printed. Advisory: every failure but a usage error is a stderr note and exit 0.
 */

import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { isRegularFile } from './cli-io.js';
import { parsePublicRules } from './user-doctrine.js';

const EXIT_OK = 0;
const EXIT_USAGE = 2;

const USAGE = 'usage: owner-hint (no argument: CRAFT_USER_DOCTRINE names the file)\n';
const NOTE_PREFIX = 'craft-owner-hint: ';
const NOT_ABSOLUTE = 'CRAFT_USER_DOCTRINE is not an absolute path; ignored';
const NO_FILE = 'CRAFT_USER_DOCTRINE names no readable file';
const NO_PUBLIC_LINE = 'the user doctrine holds no PUBLIC line';
const HEADER = 'Owner principles (rank options with these):';
const MAX_RULES = 20;

const DEFAULT_DEPS = Object.freeze({
  env: process.env,
  isFile: isRegularFile,
  readFile: (path) => readFileSync(path, 'utf8'),
});

function loadDoctrine(path, { isFile, readFile }) {
  if (!isAbsolute(path)) return { note: NOT_ABSOLUTE };
  if (!isFile(path)) return { note: `${NO_FILE}; ignored` };
  try {
    return { content: readFile(path) };
  } catch (error) {
    // the message holds the private path, so the code alone is reported
    const code = error.code === undefined ? '' : ` (${error.code})`;
    return { note: `${NO_FILE}${code}; ignored` };
  }
}

const writeNote = (io, note) => io.stderr.write(`${NOTE_PREFIX}${note}\n`);

function formatRules(rules) {
  if (rules.length === 0) return '';
  return [HEADER, ...rules.map((rule) => `- OWNER(${rule})`)].map((line) => `${line}\n`).join('');
}

function unplacedNotes(unplaced) {
  if (unplaced === null) return [];
  return [`line ${unplaced.from}: a markdown reader may hide or fence what follows; PUBLIC lines left out: ${unplaced.count}`];
}

function ruleNotes({ rules, refused, attached, unplaced }) {
  const marked = rules.length + refused.length + attached.length;
  if (marked === 0 && unplaced === null) return [NO_PUBLIC_LINE];
  const excess = rules.length - MAX_RULES;
  const overCap = excess > 0 ? [`${excess} rules over the cap of ${MAX_RULES}; left out`] : [];
  return [
    ...refused.map((line) => `line ${line}: not a publishable rule; left out`),
    ...attached.map((line) => `line ${line}: needs a blank line above it; left out`),
    ...unplacedNotes(unplaced),
    ...overCap,
  ];
}

function printHint(content, io) {
  const publicRules = parsePublicRules(content);
  io.stdout.write(formatRules(publicRules.rules.slice(0, MAX_RULES)));
  for (const note of ruleNotes(publicRules)) writeNote(io, note);
}

/**
 * @param {string[]} argv
 * @param {{ stdout: { write(s: string): void }, stderr: { write(s: string): void } }} io
 * @param {Partial<typeof DEFAULT_DEPS>} [deps]
 * @returns {number} exit code
 */
export function main(argv, io, deps = {}) {
  const { env, ...files } = { ...DEFAULT_DEPS, ...deps };
  if (argv.length > 0) {
    io.stderr.write(USAGE);
    return EXIT_USAGE;
  }
  const path = env.CRAFT_USER_DOCTRINE;
  if (!path) return EXIT_OK;
  const { content, note } = loadDoctrine(path, files);
  if (note) writeNote(io, note);
  else printHint(content, io);
  return EXIT_OK;
}
