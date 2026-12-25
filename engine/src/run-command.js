/**
 * `run-command` — the port through which the entry bins reach other programs and the disk.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;
const FAILED = 1;
// `mkdtemp` adds this many characters to a prefix.
const UNIQUE_SUFFIX = 'XXXXXX';

const failureOf = ({ error, signal }) => error?.message ?? (signal ? `killed by ${signal}` : null);

export function run(file, args, input = '') {
  const child = spawnSync(file, args, { input, encoding: 'utf8', maxBuffer: MAX_OUTPUT_BYTES });
  const failure = failureOf(child);
  const stdout = child.stdout ?? '';
  const stderr = child.stderr ?? '';
  if (failure === null) return { code: child.status, stdout, stderr };
  return { code: FAILED, stdout, stderr: `${stderr}${file}: ${failure}\n` };
}

export function scratchFolder(prefix) {
  const stem = join(tmpdir(), prefix);
  let folder = null;
  return {
    placeholder: `${stem}${UNIQUE_SUFFIX}`,
    save(name, text) {
      folder ??= mkdtempSync(stem);
      const path = join(folder, `${name}.txt`);
      writeFileSync(path, text);
      return path;
    },
  };
}
