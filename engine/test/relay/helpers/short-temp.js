/**
 * Temp folders for the relay tests. A lane socket path is capped at 104 bytes
 * and macOS's default temp folder alone takes about 50, so the tests want the
 * short /tmp. A sandboxed host makes /tmp read-only and points the temp folder
 * at a short writable one instead, so that one is used when /tmp refuses.
 */

import { accessSync, constants, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SHORT_ROOT = '/tmp';
const PREFIX = 'r-';

const isWritable = (dir) => {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

/** @returns {string} a new, empty folder under the shortest temp root the host lets the tests write to */
export const shortTempDir = () => mkdtempSync(join(isWritable(SHORT_ROOT) ? SHORT_ROOT : tmpdir(), PREFIX));
