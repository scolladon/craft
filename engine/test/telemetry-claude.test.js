import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

import {
  tokensFromClaudeUsage,
  parseLines,
} from '../src/observability/adapters/claude/telemetry.js';

const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/telemetry');

function fixtureLines(name) {
  return readFileSync(join(FIXTURE_DIR, name), 'utf8').split('\n');
}

async function* asyncLines(lines) {
  for (const line of lines) yield line;
}

// ── 1. tokensFromClaudeUsage — maps raw field names ───────────────────────────

test('Given a raw Claude usage object, when tokensFromClaudeUsage runs, then it maps snake_case fields to neutral camelCase names', () => {
  const usage = {
    input_tokens: 100,
    cache_read_input_tokens: 200,
    cache_creation_input_tokens: 50,
    output_tokens: 30,
  };
  const sut = tokensFromClaudeUsage;

  const result = sut(usage);

  assert.deepEqual(result.tokens, { input: 100, cacheRead: 200, cacheCreation: 50, output: 30 });
});

// ── 2. tokensFromClaudeUsage — cacheCreationTtl present ───────────────────────

test('Given a usage object with cache_creation TTL split, when tokensFromClaudeUsage runs, then cacheCreationTtl has creation5m and creation1h', () => {
  const usage = {
    input_tokens: 2,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 255,
    output_tokens: 0,
    cache_creation: { ephemeral_5m_input_tokens: 200, ephemeral_1h_input_tokens: 55 },
  };
  const sut = tokensFromClaudeUsage;

  const result = sut(usage);

  assert.deepEqual(result.cacheCreationTtl, { creation5m: 200, creation1h: 55 });
});

// ── 3. tokensFromClaudeUsage — cacheCreationTtl absent ────────────────────────

test('Given a usage object without cache_creation, when tokensFromClaudeUsage runs, then cacheCreationTtl is null', () => {
  const usage = {
    input_tokens: 5,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
    output_tokens: 3,
  };
  const sut = tokensFromClaudeUsage;

  const result = sut(usage);

  assert.equal(result.cacheCreationTtl, null);
});

// ── 4. tokensFromClaudeUsage — adversarial non-numeric values coerce to 0 ──────

test('Given a usage object with non-numeric token values (string, null, NaN), when tokensFromClaudeUsage runs, then all token fields coerce to 0', () => {
  const usage = {
    input_tokens: 'bad-string',
    cache_read_input_tokens: null,
    cache_creation_input_tokens: undefined,
    output_tokens: NaN,
  };
  const sut = tokensFromClaudeUsage;

  const result = sut(usage);

  assert.equal(result.tokens.input, 0, 'string must coerce to 0');
  assert.equal(result.tokens.cacheRead, 0, 'null must coerce to 0');
  assert.equal(result.tokens.cacheCreation, 0, 'undefined must coerce to 0');
  assert.equal(result.tokens.output, 0, 'NaN must coerce to 0');
});

// ── 5. tokensFromClaudeUsage — non-object cache_creation yields cacheCreationTtl=null ──

test('Given a usage object with cache_creation as a number (non-object), when tokensFromClaudeUsage runs, then cacheCreationTtl is null', () => {
  const usage = {
    input_tokens: 10,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 100,
    output_tokens: 5,
    cache_creation: 42,
  };
  const sut = tokensFromClaudeUsage;

  const result = sut(usage);

  assert.equal(result.cacheCreationTtl, null, 'numeric cache_creation must not produce a TTL split');
});

// ── 6. parseLines — the emission rule: one usage-bearing line, one event ──────

test('Given an assistant line carrying message.usage and no context, when parseLines runs, then exactly one event is emitted with role main-loop, phase null, and messages 1', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: 'sess-main',
    slug: 'feature-x',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant',
      model: 'claude-sonnet-4-6',
      usage: { input_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20, output_tokens: 15 },
    },
  });

  const result = await sut(asyncLines([line]));

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].role, 'main-loop');
  assert.equal(result.events[0].phase, null);
  assert.equal(result.events[0].messages, 1);
  assert.equal(result.skipped, 0);
});

// ── 7. parseLines — a spawn rollup carries no message.usage, so it emits nothing ──

test('Given a fixture whose only line is a user-role spawn rollup, when parseLines runs, then zero events are emitted and skipped is 0 (a rollup never carries message.usage)', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('rollup-yields-nothing.jsonl')));

  assert.equal(result.skipped, 0);
  assert.equal(result.events.length, 0);
});

// ── 8. parseLines — skips malformed lines and counts them ────────────────────

test('Given a fixture with two usage-bearing lines and one malformed line as the third, when parseLines runs, then two events are emitted and skipped is 1', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('malformed.jsonl')));

  assert.equal(result.skipped, 1);
  assert.equal(result.events.length, 2);
});

// ── 9. parseLines — token sums from the 50_000-token fixture line ────────────

test('Given the first line in the malformed fixture whose usage totals 50000, when parseLines runs, then the emitted event token classes sum to 50000', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('malformed.jsonl')));

  const firstEvent = result.events[0];
  const tokenSum = firstEvent.tokens.input + firstEvent.tokens.cacheRead
    + firstEvent.tokens.cacheCreation + firstEvent.tokens.output;
  assert.equal(tokenSum, 50000);
});

// ── 10. parseLines — a line whose toolUseResult carries no message.usage is ignored ──

test('Given a JSONL line whose toolUseResult carries no message.usage, when parseLines runs, then no event is emitted and it does not count as skipped', async () => {
  const sut = parseLines;
  const noUsageLine = JSON.stringify({
    type: 'user',
    sessionId: 'sess-z',
    toolUseResult: { status: 'completed', totalDurationMs: 100 },
  });

  const result = await sut(asyncLines([noUsageLine]));

  assert.equal(result.events.length, 0, 'a line without message.usage must produce no event');
  assert.equal(result.skipped, 0, 'a well-formed non-usage line must not count as skipped');
});

// ── 11. parseLines — a line with no message field at all is ignored ──────────

test('Given a JSONL line with no message field at all, when parseLines runs, then no event is emitted', async () => {
  const sut = parseLines;
  const noMessageLine = JSON.stringify({ type: 'user', sessionId: 'sess-w', toolUseResult: null });

  const result = await sut(asyncLines([noMessageLine]));

  assert.equal(result.events.length, 0, 'a line without a message field must produce no event');
});

// ── 12. parseLines — slug propagated from line-level field ───────────────────

