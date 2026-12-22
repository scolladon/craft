/**
 * Shared CLI I/O helpers for the engine's CLI mains, plus a pure
 * non-empty-string predicate that intention.js shares with them: never-throw
 * regular-file and directory predicates, a stderr-and-fail-exit helper, a
 * repo-root walk, an entry-point predicate for the bins, and the two exit-code constants.
 */

import { statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

export const EXIT_OK = 0;
export const EXIT_ERR = 1;

// Control characters drive a terminal, format and default-ignorable characters reorder or hide what is read,
// and the two separators break a line.
const UNSAFE_CHARS = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu;
const BYTE_HEX_DIGITS = 2;
const SUPPORTED_NODE_RANGE = '^22.18.0 || >=24.2.0';

/**
 * Regular-file predicate mirroring the bash `[ -f <path> ]` test: true only for an
 * existing regular file, never throws.
 * @param {string} p
 * @returns {boolean}
 */
export function isRegularFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false; // equivalent mutant (empty catch): undefined is falsy — same observable effect
  }
}

/**
 * Directory predicate mirroring the bash `[ -d <path> ]` test: true only for an
 * existing directory, never throws.
 * @param {string} p
 * @returns {boolean}
 */
export function isDirectoryPath(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

export function fail(io, message) {
  io.stderr.write(message);
  return EXIT_ERR;
}

/**
 * Walk up from startDir to the nearest ancestor carrying a `.git` entry
 * (file or directory — a worktree's `.git` is a file), falling back to
 * startDir when none is found.
 * @param {string} startDir
 * @returns {string}
 */
export function findRepoRoot(startDir) {
  let dir = startDir;
  while (true) {
    if (existsSync(join(dir, '.git'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return startDir;
    dir = parent;
  }
}

/**
 * True when the module described by meta is the process entry script. Node fixes
 * import.meta.main when it loads the entry, so a symlink in argv[1] repointed or removed
 * afterwards cannot change the answer. Node versions without it are refused, never guessed.
 * @param {{ main?: boolean }} meta - the caller's import.meta
 * @returns {boolean}
 * @throws {Error} when meta.main is not a boolean (Node outside SUPPORTED_NODE_RANGE)
 */
export function isEntryPoint(meta) {
  if (typeof meta.main !== 'boolean') {
    throw new Error(`craft needs Node ${SUPPORTED_NODE_RANGE} (import.meta.main); running ${process.version}`);
  }
  return meta.main;
}

function escapeChar(char) {
  const hex = char.codePointAt(0).toString(16);
  return hex.length <= BYTE_HEX_DIGITS ? `\\x${hex.padStart(BYTE_HEX_DIGITS, '0')}` : `\\u{${hex}}`;
}

/**
 * Render a value for terminal output with every control, format, default-ignorable and
 * line-separator character escaped, so untrusted text cannot inject escape sequences, reorder
 * what is read or carry text that renders as nothing.
 * @param {unknown} value
 * @returns {string}
 */
export function safeLabel(value) {
  return String(value).replace(UNSAFE_CHARS, (char) => escapeChar(char));
}
