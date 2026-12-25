/**
 * `merged-call` — what the calls that merge several craft commands share: where the
 * commands live, the ids they accept, and how one runs. The stderr of a child is
 * relayed, and a failed piece stops the call.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHASE_ID } from './run-state.js';

const CRAFT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SUCCESS = 0;

export const SHELL = 'bash';
export const OUTPUT_LIMIT = 28_000;
export const RUN_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const PHASE_ID_PATTERN = new RegExp(`^${PHASE_ID}$`);

export const craftPath = (...segments) => join(CRAFT_ROOT, ...segments);
export const scriptPath = (name) => craftPath('scripts', name);
export const binPath = (name) => craftPath('engine', 'bin', name);

export const LEDGER_SCRIPT = scriptPath('run-ledger.sh');
export const SKILL_SCRIPT = scriptPath('skill-text.sh');

/** A stop that names the exit code of the call. */
export class CallStop extends Error {
  constructor(message, exitCode) {
    super(message);
    this.exitCode = exitCode;
  }
}

export const noteOf = (label) => ({ io }, message) => io.stderr.write(`${label}: ${message}\n`);

export function child(ports, file, args, input) {
  const result = ports.run(file, args, input);
  if (result.stderr) ports.io.stderr.write(result.stderr);
  return result;
}

// The error carries no exit code: the caller decides what a failed piece means for it.
export function piece(ports, name, file, args, input) {
  const { code, stdout } = child(ports, file, args, input);
  if (code !== SUCCESS) throw new Error(`${name} failed (exit ${code})`);
  return stdout;
}

export const withoutFinalNewline = (text) => text.replace(/\n$/, '');

/** The `<run-key> <ledger-path>` line of an open run, or empty when it has none. */
export const locateRun = (ports, runId) => withoutFinalNewline(
  piece(ports, 'run-ledger.sh locate', SHELL, [LEDGER_SCRIPT, 'locate', '--run', runId]),
);

// The ledger path follows the run key and may itself hold a blank.
export const ledgerPathOf = (located) => located.slice(located.indexOf(' ') + 1);
