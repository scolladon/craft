/**
 * Adoption bases and precedent citations of the decision register, the doctrine entries
 * no owner ruling stands behind, and the doctrine work still pending. Pure, no I/O.
 */

import { isPublicPhrase } from './public-phrase.js';
import { isUnsafePath } from './repo-path.js';
import { formatId } from './ruling-id.js';

// Blanks, then one visible character, then the rest: one way to match, so no backtracking.
const FREE_TEXT = '(\\s*[^(),\\s][^(),]*)';
const BASIS_SEPARATOR = ', ';
const MAX_IDS_PER_PICK = 3;
const NO_TRADE_OFF = /^no trade-off: (.*\S.*)$/;

const worded = (word) => new RegExp(`^${word}\\(${FREE_TEXT}\\)$`);
const repoPath = (text) => (isUnsafePath(text) ? null : text);
const publicPhrase = (text) => (isPublicPhrase(text) ? text : null);

const BASIS_TOKENS = [
  ['ruling', /^R-(\d{3,})$/, Number],
  ['precedent', /^PRECEDENT\(R-(\d{3,})\)$/, Number],
  ['doctrine', /^DOCTRINE\(D-(\d+)\)$/, Number],
  ['principle', worded('PRINCIPLE'), String],
  ['owner', worded('OWNER'), publicPhrase],
  ['pattern', worded('PATTERN'), repoPath],
  ['brief', worded('BRIEF'), String],
  ['reference', worded('REFERENCE'), String],
];