test('Given a usage-bearing JSONL line with a slug field, when parseLines runs, then the emitted event carries that slug', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: 'sess-slug',
    slug: 'release-v2',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([line]));

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].slug, 'release-v2', 'slug must be propagated from the JSONL line');
});

// ── 13. parseLines — timestamp equal to since cutoff is included (not filtered) ──

test('Given a usage-bearing line whose timestamp exactly equals the since cutoff, when parseLines runs, then the event is included (boundary is open: ts < since, not <=)', async () => {
  const sut = parseLines;
  const cutoff = '2026-05-01T00:00:00.000Z';
  const exactCutoffLine = JSON.stringify({
    type: 'assistant',
    sessionId: 'sess-eq',
    slug: null,
    timestamp: cutoff,
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([exactCutoffLine]), cutoff);

  assert.equal(result.events.length, 1, 'event at exact cutoff timestamp must be included (filter is ts < since)');
});

// ── 14. parseLines — --since filters events before the cutoff ────────────────

const BEFORE_CUTOFF_LINE = JSON.stringify({
  type: 'assistant',
  sessionId: 'sess-before',
  slug: 'feat',
  timestamp: '2026-01-01T00:00:00.000Z',
  message: {
    role: 'assistant', model: 'claude-sonnet-4-6',
    usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
  },
});

const AFTER_CUTOFF_LINE = JSON.stringify({
  type: 'assistant',
  sessionId: 'sess-after',
  slug: 'feat',
  timestamp: '2026-06-01T00:00:00.000Z',
  message: {
    role: 'assistant', model: 'claude-sonnet-4-6',
    usage: { input_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 2 },
  },
});

test('Given two usage-bearing lines one before and one after the cutoff, when parseLines runs with since, then only the later event survives', async () => {
  const sut = parseLines;
  const since = '2026-03-01T00:00:00.000Z';

  const result = await sut(asyncLines([BEFORE_CUTOFF_LINE, AFTER_CUTOFF_LINE]), since);

  assert.equal(result.events.length, 1, 'only the after-cutoff event must survive');
  assert.equal(result.events[0].run, 'sess-after');
  assert.equal(result.skipped, 0, 'filtered-by-since events are not skipped');
});

const usageLineStamped = (stamp) => JSON.stringify({
  type: 'assistant',
  sessionId: 'sess-stamp',
  ...stamp,
  message: {
    role: 'assistant', model: 'claude-sonnet-4-6',
    usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
  },
});

test('Given no since cutoff and a usage-bearing line whose timestamp is a negative number, when parseLines runs, then the event is kept (no cutoff means no line is compared)', async () => {
  const sut = parseLines;
  const negativeStampLine = usageLineStamped({ timestamp: -1 });

  const result = await sut(asyncLines([negativeStampLine]));

  assert.equal(result.events.length, 1, 'without a cutoff a line is never dropped, whatever its timestamp');
});

test('Given a year-only since cutoff and a usage-bearing line with no timestamp, when parseLines runs, then the event is kept (a line with no timestamp cannot predate the cutoff)', async () => {
  const sut = parseLines;
  const yearOnlyCutoff = '2026';
  const unstampedLine = usageLineStamped({});

  const result = await sut(asyncLines([unstampedLine]), yearOnlyCutoff);

  assert.equal(result.events.length, 1, 'a missing timestamp must not be coerced and compared to the cutoff');
});

// ── 15. parseLines — whitespace-only lines are silent (not counted as malformed) ─

test('Given lines containing only whitespace, when parseLines runs, then skipped count is 0 (whitespace lines are silent, not malformed)', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(['   ', '\t', '']));

  assert.equal(result.events.length, 0);
  assert.equal(result.skipped, 0, 'whitespace-only lines must not increment skipped');
});

// ── 16. parseLines — sub-agent context: every recognized craft agentType maps phase ──

test('Given each recognized craft agentType via an injected sub-agent context, when parseLines runs, then phase maps to the correct vendor-neutral label', async () => {
  const sut = parseLines;
  const ROLE_PHASE_MAP = {
    'craft:part-implementer': 'implementation',
    'craft:reviewer': 'review',
    'craft:harness-triager': 'validation',
    'craft:validation-triager': 'validation',
    'craft:docs-writer': 'documentation',
    'craft:backlog-ticker': 'documentation',
    'craft:requirements-writer': 'requirements',
    'craft:refactor-executor': 'refactoring',
    'craft:impact-triager': 'impact-triage',
    'craft:rule-breaker': 'decisions',
    'craft:fixer': 'fix',
  };
  const usageLine = JSON.stringify({
    type: 'assistant',
    sessionId: 'sess-role',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  for (const [agentType, expectedPhase] of Object.entries(ROLE_PHASE_MAP)) {
    const result = await sut(asyncLines([usageLine]), null, { sourceKind: 'subagent', agentType });
    assert.equal(result.events[0].phase, expectedPhase, `${agentType} must map to phase ${expectedPhase}`);
  }
});

// ── 16b. parseLines — a role colliding with an Object.prototype member never
// resolves the inherited member as a phase ────────────────────────────────────

test('Given a sub-agent context whose agentType strips to the role "constructor" (an inherited Object.prototype member), when parseLines runs, then phase is null, not the Object function', async () => {
  const sut = parseLines;
  const usageLine = JSON.stringify({
    type: 'assistant',
    sessionId: 'sess-proto',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([usageLine]), null, { sourceKind: 'subagent', agentType: 'craft:constructor' });

  assert.equal(result.events[0].role, 'constructor', 'role must still resolve — only the phase lookup is guarded');
  assert.equal(result.events[0].phase, null, 'a bare ROLE_TO_PHASE[role] would resolve the inherited Object constructor — must be null instead');
});

// ── 17. parseLines — sub-agent context naming craft:designer resolves role and phase ──

test('Given an injected sub-agent context naming craft:designer, when parseLines runs, then role is designer and phase is design', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('subagent-usage.jsonl')), null, { sourceKind: 'subagent', agentType: 'craft:designer' });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].role, 'designer');
  assert.equal(result.events[0].phase, 'design');
  assert.equal(result.unlabelled, 0);
});

// ── 18. parseLines — sub-agent context with agentType null is counted unlabelled ──

test('Given a sub-agent context whose agentType is null, when parseLines runs, then role and phase are null and unlabelled is 1', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('subagent-usage.jsonl')), null, { sourceKind: 'subagent', agentType: null });

  assert.equal(result.events[0].role, null);
  assert.equal(result.events[0].phase, null);
  assert.equal(result.unlabelled, 1, 'a null-role event must never escape uncounted');
});

