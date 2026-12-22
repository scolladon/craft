/**
 * The form a path must have to be written in the decision register. Pure, no I/O.
 */

const NON_CANONICAL_SEGMENTS = new Set(['', '.', '..']);
const SAFE_PATH_BREAKERS = /[\s,[]/;

// equivalent mutant (startsWith('/') → endsWith('/')): a leading or trailing '/' yields an empty segment, which NON_CANONICAL_SEGMENTS refuses either way
export const isUnsafePath = (path) =>
  path.startsWith('/') || path.startsWith('~') || path.split('/').some((segment) => NON_CANONICAL_SEGMENTS.has(segment)) || SAFE_PATH_BREAKERS.test(path);
