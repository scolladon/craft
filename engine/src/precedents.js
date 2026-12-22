/**
 * Adoption bases and precedent citations of the decision register, and the doctrine entries
 * no owner ruling stands behind. Pure, no I/O.
 */

import { formatId } from './ruling-id.js';

const FREE_TEXT = '([^(),]*[^(),\\s][^(),]*)';
const BASIS_SEPARATOR = ', ';
const MAX_IDS_PER_PICK = 3;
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

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return [...groups.entries()];
}

const isLive = (ruling) => ruling.status === null;
const isIndexed = (ruling) => isKeyed(ruling) && (isLive(ruling) || isRejected(ruling));
const idsOf = (rulings) => rulings.map(({ id }) => id);
// A precedent target has to be independent, so those ids are the ones worth showing.
const citableFirst = (rulings) =>
  [...rulings.filter(isIndependent), ...rulings.filter((ruling) => !isIndependent(ruling))];
const listedIds = (rulings) => idsOf(citableFirst(rulings).slice(0, MAX_IDS_PER_PICK));

function toPicks([pick, lines]) {
  return [[false, lines.filter(isLive)], [true, lines.filter(isRejected)]]
    .filter(([, group]) => group.length > 0)
    .map(([vetoed, group]) => ({ pick, vetoed, ids: listedIds(group) }));
}

function toEntry([key, lines]) {
  const picks = groupBy(lines, (ruling) => ruling.tradeOff.pick).flatMap(toPicks);
  return { key, contested: picks.length > 1 || picks[0].vetoed, picks };
}

const latestListedId = ({ picks }) => Math.max(...picks.flatMap(({ ids }) => ids));

export function precedentIndex(rulings, max) {
  const entries = groupBy(rulings.filter(isIndexed), (ruling) => ruling.tradeOff.key)
    .map(toEntry)
    .sort((a, b) => latestListedId(b) - latestListedId(a));
  return { entries: entries.slice(0, max), older: Math.max(entries.length - max, 0) };
}

const MIN_INDEPENDENT = 2;
const isAgainst = (ruling) => ruling.ruled === 'against';

const isBacked = (sources, independent) => sources.some(isAgainst)
  || (independent.length >= MIN_INDEPENDENT && sources.some(isOwnerRuled));

// An heir always has the higher id, which also ends the walk on a malformed cycle.
const inheritsFrom = (heir, former) => former.status?.kind === 'superseded' && former.status.by === heir.id
  && former.id < heir.id && (!isKeyed(former) || samePick(former, heir));
const lineage = (ruling, rulings) => [ruling, ...rulings.filter((former) => inheritsFrom(ruling, former))
  .flatMap((former) => lineage(former, rulings))];
const lineagesOf = (lines, rulings) => [...new Set(lines.flatMap((line) => lineage(line, rulings)))];

// An id with no line is left to the citation check.
function isUnqualified(entry, rulings) {
  const cited = new Set(entry.evidence.map(Number));
  const lines = rulings.filter(({ id }) => cited.has(id));
  if (lines.length === 0) return false;
  const sources = lineagesOf(lines, rulings);
  if (!lines.every(isKeyed)) return !sources.some(isOwnerRuled);
  return !isBacked(sources, sources.filter(isIndependent));
}

export function unqualifiedEntries(rulings, entries) {
  return entries.filter((entry) => !entry.withdrawn && isUnqualified(entry, rulings));
}

export function precedentFindings(rulings) {
  const byId = new Map(rulings.map((ruling) => [ruling.id, ruling]));
  const citations = rulings.flatMap((ruling) => citationFindings(ruling, rulings, byId));
  return [...formFindings(rulings), ...citations];
}
