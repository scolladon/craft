/**
 * relay-opt-in — the manifest verdict on whether a project opts in to the ask relay.
 * Pure and import-free so a hook's composition root can load it without a YAML parser.
 */

export const RELAY_KEY = 'relay';

const SLACK = 'slack';

/**
 * @param {unknown} value
 * @returns {string | null} the problem, or null when the value is valid
 */
export function relayProblem(value) {
  if (value === SLACK) return null;
  if (typeof value !== 'string') return `relay must be the string ${SLACK}`;
  return `unknown relay: ${JSON.stringify(value).slice(1, -1)} (expected ${SLACK})`;
}

/**
 * @param {unknown} manifest
 * @returns {{ optedIn: boolean } | { problem: string }}
 */
export function relayOptInOf(manifest) {
  const isMapping = typeof manifest === 'object' && manifest !== null && !Array.isArray(manifest);
  if (!isMapping || !Object.hasOwn(manifest, RELAY_KEY)) return { optedIn: false };
  const problem = relayProblem(manifest[RELAY_KEY]);
  return problem === null ? { optedIn: true } : { problem };
}