// ── 19. parseLines — sub-agent context with a falsy (empty-string) agentType ─────

test('Given a sub-agent context whose agentType is an empty string (falsy), when parseLines runs, then role and phase are null', async () => {
  const sut = parseLines;
  const usageLine = JSON.stringify({
    type: 'assistant', sessionId: 's1', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 },
    },
  });

  const result = await sut(asyncLines([usageLine]), null, { sourceKind: 'subagent', agentType: '' });

  assert.equal(result.events[0].role, null, 'empty agentType must yield null role');
  assert.equal(result.events[0].phase, null, 'empty agentType must yield null phase');
});

// ── 20. parseLines — non-string model passes through unchanged ───────────────

test('Given a usage line whose message.model is null, when parseLines runs, then the event model is null', async () => {
  const sut = parseLines;
  const usageLine = JSON.stringify({
    type: 'assistant', sessionId: 's1', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: null,
      usage: { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 },
    },
  });

  const result = await sut(asyncLines([usageLine]), null, { sourceKind: 'subagent', agentType: 'craft:designer' });

  assert.equal(result.events[0].model, null, 'non-string model must pass through as-is');
});

// ── 21. parseLines — model normalizes the [1m] context-size suffix ───────────

test('Given a usage line whose model ends in [1m], when parseLines runs, then model is normalized to the base id without the suffix', async () => {
  const sut = parseLines;
  const usageLine = JSON.stringify({
    type: 'assistant', sessionId: 's1', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-opus-4-8[1m]',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([usageLine]));

  assert.equal(result.events[0].model, 'claude-opus-4-8');
});

// ── 22. parseLines — main-loop durationMs stays 0 on every event, including the last ──

test('Given two usage-bearing main-loop lines, when parseLines runs, then durationMs is 0 on every event including the last', async () => {
  const sut = parseLines;
  const mkLine = (ts, input) => JSON.stringify({
    type: 'assistant', sessionId: 's1', timestamp: ts,
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: input, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: input },
    },
  });

  const result = await sut(asyncLines([mkLine('2026-01-01T00:00:00.000Z', 1), mkLine('2026-01-01T00:10:00.000Z', 2)]));

  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].durationMs, 0);
  assert.equal(result.events[1].durationMs, 0, 'main-loop duration stays 0 even on the last event');
  assert.equal(result.events[0].messages, 1);
  assert.equal(result.events[1].messages, 1);
});

// ── 23. parseLines — sub-agent durationMs folds the transcript span onto the last event ──

test('Given three sub-agent usage lines with distinct timestamps, when parseLines runs, then durationMs is 0 on every event except the last, which carries the whole span', async () => {
  const sut = parseLines;
  const mkLine = (ts) => JSON.stringify({
    type: 'assistant', sessionId: 'sess-parent', timestamp: ts,
    message: {
      role: 'assistant', model: 'claude-opus-4-8',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });
  const t0 = '2026-01-01T00:00:00.000Z';
  const t1 = '2026-01-01T00:05:00.000Z';
  const t2 = '2026-01-01T00:12:00.000Z';

  const result = await sut(
    asyncLines([mkLine(t0), mkLine(t1), mkLine(t2)]),
    null,
    { sourceKind: 'subagent', agentType: 'craft:designer' },
  );

  assert.equal(result.events.length, 3);
  assert.equal(result.events[0].durationMs, 0);
  assert.equal(result.events[1].durationMs, 0);
  assert.equal(result.events[2].durationMs, Date.parse(t2) - Date.parse(t0), 'the last event carries the full transcript span');
  assert.ok(result.events.every(e => e.messages === 1));
});

// ── 24. parseLines — sub-agent span is derived only from lines surviving --since ──

test('Given a sub-agent stream straddling a --since cutoff, when parseLines runs, then the span is derived only from surviving lines, not the full transcript lifetime', async () => {
  const sut = parseLines;
  const mkLine = (ts) => JSON.stringify({
    type: 'assistant', sessionId: 'sess-parent', timestamp: ts,
    message: {
      role: 'assistant', model: 'claude-opus-4-8',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });
  const beforeCutoff = '2026-01-01T00:00:00.000Z';
  const firstSurviving = '2026-03-01T00:00:00.000Z';
  const lastSurviving = '2026-03-01T00:07:00.000Z';
  const since = '2026-02-01T00:00:00.000Z';

  const result = await sut(
    asyncLines([mkLine(beforeCutoff), mkLine(firstSurviving), mkLine(lastSurviving)]),
    since,
    { sourceKind: 'subagent', agentType: 'craft:designer' },
  );

  assert.equal(result.events.length, 2, 'the before-cutoff line must not survive the since filter');
  assert.equal(
    result.events[1].durationMs,
    Date.parse(lastSurviving) - Date.parse(firstSurviving),
    'the span must be measured over surviving lines only, excluding the dropped one',
  );
});

// ── 24b. parseLines — a non-finite timestamp leaves the span untouched, not poisoned ──

test('Given a sub-agent line whose timestamp does not parse to a finite value, when parseLines runs, then the span is left untouched and durationMs stays 0, not NaN', async () => {
  const sut = parseLines;
  const usageLine = JSON.stringify({
    type: 'assistant', sessionId: 'sess-badts', timestamp: 'not-a-real-timestamp',
    message: {
      role: 'assistant', model: 'claude-opus-4-8',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([usageLine]), null, { sourceKind: 'subagent', agentType: 'craft:designer' });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].durationMs, 0, 'a non-finite timestamp parse must early-return out of foldTimestamp, leaving the span (and therefore durationMs) untouched');
});

// ── 24c. parseLines — the span tracks the true max, not the last-processed timestamp ──

test('Given two sub-agent lines with pre-epoch (negative) timestamps where the earlier-processed line is the later one in time, when parseLines runs, then durationMs is the true max-minus-min span, not corrupted by an unconditional overwrite or a null-as-zero floor', async () => {
  const sut = parseLines;
  const mkLine = (id, ts) => JSON.stringify({
    type: 'assistant', sessionId: 'sess-negts', timestamp: ts,
    message: {
      id, role: 'assistant', model: 'claude-opus-4-8',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });
  const later = '1969-12-31T23:59:59.000Z'; // Date.parse = -1000
  const earlier = '1969-12-30T23:59:59.000Z'; // Date.parse = -86401000

  const result = await sut(
    asyncLines([mkLine('msg-1', later), mkLine('msg-2', earlier)]),
    null,
    { sourceKind: 'subagent', agentType: 'craft:designer' },
  );

  assert.equal(result.events.length, 2);
  assert.equal(
    result.events[1].durationMs,
    Date.parse(later) - Date.parse(earlier),
    'the last event must carry the true span (max timestamp minus min), even though the max was set on the first fold and the min on the second',
  );
});

// ── 24d. parseLines — a truthy spawnId passes through unchanged ──────────────

test('Given a sub-agent context carrying a nonzero spawnId, when parseLines runs, then the emitted event carries that same spawnId, not nulled out by a truthy-left-operand logical AND', async () => {
  const sut = parseLines;
  const usageLine = JSON.stringify({
    type: 'assistant', sessionId: 's1', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-opus-4-8',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([usageLine]), null, { sourceKind: 'subagent', agentType: 'craft:designer', spawnId: 3 });

  assert.equal(result.events[0].spawnId, 3, 'a truthy spawnId must pass through via ?? unchanged, not be replaced by null');
});

// ── 24e. parseLines — a sub-agent stream with zero usage-bearing lines never
// attempts to patch a duration onto a non-existent last event ─────────────────

test('Given a sub-agent stream with zero usage-bearing lines, when parseLines runs, then it resolves cleanly with zero events instead of indexing events[-1]', async () => {
  const sut = parseLines;
  const noUsageLine = JSON.stringify({ type: 'user', sessionId: 'sess-empty', toolUseResult: { status: 'completed' } });

  const result = await sut(asyncLines([noUsageLine]), null, { sourceKind: 'subagent', agentType: 'craft:designer' });

  assert.equal(result.events.length, 0, 'no usage-bearing lines means no events, and the durationMs patch must not run against an empty array');
});

// ── 25. parseLines — context.includeInline === false suppresses main-loop emission ──

test('Given context.includeInline is false on a main-loop stream, when parseLines runs, then zero events are emitted but markers still return', async () => {
  const sut = parseLines;
  const usageLine = JSON.stringify({
    type: 'assistant', sessionId: 'sess-x', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });
  const markerLine = JSON.stringify({
    type: 'assistant', sessionId: 'sess-x',
    message: { role: 'assistant', content: [{ type: 'text', text: 'auto-skip: review — evaluated unnecessary (no source diff in scope)' }] },
  });

  const result = await sut(asyncLines([usageLine, markerLine]), null, { includeInline: false });

  assert.equal(result.events.length, 0, 'inline suppression must produce no events');
  assert.deepEqual(result.markers, [{ run: 'sess-x', phase: 'review' }], 'markers must still be returned under suppression');
});

// ── 26. parseLines — run is the sessionId; a sub-agent line's slug is null ───

test('Given a sub-agent usage line with no slug field, when parseLines runs, then run is the sessionId and slug is null', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('subagent-usage.jsonl')), null, { sourceKind: 'subagent', agentType: 'craft:designer' });

  assert.equal(result.events[0].run, 'sess-parent');
  assert.equal(result.events[0].slug, null, 'sub-agent lines carry no slug — it must resolve to null, not undefined');
});

// ── phase-skip markers (auto-skip run-record token) ───────────────────────────

test('Given an assistant line carrying an auto-skip token, when parseLines runs, then it emits a run+phase marker', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: 'run-skip',
    message: { role: 'assistant', content: [{ type: 'text', text: 'auto-skip: review — evaluated unnecessary (no source diff in scope)' }] },
  });

  const result = await sut(asyncLines([line]));

  assert.deepEqual(result.markers, [{ run: 'run-skip', phase: 'review' }]);
});

