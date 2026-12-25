import { rmSync } from 'node:fs';
import { basename, dirname } from 'node:path';

/**
 * Remove the folder of a saved file, only when its name opens with the prefix the test chose.
 * The path comes from the subject: a wrong one may name the temporary folder itself.
 */
export function removeScratchOf(saved, prefix) {
  const folder = dirname(saved);
  if (basename(folder).startsWith(prefix)) rmSync(folder, { recursive: true, force: true });
}
