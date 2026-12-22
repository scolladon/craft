/**
 * Adoption bases and precedent citations of the decision register. Pure, no I/O.
 */

import { formatId } from './ruling-id.js';

const FREE_TEXT = '([^(),]*[^(),\\s][^(),]*)';
const BASIS_SEPARATOR = ', ';
const NO_TRADE_OFF = /^no trade-off: (.*\S.*)$/;

const worded = (word) => new RegExp(`^${word}\\(${FREE_TEXT}\\)$`);

const BASIS_TOKENS = [
  ['ruling', /^R-(\d{3,})$/, Number],
  ['precedent', /^PRECEDENT\(R-(\d{3,})\)$/, Number],
  ['doctrine', /^DOCTRINE\(D-(\d+)\)$/, Number],
  ['principle', worded('PRINCIPLE'), String],
  ['pattern', worded('PATTERN'), String],
  ['brief', worded('BRIEF'), String],
];

function parseToken(token) {
  const row = BASIS_TOKENS.find(([, pattern]) => pattern.test(token));
  if (!row) return null;
  const [kind, pattern, read] = row;
  return { kind, ref: read(pattern.exec(token)[1]) };
}

export function parseBasis(text) {
  const mechanics = NO_TRADE_OFF.exec(text);
  if (mechanics) return [{ kind: 'none', ref: mechanics[1] }];
  const bases = text.split(BASIS_SEPARATOR).map(parseToken);
  return bases.includes(null) ? null : bases;
}

const isKeyed = (ruling) => ruling.tradeOff !== null;
const startsNewForm = (ruling) => isKeyed(ruling) || ruling.ruled !== null;

function formProblem(ruling) {
  const { ruled, adopted } = ruling;
  if (ruled === null && adopted === null) return 'a ruling in the new form needs "Ruled:" or "Adopted:"';
  const bases = adopted === null ? [] : parseBasis(adopted);
  if (bases === null) return 'adoption basis is outside the grammar';
  const isMechanics = bases.some(({ kind }) => kind === 'none');
  if (isMechanics && isKeyed(ruling)) return '"no trade-off" takes no "Trade-off:" segment';
  if (!isMechanics && !isKeyed(ruling)) return 'a ruling in the new form needs a "Trade-off:" segment';
  return null;
}

const finding = (ruling, message) => ({ line: ruling.line, message });

function formFindings(rulings) {
  const start = rulings.findIndex(startsNewForm);
  if (start < 0) return [];
  return rulings.slice(start).flatMap((ruling) => {
    const problem = formProblem(ruling);
    return problem ? [finding(ruling, problem)] : [];
  });
}

const DERIVED_KINDS = new Set(['precedent', 'doctrine']);
const basesOf = (ruling) => (ruling.adopted === null ? [] : parseBasis(ruling.adopted) ?? []);
const isOwnerRuled = (ruling) => ruling.adopted === null;
const isIndependent = (ruling) => isOwnerRuled(ruling) || basesOf(ruling).some(({ kind }) => !DERIVED_KINDS.has(kind));
const sameKey = (a, b) => isKeyed(a) && isKeyed(b) && a.tradeOff.key === b.tradeOff.key;
const samePick = (a, b) => sameKey(a, b) && a.tradeOff.pick === b.tradeOff.pick;
const opposes = (a, b) => sameKey(a, b) && a.tradeOff.pick !== b.tradeOff.pick;
const isRejected = (ruling) => ruling.status?.kind === 'rejected';
const isSupersededUpTo = (ruling, id) => ruling.status?.kind === 'superseded' && ruling.status.by <= id;

// Judged at the citing line, so a later reversal never makes an old line wrong.
const contests = (other, citing) =>
  other.id < citing.id && opposes(citing, other) && !isRejected(other) && !isSupersededUpTo(other, citing.id);

function precedentProblem(citing, target, rulings) {
  const name = `PRECEDENT(${formatId(target.id)})`;
  if (target.id >= citing.id) return `${name} is not an earlier ruling`;
  if (!samePick(citing, target)) return `${name} has another trade-off`;
  if (!isIndependent(target)) return `${name} rests only on a precedent or a doctrine entry`;
  if (isSupersededUpTo(target, citing.id)) return `${name} was already superseded`;
  const opponent = rulings.find((other) => contests(other, citing));
  return opponent ? `${name} is contested by ${formatId(opponent.id)}` : null;
}

function bareRulingProblem(citing, target) {
  const name = formatId(target.id);
  if (samePick(citing, target)) return `${name} has the same key: write PRECEDENT(${name})`;
  return opposes(citing, target) ? `${name} has the same key and another pick: it cannot be a basis` : null;
}

const CITATION_CHECKS = new Map([
  ['precedent', precedentProblem],
  ['ruling', bareRulingProblem],
]);

// A missing target is left to the register's own "has no line" check.
function citationFindings(citing, rulings, byId) {
  return basesOf(citing)
    .filter(({ kind, ref }) => CITATION_CHECKS.has(kind) && byId.has(ref))
    .map(({ kind, ref }) => CITATION_CHECKS.get(kind)(citing, byId.get(ref), rulings))
    .filter((problem) => problem !== null)
    .map((problem) => finding(citing, problem));
}

export function precedentFindings(rulings) {
  const byId = new Map(rulings.map((ruling) => [ruling.id, ruling]));
  const citations = rulings.flatMap((ruling) => citationFindings(ruling, rulings, byId));
  return [...formFindings(rulings), ...citations];
}