test('Given an auto-skip marker line, when parseLines runs, then the marker carries only run and phase (redaction-safe)', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: 'run-skip',
    message: { role: 'assistant', content: [{ type: 'text', text: 'auto-skip: decisions — evaluated unnecessary (all clear)' }] },
  });

  const result = await sut(asyncLines([line]));

  assert.deepEqual(Object.keys(result.markers[0]).sort(), ['phase', 'run']);
});

test('Given lines with no auto-skip token, when parseLines runs, then markers is empty', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: 'run-1',
    message: { role: 'assistant', content: [{ type: 'text', text: 'the review phase produced findings' }] },
  });

  const result = await sut(asyncLines([line]));

  assert.deepEqual(result.markers, []);
});

test('Given an assistant line whose content is a plain string with an auto-skip token, when parseLines runs, then it still emits the marker', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: 'run-str',
    message: { role: 'assistant', content: 'auto-skip: refactoring — evaluated unnecessary (no gain)' },
  });

  const result = await sut(asyncLines([line]));

  assert.deepEqual(result.markers, [{ run: 'run-str', phase: 'refactoring' }]);
});

// ── 27. parseLines — auto-skip scanning is gated off for sub-agent streams ───

test('Given identical auto-skip text fed through a main-loop context and a sub-agent context, when parseLines runs, then the marker is emitted only from the main-loop stream', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: 'run-guard',
    message: { role: 'assistant', content: [{ type: 'text', text: 'auto-skip: review — evaluated unnecessary (no source diff in scope)' }] },
  });

  const mainResult = await sut(asyncLines([line]), null, { sourceKind: 'main' });
  const subagentResult = await sut(asyncLines([line]), null, { sourceKind: 'subagent', agentType: 'craft:docs-writer' });

  assert.deepEqual(mainResult.markers, [{ run: 'run-guard', phase: 'review' }], 'main-loop stream must still surface the marker');
  assert.deepEqual(subagentResult.markers, [], 'a sub-agent transcript must never inject a run-record marker from its own output');
});

// ── 28. parseLines — property lens: permuted mixed streams ───────────────────

