/**
 * Claude JSONL binding: transcript lines → UsageEvent[].
 *
 * Converts raw Claude Code session transcripts (JSONL) into vendor-neutral
 * UsageEvent objects consumed by the usage-aggregate core.
 *
 * Claude Code writes one transcript line per content block of a single
 * assistant API response (thinking, text, each tool_use) — every one of those
 * lines repeats the same `message.id` and the same request-level input/cache
 * counts. Emission is therefore keyed on `message.id`, not the line: the first
 * usage-bearing line for an id pushes an event; a later line for the same id
 * replaces that event's tokens/cacheCreationTtl in place instead of pushing a
 * duplicate (output is monotonic across a turn's blocks, so the last line
 * carries the complete turn). A line with no `message.id` always pushes — there
 * is nothing to key a dedup against. This message-keying is what makes
 * one-event-per-billed-turn hold.
 *
 * `tool_use` blocks fold the opposite direction from usage: usage is the same
 * request-level count repeated on every line of a message, so later lines
 * replace it; `tool_use` blocks are PARTITIONED one-per-line across that same
 * message, so later lines' counts are summed into `toolCalls` instead.
 * Getting this backwards (summing usage or folding tool calls) over-reads
 * cache figures by roughly 2x on a multi-block message.
 *
 * A spawn rollup rides on a `user` line's `toolUseResult` and never carries
 * `message.usage`, so rollups are read for neither tokens nor labels — the two
 * shapes are disjoint by construction, which keeps the rollup tier unreachable
 * from here. That disjointness alone does not guarantee uniqueness *within*
 * the assistant tier — the message-id keying above is what enforces that.
 *
 * The optional third `context` argument is authored by the claude adapter's
 * `discover()` (main-loop vs. sub-agent transcript) and is opaque here beyond
 * the fields this module reads from it.
 *
 * No clock reads, no random, no model-id literals in core paths.
 */

import { autoSkipPhasesInText } from '../../skip-signals.js';
import { phaseForRole } from '../../role-phase.js';

const MODEL_1M_SUFFIX = '[1m]';
const CRAFT_PREFIX = 'craft:';
// Zero-cost injected turns (e.g. spawn bookkeeping) carry a usage block but are
// not billed and are not attributable to a role — excluded at the emission
// site rather than filtered downstream.
const SYNTHETIC_MODEL = '<synthetic>';
const SUBAGENT_SOURCE_KIND = 'subagent';
const MAIN_SOURCE_KIND = 'main';
const MAIN_LOOP_ROLE = 'main-loop';
// Why the main loop has no phase and no spawn identity: see the JSDoc of
// parseLines.
const MAIN_LOOP_LABELS = Object.freeze({ phase: null, role: MAIN_LOOP_ROLE, spawnId: null });
// Stands for a line that is not JSON: a value JSON.parse never returns.
const MALFORMED_LINE = Symbol('malformed line');
const EMPTY_SPAN = Object.freeze({ first: null, last: null });
const NO_COMPACTION = Object.freeze({ pending: null, closed: Object.freeze([]) });
// C6: exported so metrics-split.js can single-source these field names.
export const CACHE_READ_FIELD = 'cache_read_input_tokens';
export const CACHE_CREATION_FIELD = 'cache_creation_input_tokens';

// Compaction-estimate constants are vendor-specific: the core never reads a
// boundary's preTokens or a summary's character count, only the estimate
// this adapter derives from them below.
const SUMMARY_INPUT_TOKENS = [3000, 5500];
const SUMMARY_OUTPUT_MULTIPLIERS = [1.2, 2.8];
const SUMMARY_OUTPUT_FALLBACK = [1300, 2600];
const CHARS_PER_TOKEN = 4;

// Coerce non-finite values (string, NaN, null) to 0 so they can't poison cost math.
const numOrZero = (v) => (Number.isFinite(v) ? v : 0);

/**
 * Strip the [1m] context-size suffix from a model id if present.
 *
 * @param {string | null} model
 * @returns {string | null}
 */
