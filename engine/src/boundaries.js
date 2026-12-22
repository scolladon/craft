/**
 * boundaries — the three cut slots of a run and the boundary mode resolution.
 * Pure: no I/O.
 */

export const BOUNDARY_MODES = Object.freeze(['continue', 'compact', 'split']);
export const DEFAULT_BOUNDARY_MODE = 'compact';
const SILENT_BOUNDARY_MODE = 'continue';
export const END_SLOT = 'end';
const SLOT_COUNT = 3;
const FIRST_BLOCK = 1;
const RECORD_TOKEN = 'BOUNDARIES:';

export const BLOCK_OF = Object.freeze({
  workspace: 1, requirements: 1, design: 1, decisions: 1, planning: 1,
  implementation: 2,
  review: 3, refactoring: 3,
  validation: 4, architecture: 4, documentation: 4, lessons: 4,
  'impact-triage': 4, propose: 4, integrate: 4,
});

/**
 * Block of every id: a canonical id sets it, any other id keeps the one before.
 * @param {string[]} ids
 * @returns {number[]}
 */
function blocksOf(ids) {
  let current = FIRST_BLOCK;
  return ids.map((id) => {
    // equivalent mutant (true): a non-canonical id gets an undefined block, never > k; the canonical id before it already is the first match → same slots
    if (Object.hasOwn(BLOCK_OF, id)) current = BLOCK_OF[id];
    return current;
  });
}

/**
 * First id whose block is greater than k, or END_SLOT when there is none.
 * @param {string[]} ids
 * @param {number[]} blocks
 * @param {number} k
 * @returns {string}
 */
function slotValue(ids, blocks, k) {
  const index = blocks.findIndex((block) => block > k);
  return index === -1 ? END_SLOT : ids[index];
}

/**
 * The three slots where a run may be cut.
 * @param {string[]} effectiveIds
 * @returns {[string, string, string]}
 */
export function boundaryCuts(effectiveIds) {
  const blocks = blocksOf(effectiveIds);
  return Array.from({ length: SLOT_COUNT }, (_, i) => slotValue(effectiveIds, blocks, i + 1));
}

function invalidModeError(value) {
  return { error: `boundaries must be one of ${BOUNDARY_MODES.join(', ')}: ${JSON.stringify(value)}` };
}

/**
 * Flag beats manifest beats default. A bad value in a present source is an error.
 * @param {string|undefined} flagMode
 * @param {unknown} manifestMode
 * @returns {{ mode: string } | { error: string }}
 */
export function resolveBoundaryMode(flagMode, manifestMode) {
  if (manifestMode !== undefined && !BOUNDARY_MODES.includes(manifestMode)) {
    return invalidModeError(manifestMode);
  }
  if (flagMode !== undefined && !BOUNDARY_MODES.includes(flagMode)) {
    return invalidModeError(flagMode);
  }
  return { mode: flagMode ?? manifestMode ?? DEFAULT_BOUNDARY_MODE };
}

/**
 * Attach the boundaries to a resolution; record a line unless the mode is continue.
 * @param {{ effective: { id: string }[], record: string[] }} resolution
 * @param {string} mode
 */
export function applyBoundaries(resolution, mode) {
  const before = boundaryCuts(resolution.effective.map((entry) => entry.id));
  const boundaries = { mode, before };
  if (mode === SILENT_BOUNDARY_MODE) return { ...resolution, boundaries };
  const line = `${RECORD_TOKEN} ${mode} before=${before.join(',')}`;
  return { ...resolution, record: [...resolution.record, line], boundaries };
}