// Deterministic PRNG (mulberry32) — no Math.random, so the batch is reproducible.
function mulberry32(seed) {
  let a = seed;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(items, rand) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

test('Given a generated mix of rollup lines, usage lines, blank lines and malformed JSON in arbitrary order, when parseLines runs, then total tokens equal the sum over usage lines alone and skipped equals the malformed count exactly, invariant under permutation', async () => {
  const sut = parseLines;
  const rand = mulberry32(20260214);

  const usageLines = [];
  let expectedTotal = 0;
  for (let i = 0; i < 30; i++) {
    const inputTokens = Math.floor(rand() * 1000);
    expectedTotal += inputTokens;
    usageLines.push(JSON.stringify({
      type: 'assistant', sessionId: `sess-${i}`, timestamp: '2026-01-01T00:00:00.000Z',
      message: {
        role: 'assistant', model: 'claude-sonnet-4-6',
        usage: { input_tokens: inputTokens, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 },
      },
    }));
  }
  const rollupLines = [];
  for (let i = 0; i < 10; i++) {
    rollupLines.push(JSON.stringify({
      type: 'user', sessionId: `sess-rollup-${i}`,
      toolUseResult: { agentType: 'craft:designer', totalDurationMs: 1000, totalToolUseCount: 1, usage: { input_tokens: 999999 } },
    }));
  }
  const blankLines = ['', '   ', '\t'];
  const malformedLines = ['{bad', 'not json', '{{{'];
  const allLines = [...usageLines, ...rollupLines, ...blankLines, ...malformedLines];

  const firstRun = await sut(asyncLines(shuffled(allLines, rand)));
  const secondRun = await sut(asyncLines(shuffled(allLines, rand)));

  for (const run of [firstRun, secondRun]) {
    assert.equal(run.events.length, usageLines.length, 'only usage-bearing lines emit events');
    assert.equal(run.skipped, malformedLines.length, 'skipped must equal the malformed count exactly');
    const total = run.events.reduce((sum, e) => sum + e.tokens.input, 0);
    assert.equal(total, expectedTotal, 'total emitted tokens must equal the sum over usage lines alone');
  }
});

// ── 29. parseLines — cacheCreationTtl is pinned on the emitted event ─────────

test('Given a usage-bearing line carrying a cache_creation 5m/1h split, when parseLines runs, then the emitted event cacheCreationTtl deep-equals the split', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant', sessionId: 'sess-ttl', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: {
        input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 27, output_tokens: 1,
        cache_creation: { ephemeral_5m_input_tokens: 20, ephemeral_1h_input_tokens: 7 },
      },
    },
  });

  const result = await sut(asyncLines([line]));

  assert.deepEqual(result.events[0].cacheCreationTtl, { creation5m: 20, creation1h: 7 });
});

// ── 30. parseLines — <synthetic>-model lines never surface as billed events ──

test('Given an assistant line carrying model <synthetic> and a message.usage block, when parseLines runs, then no event is emitted and the line does not count as skipped', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant', sessionId: 'sess-synth', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: '<synthetic>',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([line]));

  assert.equal(result.events.length, 0, 'a synthetic-model line is a zero-cost injected turn, not a billed event');
  assert.equal(result.skipped, 0, 'a well-formed synthetic line must not count as skipped');
});

// ── 31. parseLines — a truthy but unrecognized agentType passes through as role ──

test('Given a sub-agent context whose agentType is truthy but unrecognized, when parseLines runs, then role is the raw agentType, phase is null, and unlabelled is 0', async () => {
  const sut = parseLines;
  const usageLine = JSON.stringify({
    type: 'assistant', sessionId: 's1', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([usageLine]), null, { sourceKind: 'subagent', agentType: 'code-reviewer' });

  assert.equal(result.events[0].role, 'code-reviewer', 'an unrecognized agentType still resolves to a role');
  assert.equal(result.events[0].phase, null, 'an unrecognized agentType has no phase mapping');
  assert.equal(result.unlabelled, 0, 'a resolved role must not count as unlabelled');
});

// ── 32. parseLines — unlabelled is a 0/1 transcript flag, not a per-event count ──

test('Given two usage-bearing lines with a null agentType, when parseLines runs, then both emit events but unlabelled stays 1, not 2', async () => {
  const sut = parseLines;
  const mkLine = (sessionId) => JSON.stringify({
    type: 'assistant', sessionId, timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(
    asyncLines([mkLine('sess-a'), mkLine('sess-b')]),
    null,
    { sourceKind: 'subagent', agentType: null },
  );

  assert.equal(result.events.length, 2, 'both unlabelled lines still emit their own events');
  assert.equal(result.unlabelled, 1, 'unlabelled must be a flag pinned at 1, not a count of unlabelled lines');
});

test('Given a null agentType and a stream with no usage-bearing line, when parseLines runs, then unlabelled is 0 (a transcript that emits no event has nothing left unlabelled)', async () => {
  const sut = parseLines;
  const noUsageLine = JSON.stringify({ type: 'user', sessionId: 'sess-empty', toolUseResult: { status: 'completed' } });

  const result = await sut(asyncLines([noUsageLine]), null, { sourceKind: 'subagent', agentType: null });

  assert.equal(result.unlabelled, 0, 'the flag is raised by an emitted event, never by the context alone');
});

// ── 33. parseLines — one assistant message split across content-block lines ──

test('Given one assistant message split across three lines (thinking, text, tool_use) sharing message.id with identical input/cache and growing output, when parseLines runs, then exactly one event is emitted carrying the last line tokens, and messages counts the billed turn once', async () => {
  const sut = parseLines;
  const mkLine = (blockType, outputTokens) => JSON.stringify({
    type: 'assistant', sessionId: 'sess-multi', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      id: 'msg-1', role: 'assistant', model: 'claude-sonnet-4-6', type: blockType,
      usage: { input_tokens: 40, cache_read_input_tokens: 500, cache_creation_input_tokens: 0, output_tokens: outputTokens },
    },
  });

  const result = await sut(asyncLines([
    mkLine('thinking', 5),
    mkLine('text', 12),
    mkLine('tool_use', 30),
  ]));

  assert.equal(result.events.length, 1, 'a single billed turn yields exactly one event, not one per content block');
  assert.equal(result.events[0].tokens.output, 30, 'the last line carries the complete turn');
  assert.equal(result.events[0].tokens.input, 40, 'input is a per-request field, counted once, not summed across blocks');
  assert.equal(result.events[0].messages, 1, 'messages counts the billed turn, not the transcript line count');
});

// ── 34. parseLines — lines without message.id have nothing to dedup against ──

test('Given two usage-bearing lines that carry no message.id, when parseLines runs, then each emits its own event unconditionally', async () => {
  const sut = parseLines;
  const mkLine = (input) => JSON.stringify({
    type: 'assistant', sessionId: 'sess-noid', timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant', model: 'claude-sonnet-4-6',
      usage: { input_tokens: input, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: input },
    },
  });

  const result = await sut(asyncLines([mkLine(1), mkLine(2)]));

  assert.equal(result.events.length, 2, 'lines without message.id have nothing to key a dedup against, so both must emit');
});

// ── 35. parseLines — dedup interacts correctly with sub-agent span and billed-turn count ──

test('Given a sub-agent stream where one message spans two lines and a second single-line message follows, when parseLines runs, then two events are emitted, the span still folds over all three lines onto the last event, and messages sums to the two billed turns', async () => {
  const sut = parseLines;
  const t0 = '2026-01-01T00:00:00.000Z';
  const t1 = '2026-01-01T00:03:00.000Z';
  const t2 = '2026-01-01T00:08:00.000Z';
  const firstMessageLine = (ts, outputTokens) => JSON.stringify({
    type: 'assistant', sessionId: 'sess-parent', timestamp: ts,
    message: {
      id: 'msg-a', role: 'assistant', model: 'claude-opus-4-8',
      usage: { input_tokens: 7, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: outputTokens },
    },
  });
  const secondMessageLine = JSON.stringify({
    type: 'assistant', sessionId: 'sess-parent', timestamp: t2,
    message: {
      id: 'msg-b', role: 'assistant', model: 'claude-opus-4-8',
      usage: { input_tokens: 3, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 4 },
    },
  });

  const result = await sut(
    asyncLines([firstMessageLine(t0, 2), firstMessageLine(t1, 9), secondMessageLine]),
    null,
    { sourceKind: 'subagent', agentType: 'craft:designer' },
  );

  assert.equal(result.events.length, 2, 'two distinct message ids yield two events, not three lines');
  assert.equal(result.events[0].tokens.output, 9, 'the repeated message keeps its last-line tokens');
  assert.equal(result.events[0].durationMs, 0, 'only the last event carries the folded span');
  assert.equal(result.events[1].durationMs, Date.parse(t2) - Date.parse(t0), 'the span folds over all three lines regardless of dedup');
  const totalMessages = result.events.reduce((sum, e) => sum + e.messages, 0);
  assert.equal(totalMessages, 2, 'messages sums to the two billed turns, not the three transcript lines');
});

// ── 36. parseLines — tool_use blocks SUM across the lines of one message, unlike usage ──

test('Given a four-line single-message transcript, when parseLines runs, then one event is emitted whose toolCalls is 2 and whose cacheRead is the per-line value, not its fourfold sum', async () => {
  const sut = parseLines;

  const result = await sut(
    asyncLines(fixtureLines('tool-use-multiline.jsonl')),
    null,
    { sourceKind: 'subagent', agentType: 'craft:reviewer', spawnId: 0 },
  );

  assert.equal(result.events.length, 1, 'four lines sharing one message.id fold to one event');
  assert.equal(result.events[0].toolCalls, 3, 'one line carries TWO tool_use blocks and another one — blocks partition, so they sum to 3, not to the 2 lines that have any');
  assert.equal(result.events[0].tokens.cacheRead, 40479, 'usage folds LAST-WINS by message.id — not the per-line sum, and not the max (an earlier line carries 99999)');
  assert.equal(result.events[0].tokens.cacheCreation, 14765, 'usage folds LAST-WINS by message.id — not the per-line sum, and not the max (an earlier line carries 31111)');
  assert.equal(result.events[0].tokens.output, 576, 'the last line carries the complete turn');
});

// ── 37. parseLines — a line with no content array counts zero tool calls ──

test('Given a transcript whose assistant line carries no content array, when parseLines runs, then the event toolCalls is 0', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('subagent-usage.jsonl')));

  assert.equal(result.events[0].toolCalls, 0, 'a string or absent content counts zero tool_use blocks');
});