function normalizeModel(model) {
  if (typeof model !== 'string') return model;
  return model.endsWith(MODEL_1M_SUFFIX)
    ? model.slice(0, -MODEL_1M_SUFFIX.length)
    : model;
}

/**
 * Derive the vendor-neutral role string from a raw agentType.
 * Strips the "craft:" prefix; returns the agentType as-is for non-craft types.
 *
 * @param {string | null | undefined} agentType
 * @returns {string | null}
 */
function roleFromAgentType(agentType) {
  if (!agentType) return null;
  return agentType.startsWith(CRAFT_PREFIX)
    ? agentType.slice(CRAFT_PREFIX.length)
    : agentType;
}

/**
 * Derive the vendor-neutral phase label from a raw agentType.
 * Returns null for unrecognized types.
 *
 * @param {string | null | undefined} agentType
 * @returns {string | null}
 */
function phaseFromAgentType(agentType) {
  return phaseForRole(roleFromAgentType(agentType));
}

/**
 * Map a raw Claude `usage` object (from message.usage) to the vendor-neutral
 * token shape the core consumes.
 *
 * Accepts the standard Claude API field names (input_tokens, etc.).
 * The cacheCreationTtl is extracted when cache_creation is a plain object
 * carrying the 5m/1h TTL split; null when absent.
 *
 * @param {object} usage - Raw Claude usage object
 * @returns {{ tokens: { input: number, cacheRead: number, cacheCreation: number, output: number }, cacheCreationTtl: { creation5m: number, creation1h: number } | null }}
 */
export function tokensFromClaudeUsage(usage) {
  const tokens = {
    input: numOrZero(usage.input_tokens),
    cacheRead: numOrZero(usage[CACHE_READ_FIELD]),
    cacheCreation: numOrZero(usage[CACHE_CREATION_FIELD]),
    output: numOrZero(usage.output_tokens),
  };
  const cc = usage.cache_creation;
  const cacheCreationTtl = (cc != null && typeof cc === 'object')
    ? {
        creation5m: cc.ephemeral_5m_input_tokens ?? 0,
        creation1h: cc.ephemeral_1h_input_tokens ?? 0,
      }
    : null;
  return { tokens, cacheCreationTtl };
}

/**
 * Concatenate the text of a parsed assistant line's message content. Tolerates a
 * string content, an array of `{ text }` blocks, or neither (returns '').
 * @param {object} parsed
 * @returns {string}
 */
function assistantTextOf(parsed) {
  const content = parsed?.message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(block => (typeof block?.text === 'string' ? block.text : '')).join('\n');
}

/**
 * Count the `tool_use` content blocks on a single parsed line. Unlike usage,
 * which repeats identically across every line of a message, tool_use blocks
 * are PARTITIONED one-per-line — so the caller sums this count across lines
 * instead of folding it.
 *
 * @param {object} parsed
 * @returns {number}
 */
function toolUseCountOf(parsed) {
  // equivalent mutant (either OptionalChaining on parsed?.message dropped): the only
  // caller, eventOf, runs right after `parsed.message?.usage` was dereferenced
  // without throwing (see the `usage == null` guard of billedUsageOf), which is
  // only possible when `parsed` and `parsed.message` are both already non-nullish.
  const content = parsed?.message?.content;
  if (!Array.isArray(content)) return 0;
  return content.filter(block => block?.type === 'tool_use').length;
}

/**
 * Fold a Date.parse result into the running [min, max] timestamp span. A
 * non-finite parse (missing/malformed timestamp) leaves the span untouched —
 * it contributes neither a floor nor a ceiling, never a clock read.
 *
 * @param {{ first: number | null, last: number | null }} span
 * @param {string | null} timestamp
 * @returns {{ first: number | null, last: number | null }}
 */
function foldTimestamp(span, timestamp) {
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return span;
  return {
    first: span.first === null ? parsed : Math.min(span.first, parsed),
    last: span.last === null ? parsed : Math.max(span.last, parsed),
  };
}

