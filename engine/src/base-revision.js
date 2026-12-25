/**
 * The committed revision a run is compared against: the explicit one, else the first
 * default candidate that resolves.
 */

const DEFAULT_BASE_CANDIDATES = ['origin/HEAD', 'main', 'master'];

/**
 * @param {string | undefined} explicit
 * @param {(args: string[]) => string} git returns stdout or throws
 * @returns {string}
 */
export function resolveBase(explicit, git) {
  const candidates = explicit ? [explicit] : DEFAULT_BASE_CANDIDATES;
  const found = candidates.find((rev) => {
    // equivalent mutant (empty catch block): Array.find coerces the undefined return to false
    try {
      git(['rev-parse', '--verify', '--quiet', rev]);
      return true;
    } catch {
      return false;
    }
  });
  if (!found) throw new Error(`no resolvable base revision (tried ${candidates.join(', ')})`);
  return found;
}
