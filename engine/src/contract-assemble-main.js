import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalPhases } from './alias-map.js';
import { safeLabel } from './cli-io.js';
import { parseManifestContent } from './frontmatter.js';
import { parsePipeline } from './descriptor.js';
import { assembleContract } from './contract.js';
import { fileRefPaths } from './manifest-file-ref.js';
import { buildReadFile } from './manifest-lint-main.js';
import { BUNDLE_VOCAB } from './graph.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dir, '..', '..');

// Single vocab home — the fragment set is exactly the closed bundle vocabulary.
const BUNDLE_NAMES = [...BUNDLE_VOCAB];

/**
 * Parse CLI args into a structured options object.
 * Returns null and signals the error via io when an option error is encountered.
 *
 * @param {string[]} argv
 * @param {{ stderr: { write(s: string): void } }} io
 * @returns {{ descriptorId: string|null, manifestPath: string|null, descriptorJson: string|null, inline: boolean, contractsDir: string }|null}
 */
function parseArgs(argv, io) {
  let descriptorId = null;
  let manifestPath = null;
  let descriptorJson = null;
  let inline = false;
  let contractsDir = join(REPO_ROOT, 'contracts');

  const takeValue = (i, flag) => {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      io.stderr.write(`contract-assemble: option ${flag} requires a non-flag value\n`);
      return null;
    }
    return value;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--descriptor-id') {
      const value = takeValue(i, arg);
      if (value === null) return null;
      descriptorId = value;
      i++;
    } else if (arg === '--manifest') {
      const value = takeValue(i, arg);
      if (value === null) return null;
      manifestPath = value;
      i++;
    } else if (arg === '--descriptor-json') {
      const value = takeValue(i, arg);
      if (value === null) return null;
      descriptorJson = value;
      i++;
    } else if (arg === '--inline') {
      inline = true;
    } else if (arg === '--contracts-dir') {
      const value = takeValue(i, arg);
      if (value === null) return null;
      contractsDir = value;
      i++;
    }
  }

  return { descriptorId, manifestPath, descriptorJson, inline, contractsDir };
}

/**
 * Load all contract fragments from the given directory.
 *
 * @param {string} contractsDir
 * @returns {Record<string, string>}
 */
function loadFragments(contractsDir) {
  return Object.fromEntries(
    BUNDLE_NAMES.map(name => [name, readFileSync(join(contractsDir, `${name}.md`), 'utf8')]),
  );
}

/**
 * Read and parse a descriptor-json source (file path or '-' for stdin).
 * Accepts either a single descriptor object or an array; normalises to an array.
 *
 * @param {string} source - file path or '-'
 * @param {{ stderr: { write(s: string): void } }} io
 * @returns {object[]|null} array of descriptor objects, or null on failure
 */
function readDescriptorJson(source, io) {
  let text;
  try {
    // fd 0, not '/dev/stdin': the device path is ENXIO on Linux CI runners
    // when stdin is a pipe; the raw descriptor reads the same bytes portably.
    text = source === '-'
      ? readFileSync(0, 'utf8')
      : readFileSync(source, 'utf8');
  } catch (err) {
    io.stderr.write(`contract-assemble: failed to read --descriptor-json: ${err.message}\n`);
    return null;
  }
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch (err) {
    io.stderr.write(`contract-assemble: failed to parse --descriptor-json: ${err.message}\n`);
    return null;
  }
}

/**
 * Resolve a descriptor by id from either a passed JSON set or the default pipeline.
 * Returns the matched descriptor, or null when not found (caller writes the STOP message).
 *
 * @param {string} descriptorId
 * @param {string|null} descriptorJsonSource - path/'-', or null to use defaults
 * @param {readonly object[]} defaultDescriptors
 * @param {{ stderr: { write(s: string): void } }} io
 * @returns {{ descriptor: object|null, descriptors: object[]|null }}
 */