// ── 37b. parseLines — a null content-array entry does not crash the count ──

test('Given an assistant line whose content array carries a null entry, when parseLines runs, then it is skipped and only real tool_use blocks are counted', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: 'sess-null-block',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      id: 'msg_null_block',
      role: 'assistant',
      content: [null, { type: 'tool_use', id: 'toolu_z', name: 'Bash', input: {} }],
      usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  });

  const result = await sut(asyncLines([line]));

  assert.equal(result.events[0].toolCalls, 1, 'a null block must not throw and must not be miscounted as tool_use');
});

// ── 38. parseLines — toolCalls is a count, never a tool id, name, or path ──

test('Given a sub-agent transcript, when parseLines runs, then no emitted event carries a path, a prompt string, or a tool name', async () => {
  const sut = parseLines;

  const result = await sut(
    asyncLines(fixtureLines('tool-use-multiline.jsonl')),
    null,
    { sourceKind: 'subagent', agentType: 'craft:reviewer', spawnId: 0 },
  );

  const whitelist = [
    'cacheCreationTtl', 'durationMs', 'messages', 'model', 'phase',
    'role', 'run', 'slug', 'spawnId', 'tokens', 'toolCalls',
  ].sort();
  assert.deepEqual(Object.keys(result.events[0]).sort(), whitelist, 'toolCalls must join the whitelist, not smuggle a new field alongside it');
  const serialized = JSON.stringify(result.events[0]);
  assert.ok(!serialized.includes('toolu_a'), 'the tool_use block id must never leak into the event');
  assert.ok(!serialized.includes('tool_use'), 'the block type string must never leak into the event');
});

// ── 39. parseLines — compaction boundaries become summary-cost estimates ──

test('Given compaction-main.jsonl, when parseLines runs, then compactions holds two main estimates with cacheRead 24715 and 24707, input [3000, 5500] each, outputs [1014, 2366] and [1472, 3436], and summaryMissing false', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('compaction-main.jsonl')));

  assert.equal(result.compactions.length, 2);
  assert.deepEqual(result.compactions[0], {
    run: 'sess-compact', sourceKind: 'main',
    cacheRead: 24715, input: [3000, 5500], output: [1014, 2366], summaryMissing: false,
  });
  assert.deepEqual(result.compactions[1], {
    run: 'sess-compact', sourceKind: 'main',
    cacheRead: 24707, input: [3000, 5500], output: [1472, 3436], summaryMissing: false,
  });
});

// ── 40. parseLines — compaction lines leak no usage into events ──

test('Given compaction-main.jsonl parsed whole and parsed with its boundary, attachment and summary lines stripped, when parseLines runs, then the two events arrays are deep-equal and hold three events', async () => {
  const sut = parseLines;
  const wholeLines = fixtureLines('compaction-main.jsonl');
  const strippedLines = wholeLines.filter((line) => {
    if (!line.trim()) return true;
    return JSON.parse(line).type === 'assistant';
  });

  const wholeResult = await sut(asyncLines(wholeLines));
  const strippedResult = await sut(asyncLines(strippedLines));

  assert.equal(wholeResult.events.length, 3);
  assert.deepEqual(wholeResult.events, strippedResult.events);
});

// ── 41. parseLines — a boundary with no trailing summary closes summary-missing ──