/**
 * Fold one usage-bearing line into `events`, keyed on the assistant
 * `message.id`. The first line for an id pushes `candidateEvent`; a later
 * line for the same id replaces the existing event's tokens/cacheCreationTtl
 * in place rather than pushing a duplicate — see the module header for why.
 * A null `messageId` always pushes, since there is nothing to key against.
 *
 * @param {object[]} events - mutated in place
 * @param {Map<string, number>} indexByMessageId - message id → index into events
 * @param {string | null} messageId
 * @param {object} candidateEvent - pushed when this id is new
 * @param {{ tokens: object, cacheCreationTtl: object | null, toolCalls: number }} replacement - applied when this id already exists
 */
function foldEventByMessageId(events, indexByMessageId, messageId, candidateEvent, replacement) {
  // equivalent mutant (false): the map never holds a `null` key — the only writer
  // is the guarded `.set` below — so `indexByMessageId.get(null)` always returns
  // undefined too, identical to the ternary's direct `undefined`.
  const existingIndex = messageId === null ? undefined : indexByMessageId.get(messageId);
  if (existingIndex !== undefined) {
    events[existingIndex].tokens = replacement.tokens;
    events[existingIndex].cacheCreationTtl = replacement.cacheCreationTtl;
    // tool_use blocks partition across a message's lines (opposite direction from
    // usage, which repeats) — so a later line's count is added, never replaced.
    events[existingIndex].toolCalls += replacement.toolCalls;
    return;
  }
  events.push(candidateEvent);
  // equivalent mutant (true): indexByMessageId is local to eventsOf and read
  // only via the null-gated ternary above — a `null`-keyed entry this guard
  // would let through is never read back, and the map's size/contents are never
  // otherwise observed, so an unconditional .set(null, …) is unobservable.
  if (messageId !== null) indexByMessageId.set(messageId, events.length - 1);
}

/**
 * True when a parsed line opens a compaction boundary.
 *
 * @param {object} parsed
 * @returns {boolean}
 */
function isCompactBoundary(parsed) {
  // equivalent mutant (OptionalChaining dropped on `parsed?.subtype`): this
  // operand is only ever reached once the `&&`'s first operand is true, which
  // requires `parsed?.type === 'system'` — a nullish `parsed` makes that
  // `undefined === 'system'`, always false, so `parsed?.subtype` never runs
  // against a nullish `parsed` in the first place.
  // equivalent mutant (OptionalChaining dropped on `parsed?.type`): readTranscript
  // calls this first, with no non-optional `parsed.X` access ahead of it — but
  // every path that falls through both boundary/summary checks then hits an
  // unguarded `parsed.sessionId` or `parsed.message` right after (see markersOf
  // and billedUsageOf), so a nullish `parsed` crashes there regardless; guarding
  // this chain only moves the crash site, never whether it crashes.
  return parsed?.type === 'system' && parsed?.subtype === 'compact_boundary';
}

/**
 * True when a parsed line carries the post-compaction summary.
 *
 * @param {object} parsed
 * @returns {boolean}
 */
function isCompactSummary(parsed) {
  // equivalent mutant (OptionalChaining dropped): same downstream-crash proof
  // as isCompactBoundary above — isCompactionLine calls this right after
  // isCompactBoundary(parsed) returned false, still ahead of the unguarded
  // `parsed.sessionId` / `parsed.message` access every fall-through line
  // reaches next, so a nullish `parsed` crashes there either way.
  return parsed?.isCompactSummary === true;
}

/**
 * True when a parsed line is a compaction line: a boundary or its summary.
 *
 * @param {object} parsed
 * @returns {boolean}
 */
function isCompactionLine(parsed) {
  return isCompactBoundary(parsed) || isCompactSummary(parsed);
}

/**
 * The uuid identifying a compaction line, or null for any other line or a
 * compaction line that carries none.
 *
 * @param {object} parsed - Parsed transcript line
 * @returns {string|null}
 */
function compactionUuidOf(parsed) {
  if (!isCompactionLine(parsed)) return null;
  return parsed.uuid ?? null;
}