function resolveDescriptor(descriptorId, descriptorJsonSource, defaultDescriptors, io) {
  if (descriptorJsonSource !== null) {
    const descriptors = readDescriptorJson(descriptorJsonSource, io);
    if (descriptors === null) return { descriptor: null, descriptors: null };
    return { descriptor: descriptors.find(d => d.id === descriptorId) ?? null, descriptors };
  }
  const descriptor = defaultDescriptors.find(d => d.id === descriptorId) ?? null;
  return { descriptor, descriptors: defaultDescriptors };
}

/** The text of each context file that `value` names, read from the root that manifest-lint checks it against. */
function contextTexts(label, value, readFile) {
  return fileRefPaths(value).map((path) => {
    const text = readFile(path);
    if (text === null) throw new Error(`${safeLabel(label)} references an unreadable file: ${safeLabel(path)}`);
    return text;
  });
}

/**
 * The manifest with the text of its context files in place of their paths, for the phase to assemble alone.
 *
 * @param {{ context?: unknown, phases?: Record<string, object> }} manifest
 * @param {string} phaseId
 * @param {(path: string) => string|null} readFile
 */
function withContextTexts(manifest, phaseId, readFile) {
  const phases = canonicalPhases(manifest.phases);
  const phase = phases[phaseId];
  const phaseContext = contextTexts(`phases.${phaseId}.context`, phase?.context, readFile);
  return {
    ...manifest,
    context: contextTexts('context', manifest.context, readFile),
    phases: { ...phases, [phaseId]: { ...phase, context: phaseContext } },
  };
}

/**
 * Main entry point for contract-assemble logic.
 * All I/O is injected via `io`; returns an exit code — never calls process.*.
 *
 * @param {string[]} argv - process.argv.slice(2) equivalent
 * @param {{ stdout: { write(s: string): void }, stderr: { write(s: string): void } }} io
 * @returns {number} exit code
 */
export function main(argv, io) {
  const parsed = parseArgs(argv, io);
  if (parsed === null) return 2;

  const { descriptorId, manifestPath, descriptorJson, inline, contractsDir } = parsed;

  if (!descriptorId) {
    io.stderr.write('Usage: contract-assemble.js --descriptor-id <id> [--manifest <path>] [--inline] [--contracts-dir <dir>]\n');
    return 2;
  }

  let defaultDescriptors;
  try {
    const pipelinePath = join(REPO_ROOT, 'pipeline', 'default.yml');
    defaultDescriptors = parsePipeline(readFileSync(pipelinePath, 'utf8'));
  } catch (err) {
    io.stderr.write(`contract-assemble: failed to parse pipeline: ${err.message}\n`);
    return 2;
  }

  const { descriptor, descriptors } = resolveDescriptor(descriptorId, descriptorJson, defaultDescriptors, io);
  if (descriptors === null) return 2;
  if (!descriptor) {
    io.stderr.write(
      `contract-assemble: unknown descriptor-id "${descriptorId}". ` +
      `Known ids: ${descriptors.map(d => d.id).join(', ')}\n`,
    );
    return 2;
  }

  // The text of each `context:` file is injected verbatim as trusted operator input. The caller
  // MUST have run manifest-lint against this path and confirmed exit 0 first —
  // manifest-lint is the validation gate of the manifest (run/load.md step 1).
  let manifest = {};
  if (manifestPath) {
    try {
      manifest = parseManifestContent(readFileSync(manifestPath, 'utf8')) ?? {};
    } catch (err) {
      io.stderr.write(`contract-assemble: failed to parse manifest: ${err.message}\n`);
      return 2;
    }
    try {
      manifest = withContextTexts(manifest, descriptorId, buildReadFile(resolve(manifestPath)));
    } catch (err) {
      io.stderr.write(`contract-assemble: ${err.message}\n`);
      return 2;
    }
  }

  let fragments;
  try {
    fragments = loadFragments(contractsDir);
  } catch (err) {
    io.stderr.write(`contract-assemble: failed to load contract fragments: ${err.message}\n`);
    return 2;
  }

  let block;
  try {
    block = assembleContract(descriptor, manifest, fragments, { execution: inline ? 'inline' : 'agent' });
  } catch (err) {
    io.stderr.write(`contract-assemble: ${err.message}\n`);
    return 2;
  }

  io.stdout.write(block + '\n');
  return 0;
}