test('Given a boundary with no summary after it, when parseLines runs, then one estimate has summaryMissing true and output [1300, 2600]', async () => {
  const sut = parseLines;
  const boundaryLine = JSON.stringify({
    type: 'system', subtype: 'compact_boundary', sessionId: 'sess-missing',
    timestamp: '2026-01-01T00:00:00.000Z',
    compactMetadata: {
      trigger: 'auto', preTokens: 10000, postTokens: 2000, cumulativeDroppedTokens: 0,
      durationMs: 5000, preservedMessages: 0, preservedSegment: null,
    },
  });

  const result = await sut(asyncLines([boundaryLine]));

  assert.equal(result.compactions.length, 1);
  assert.deepEqual(result.compactions[0], {
    run: 'sess-missing', sourceKind: 'main',
    cacheRead: 10000, input: [3000, 5500], output: [1300, 2600], summaryMissing: true,
  });
});

// ── 42. parseLines — a reopened boundary closes the prior one summary-missing ──

test('Given two boundaries before one summary, when parseLines runs, then the first closes as summary-missing and the second takes the summary', async () => {
  const sut = parseLines;
  const firstBoundary = JSON.stringify({
    type: 'system', subtype: 'compact_boundary', sessionId: 'sess-reopen',
    timestamp: '2026-01-01T00:00:00.000Z',
    compactMetadata: {
      trigger: 'auto', preTokens: 8000, postTokens: 1000, cumulativeDroppedTokens: 0,
      durationMs: 4000, preservedMessages: 0, preservedSegment: null,
    },
  });
  const secondBoundary = JSON.stringify({
    type: 'system', subtype: 'compact_boundary', sessionId: 'sess-reopen',
    timestamp: '2026-01-01T00:01:00.000Z',
    compactMetadata: {
      trigger: 'auto', preTokens: 9000, postTokens: 1200, cumulativeDroppedTokens: 0,
      durationMs: 4200, preservedMessages: 0, preservedSegment: null,
    },
  });
  const summaryLine = JSON.stringify({
    type: 'user', sessionId: 'sess-reopen', timestamp: '2026-01-01T00:02:00.000Z',
    isCompactSummary: true, message: { role: 'user', content: 'x'.repeat(400) },
  });

  const result = await sut(asyncLines([firstBoundary, secondBoundary, summaryLine]));

  assert.equal(result.compactions.length, 2);
  assert.deepEqual(result.compactions[0], {
    run: 'sess-reopen', sourceKind: 'main',
    cacheRead: 8000, input: [3000, 5500], output: [1300, 2600], summaryMissing: true,
  });
  assert.deepEqual(result.compactions[1], {
    run: 'sess-reopen', sourceKind: 'main',
    cacheRead: 9000, input: [3000, 5500], output: [120, 280], summaryMissing: false,
  });
});

// ── 43. parseLines — --since gates on the boundary's own timestamp ──

test('Given compaction-main.jsonl parsed with a since cutoff between the two boundaries, when parseLines runs, then only the second boundary\'s estimate remains', async () => {
  const sut = parseLines;
  const since = '2026-03-01T10:30:00.000Z';

  const result = await sut(asyncLines(fixtureLines('compaction-main.jsonl')), since);

  assert.equal(result.compactions.length, 1);
  assert.deepEqual(result.compactions[0], {
    run: 'sess-compact', sourceKind: 'main',
    cacheRead: 24707, input: [3000, 5500], output: [1472, 3436], summaryMissing: false,
  });
});

// ── 44. parseLines — a sub-agent transcript's compaction carries sourceKind subagent ──

test('Given compaction-subagent.jsonl with a sub-agent context, when parseLines runs, then sourceKind is subagent and output is [600, 1400]', async () => {
  const sut = parseLines;

  const result = await sut(
    asyncLines(fixtureLines('compaction-subagent.jsonl')),
    null,
    { sourceKind: 'subagent', agentType: 'craft:planner', spawnId: 0 },
  );

  assert.equal(result.compactions.length, 1);
  assert.deepEqual(result.compactions[0], {
    run: 'sess-compact', sourceKind: 'subagent',
    cacheRead: 30000, input: [3000, 5500], output: [600, 1400], summaryMissing: false,
  });
});

// ── 45. parseLines — includeInline false still reports compactions ──

test('Given compaction-main.jsonl with includeInline false, when parseLines runs, then events drop the main-loop usage but compactions still holds both', async () => {
  const sut = parseLines;

  const result = await sut(asyncLines(fixtureLines('compaction-main.jsonl')), null, { includeInline: false });

  assert.equal(result.events.length, 0);
  assert.equal(result.compactions.length, 2);
});

// ── parseLines — compaction edges: the since cutoff between a boundary and its summary, non-string summary content, an orphan summary ──

test('Given a since cutoff after the first boundary but before its summary, when parseLines runs, then the first compaction is dropped with its boundary', async () => {
  const sut = parseLines;
  const since = '2026-03-01T10:00:02.000Z';

  const result = await sut(asyncLines(fixtureLines('compaction-main.jsonl')), since);

  assert.equal(result.compactions.length, 1);
  assert.equal(result.compactions[0].cacheRead, 24707);
});

test('Given a compaction summary whose content is an array, when parseLines runs, then the estimate falls back to the summary-missing band', async () => {
  const sut = parseLines;
  const lines = [
    JSON.stringify({ type: 'system', subtype: 'compact_boundary', sessionId: 'sess-array', timestamp: '2026-03-01T10:00:00.000Z', compactMetadata: { preTokens: 7000 } }),
    JSON.stringify({ type: 'user', isCompactSummary: true, sessionId: 'sess-array', timestamp: '2026-03-01T10:00:05.000Z', message: { content: [{ type: 'text', text: 'summary' }] } }),
  ];

  const result = await sut(asyncLines(lines));

  assert.equal(result.compactions.length, 1);
  assert.equal(result.compactions[0].summaryMissing, true);
  assert.deepEqual(result.compactions[0].output, [1300, 2600]);
});

test('Given a compaction summary with no open boundary before it, when parseLines runs, then no estimate is produced', async () => {
  const sut = parseLines;
  const lines = [
    JSON.stringify({ type: 'user', isCompactSummary: true, sessionId: 'sess-orphan', timestamp: '2026-03-01T10:00:05.000Z', message: { content: 'orphan summary' } }),
  ];

  const result = await sut(asyncLines(lines));

  assert.deepEqual(result.compactions, []);
  assert.deepEqual(result.events, []);
});