/**
 * Whether a compaction line repeats one already consumed (a CLI re-append).
 *
 * @param {object} parsed - Parsed transcript line
 * @param {Set<string>} consumed - Compaction uuids already consumed
 * @returns {boolean}
 */
function isReplayedCompactionLine(parsed, consumed) {
  // null is never remembered, so a non-compaction or uuid-less line cannot match.
  return consumed.has(compactionUuidOf(parsed));
}

/**
 * Record a compaction line's uuid as consumed.
 *
 * @param {object} parsed - Parsed transcript line
 * @param {Set<string>} consumed - Compaction uuids already consumed
 */
function rememberCompactionUuid(parsed, consumed) {
  const uuid = compactionUuidOf(parsed);
  if (uuid !== null) consumed.add(uuid);
}

/**
 * Open a pending compaction from a boundary line's preTokens.
 *
 * @param {object} parsed
 * @param {'main' | 'subagent'} sourceKind
 * @returns {{ run: string | null, sourceKind: 'main' | 'subagent', cacheRead: number }}
 */
function openCompaction(parsed, sourceKind) {
  return {
    run: parsed.sessionId ?? null,
    sourceKind,
    cacheRead: numOrZero(parsed.compactMetadata?.preTokens),
  };
}

/**
 * Close a pending compaction against its summary's character count.
 *
 * @param {{ run: string | null, sourceKind: string, cacheRead: number }} pending
 * @param {number} summaryChars
 * @returns {object} CompactionEstimate
 */
function estimateCompaction(pending, summaryChars) {
  const t = Math.ceil(summaryChars / CHARS_PER_TOKEN);
  return {
    ...pending,
    input: SUMMARY_INPUT_TOKENS,
    output: SUMMARY_OUTPUT_MULTIPLIERS.map((multiplier) => Math.round(multiplier * t)),
    summaryMissing: false,
  };
}

/**
 * Close a pending compaction against the summary line that follows it; a
 * summary whose content is not a string cannot be sized, so it takes the
 * summary-missing band.
 * @param {object} pending
 * @param {object} parsed
 * @returns {object} CompactionEstimate
 */
function closePendingCompaction(pending, parsed) {
  const content = parsed.message?.content;
  return typeof content === 'string'
    ? estimateCompaction(pending, content.length)
    : estimateWithoutSummary(pending);
}

/**
 * Close a pending compaction that never got its summary line, whether the
 * stream ended first or a second boundary opened before one arrived.
 *
 * @param {{ run: string | null, sourceKind: string, cacheRead: number }} pending
 * @returns {object} CompactionEstimate
 */
function estimateWithoutSummary(pending) {
  return {
    ...pending,
    input: SUMMARY_INPUT_TOKENS,
    output: SUMMARY_OUTPUT_FALLBACK,
    summaryMissing: true,
  };
}

/**
 * True when the transcript is a sub-agent's, as the adapter's `discover()`
 * labelled it. Anything else, a missing context included, is the main loop.
 *
 * @param {{ sourceKind?: string } | null} context
 * @returns {boolean}
 */
function isSubagentTranscript(context) {
  return context?.sourceKind === SUBAGENT_SOURCE_KIND;
}

/**
 * The source kind a compaction of this transcript is stamped with.
 *
 * @param {{ sourceKind?: string } | null} context
 * @returns {'main' | 'subagent'}
 */
function sourceKindOf(context) {
  return isSubagentTranscript(context) ? SUBAGENT_SOURCE_KIND : MAIN_SOURCE_KIND;
}

/**
 * The JSON value of a trimmed line, or MALFORMED_LINE when it is not JSON.
 *
 * @param {string} trimmed
 * @returns {unknown}
 */
function jsonOf(trimmed) {
  try {
    return JSON.parse(trimmed);
  } catch {
    return MALFORMED_LINE;
  }
}

/**
 * True when a parsed line predates the `since` cutoff. A line that carries no
 * timestamp never does.
 *
 * @param {object} parsed
 * @param {string | null} since - ISO timestamp cutoff (inclusive lower bound)
 * @returns {boolean}
 */
