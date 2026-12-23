/**
 * Where a compact run could be cut now, besides its three slots. Pure: no I/O.
 */

import { PHASE_ID, PHASE_START_RE } from './run-state.js';

const COMPACT_RECORD_RE = new RegExp(`^BOUNDARIES: compact before=(${PHASE_ID}(?:,${PHASE_ID})*)$`);
const SETTLED_RE = new RegExp(`^BOUNDARY-(?:CROSSED|PASSED)\\((${PHASE_ID})\\):`);
const ID_SEPARATOR = ',';
const BRIEF_IDS = ['workspace', 'requirements', 'design'];
const REVIEW = 'review';
const GREEN_REVIEW_GATE = 'GATE(review): green';
const ROUND_PREFIXES = ['FINDINGS(', 'GATE(review):'];

function captures(records, regex) {
  return records.map(({ record }) => regex.exec(record)?.[1]).filter(Boolean);
}

function isRoundClosed(records) {
  const last = records.findLast(({ record }) => ROUND_PREFIXES.some((prefix) => record.startsWith(prefix)));
  return last.record === GREEN_REVIEW_GATE;
}

function nextCycleKey(records, findings) {
  if (findings.length === 0 || !isRoundClosed(records)) return null;
  return `${REVIEW}-c${Math.max(...findings.map(({ cycle }) => cycle)) + 1}`;
}

function positionKey(records, state) {
  if (state.inFlight.length === 0) return state.next;
  if (state.inFlight.length > 1) return null;
  const [{ phase }] = state.inFlight;
  if (PHASE_START_RE.exec(records.at(-1).record)?.[1] === phase) return phase;
  return phase === REVIEW ? nextCycleKey(records, state.findings) : null;
}

function briefPhases(ids) {
  return ids.slice(0, Math.max(...BRIEF_IDS.map((id) => ids.indexOf(id))) + 1);
}

function phasesBeforeSlots(ids, slots) {
  return slots.map((slot) => ids[ids.indexOf(slot) - 1]);
}

/**
 * @param {string[]} ids effective phase ids, in order
 * @param {{ record: string }[]} records the run's records, from recordsForRun
 * @param {{ inFlight: { phase: string }[], next: string|null, findings: { cycle: number }[] }} state
 *   the state of deriveRunState
 * @returns {string | null} the position where the run could be cut now
 */
export function cutCandidate(ids, records, state) {
  const compact = captures(records, COMPACT_RECORD_RE).at(-1);
  if (compact === undefined) return null;
  const slots = compact.split(ID_SEPARATOR);
  const closed = [...briefPhases(ids), ...slots, ...phasesBeforeSlots(ids, slots), ...captures(records, SETTLED_RE)];
  const key = positionKey(records, state);
  return closed.includes(key) ? null : key;
}