function parseToken(token) {
  const row = BASIS_TOKENS.find(([, pattern]) => pattern.test(token));
  if (!row) return null;
  const [kind, pattern, read] = row;
  const ref = read(pattern.exec(token)[1]);
  return ref === null ? null : { kind, ref };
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
  // equivalent mutant ([] → ["Stryker was here"]): bases is read only for null and for a 'none' kind, and a string has no kind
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
// A keyed line that names no decider is malformed: it never counts as the owner's voice.
const isOwnerRuled = (ruling) => ruling.adopted === null && (!isKeyed(ruling) || ruling.ruled !== null);
const isIndependent = (ruling) => isOwnerRuled(ruling) || basesOf(ruling).some(({ kind }) => !DERIVED_KINDS.has(kind));
const sameKey = (a, b) => isKeyed(a) && isKeyed(b) && a.tradeOff.key === b.tradeOff.key;
const samePick = (a, b) => sameKey(a, b) && a.tradeOff.pick === b.tradeOff.pick;
const opposes = (a, b) => sameKey(a, b) && a.tradeOff.pick !== b.tradeOff.pick;
const isRejected = (ruling) => ruling.status?.kind === 'rejected';
const isSuperseded = (ruling) => ruling.status?.kind === 'superseded';
const isSupersededUpTo = (ruling, id) => isSuperseded(ruling) && ruling.status.by <= id;

// The superseded lines by the id that supersedes them: built once per call, read once per line.
const formersByHeir = (rulings) => new Map(groupBy(rulings.filter(isSuperseded), (former) => former.status.by));
const formersOf = (id, formers) => formers.get(id) ?? [];

// A reversal re-points every pointer to the head of the chain, so the head no longer dates the
// first supersession: a line of the same chain written between the two lines does.
const wasSupersededWithin = (other, citing, formers) => isSuperseded(other)
  && formersOf(other.status.by, formers).some((link) => other.id < link.id && link.id <= citing.id);

// Judged at the citing line, so a later reversal never makes an old line wrong.
const contests = (other, citing, formers) =>
  other.id < citing.id && opposes(citing, other) && !isRejected(other)
  && !isSupersededUpTo(other, citing.id) && !wasSupersededWithin(other, citing, formers);

function precedentProblem(citing, target, { rulings, formers }) {
  const name = `PRECEDENT(${formatId(target.id)})`;
  if (target.id >= citing.id) return `${name} is not an earlier ruling`;
  if (!samePick(citing, target)) return `${name} has another trade-off`;
  if (!isIndependent(target)) return `${name} rests only on a precedent or a doctrine entry`;
  if (isSupersededUpTo(target, citing.id)) return `${name} was already superseded`;
  const opponent = rulings.find((other) => contests(other, citing, formers));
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
function citationFindings(citing, register) {
  const { byId } = register;
  return basesOf(citing)
    .filter(({ kind, ref }) => CITATION_CHECKS.has(kind) && byId.has(ref))
    .map(({ kind, ref }) => CITATION_CHECKS.get(kind)(citing, byId.get(ref), register))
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

const lastUse = ([, lines]) => Math.max(...idsOf(lines));

export function precedentIndex(rulings, max) {
  const groups = groupBy(rulings.filter(isIndexed), (ruling) => ruling.tradeOff.key)
    .sort((a, b) => lastUse(b) - lastUse(a));
  return { entries: groups.slice(0, max).map(toEntry), older: Math.max(groups.length - max, 0) };
}

const MIN_INDEPENDENT = 2;
const isAgainst = (ruling) => ruling.ruled === 'against';

const isBacked = (sources, independent) =>
  independent.length >= MIN_INDEPENDENT && sources.some(isOwnerRuled);

// A line with no key cannot show it agrees with its heir, so it backs only an heir the owner ruled
// or another line with no key: an adopted keyed line never borrows the owner's voice from it.
const inheritsUnkeyed = (heir, former) => !isKeyed(former) && (!isKeyed(heir) || isOwnerRuled(heir));

// An heir always has the higher id.
const inheritsFrom = (heir, former) => former.id < heir.id && (samePick(former, heir) || inheritsUnkeyed(heir, former));
const inheritedBy = (heir, formers) => formersOf(heir.id, formers).filter((former) => inheritsFrom(heir, former));

// A line is walked once, whatever the number of paths that reach it.
function lineage(ruling, formers) {
  const walked = new Set([ruling]);
  for (const line of walked) inheritedBy(line, formers).forEach((former) => walked.add(former));
  return [...walked];
}

const lineagesOf = (lines, formers) => [...new Set(lines.flatMap((line) => lineage(line, formers)))];

function citedLines(ids, rulings) {
  const cited = new Set(ids.map(Number));
  return rulings.filter(({ id }) => cited.has(id));
}

const restsOnTestedRuling = (entry, rulings, formers) =>
  lineagesOf(citedLines(entry.tested, rulings), formers).some(isOwnerRuled);

// An entry written before the first mark follows the rule of its day.
function entriesBeforeFirstMark(entries) {
  const first = entries.findIndex(({ tested }) => tested.length > 0);
  return new Set(first < 0 ? entries : entries.slice(0, first));
}

// An id with no line is left to the citation check.
function isUnqualified(entry, { rulings, formers, older }) {
  const lines = citedLines(entry.evidence, rulings);
  if (lines.length === 0) return false;
  const sources = lineagesOf(lines, formers);
  if (!lines.every(isKeyed)) return !sources.some(isOwnerRuled);
  if (older.has(entry) && sources.some(isAgainst)) return false;
  return !restsOnTestedRuling(entry, rulings, formers) && !isBacked(sources, sources.filter(isIndependent));
}

export function unqualifiedEntries(rulings, entries) {
  const register = { rulings, formers: formersByHeir(rulings), older: entriesBeforeFirstMark(entries) };
  return entries.filter((entry) => !entry.withdrawn && isUnqualified(entry, register));
}

// The owner's latest word on the key, superseded or not: retiring it never revives an older pick.
function latestOwnerRuling(lines) {
  const [latest] = lines.filter((line) => line.ruled !== null && !isRejected(line)).sort((a, b) => b.id - a.id);
  return latest ?? null;
}

function uncontestedPick(lines, live, formers) {
  const picks = groupBy(live, (line) => line.tradeOff.pick);
  if (picks.length !== 1) return null;
  const [[pick, holders]] = picks;
  const vetoed = lines.some((line) => isRejected(line) && line.tradeOff.pick === pick);
  const independent = holders.filter((line) => lineage(line, formers).some(isIndependent));
  return !vetoed && isBacked(lineagesOf(holders, formers), independent) ? pick : null;
}

// Never a pick other than the one of the owner's latest ruling on the key.
function duePick(lines, live, formers) {
  const owner = latestOwnerRuling(lines);
  const pick = uncontestedPick(lines, live, formers);
  return owner === null || owner.tradeOff.pick === pick ? pick : null;
}

// equivalent mutant (> → >=): a line never opposes itself, and another with its id is a refused duplicate, so no note prints
const isOverruled = (line, lines) =>
  lines.some((later) => later.id > line.id && later.ruled !== null && !isRejected(later) && opposes(later, line));

function toDue([key, lines], formers, cited) {
  const live = lines.filter(isLive);
  const pick = duePick(lines, live, formers);
  const holders = live.filter((line) => line.tradeOff.pick === pick);
  if (holders.length === 0) return [];
  const isHeard = lines.some((line) => line.tradeOff.pick === pick && cited.has(line.id) && !isOverruled(line, lines));
  const isWritten = holders.every(({ id }) => cited.has(id));
  return isHeard || isWritten ? [] : [{ key, pick, ids: idsOf(holders) }];
}

// A withdrawn entry still silences its own picks, so a vetoed promotion does not come back. It does
// once the owner has ruled for another pick since: an owner who returns is heard again.
export function duePromotions(rulings, entries) {
  const cited = new Set(entries.flatMap(({ evidence }) => evidence.map(Number)));
  const formers = formersByHeir(rulings);
  return groupBy(rulings.filter(isKeyed), (line) => line.tradeOff.key)
    .flatMap((group) => toDue(group, formers, cited));
}

const restsOn = (ruling, entry) => basesOf(ruling).some(({ kind, ref }) => kind === 'doctrine' && ref === entry.id);

const isVetoedAgainst = (line, entry, evidence) =>
  isRejected(line) && (restsOn(line, entry) || evidence.some((cited) => samePick(line, cited)));

const reverses = (line, entry, formers) => formersOf(line.id, formers)
  .some((former) => opposes(line, former) && restsOn(former, entry));

const isOpposing = (line, entry, evidence, formers) =>
  isLive(line) && (evidence.some((cited) => opposes(line, cited)) || reverses(line, entry, formers));

function counterCause(line, entry, evidence, formers) {
  if (isVetoedAgainst(line, entry, evidence)) return 'vetoed';
  return isOpposing(line, entry, evidence, formers) ? 'opposes' : null;
}

function counterCasesOf(entry, rulings, formers) {
  const evidence = citedLines(entry.evidence, rulings);
  const listed = new Set(entry.counterCases.map(Number));
  return rulings
    .filter((line) => isKeyed(line) && !listed.has(line.id))
    .map((line) => ({ entry: entry.id, ruling: line.id, cause: counterCause(line, entry, evidence, formers) }))
    .filter(({ cause }) => cause !== null);
}

export function missingCounterCases(rulings, entries) {
  const formers = formersByHeir(rulings);
  return entries.filter((entry) => !entry.withdrawn).flatMap((entry) => counterCasesOf(entry, rulings, formers));
}

// A pointer names the head of its chain, which may be an adopted line refining a later ruling of
// the owner: that ruling is in the head's lineage, and it is the one that overturned the line.
const isOverturnedByOwner = (heir, former, formers) =>
  lineage(heir, formers).some((line) => isOwnerRuled(line) && line.id > former.id);

// An adopted line supersedes only a line whose key and pick it keeps: anything else overturns it.
const overturns = (heir, former) => isKeyed(former) && !samePick(heir, former);

const isUsurped = (former, heir, formers) => heir !== undefined && heir.adopted !== null
  && overturns(heir, former) && !isOverturnedByOwner(heir, former, formers);

const overturnMessage = (former) =>
  `an adopted line cannot overturn ${formatId(former.id)}: a line that changes its key or pick is "Ruled:"`;

// Only the owner overturns a ruling, so no adopted line retires a voice and then borrows it.
function overturnFindings({ rulings, byId, formers }) {
  return rulings.filter(isSuperseded)
    .filter((former) => isUsurped(former, byId.get(former.status.by), formers))
    .map((former) => finding(byId.get(former.status.by), overturnMessage(former)));
}

export function precedentFindings(rulings) {
  const byId = new Map(rulings.map((ruling) => [ruling.id, ruling]));
  const register = { rulings, byId, formers: formersByHeir(rulings) };
  const citations = rulings.flatMap((ruling) => citationFindings(ruling, register));
  return [...formFindings(rulings), ...citations, ...overturnFindings(register)];
}