function predatesCutoff(parsed, since) {
  // --since filter — timestamp is internal only, never emitted.
  if (!since) return false;
  const timestamp = parsed.timestamp ?? null;
  return timestamp !== null && timestamp < since;
}

/**
 * The closed compactions once the pending one, if any, is closed as
 * summary-missing: it never got its summary line, whether a second boundary
 * opened or the stream ended first.
 *
 * @param {{ pending: object | null, closed: object[] }} compaction
 * @returns {object[]} CompactionEstimate[]
 */
function closedWithoutSummary({ pending, closed }) {
  return pending ? [...closed, estimateWithoutSummary(pending)] : closed;
}

/**
 * The closed compactions once a summary line closes the pending one, if any.
 *
 * @param {{ pending: object | null, closed: object[] }} compaction
 * @param {object} parsed - The summary line
 * @returns {object[]} CompactionEstimate[]
 */
function closedBySummary({ pending, closed }, parsed) {
  return pending ? [...closed, closePendingCompaction(pending, parsed)] : closed;
}

/**
 * The compaction state after one compaction line: a boundary opens a pending
 * compaction, a summary leaves none pending.
 *
 * @param {{ pending: object | null, closed: object[] }} compaction
 * @param {object} parsed - A boundary or summary line
 * @param {{ sourceKind?: string } | null} context
 * @returns {{ pending: object | null, closed: object[] }}
 */
function compactionAfter(compaction, parsed, context) {
  if (isCompactBoundary(parsed)) {
    return { pending: openCompaction(parsed, sourceKindOf(context)), closed: closedWithoutSummary(compaction) };
  }
  return { pending: null, closed: closedBySummary(compaction, parsed) };
}

/**
 * The phase-skip markers a line carries.
 *
 * @param {object} parsed
 * @param {{ sourceKind?: string } | null} context
 * @returns {{ run: string | null, phase: string }[]}
 */
function markersOf(parsed, context) {
  // Run-record `auto-skip:` tokens ride in orchestrator assistant text. A
  // sub-agent's own output is untrusted content, not a run record — scanning
  // it would let a sub-agent inject a false phase-skip marker.
  if (isSubagentTranscript(context)) return [];
  const run = parsed.sessionId ?? null;
  return autoSkipPhasesInText(assistantTextOf(parsed)).map((phase) => ({ run, phase }));
}

/**
 * The usage a line is billed for, or null when the line bills nothing.
 *
 * @param {object} parsed
 * @param {{ sourceKind?: string, includeInline?: boolean } | null} context
 * @returns {object | null}
 */
function billedUsageOf(parsed, context) {
  const usage = parsed.message?.usage;
  if (usage == null) return null;
  // Zero-cost injected turns (spawn bookkeeping) are not billed and are not
  // attributable to a role — see the SYNTHETIC_MODEL definition above.
  // equivalent mutant (optional chaining removed): reaching this line already
  // required `parsed.message?.usage` above to be non-nullish, which is only
  // possible when `parsed.message` itself is non-nullish — so `.model` here
  // can never throw either way.
  if (parsed.message?.model === SYNTHETIC_MODEL) return null;
  // Main-loop inclusion is default-on; --no-inline (front door) sets
  // includeInline: false to opt back out. Sub-agent streams always emit —
  // there is no separate "inline gap" concept once the read is opened at all.
  if (!isSubagentTranscript(context) && context?.includeInline === false) return null;
  return usage;
}

/**
 * The labels every event of a transcript carries.
 *
 * @param {{ sourceKind?: string, agentType?: string | null, spawnId?: number } | null} context
 * @returns {{ phase: string | null, role: string | null, spawnId: number | null }}
 */
function labelsOf(context) {
  if (!isSubagentTranscript(context)) return MAIN_LOOP_LABELS;
  return {
    phase: phaseFromAgentType(context.agentType),
    role: roleFromAgentType(context.agentType),
    // See the module header: a spawn identity belongs only to a sub-agent
    // transcript, never to the main loop.
    spawnId: context.spawnId ?? null,
  };
}

