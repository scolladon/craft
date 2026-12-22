/**
 * Unit tests for boundaries — cut slots, mode resolution, record line.
 * Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_OF,
  END_SLOT,
  boundaryCuts,
  resolveBoundaryMode,
  applyBoundaries,
} from '../src/boundaries.js';

const DEFAULT_IDS = [
  'workspace', 'requirements', 'design', 'decisions', 'planning',
  'implementation', 'review', 'refactoring',
  'validation', 'architecture', 'documentation', 'lessons',
  'impact-triage', 'propose', 'integrate',
];

const without = (ids, ...skipped) => ids.filter((id) => !skipped.includes(id));
const BLOCK_FOUR = DEFAULT_IDS.filter((id) => BLOCK_OF[id] === 4);

test('Given the default effective ids, when boundaryCuts runs, then it returns implementation, review, validation', () => {
  const sut = boundaryCuts;

  const result = sut(DEFAULT_IDS);

  assert.deepEqual(result, ['implementation', 'review', 'validation']);
});

const CUT_ROWS = [
  ['refactoring skipped', without(DEFAULT_IDS, 'refactoring'), ['implementation', 'review', 'validation']],
  ['review and refactoring skipped', without(DEFAULT_IDS, 'review', 'refactoring'), ['implementation', 'validation', 'validation']],
  ['every block-4 phase skipped', without(DEFAULT_IDS, ...BLOCK_FOUR), ['implementation', 'review', END_SLOT]],
  ['bench inserted after implementation', [...DEFAULT_IDS.slice(0, 6), 'bench', ...DEFAULT_IDS.slice(6)], ['implementation', 'review', 'validation']],
  ['constructor inserted after implementation', [...DEFAULT_IDS.slice(0, 6), 'constructor', ...DEFAULT_IDS.slice(6)], ['implementation', 'review', 'validation']],
  ['review reordered before implementation', ['review', 'implementation', 'validation'], ['review', 'review', 'validation']],
];

for (const [label, ids, expected] of CUT_ROWS) {
  test(`Given ${label}, when boundaryCuts runs, then it returns ${expected.join(', ')}`, () => {
    const sut = boundaryCuts;

    const result = sut(ids);

    assert.deepEqual(result, expected);
  });
}

test('Given every block-4 phase skipped, when boundaryCuts runs, then the last slot is the literal end', () => {
  const sut = boundaryCuts;

  const result = sut(without(DEFAULT_IDS, ...BLOCK_FOUR));

  assert.equal(result[2], 'end');
});

test('Given an inserted id first in the list, when boundaryCuts runs, then slot 1 is not that id', () => {
  const sut = boundaryCuts;

  const result = sut(['bench', ...DEFAULT_IDS]);

  assert.equal(result[0], 'implementation');
});

// ─── property lens ───────────────────────────────────────────────────────────

const INSERTED_IDS = ['bench', 'lint-x', 'constructor'];

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function shuffled(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randomIds(random) {
  const canonical = DEFAULT_IDS.filter(() => random() < 0.6);
  const inserted = shuffled(INSERTED_IDS, random).slice(0, Math.floor(random() * 4));
  return shuffled([...canonical, ...inserted], random);
}

test('Given 500 random effective lists, when boundaryCuts runs, then slots are ordered effective ids or end past their block', () => {
  const sut = boundaryCuts;
  const random = seededRandom(20260101);

  for (let n = 0; n < 500; n++) {
    const ids = randomIds(random);
    const result = sut(ids);

    assert.equal(result.length, 3);
    const positions = result.map((slot) => (slot === END_SLOT ? ids.length : ids.indexOf(slot)));
    result.forEach((slot, index) => {
      assert.ok(slot === END_SLOT || ids.includes(slot), `slot ${slot} in ${ids}`);
      if (Object.hasOwn(BLOCK_OF, slot)) assert.ok(BLOCK_OF[slot] > index + 1, `${slot} past block ${index + 1}`);
      if (index > 0) assert.ok(positions[index] >= positions[index - 1], `order in ${ids}`);
    });
  }
});

// ─── resolveBoundaryMode ─────────────────────────────────────────────────────

test('Given a flag split and a manifest compact, when resolveBoundaryMode runs, then the flag wins', () => {
  const sut = resolveBoundaryMode;

  const result = sut('split', 'compact');

  assert.deepEqual(result, { mode: 'split' });
});

test('Given no flag and a manifest compact, when resolveBoundaryMode runs, then it returns compact', () => {
  const sut = resolveBoundaryMode;

  const result = sut(undefined, 'compact');

  assert.deepEqual(result, { mode: 'compact' });
});

test('Given neither flag nor manifest, when resolveBoundaryMode runs, then it returns compact', () => {
  const sut = resolveBoundaryMode;

  const result = sut(undefined, undefined);

  assert.deepEqual(result, { mode: 'compact' });
});

test('Given no flag and a manifest continue, when resolveBoundaryMode runs, then it returns continue', () => {
  const sut = resolveBoundaryMode;

  const result = sut(undefined, 'continue');

  assert.deepEqual(result, { mode: 'continue' });
});

test('Given a flag continue and a manifest compact, when resolveBoundaryMode runs, then it returns continue', () => {
  const sut = resolveBoundaryMode;

  const result = sut('continue', 'compact');

  assert.deepEqual(result, { mode: 'continue' });
});

test('Given an invalid flag, when resolveBoundaryMode runs, then it returns an error naming the value', () => {
  const sut = resolveBoundaryMode;

  const result = sut('fast', undefined);

  assert.deepEqual(result, { error: 'boundaries must be one of continue, compact, split: "fast"' });
});

test('Given a non-string manifest value, when resolveBoundaryMode runs, then it returns an error', () => {
  const sut = resolveBoundaryMode;

  const result = sut(undefined, 7);

  assert.deepEqual(result, { error: 'boundaries must be one of continue, compact, split: 7' });
});

test('Given a valid flag and an invalid manifest value, when resolveBoundaryMode runs, then it returns an error', () => {
  const sut = resolveBoundaryMode;

  const result = sut('compact', 'bogus');

  assert.deepEqual(result, { error: 'boundaries must be one of continue, compact, split: "bogus"' });
});

// ─── applyBoundaries ─────────────────────────────────────────────────────────

const resolutionOf = () => ({
  effective: DEFAULT_IDS.map((id) => ({ id })),
  record: ['PROFILE: default'],
});

test('Given the compact mode, when applyBoundaries runs, then it appends one BOUNDARIES line and sets boundaries', () => {
  const sut = applyBoundaries;

  const result = sut(resolutionOf(), 'compact');

  assert.deepEqual(result.record, [
    'PROFILE: default',
    'BOUNDARIES: compact before=implementation,review,validation',
  ]);
  assert.deepEqual(result.boundaries, { mode: 'compact', before: ['implementation', 'review', 'validation'] });
});

test('Given the continue mode, when applyBoundaries runs, then record is unchanged and boundaries is set', () => {
  const sut = applyBoundaries;
  const input = resolutionOf();

  const result = sut(input, 'continue');

  assert.deepEqual(result.record, ['PROFILE: default']);
  assert.equal(result.record.length, 1);
  assert.deepEqual(result.boundaries, { mode: 'continue', before: ['implementation', 'review', 'validation'] });
});

test('Given a resolution, when applyBoundaries runs, then the input is not mutated', () => {
  const sut = applyBoundaries;
  const input = resolutionOf();

  sut(input, 'split');

  assert.deepEqual(input, resolutionOf());
});