// ── parseLines — isCompactBoundary requires both type AND subtype, never either alone ──

test('Given a line whose subtype is compact_boundary but whose type is not system, when parseLines runs, then no compaction is opened', async () => {
  const sut = parseLines;
  const lines = [
    JSON.stringify({ type: 'user', subtype: 'compact_boundary', sessionId: 'sess-wrong-type', timestamp: '2026-03-01T10:00:00.000Z', compactMetadata: { preTokens: 7000 } }),
  ];

  const result = await sut(asyncLines(lines));

  assert.deepEqual(result.compactions, []);
});

test('Given a system line whose subtype is not compact_boundary, when parseLines runs, then no compaction is opened', async () => {
  const sut = parseLines;
  const lines = [
    JSON.stringify({ type: 'system', subtype: 'other', sessionId: 'sess-wrong-subtype', timestamp: '2026-03-01T10:00:00.000Z', compactMetadata: { preTokens: 7000 } }),
  ];

  const result = await sut(asyncLines(lines));

  assert.deepEqual(result.compactions, []);
});

// ── parseLines — openCompaction and closePendingCompaction tolerate missing fields ──

test('Given a compact boundary with no compactMetadata field, when parseLines runs, then the estimate closes with cacheRead 0', async () => {
  const sut = parseLines;
  const lines = [
    JSON.stringify({ type: 'system', subtype: 'compact_boundary', sessionId: 'sess-no-metadata', timestamp: '2026-03-01T10:00:00.000Z' }),
  ];

  const result = await sut(asyncLines(lines));

  assert.equal(result.compactions.length, 1);
  assert.equal(result.compactions[0].cacheRead, 0);
});

test('Given a compaction summary line with no message field, when parseLines runs, then the estimate falls back to the summary-missing band', async () => {
  const sut = parseLines;
  const lines = [
    JSON.stringify({ type: 'system', subtype: 'compact_boundary', sessionId: 'sess-no-message', timestamp: '2026-03-01T10:00:00.000Z', compactMetadata: { preTokens: 7000 } }),
    JSON.stringify({ type: 'user', isCompactSummary: true, sessionId: 'sess-no-message', timestamp: '2026-03-01T10:00:05.000Z' }),
  ];

  const result = await sut(asyncLines(lines));

  assert.equal(result.compactions.length, 1);
  assert.equal(result.compactions[0].summaryMissing, true);
  assert.deepEqual(result.compactions[0].output, [1300, 2600]);
});

// ── parseLines — a re-appended compaction pair is mined once ──

const replayBoundary = (uuid, preTokens, timestamp) => JSON.stringify({
  type: 'system', subtype: 'compact_boundary', uuid, sessionId: 'sess-replay', timestamp,
  compactMetadata: { trigger: 'auto', preTokens },
});
const replaySummary = (uuid, content, timestamp) => JSON.stringify({
  type: 'user', isCompactSummary: true, uuid, sessionId: 'sess-replay', timestamp,
  message: { role: 'user', content },
});
const replayEstimate = (cacheRead, output, summaryMissing) => ({
  run: 'sess-replay', sourceKind: 'main', cacheRead, input: [3000, 5500], output, summaryMissing,
});

test('Given compaction-reappended.jsonl whose boundary and summary are re-appended with their original uuids, when parseLines runs, then compactions holds one main estimate', async () => {
  const sut = parseLines;
  const lines = fixtureLines('compaction-reappended.jsonl');

  const result = await sut(asyncLines(lines));

  assert.deepEqual(result.compactions, [
    { run: 'sess-reappend', sourceKind: 'main', cacheRead: 24715, input: [3000, 5500], output: [1014, 2366], summaryMissing: false },
  ]);
});

test('Given a re-appended boundary and summary arriving while a later boundary is still open, when parseLines runs, then the duplicates are skipped and the later boundary closes on its own summary', async () => {
  const sut = parseLines;
  const b1 = replayBoundary('u-b1', 8000, '2026-03-01T10:00:00.000Z');
  const s1 = replaySummary('u-s1', 'x'.repeat(800), '2026-03-01T10:00:05.000Z');
  const b2 = replayBoundary('u-b2', 9000, '2026-03-01T11:00:00.000Z');
  const s2 = replaySummary('u-s2', 'x'.repeat(400), '2026-03-01T11:00:05.000Z');

  const result = await sut(asyncLines([b1, s1, b2, b1, s1, s2]));

  assert.deepEqual(result.compactions, [
    replayEstimate(8000, [240, 560], false),
    replayEstimate(9000, [120, 280], false),
  ]);
});

test('Given a re-appended boundary and summary ending the stream while a later boundary is still open, when parseLines runs, then the later boundary closes as summary-missing', async () => {
  const sut = parseLines;
  const b1 = replayBoundary('u-b1', 8000, '2026-03-01T10:00:00.000Z');
  const s1 = replaySummary('u-s1', 'x'.repeat(800), '2026-03-01T10:00:05.000Z');
  const b2 = replayBoundary('u-b2', 9000, '2026-03-01T11:00:00.000Z');

  const result = await sut(asyncLines([b1, s1, b2, b1, s1]));

  assert.deepEqual(result.compactions, [
    replayEstimate(8000, [240, 560], false),
    replayEstimate(9000, [1300, 2600], true),
  ]);
});

test('Given compaction-reappended.jsonl with a sub-agent context, when parseLines runs, then compactions holds one subagent estimate', async () => {
  const sut = parseLines;
  const lines = fixtureLines('compaction-reappended.jsonl');
  const context = { sourceKind: 'subagent', agentType: 'craft:planner', spawnId: 0 };

  const result = await sut(asyncLines(lines), null, context);

  assert.deepEqual(result.compactions, [
    { run: 'sess-reappend', sourceKind: 'subagent', cacheRead: 24715, input: [3000, 5500], output: [1014, 2366], summaryMissing: false },
  ]);
});

test('Given the same uuid-bearing auto-skip assistant line twice, when parseLines runs, then both markers are kept', async () => {
  const sut = parseLines;
  const line = JSON.stringify({
    type: 'assistant', uuid: 'u-m1', sessionId: 'sess-scope',
    message: { role: 'assistant', content: [{ type: 'text', text: 'auto-skip: review — evaluated unnecessary (no source diff in scope)' }] },
  });

  const result = await sut(asyncLines([line, line]));

  assert.deepEqual(result.markers, [
    { run: 'sess-scope', phase: 'review' },
    { run: 'sess-scope', phase: 'review' },
  ]);
});