/**
 * The event a billed line emits when its message id is new.
 *
 * @param {object} parsed
 * @param {object} usage - The line's billed usage
 * @param {object | null} context
 * @returns {object} UsageEvent
 */
function eventOf(parsed, usage, context) {
  return {
    run: parsed.sessionId ?? null,
    slug: parsed.slug ?? null,
    ...labelsOf(context),
    // equivalent mutant (optional chaining removed): billedUsageOf returned a
    // usage, so `parsed.message` is non-nullish — same proof as its
    // SYNTHETIC_MODEL check.
    model: normalizeModel(parsed.message?.model ?? null),
    ...tokensFromClaudeUsage(usage),
    toolCalls: toolUseCountOf(parsed),
    messages: 1,
    // Main-loop durationMs stays 0 on every event, including the last.
    // Sub-agent events default to 0 too; the last one gets the transcript's
    // span once the stream ends — see withTranscriptSpan.
    durationMs: 0,
  };
}

/**
 * The billed turn a line carries, as a list of zero or one: its message id,
 * its timestamp and its event.
 *
 * @param {object} parsed
 * @param {object | null} context
 * @returns {{ messageId: string | null, timestamp: string | null, event: object }[]}
 */
function billedTurnsOf(parsed, context) {
  const usage = billedUsageOf(parsed, context);
  if (usage === null) return [];
  return [{
    // equivalent mutant (optional chaining removed): billedUsageOf returned a
    // usage, so `parsed.message` is non-nullish — same proof as its
    // SYNTHETIC_MODEL check.
    messageId: parsed.message?.id ?? null,
    timestamp: parsed.timestamp ?? null,
    event: eventOf(parsed, usage, context),
  }];
}

/**
 * A sub-agent's events, the last one carrying the transcript's span as its
 * duration.
 *
 * The orchestrator's own wallclock span overlaps every sub-agent span spawned
 * within it, so attributing main-loop duration would roughly double a report
 * figure whose prose is scoped to role-agent activity alone. Sub-agent
 * duration has no such overlap — it is the one span that is genuinely theirs
 * — so it is folded onto the last event once the transcript is fully read.
 * Main-loop `messages` is not zeroed: a billed-turn count is real and nothing
 * else reconstructs it.
 *
 * @param {object[]} events
 * @param {{ timestamp: string | null }[]} turns
 * @returns {object[]}
 */
function withTranscriptSpan(events, turns) {
  // The transcript span belongs to every billed line, whether or not that line
  // ends up folded into an earlier event by the message-id keying.
  const span = turns.reduce((folded, turn) => foldTimestamp(folded, turn.timestamp), EMPTY_SPAN);
  // Only a billed turn opens the span, and the first billed turn always pushes
  // an event: an open span means `events` is not empty.
  if (span.first === null) return events;
  return events.with(-1, { ...events.at(-1), durationMs: span.last - span.first });
}

/**
 * The events of a transcript: its billed turns folded by message id, with the
 * transcript's span on the last one when the transcript is a sub-agent's.
 *
 * @param {{ messageId: string | null, timestamp: string | null, event: object }[]} turns
 * @param {{ sourceKind?: string } | null} context
 * @returns {object[]}
 */
function eventsOf(turns, context) {
  const events = [];
  const indexByMessageId = new Map();
  for (const { messageId, event } of turns) {
    // The fold updates a pushed event in place: it gets a copy, so the turn
    // stays as read.
    foldEventByMessageId(events, indexByMessageId, messageId, { ...event }, event);
  }
  return isSubagentTranscript(context) ? withTranscriptSpan(events, turns) : events;
}

/**
 * One transcript counts once, however many of its events carry no role.
 *
 * @param {object[]} events
 * @returns {0 | 1}
 */
function unlabelledCountOf(events) {
  return events.some((event) => event.role === null) ? 1 : 0;
}

/**
 * What a transcript yields before its billed turns are folded into events.
 *
 * Compaction boundaries and their summaries are administrative lines, not
 * billed turns — detected and consumed right after the `since` filter, before
 * the marker scan and the includeInline skip, so neither touches them (see the
 * JSDoc of parseLines).
 *
 * @param {AsyncIterable<string>} lines
 * @param {string | null} since
 * @param {object | null} context
 * @returns {Promise<{ skipped: number, markers: object[], turns: object[], compactions: object[] }>}
 */
