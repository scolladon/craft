/**
 * Pure judgment of a phase entry over the progress view of one run.
 */

const STATUS_COMPLETED = 'completed';
const SOURCE_EFFECTIVE = 'effective';
const LESSONS_ONLY = Object.freeze(['lessons']);
const WITH_RULINGS = Object.freeze(['lessons', 'rulings']);
const WITH_OWNER = Object.freeze(['lessons', 'rulings', 'owner']);
const HINTS_BY_PHASE = Object.freeze({
  requirements: WITH_OWNER,
  design: WITH_OWNER,
  decisions: WITH_RULINGS,
  planning: WITH_RULINGS,
});

/** @returns {readonly ('lessons'|'rulings'|'owner')[]} */
export function hintsOf(phase) {
  return Object.hasOwn(HINTS_BY_PHASE, phase) ? HINTS_BY_PHASE[phase] : LESSONS_ONLY;
}

const refused = (reason) => ({ kind: 'refused', reason });

function isClosed(view, phase) {
  return view.items.some((item) => item.id === phase && item.status === STATUS_COMPLETED);
}

function isOutsideEffective(view, phase) {
  return view.source === SOURCE_EFFECTIVE && !view.items.some((item) => item.id === phase);
}

/**
 * @param {import('./run-progress.js').ProgressView} view
 * @param {string} phase
 * @param {string} sessionId empty when the caller has none
 */
export function judgeEntry(view, phase, sessionId) {
  if (view.boundary !== null) return refused(`the run waits at the boundary before ${view.boundary.next}`);
  if (view.lastSession !== null && view.lastSession !== sessionId) return refused('another session holds the run');
  if (isClosed(view, phase)) return refused(`${phase} is already closed`);
  if (view.inFlight.includes(phase)) return { kind: 'resume' };
  if (isOutsideEffective(view, phase)) {
    return { kind: 'unknown-phase', reason: `${phase} is not in the effective list of the run` };
  }
  return { kind: 'start' };
}