async function readTranscript(lines, since, context) {
  const markers = [];
  const turns = [];
  const consumedCompactionUuids = new Set();
  let compaction = NO_COMPACTION;
  let skipped = 0;
  for await (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parsed = jsonOf(trimmed);
    if (parsed === MALFORMED_LINE) { skipped++; continue; }
    if (predatesCutoff(parsed, since)) continue;
    if (isReplayedCompactionLine(parsed, consumedCompactionUuids)) continue;
    rememberCompactionUuid(parsed, consumedCompactionUuids);
    if (isCompactionLine(parsed)) { compaction = compactionAfter(compaction, parsed, context); continue; }
    markers.push(...markersOf(parsed, context));
    turns.push(...billedTurnsOf(parsed, context));
  }
  return { skipped, markers, turns, compactions: closedWithoutSummary(compaction) };
}

/**
 * Parse an async iterable of raw JSONL lines into UsageEvents.
 *
 * Emission rule: one UsageEvent per distinct assistant `message.id` (or per
 * line, for a line carrying no id) — see the module header for why a later
 * line sharing an id replaces rather than duplicates.
 * Malformed lines (not valid JSON) are skipped and counted in `skipped`.
 *
 * The `since` cutoff is an ISO timestamp string. When set, lines whose
 * top-level `timestamp` predates the cutoff are dropped before anything else
 * — token totals and the sub-agent duration span are both derived only from
 * surviving lines (timestamp is used for internal ordering only — never
 * emitted, redaction-safe).
 *
 * `context.sourceKind === 'subagent'` switches labelling from the literal
 * `role: 'main-loop'` to `roleFromAgentType(context.agentType)`, gates the
 * `auto-skip:` run-record scan off (those tokens are orchestrator prose, and a
 * sub-agent transcript is untrusted output, not a run record), and folds the
 * transcript's timestamp span onto the last emitted event's `durationMs`
 * instead of leaving it at 0. It also stamps `context.spawnId` — the opaque
 * per-transcript ordinal the front door assigns once per parseLines() call —
 * onto every emitted event as `spawnId`, giving the aggregate core a spawn
 * identity to count review cycles by (one sub-agent transcript IS one spawn,
 * however many billed turns it contains). Main-loop events always carry
 * `spawnId: null`: a main-loop transcript is not itself a spawn, and its
 * events never reach `phase: 'review'` in the first place (phase is always
 * null on the main-loop path, see MAIN_LOOP_LABELS).
 *
 * A `compact_boundary` system line opens a pending compaction (keyed on the
 * boundary's own `preTokens`); the next `isCompactSummary` line closes it
 * with an estimate derived from the summary's character count. A boundary
 * reopening before a summary arrives, or the stream ending first, closes the
 * pending compaction as summary-missing instead. Detection runs right after
 * the `since` filter, ahead of the marker scan and the `includeInline` skip,
 * so `--since` gates on the boundary's own timestamp and `--no-inline` never
 * touches compactions — they are never billed main-loop turns.
 * A boundary or summary line whose `uuid` was already consumed in this call is
 * a CLI re-append and is skipped with no state change; a line with no `uuid`
 * is never deduplicated.
 *
 * @param {AsyncIterable<string>} lines - Line stream
 * @param {string | null} [since] - ISO timestamp cutoff (inclusive lower bound)
 * @param {{ sourceKind?: string, agentType?: string | null, includeInline?: boolean, spawnId?: number } | null} [context]
 * @returns {Promise<{ events: object[], skipped: number, markers: object[], unlabelled: number, compactions: object[] }>}
 */
export async function parseLines(lines, since = null, context = null) {
  const { skipped, markers, turns, compactions } = await readTranscript(lines, since, context);
  const events = eventsOf(turns, context);
  return { events, skipped, markers, unlabelled: unlabelledCountOf(events), compactions };
}
