/**
 * Unit tests for validateManifest — pure manifest shape validator.
 * Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { validateManifest, registeredBacklogNames, validatePhases } from '../src/manifest.js';
import { oneOf, seeded } from '../test-helpers/seeded-random.js';

const ALWAYS_EXISTS = () => true;
const NEVER_EXISTS  = () => false;

const AGENTS_DIR = new URL('../../agents/', import.meta.url);
const AGENT_FILE_EXTENSION = '.md';

const shippedAgentNames = () => readdirSync(AGENTS_DIR)
  .filter(file => file.endsWith(AGENT_FILE_EXTENSION))
  .map(file => file.slice(0, -AGENT_FILE_EXTENSION.length));

// ─── null / undefined / empty ────────────────────────────────────────────────

test('Given a null manifest, when validateManifest runs, then it returns ok with no errors', () => {
  const sut = validateManifest;

  const result = sut(null, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given an undefined manifest, when validateManifest runs, then it returns ok with no errors', () => {
  const sut = validateManifest;

  const result = sut(undefined, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given an empty object manifest, when validateManifest runs, then it returns ok with no errors', () => {
  const sut = validateManifest;

  const result = sut({}, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── top-level key validation ────────────────────────────────────────────────

test('Given a manifest with an unknown top-level key, when validateManifest runs, then it returns an error containing "unknown top-level key"', () => {
  const sut = validateManifest;

  const result = sut({ unknownKey: 'value' }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown top-level key: unknownKey')));
});

test('Given a manifest with all known top-level keys, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;
  const manifest = {
    backlog: { source: 'file', ref: null },
    intention: { source: 'file', ref: null },
    paths: { repo: '.' },
    context: null,
    gates: {},
    phases: {},
    pr: {},
    scripts: {},
    models: {},
    pipeline: {},
    retrieval: {},
    execution: 'inline',
  };

  const result = sut(manifest, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, true);
});

// ─── pipeline sub-key validation ─────────────────────────────────────────────

test('Given a manifest with pipeline set to null, when validateManifest runs, then it returns ok (a non-object pipeline is ignored, not validated)', () => {
  const sut = validateManifest;

  const result = sut({ pipeline: null }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with pipeline set to a plain string, when validateManifest runs, then it returns ok (a non-object pipeline is ignored, not validated)', () => {
  const sut = validateManifest;

  const result = sut({ pipeline: 'oops' }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with pipeline.skip array, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { skip: ['decisions'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with pipeline.skip and pipeline.profile, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { skip: ['decisions'], profile: 'solo' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with pipeline.insert, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a nested insert entry with a phase: key, when validateManifest runs, then ok:false and error mentions flat shape', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ after: 'implement', phase: { id: 'license-scan' } }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('flat shape')));
  assert.ok(result.errors.some(e => e.includes('after:implement')));
});

test('Given a nested insert entry that also carries a top-level id, when validateManifest runs, then ok:false and the entry is labelled by its id', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ after: 'implementation', id: 'license-scan', phase: { id: 'x' } }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('flat shape')));
  assert.ok(result.errors.some(e => e.includes('pipeline.insert[license-scan]')));
});

test('Given a nested insert entry anchored with before: and no id, when validateManifest runs, then ok:false and the entry is labelled by its before anchor', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ before: 'implementation', phase: { id: 'x' } }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('flat shape')));
  assert.ok(result.errors.some(e => e.includes('before:implementation')));
});

test('Given a nested insert entry with no id and no anchor, when validateManifest runs, then ok:false and the entry is labelled by its index', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ phase: { id: 'x' } }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('flat shape')));
  assert.ok(result.errors.some(e => e.includes('pipeline.insert[0]')));
});

test('Given a flat insert entry missing a string id (no phase: key), when validateManifest runs, then ok:false and error mentions .id must be a non-empty string', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ after: 'implementation', procedure: 'x:y' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('.id must be a non-empty string')));
});

test('Given a flat insert entry with an empty-string id, when validateManifest runs, then ok:false and error mentions .id must be a non-empty string', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ after: 'implementation', id: '', procedure: 'x:y' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('.id must be a non-empty string')));
  assert.ok(result.errors.some(e => e.includes('after:implementation')));
});

test('Given a flat insert entry with a non-string id, when validateManifest runs, then ok:false and error mentions .id must be a non-empty string', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ after: 'implementation', id: 42, procedure: 'x:y' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('.id must be a non-empty string')));
});

test('Given pipeline.insert that is not a list, when validateManifest runs, then ok:false and error mentions must be a list', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: 'notalist' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('must be a list')));
});

test('Given an insert entry that is not an object, when validateManifest runs, then ok:false and error mentions must be an object', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [null] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('must be an object')));
});

test('Given an insert entry that is a primitive string, when validateManifest runs, then ok:false and error mentions must be an object', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: ['notanobject'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('must be an object')));
});

test('Given a flat insert with canonical anchor after:implementation, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ after: 'implementation', id: 'license-scan', procedure: 'my-toolkit:license-check', execution: 'inline' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a flat insert with alias anchor after:implement, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { insert: [{ after: 'implement', id: 'license-scan', procedure: 'my-toolkit:license-check' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with pipeline present but no insert key, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: {} },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with an unknown pipeline sub-key, when validateManifest runs, then it returns an error containing "unknown pipeline key"', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { bogus: true } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown pipeline key: bogus')));
});

test('Given pipeline.reorder: [validation, review] in manifest, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { reorder: ['validation', 'review'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given pipeline.reorder: "not-a-list" in manifest, when validateManifest runs, then ok:false with shape error', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { reorder: 'not-a-list' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('pipeline.reorder must be a list of phase ids')));
});

test('Given pipeline.reorder: null in manifest (empty key body), when validateManifest runs, then ok:false with shape error', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { reorder: null } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('pipeline.reorder must be a list of phase ids')));
});

test('Given pipeline.reorder: [1, 2] in manifest (non-string items), when validateManifest runs, then ok:false with an error per bad item', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { reorder: [1, 2] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('pipeline.reorder[0]') && e.includes('number')));
  assert.ok(result.errors.some(e => e.includes('pipeline.reorder[1]') && e.includes('number')));
});

test('Given pipeline.reorder: [valid, 42, valid] in manifest (mixed), when validateManifest runs, then only the non-string item errors', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { reorder: ['validation', 42, 'review'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('pipeline.reorder[1]') && e.includes('number')));
  assert.ok(!result.errors.some(e => e.includes('pipeline.reorder[0]')));
  assert.ok(!result.errors.some(e => e.includes('pipeline.reorder[2]')));
});

test('Given pipeline.reorder: [] in manifest (empty list), when validateManifest runs, then ok:true (empty is valid shape)', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { reorder: [] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── pipeline.boundaries validation ──────────────────────────────────────────

for (const mode of ['continue', 'compact', 'split']) {
  test(`Given pipeline.boundaries set to ${mode}, when validateManifest runs, then it returns ok`, () => {
    const sut = validateManifest;

    const result = sut({ pipeline: { boundaries: mode } }, { fileExists: ALWAYS_EXISTS });

    assert.deepEqual(result, { ok: true, errors: [] });
  });
}

for (const value of ['fast', ['compact']]) {
  test(`Given pipeline.boundaries set to ${JSON.stringify(value)}, when validateManifest runs, then one error names pipeline.boundaries`, () => {
    const sut = validateManifest;

    const result = sut({ pipeline: { boundaries: value } }, { fileExists: ALWAYS_EXISTS });

    assert.equal(result.ok, false);
    assert.deepEqual(result.errors, [
      `pipeline.boundaries must be one of continue, compact, split: ${JSON.stringify(value)}`,
    ]);
  });
}

// ─── retrieval and execution (shape-only) ────────────────────────────────────

test('Given a manifest with retrieval as empty object, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ retrieval: {} }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with execution as a scalar, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ execution: 'inline' }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── models key validation ───────────────────────────────────────────────────

test('Given a manifest with an unknown models key, when validateManifest runs, then it returns an error containing "unknown models key"', () => {
  const sut = validateManifest;

  const result = sut(
    { models: { bogusAgent: 'claude-3' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown models key: bogusAgent')));
});

test('Given a manifest with a known models key (fallback), when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { models: { fallback: 'claude-3-haiku' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── gates field validation ──────────────────────────────────────────────────

test('Given a manifest with an unknown gates field, when validateManifest runs, then it returns an error containing "unknown gates field"', () => {
  const sut = validateManifest;

  const result = sut(
    { gates: { bogusField: 'value' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown gates field: bogusField')));
});

test('Given a manifest with known gates fields, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { gates: { part: 'npm test', phase: 'npm run ci', 'review-batch': 'npm run review' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── pr field validation ─────────────────────────────────────────────────────

test('Given a manifest with an unknown pr field, when validateManifest runs, then it returns an error containing "unknown pr field"', () => {
  const sut = validateManifest;

  const result = sut(
    { pr: { bogusField: 'value' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown pr field: bogusField')));
});

test('Given a manifest with known pr fields, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { pr: { creator: 'gh', 'pre-pr-gate': 'npm test' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── scripts field validation ─────────────────────────────────────────────────

test('Given a manifest with an unknown scripts field, when validateManifest runs, then it returns an error containing "unknown scripts field"', () => {
  const sut = validateManifest;

  const result = sut(
    { scripts: { bogusScript: 'path/to/script.sh' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown scripts field: bogusScript')));
});

test('Given a manifest with a known scripts field pointing to an existing file, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { scripts: { 'post-setup': 'scripts/setup.sh' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with a pre-teardown scripts field pointing to an existing file, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { scripts: { 'pre-teardown': 'scripts/teardown.sh' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with a scripts field pointing to a missing file, when validateManifest runs, then it returns an error containing "references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { scripts: { 'post-setup': 'scripts/missing.sh' } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
});

test('Given a manifest with a scripts field as an array of file paths, when validateManifest runs and one is missing, then it returns an error containing "references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { scripts: { 'post-setup': ['scripts/a.sh', 'scripts/missing.sh'] } },
    { fileExists: p => p === 'scripts/a.sh' },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
});

// ─── paths.dod validation ─────────────────────────────────────────────────────

test('Given a manifest with paths.dod pointing to an existing file, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ paths: { dod: 'docs/DOD.md' } }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with paths.dod pointing to a missing file, when validateManifest runs, then it returns an error "paths.dod references missing file"', () => {
  const sut = validateManifest;

  const result = sut({ paths: { dod: 'docs/DOD.md' } }, { fileExists: NEVER_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e === 'paths.dod references missing file: docs/DOD.md'));
});

test('Given a manifest with paths but no dod key, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ paths: { repo: '.' } }, { fileExists: NEVER_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with a non-dod paths key, when validateManifest runs, then it stays inert and returns ok', () => {
  const sut = validateManifest;

  const result = sut({ paths: { foo: 'nope/missing.txt' } }, { fileExists: NEVER_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

for (const leftover of ['docs/adr', '', null]) {
  test(`Given a manifest with a leftover paths.adr of ${JSON.stringify(leftover)}, when validateManifest runs, then it is refused with the new key and the migration`, () => {
    const sut = validateManifest;

    const result = sut({ paths: { adr: leftover } }, { fileExists: ALWAYS_EXISTS });

    assert.deepStrictEqual(result.errors, [
      'paths.adr is renamed: use paths.rulings, and import the ADR directory with rulings-migrate',
    ]);
  });
}

test('Given a manifest with paths.rulings, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ paths: { rulings: 'docs/RULINGS.md' } }, { fileExists: ALWAYS_EXISTS });

  assert.strictEqual(result.ok, true);
});

test('Given a manifest with paths.dod as an empty-string absent sentinel, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ paths: { dod: '' } }, { fileExists: NEVER_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with paths.dod as the home absent sentinel, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ paths: { dod: '~' } }, { fileExists: NEVER_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with paths set to null, when validateManifest runs, then it stays inert and never throws', () => {
  const sut = validateManifest;

  const result = sut({ paths: null }, { fileExists: NEVER_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── phase validation ────────────────────────────────────────────────────────

test('Given a manifest with an unknown phase name, when validateManifest runs, then it returns an error containing "unknown phase"', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { bogusPhase: {} } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown phase: bogusPhase')));
});

test('Given a manifest with a known phase and a known field, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { strategy: 'sequential' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with the decisions phase, when validateManifest runs, then it returns ok (decisions is a known phase name)', () => {
  const sut = validateManifest;

  const result = sut({ phases: { decisions: {} } }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with the refactoring phase, when validateManifest runs, then it returns ok (refactoring is a known phase name)', () => {
  const sut = validateManifest;

  const result = sut({ phases: { refactoring: {} } }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with the propose phase, when validateManifest runs, then it returns ok (propose is a known phase name)', () => {
  const sut = validateManifest;

  const result = sut({ phases: { propose: {} } }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with an unknown field on a known phase, when validateManifest runs, then it returns an error containing "unknown field on phase"', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { bogusField: 'value' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown field on phase plan: bogusField')));
});

// ─── per-phase skip → loud error ─────────────────────────────────────────────

test('Given a manifest with phases.plan.skip present, when validateManifest runs, then it returns an error containing "pipeline.skip"', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { skip: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('pipeline.skip')));
});

test('Given a manifest with phases.implement.skip set to false, when validateManifest runs, then it returns an error containing "pipeline.skip"', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { implement: { skip: false } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('pipeline.skip')));
});

// ─── phase context/override file-ref validation ──────────────────────────────

test('Given a manifest with phases.plan.context pointing to a missing file, when validateManifest runs, then it returns an error labelled phases.plan.context', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { context: 'missing/file.md' } } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e === 'phases.plan.context references missing file: missing/file.md'));
});

test('Given a manifest with phases.plan.context as an array with a missing file, when validateManifest runs, then it returns an error containing "references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { context: ['existing.md', 'missing.md'] } } },
    { fileExists: p => p === 'existing.md' },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
});

test('Given a manifest with phases.plan.override pointing to a missing file, when validateManifest runs, then it returns an error labelled phases.plan.override', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { override: 'missing/override.md' } } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e === 'phases.plan.override references missing file: missing/override.md'));
});

test('Given a manifest with phases.plan.context as null, when validateManifest runs, then it returns ok (null path is valid)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { context: null } } },
    { fileExists: NEVER_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with phases.plan.context as empty string, when validateManifest runs, then it returns ok (empty path is valid)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { context: '' } } },
    { fileExists: NEVER_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with phases.plan.context as tilde string, when validateManifest runs, then it returns ok (tilde path is valid)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { context: '~' } } },
    { fileExists: NEVER_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── top-level context file-ref validation ───────────────────────────────────

test('Given a manifest with a top-level context scalar pointing to a missing file, when validateManifest runs, then it returns an error containing "references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { context: 'missing/context.md' },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
});

test('Given a manifest with a top-level context as an array with a missing file, when validateManifest runs, then it returns an error containing "references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { context: ['existing.md', 'missing.md'] },
    { fileExists: p => p === 'existing.md' },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
});

test('Given a manifest with a top-level context as null, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ context: null }, { fileExists: NEVER_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with a top-level context as tilde string, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut({ context: '~' }, { fileExists: NEVER_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── error accumulation ──────────────────────────────────────────────────────

test('Given a manifest with multiple validation errors, when validateManifest runs, then all errors accumulate and ok is false', () => {
  const sut = validateManifest;

  const result = sut(
    {
      unknownTop: 'x',
      phases: { bogusPhase: { skip: true } },
      gates: { bogusGateField: 'y' },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.length >= 4);
  assert.ok(result.errors.some(e => e.includes('unknown top-level key: unknownTop')));
  assert.ok(result.errors.some(e => e.includes('unknown phase: bogusPhase')));
  assert.ok(result.errors.some(e => e.includes('unknown gates field: bogusGateField')));
  // the per-phase skip on bogusPhase must also accumulate, not be dropped
  assert.ok(result.errors.some(e => e.includes('pipeline.skip')));
});

// ─── review fixes: faithful-port coverage the part-2 bats fixtures depend on ──

test('Given a missing opts argument, when validateManifest runs on a path-bearing manifest, then it does not throw (never-throws contract)', () => {
  const sut = validateManifest;

  // No opts passed at all — fileExists must default safely, not throw.
  const result = sut({ context: 'some/path.md' });

  assert.equal(result.ok, true);
});

test('Given a scripts field as an array of all-existing files, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { scripts: { 'post-setup': ['scripts/a.sh', 'scripts/b.sh'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given phases.review.context as an array of all-existing files, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { context: ['a.md', 'b.md'] } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given phases.plan.override as an array with a missing file, when validateManifest runs, then it returns an error containing "references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { override: ['ok.md', 'gone.md'] } } },
    { fileExists: p => p === 'ok.md' },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
});

test('Given phases.plan.override as an array of all-existing files, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { override: ['a.md', 'b.md'] } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given phases.plan.override as null, when validateManifest runs, then it returns ok (null path is valid)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { plan: { override: null } } },
    { fileExists: NEVER_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a known phase with non-blocking-jobs and merge-flags fields, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { docs: { 'non-blocking-jobs': 2 }, merge: { 'merge-flags': '--squash' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a non-fallback models key (part-implementer), when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { models: { 'part-implementer': 'haiku', reviewer: 'sonnet' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a models map naming fallback and every shipped agent, when validateManifest runs, then it returns ok (pins the full MODELS_KEYS membership)', () => {
  const sut = validateManifest;
  const modelKeys = ['fallback', ...shippedAgentNames()];
  const models = Object.fromEntries(modelKeys.map(key => [key, 'opus']));

  const result = sut({ models }, { fileExists: ALWAYS_EXISTS });

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a per-phase skip on a NON-protected phase (design), when validateManifest runs, then it is still rejected with pipeline.skip guidance', () => {
  const sut = validateManifest;

  // Every per-phase skip is rejected, not only a protected phase's: design.skip must not lint clean.
  const result = sut(
    { phases: { design: { skip: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('pipeline.skip')));
});

// ─── canonical phase names (new concern vocabulary) ──────────────────────────

test('Given a manifest with new canonical phase names, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { workspace: {}, validation: {}, documentation: {} } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with old phase names (aliases), when validateManifest runs, then it returns ok (back-compat via resolveAlias)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { branch: {}, docs: {} } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest naming the prd alias (target is a default-off phase), when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  // prd→requirements is the one alias whose target shape differs from the rename pattern
  // and whose phase is default-off; pin it through the manifest path, not just resolveAlias.
  const result = sut(
    { phases: { prd: {} } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest mixing an old alias and a new canonical phase name, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { branch: {}, implementation: {} } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

// ─── harness-triager models key (renamed from validation-triager) ────────────

test('Given a manifest with models.harness-triager, when validateManifest runs, then it returns ok', () => {
  const sut = validateManifest;

  const result = sut(
    { models: { 'harness-triager': 'sonnet' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given a manifest with models.validation-triager (renamed key), when validateManifest runs, then it returns an error containing "harness-triager"', () => {
  const sut = validateManifest;

  const result = sut(
    { models: { 'validation-triager': 'sonnet' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('harness-triager')));
});

// ─── phases: newly accepted fields ───────────────────────────────────────────

test('Given phases.documentation.execution: inline, when validateManifest runs, then ok:true (no longer rejected)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { documentation: { execution: 'inline' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.planning.role: "my:domain-planner", when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { planning: { role: 'my:domain-planner' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { max_cycles: 2 }, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { max_cycles: 2 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given a harness block carrying a reserved key (constructor), when validateManifest runs, then ok:false with a reserved-key error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { constructor: 'evil' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => /harness: reserved key "constructor" is not allowed/.test(e)),
    `expected reserved-key error, got: ${JSON.stringify(result.errors)}`,
  );
});

test('Given a harness block carrying a reserved key (prototype), when validateManifest runs, then ok:false with a reserved-key error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { prototype: 'evil' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => /harness: reserved key "prototype" is not allowed/.test(e)),
    `expected reserved-key error, got: ${JSON.stringify(result.errors)}`,
  );
});

test('Given phases.requirements.enabled: true, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { requirements: { enabled: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.role: 42 (non-string), when validateManifest runs, then ok:false with role-type error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { role: 42 } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('phases.review.role') && e.includes('string')));
});

test('Given phases.review.model: true (non-string), when validateManifest runs, then ok:false with model-type error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { model: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('phases.review.model') && e.includes('string')));
});

test('Given phases.planning.procedure: "acme:my-planner", when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { planning: { procedure: 'acme:my-planner' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.planning.procedure: 42 (non-string), when validateManifest runs, then ok:false with procedure-type error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { planning: { procedure: 42 } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('phases.planning.procedure') && e.includes('string')));
});

test('Given phases.review.enabled: "yes" (non-boolean), when validateManifest runs, then ok:false with enabled-type error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { enabled: 'yes' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('phases.review.enabled') && e.includes('boolean')));
});

// ─── phases.<id>.required field ──────────────────────────────────────────────

test('Given phases.review.required: true, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { required: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.required: "yes" (non-boolean), when validateManifest runs, then ok:false with required-type error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { required: 'yes' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('phases.review.required') && e.includes('boolean')));
});

test('Given pipeline.skip:[review] and phases.review.required:true, when validateManifest runs, then ok:false naming the collision', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { skip: ['review'] }, phases: { review: { required: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('conflicts with pipeline.skip') && e.includes('cannot be both skipped and required')),
    `expected skip+required collision error, got: ${JSON.stringify(result.errors)}`,
  );
});

test('Given pipeline.skip:[mutation] (removed alias) and phases.validation.required:true, when validateManifest runs, then ok:true (no collision — mutation is unknown, not resolved)', () => {
  const sut = validateManifest;

  // `mutation` was removed from the alias map; skip.map(resolveAlias) now yields `mutation`
  // (not `validation`), so no skip/required collision is detected.
  const result = sut(
    { pipeline: { skip: ['mutation'] }, phases: { validation: { required: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test('Given pipeline.skip:[validation] and phases.mutation.required:true (removed alias), when validateManifest runs, then ok:false with unknown-phase error (not skip collision)', () => {
  const sut = validateManifest;

  // `mutation` was removed from the alias map; resolveAlias('mutation') returns 'mutation'
  // which is not in PHASE_NAMES — so validatePhases produces "unknown phase: mutation".
  // No skip/required collision is reported since mutation no longer resolves to validation.
  const result = sut(
    { pipeline: { skip: ['validation'] }, phases: { mutation: { required: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('unknown phase') && e.includes('mutation')),
    `expected unknown-phase error, got: ${JSON.stringify(result.errors)}`,
  );
  assert.ok(
    !result.errors.some(e => e.includes('conflicts with pipeline.skip')),
    `no skip/required collision expected, got: ${JSON.stringify(result.errors)}`,
  );
});

test('Given pipeline.skip:[review] and phases.review.required:false, when validateManifest runs, then ok:true (no collision)', () => {
  const sut = validateManifest;

  // Explicit required:false must NOT collide with a skip — pins the strict === true predicate.
  const result = sut(
    { pipeline: { skip: ['review'] }, phases: { review: { required: false } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given pipeline.skip:[review] and no required pin, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { skip: ['review'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given pipeline.skip:[review] and phases.review: null, when validateManifest runs, then ok:true without throwing', () => {
  const sut = validateManifest;

  // A null phase block alongside a skip must be treated as absent (no required pin).
  // Guards block && typeof block === 'object' both protect block.required access.
  const result = sut(
    { pipeline: { skip: ['review'] }, phases: { review: null } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given pipeline.skip:[review] and phases.review: false, when validateManifest runs, then ok:true without throwing', () => {
  const sut = validateManifest;

  // A falsy non-null phase block (false/0/"") must also be treated as absent.
  // The leading block && guard must short-circuit before block.required is accessed.
  const result = sut(
    { pipeline: { skip: ['review'] }, phases: { review: false } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

// ─── phases.<id>.tools field ─────────────────────────────────────────────────

test('Given phases.design.tools: ["Read","Bash"], when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { design: { tools: ['Read', 'Bash'] } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.design.tools: "Read" (one-element sugar), when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { design: { tools: 'Read' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given each malformed phases.design.tools value in turn, when validateManifest runs, then ok:false naming phases.design.tools', () => {
  const sut = validateManifest;

  for (const malformed of [
    [], [42], ['Read!'], ['mcp__x'], 7, ['Read', 'Bad!'],
    ['1Read'], ['mcp__server__tool!'], ['mcp__!__mcp__server__tool'],
  ]) {
    const result = sut(
      { phases: { design: { tools: malformed } } },
      { fileExists: ALWAYS_EXISTS },
    );

    assert.equal(result.ok, false, `expected '${JSON.stringify(malformed)}' to be rejected`);
    assert.ok(
      result.errors.some(e => e.includes('phases.design.tools')),
      `expected an error naming phases.design.tools, got: ${JSON.stringify(result.errors)}`,
    );
  }
});

test('Given phases.design.tools: ["mcp__server__tool"] (full MCP name), when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { design: { tools: ['mcp__server__tool'] } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given a plain tool name of exactly the max length (128), when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;
  const nameAtLimit = 'A' + 'a'.repeat(127);

  const result = sut(
    { phases: { design: { tools: [nameAtLimit] } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given a plain tool name one character past the max length (129), when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;
  const nameOverLimit = 'A' + 'a'.repeat(128);

  const result = sut(
    { phases: { design: { tools: [nameOverLimit] } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
});

// ─── phases.<id>.turn_budget field ───────────────────────────────────────────

test('Given phases.implementation.turn_budget: 150, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { implementation: { turn_budget: 150 } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given each malformed phases.implementation.turn_budget value in turn, when validateManifest runs, then ok:false naming phases.implementation.turn_budget', () => {
  const sut = validateManifest;

  for (const malformed of [0, -1, 1.5, '150', true, [150]]) {
    const result = sut(
      { phases: { implementation: { turn_budget: malformed } } },
      { fileExists: ALWAYS_EXISTS },
    );

    assert.equal(result.ok, false, `expected '${JSON.stringify(malformed)}' to be rejected`);
    assert.ok(
      result.errors.some((e) => e.includes('phases.implementation.turn_budget')),
      `expected an error naming phases.implementation.turn_budget, got: ${JSON.stringify(result.errors)}`,
    );
  }
});

test('Given phases.implementation.turn_budget and tools together, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { implementation: { turn_budget: 150, tools: ['Read'] } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

// ─── phases.harness shape validation ─────────────────────────────────────────

test('Given phases.review.harness: "not-an-object", when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: 'not-an-object' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('phases.review.harness') && e.includes('object')));
});

test('Given phases.review.harness: { max_cycles: "three" }, when validateManifest runs, then ok:false with max_cycles type error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { max_cycles: 'three' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('max_cycles') && e.includes('integer')));
});

test('Given phases.review.harness: { passes: 0 }, when validateManifest runs, then ok:false (passes must be positive)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { passes: 0 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('passes') && e.includes('positive')));
});

test('Given phases.review.harness: { convergence: "bad-value" }, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { convergence: 'bad-value' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('convergence') && e.includes('non-negative')));
});

test('Given phases.review.harness: { convergence: 0 }, when validateManifest runs, then ok:true (numeric 0 is valid)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { convergence: 0 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { convergence: "low-only" }, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { convergence: 'low-only' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { convergence: "none" }, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { convergence: 'none' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { dimensions: "not-a-list" }, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { dimensions: 'not-a-list' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('dimensions') && e.includes('list of strings')));
});

test('Given phases.review.harness: { dimensions: ["code", "tests"] }, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { dimensions: ['code', 'tests'] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { tool: 42 }, when validateManifest runs, then ok:true (tool check removed — opaque passthrough)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { tool: 42 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { incremental: "yes" }, when validateManifest runs, then ok:true (incremental check removed — opaque passthrough)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { incremental: 'yes' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { rules: ".dependency-cruiser.json" } (unknown sub-key), when validateManifest runs, then ok:true (forward-compat)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { rules: '.dependency-cruiser.json' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

// ─── phases.harness boundary cases (mutation-resistance) ─────────────────────

test('Given phases.review.harness: null, when validateManifest runs, then ok:false (null is not an object)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: null } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('harness') && e.includes('object')));
});

test('Given phases.review.harness: [] (array), when validateManifest runs, then ok:false (array is not an object)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: [] } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('harness') && e.includes('object')));
});

test('Given phases.review.harness: { passes: 1 }, when validateManifest runs, then ok:true (minimal valid passes)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { passes: 1 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { passes: 1.5 } (float), when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { passes: 1.5 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('passes') && e.includes('integer')));
});

test('Given phases.review.harness: { max_cycles: 0 }, when validateManifest runs, then ok:false (zero is not positive)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { max_cycles: 0 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('max_cycles') && e.includes('integer')));
});

// ─── ADV-3: empty procedure boundary ─────────────────────────────────────────

test('ADV-3 Given phases.planning.procedure: "" (empty string), when validateManifest runs, then ok:false with procedure error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { planning: { procedure: '' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('phases.planning.procedure') && e.includes('string')),
    `errors must name the field; got: ${JSON.stringify(result.errors)}`,
  );
});

test('ADV-3 Given phases.planning.procedure: "   " (whitespace-only), when validateManifest runs, then ok:false with procedure error', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { planning: { procedure: '   ' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('phases.planning.procedure') && e.includes('string')),
    `errors must name the field; got: ${JSON.stringify(result.errors)}`,
  );
});

test('Given phases.review.harness: { convergence: -1 } (negative), when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { convergence: -1 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('convergence') && e.includes('non-negative')));
});

test('Given phases.review.harness: { convergence: Infinity }, when validateManifest runs, then ok:false (must be finite)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { convergence: Infinity } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('convergence') && e.includes('non-negative')));
});

test('Given phases.review.harness: { dimensions: [] } (empty list), when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { dimensions: [] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.review.harness: { dimensions: [42] } (non-string element), when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { harness: { dimensions: [42] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('dimensions') && e.includes('list of strings')));
});

test('Given phases.validation.harness: { scope: "per-file" }, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { scope: 'per-file' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness: { scope: 42 } (non-string), when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { scope: 42 } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('scope') && e.includes('string')));
});

// ─── phases.validation.harness.techniques validation ─────────────────────────

test('Given phases.validation.harness: { techniques: [] } (empty list), when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness without techniques key, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { scope: 'per-hunk' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness: { techniques: "notalist" }, when validateManifest runs, then ok:false (fail-closed)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: 'notalist' } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('techniques') && e.includes('list')));
});

test('Given phases.validation.harness.techniques with valid technique object, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', mode: 'triage', 'run-style': 'background', scope: 'per-hunk', run: 'npx stryker run', probe: 'test -f stryker.conf.json', 'commit-prefix': 'test', 'triage-procedure': '.claude/mut.md' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness.techniques with technique missing id, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ mode: 'gate' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('id')));
});

test('Given phases.validation.harness.techniques with technique id as empty string, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: '' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('id')));
});

test('Given phases.validation.harness.techniques with bad mode enum, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', mode: 'invalid' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('mode')));
});

test('Given phases.validation.harness.techniques with bad run-style enum, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', 'run-style': 'parallel' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('run-style')));
});

test('Given phases.validation.harness.techniques with bad scope enum, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', scope: 'per-line' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('scope')));
});

test('Given phases.validation.harness.techniques with non-object element, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: ['notanobject'] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('must') && e.includes('object')));
});

test('Given phases.validation.harness.techniques with unknown sub-key, when validateManifest runs, then ok:true (forward-compat)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', unknownKey: 'value' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness.techniques with prototype-pollution key in technique, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;
  const tech = Object.defineProperty({ id: 'mutation' }, '__proto__', { value: {}, enumerable: true, configurable: true, writable: true });

  const result = sut(
    { phases: { validation: { harness: { techniques: [tech] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('reserved key')));
});

test('Given phases.validation.harness.techniques with valid mode:gate, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'lint', mode: 'gate' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness.techniques with valid run-style:sync, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'lint', 'run-style': 'sync' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness.techniques with probe/run/triage-procedure/commit-prefix as strings, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'lint', probe: 'which eslint', run: 'eslint .', 'triage-procedure': 'path/to/proc.md', 'commit-prefix': 'fix' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness.techniques with probe as non-string, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'lint', probe: 42 }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('probe') && e.includes('string')));
});

test('Given phases.validation.harness.techniques with run as non-string, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'lint', run: true }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('run') && e.includes('string')));
});

test('Given phases.validation.harness.techniques with commit-prefix as non-string, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'lint', 'commit-prefix': 99 }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('commit-prefix') && e.includes('string')));
});

test('Given phases.validation.harness.techniques with triage-procedure as non-string, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'lint', 'triage-procedure': [] }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('triage-procedure') && e.includes('string')));
});

test('Given phases.validation.harness.techniques with multiple techniques, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'lint', mode: 'gate' }, { id: 'mutation', mode: 'triage' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.architecture.harness: { techniques: [] }, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { architecture: { harness: { techniques: [] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.validation.harness.techniques with error index in message, when validateManifest runs, then error includes index', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'ok', mode: 'gate' }, { id: 'bad', mode: 'invalid' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('[1]') && e.includes('mode')));
});

test('Given phases.review.model: "sonnet" (valid string), when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { review: { model: 'sonnet' } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

// ─── backlog source/shape validation ─────────────────────────────────────────

test('Given backlog { source: file, ref: existing } when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'file', ref: 'some/file.md' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given backlog { source: custom, ref: non-empty } when validateManifest runs with NEVER_EXISTS, then ok:true and no "references missing file" error', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'custom', ref: './scripts/backlog.sh' } },
    { fileExists: NEVER_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given backlog as a bare string when validateManifest runs, then error contains "backlog must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: 'my-backlog' },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('backlog must be an object')));
});

test('Given backlog as an array when validateManifest runs, then error contains "backlog must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: ['file', 'custom'] },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('backlog must be an object')));
});

test('Given backlog { source: bogus, ref: x } when validateManifest runs, then error contains "unknown backlog source"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'bogus', ref: 'x' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown backlog source')));
});

test('Given backlog { source: linear, ref: x } when validateManifest runs, then error contains "use source: custom" and does not contain "unknown backlog source"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'linear', ref: 'x' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes("'linear'") && e.includes('use source: custom')));
  assert.ok(!result.errors.some(e => e.includes('unknown backlog source')));
});

test('Given backlog { source: github-issues, ref: x } when validateManifest runs, then error contains "use source: custom" and does not contain "unknown backlog source"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'github-issues', ref: 'x' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('use source: custom')));
  assert.ok(!result.errors.some(e => e.includes('unknown backlog source')));
});

test('Given backlog { source: jira, ref: x } when validateManifest runs, then error contains "use source: custom" and does not contain "unknown backlog source"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'jira', ref: 'x' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('use source: custom')));
  assert.ok(!result.errors.some(e => e.includes('unknown backlog source')));
});

test('Given backlog { source: file, ref: missing } when validateManifest runs with NEVER_EXISTS, then error contains "references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'file', ref: 'manifest/stubs/nope.md' } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
  assert.ok(result.errors.some(e => e.includes('backlog.ref')));
});

test('Given backlog null when validateManifest runs, then ok is false and error contains "backlog must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: null },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('backlog must be an object')));
});

test('Given backlog { source: custom } with no ref when validateManifest runs, then error contains "ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'custom' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('ref is required')));
});

test('Given backlog with an unknown sub-key when validateManifest runs, then error contains "unknown backlog field"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'file', ref: 'manifest/stubs/a.md', bogus: 1 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown backlog field')));
});

test('Given backlog { source: bogus } when validateManifest runs, then errors has length exactly 1', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'bogus' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 1);
});

test('Given backlog { ref } with no source when validateManifest runs, then error contains "must declare a source"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { ref: 'manifest/stubs/a.md' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('must declare a source')));
});

test('Given backlog { source: custom, ref: null } when validateManifest runs, then error contains "ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'custom', ref: null } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('ref is required')));
});

test('Given backlog { source: custom, ref: empty string } when validateManifest runs, then error contains "ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'custom', ref: '' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('ref is required')));
});

test('Given backlog { source: custom, ref: whitespace } when validateManifest runs, then error contains "ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'custom', ref: '   ' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('ref is required')));
});

test('Given backlog { source: custom, ref: non-string } when validateManifest runs, then error contains "ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { backlog: { source: 'custom', ref: 42 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('ref is required')));
});

// ─── memory source/shape validation ──────────────────────────────────────────

test('Given memory { source: file, ref: existing } when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'file', ref: 'some/file.md' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given memory { source: file, ref: missing } when validateManifest runs with NEVER_EXISTS, then error contains "references missing file" and "memory.ref"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'file', ref: 'nope.md' } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
  assert.ok(result.errors.some(e => e.includes('memory.ref')));
});

test('Given memory { source: custom, ref: non-empty } when validateManifest runs with NEVER_EXISTS, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'custom', ref: './scripts/mem.sh' } },
    { fileExists: NEVER_EXISTS },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test('Given memory { source: custom } with no ref when validateManifest runs, then error contains "memory.ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'custom' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('memory.ref is required')));
});

test('Given memory { source: bogus, ref: x } when validateManifest runs, then error contains "unknown memory source"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'bogus', ref: 'x' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown memory source')));
});

test('Given memory { source: file, ref: x, bogus: 1 } when validateManifest runs, then error contains "unknown memory field: bogus"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'file', ref: 'x', bogus: 1 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown memory field: bogus')));
});

test('Given memory as a bare string when validateManifest runs, then error contains "memory must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: 'x' },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('memory must be an object')));
});

test('Given memory { ref: x } with no source when validateManifest runs, then error contains "must declare a source"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { ref: 'x' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('must declare a source')));
});

// ─── intention source/shape validation ───────────────────────────────────────

test('Given intention { source: file } when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given intention { source: file, ref: missing } when validateManifest runs with NEVER_EXISTS, then error contains "intention.ref references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', ref: 'manifest/stubs/nope.md' } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')));
  assert.ok(result.errors.some(e => e.includes('intention.ref')));
});

test('Given intention { source: custom, ref, gate: blocking, covers } when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    {
      intention: {
        source: 'custom',
        ref: './intention.sh',
        gate: 'blocking',
        covers: ['engine/src/observability/**'],
      },
    },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given intention as a bare string when validateManifest runs, then error contains "intention must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: 'x' },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention must be an object')));
});

test('Given intention as null when validateManifest runs, then error contains "intention must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: null },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention must be an object')));
});

test('Given intention { source: file, bogus: 1 } when validateManifest runs, then error contains "unknown intention field: bogus"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', bogus: 1 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown intention field: bogus')));
});

test('Given intention { ref: x } with no source when validateManifest runs, then error contains "must declare a source"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { ref: 'x' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention must declare a source')));
});

test('Given intention { source: rag } when validateManifest runs, then error contains "use source: custom" and does not contain "unknown intention source"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'rag' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('use source: custom')));
  assert.ok(!result.errors.some(e => e.includes('unknown intention source')));
});

test('Given intention { source: wiki } when validateManifest runs, then error contains "use source: custom" and does not contain "unknown intention source"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'wiki' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('use source: custom')));
  assert.ok(!result.errors.some(e => e.includes('unknown intention source')));
});

test('Given intention { source: notion } when validateManifest runs, then error contains "use source: custom" and does not contain "unknown intention source"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'notion' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('use source: custom')));
  assert.ok(!result.errors.some(e => e.includes('unknown intention source')));
});

test('Given intention { source: confluence } when validateManifest runs, then error contains "use source: custom" and does not contain "unknown intention source"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'confluence' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('use source: custom')));
  assert.ok(!result.errors.some(e => e.includes('unknown intention source')));
});

test('Given intention { source: code-graph } when validateManifest runs, then error contains "use source: custom" and does not contain "unknown intention source"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'code-graph' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('use source: custom')));
  assert.ok(!result.errors.some(e => e.includes('unknown intention source')));
});

test('Given intention { source: bogus } when validateManifest runs, then error contains "unknown intention source"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'bogus' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown intention source')));
});

test('Given intention { source: file, gate: loud } when validateManifest runs, then error contains "unknown intention gate"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', gate: 'loud' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown intention gate')));
});

test('Given intention { source: file, gate: advisory } when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', gate: 'advisory' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given hygiene { gate: loud } when validateManifest runs, then error contains "unknown hygiene gate"', () => {
  const sut = validateManifest;

  const result = sut(
    { hygiene: { gate: 'loud' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown hygiene gate')));
});

test('Given hygiene { gate: advisory } when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { hygiene: { gate: 'advisory' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given hygiene { gate: blocking } when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { hygiene: { gate: 'blocking' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given hygiene { bogus: 1 } when validateManifest runs, then error contains "unknown hygiene field"', () => {
  const sut = validateManifest;

  const result = sut(
    { hygiene: { bogus: 1 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown hygiene field')));
});

test('Given hygiene as an array when validateManifest runs, then error contains "hygiene must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { hygiene: [] },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('hygiene must be an object')));
});

test('Given hygiene with the gate omitted when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { hygiene: {} },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected gate-omitted hygiene to be valid; errors: ${JSON.stringify(result.errors)}`);
});

test('Given hygiene as null when validateManifest runs, then error contains "hygiene must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { hygiene: null },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('hygiene must be an object')));
});

test('Given hygiene as a bare string when validateManifest runs, then error contains "hygiene must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { hygiene: 'advisory' },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('hygiene must be an object')));
});

test('Given a manifest carrying an adr key, when validateManifest runs, then it is rejected as an unknown top-level key', () => {
  const sut = validateManifest;

  const result = sut({ adr: { frozen: [] } }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.includes('unknown top-level key: adr'), result.errors.join('; '));
});

const RELAY_REMOVED = 'relay is removed: craft no longer ships the ask relay, delete the key';

for (const [label, value] of [
  ['slack', 'slack'],
  ['null', null],
  ['a list', ['slack']],
  ['a mapping', { channel: 'x' }],
]) {
  test(`Given relay ${label}, when validateManifest runs, then the only error says the key is removed`, () => {
    const sut = validateManifest;

    const result = sut({ relay: value }, { fileExists: ALWAYS_EXISTS });

    assert.deepStrictEqual(result.errors, [RELAY_REMOVED]);
  });
}

test('Given a manifest carrying a constructor key, when validateManifest runs, then the only error is the unknown top-level key', () => {
  const sut = validateManifest;

  const result = sut({ constructor: 1 }, { fileExists: ALWAYS_EXISTS });

  assert.deepStrictEqual(result.errors, ['unknown top-level key: constructor']);
});

test('Given intention { source: file, covers: ["", 1] } when validateManifest runs, then error contains "intention.covers must be a list of non-empty strings"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', covers: ['', 1] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention.covers must be a list of non-empty strings')));
});

test('Given intention { source: file, covers: [""] } when validateManifest runs, then error contains "intention.covers must be a list of non-empty strings"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', covers: [''] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention.covers must be a list of non-empty strings')));
});

test('Given intention { source: file, covers: [1] } when validateManifest runs, then error contains "intention.covers must be a list of non-empty strings"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', covers: [1] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention.covers must be a list of non-empty strings')));
});

test('Given intention { source: file, covers: ["   "] } (whitespace-only) when validateManifest runs, then error contains "intention.covers must be a list of non-empty strings"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', covers: ['   '] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention.covers must be a list of non-empty strings')));
});

test('Given intention { source: file, covers: [] } when validateManifest runs, then ok:true (an empty covers list is a harmless no-op)', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'file', covers: [] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `errors: ${JSON.stringify(result.errors)}`);
});

test('Given intention { source: custom } with no ref when validateManifest runs, then error contains "intention.ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'custom' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention.ref is required')));
});

test('Given intention { source: custom, ref: "" } when validateManifest runs, then error contains "intention.ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'custom', ref: '' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention.ref is required')));
});

test('Given intention { source: custom, ref: "   " } (whitespace-only) when validateManifest runs, then error contains "intention.ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { intention: { source: 'custom', ref: '   ' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('intention.ref is required')));
});

test('Given backlog { source: acme-tracker } with a matching extends.backlog-adapters registration, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    {
      backlog: { source: 'acme-tracker', ref: '.claude/workflow/acme-backlog.sh' },
      extends: {
        'backlog-adapters': [
          { name: 'acme-tracker', ref: '.claude/workflow/acme-backlog.sh' },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given backlog { source: ghost-tracker } with no matching extends.backlog-adapters registration, when validateManifest runs, then ok:false with "unknown backlog source"', () => {
  const sut = validateManifest;

  const result = sut(
    {
      backlog: { source: 'ghost-tracker', ref: '.claude/workflow/ghost-backlog.sh' },
      extends: {
        'backlog-adapters': [
          { name: 'acme-tracker', ref: '.claude/workflow/acme-backlog.sh' },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown backlog source')));
});

// ─── extends block validation ─────────────────────────────────────────────────

test('Given a valid full extends block, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        phases: [
          {
            id: 'bench',
            procedure: 'pluginB:bench',
            role: 'pluginB:bench-runner',
            archetype: 'harness',
            contract: ['harness-exec'],
            consumes: ['change'],
            produces: ['bench-report'],
            after: 'validation',
            gate: 'pluginB-bench --check',
          },
        ],
        agents: ['pluginB:bench-runner'],
        profiles: {
          audit: {
            setup: 'inline',
            specification: 'agent',
            construction: 'agent',
            harness: 'agent',
            refinement: 'agent',
            delivery: 'inline',
          },
        },
        'backlog-adapters': [{ name: 'acme-tracker', ref: '.claude/workflow/acme-backlog.sh' }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given extends with an unknown sub-key "bogus", when validateManifest runs, then error names "bogus"', () => {
  const sut = validateManifest;

  const result = sut(
    { extends: { bogus: 'x' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('bogus')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases with a phase whose contract includes an out-of-vocab bundle, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        phases: [
          { id: 'bench', procedure: 'pluginB:bench', archetype: 'harness', contract: ['my-bespoke-floor'] },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('my-bespoke-floor')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases with a phase whose contract is a scalar string (not array), when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        phases: [
          { id: 'bench', procedure: 'pluginB:bench', archetype: 'harness', contract: 'harness-exec' },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.toLowerCase().includes('contract')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases with a phase with an invalid archetype, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        phases: [
          { id: 'bench', procedure: 'pluginB:bench', archetype: 'bogus', contract: ['harness-exec'] },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('archetype')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases with a phase missing id, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        phases: [
          { procedure: 'pluginB:bench', archetype: 'harness', contract: [] },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('id')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases with a phase missing procedure, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        phases: [
          { id: 'bench', archetype: 'harness', contract: [] },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('procedure')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.agents with a non-string element, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { extends: { agents: [42] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('agents')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.profiles with a profile missing an archetype key, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        profiles: {
          audit: {
            setup: 'inline',
            specification: 'agent',
            construction: 'agent',
            // harness missing
            refinement: 'agent',
            delivery: 'inline',
          },
        },
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('harness')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.profiles with a profile value outside {inline,agent}, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        profiles: {
          audit: {
            setup: 'bogus',
            specification: 'agent',
            construction: 'agent',
            harness: 'agent',
            refinement: 'agent',
            delivery: 'inline',
          },
        },
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('bogus') || e.includes('inline|agent')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.backlog-adapters with an entry missing ref, when validateManifest runs, then ok:false', () => {
  const sut = validateManifest;

  const result = sut(
    { extends: { 'backlog-adapters': [{ name: 'acme-tracker' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('ref')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.backlog-adapters with a ref that fileExists rejects, when validateManifest runs, then error contains "references missing file"', () => {
  const sut = validateManifest;

  const result = sut(
    { extends: { 'backlog-adapters': [{ name: 'acme-tracker', ref: '.claude/workflow/acme-backlog.sh' }] } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('references missing file')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends block with two distinct faults, when validateManifest runs, then errors accumulate (≥2 errors)', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        phases: [
          { id: 'bench', procedure: 'pluginB:bench', archetype: 'bogus', contract: ['my-bespoke-floor'] },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.length >= 2, `expected ≥2 errors but got: ${JSON.stringify(result.errors)}`);
});

// archetype is optional when authoring registered phases; inference fills it at resolve time.
// A manifest that omits archetype is accepted (ok:true). An explicit but invalid archetype
// is still rejected — see the invalid-archetype test above.
test('Given extends.phases with a phase omitting archetype, when validateManifest runs, then ok:true (archetype is optional)', () => {
  const sut = validateManifest;

  const result = sut(
    {
      extends: {
        phases: [
          { id: 'bench', procedure: 'pluginB:bench', contract: [] },
        ],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok:true; errors: ${JSON.stringify(result.errors)}`);
});

// ─── extends top-level shape-rejection ───────────────────────────────────────

test('Given extends as a string, when validateManifest runs, then ok:false with error matching /extends must be an object/', () => {
  const result = validateManifest({ extends: 'bad' }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /extends must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases as an object (not array), when validateManifest runs, then ok:false with error matching /phases must be an array/', () => {
  const result = validateManifest({ extends: { phases: { id: 'x' } } }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /phases must be an array/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases[0] as a number, when validateManifest runs, then ok:false with error matching /must be an object/', () => {
  const result = validateManifest({ extends: { phases: [42] } }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.agents as a string, when validateManifest runs, then ok:false with error matching /agents must be an array/', () => {
  const result = validateManifest({ extends: { agents: 'acme:runner' } }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /agents must be an array/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.profiles as an array, when validateManifest runs, then ok:false with error matching /profiles must be an object/', () => {
  const result = validateManifest({ extends: { profiles: [] } }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /profiles must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.profiles.audit as a string, when validateManifest runs, then ok:false with error matching /must be an object/', () => {
  const result = validateManifest({ extends: { profiles: { audit: 'inline' } } }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.backlog-adapters as an object, when validateManifest runs, then ok:false with error matching /must be an array/', () => {
  const result = validateManifest({ extends: { 'backlog-adapters': { name: 'x' } } }, { fileExists: ALWAYS_EXISTS });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /must be an array/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.backlog-adapters entry missing name, when validateManifest runs, then ok:false with error matching /name/', () => {
  const result = validateManifest(
    { extends: { 'backlog-adapters': [{ ref: '.claude/workflow/x.sh' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /name/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

// ─── extends.phases optional-field validation ─────────────────────────────────

test('Given extends.phases[0] with after: 42 (non-string), when validateManifest runs, then ok:false with error matching /after.*must be a string/', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness', after: 42 }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /after.*must be a string/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases[0] with consumes: "change" (scalar), when validateManifest runs, then ok:false with error matching /consumes.*must be an array/', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness', consumes: 'change' }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /consumes.*must be an array/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases[0] with produces: [42] (non-string element), when validateManifest runs, then ok:false with error matching /produces.*must be a string/', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness', produces: [42] }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /produces.*must be a string/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

// ─── registeredBacklogNames: map/filter/optional-chaining survivors ───────────

test('Given registeredBacklogNames with a null adapter entry, when called, then null is excluded from the result set', () => {
  const sut = registeredBacklogNames;

  const result = sut({ 'backlog-adapters': [null, { name: 'acme-tracker' }] });

  assert.ok(!result.has(undefined), 'null entry must not contribute undefined to the set');
  assert.ok(result.has('acme-tracker'), 'valid named entry must be present');
});

test('Given registeredBacklogNames with an empty-string name, when called, then empty string is excluded from the result set', () => {
  const sut = registeredBacklogNames;

  const result = sut({ 'backlog-adapters': [{ name: '' }, { name: 'acme-tracker' }] });

  assert.ok(!result.has(''), 'empty-string name must be filtered out');
  assert.ok(result.has('acme-tracker'), 'valid name must remain');
});

test('Given registeredBacklogNames with a whitespace-only name, when called, then that name is excluded from the result set', () => {
  const sut = registeredBacklogNames;

  const result = sut({ 'backlog-adapters': [{ name: '   ' }, { name: 'acme-tracker' }] });

  assert.ok(!result.has('   '), 'whitespace-only name must be filtered out by trim check');
  assert.ok(result.has('acme-tracker'), 'valid name must remain');
});

test('Given registeredBacklogNames with a non-string name (number), when called, then number is excluded from the result set', () => {
  const sut = registeredBacklogNames;

  const result = sut({ 'backlog-adapters': [{ name: 42 }, { name: 'acme-tracker' }] });

  assert.ok(!result.has(42), 'non-string name must be filtered out by typeof string check');
  assert.ok(result.has('acme-tracker'), 'valid string name must remain');
});

// ─── validateExtendsPhaseOptionalStrings: each field name matters ─────────────

test('Given extends.phases[0] with role: 99 (non-string), when validateManifest runs, then ok:false with error naming "role"', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness', role: 99 }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /role.*must be a string/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases[0] with gate: true (non-string), when validateManifest runs, then ok:false with error naming "gate"', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness', gate: true }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /gate.*must be a string/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases[0] with before: 0 (non-string), when validateManifest runs, then ok:false with error naming "before"', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness', before: 0 }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /before.*must be a string/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

// ─── extends.phases: id and procedure trim/whitespace guard ──────────────────

test('Given extends.phases with a phase whose id is whitespace-only, when validateManifest runs, then ok:false with error naming "id"', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: '   ', procedure: 'acme:bench', archetype: 'harness' }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('id') && e.includes('non-empty')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases with a phase whose procedure is whitespace-only, when validateManifest runs, then ok:false with error naming "procedure"', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: '  ', archetype: 'harness' }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('procedure') && e.includes('non-empty')), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.phases with a phase whose archetype is a string but not in VALID_ARCHETYPES, when validateManifest runs, then error names each valid archetype', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'invalid-type' }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  const archetypeError = result.errors.find(e => e.includes('archetype'));
  assert.ok(archetypeError, `expected error mentioning archetype; errors: ${JSON.stringify(result.errors)}`);
  assert.ok(archetypeError.includes('harness'), `error must list harness; got: ${archetypeError}`);
  // Assert an adjacent pair from the rendered list — collapses to "setupspecification"
  // under the join('') mutant, so the ", " list separator is what this checks (a bare
  // includes(', ') would pass anyway on the "archetype, when present," comma).
  assert.ok(archetypeError.includes('setup, specification'), `error must comma-join the archetype list; got: ${archetypeError}`);
});

// ─── extends.phases contract: BUNDLE_VOCAB join separator and array literal ───

test('Given extends.phases contract with an unknown bundle, when validateManifest runs, then error names the bad bundle AND uses ", " separator in the vocab list', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness', contract: ['not-a-bundle'] }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  const contractError = result.errors.find(e => e.includes('not-a-bundle'));
  assert.ok(contractError, `error must name the bad bundle; errors: ${JSON.stringify(result.errors)}`);
  // The [...BUNDLE_VOCAB].join(', ') must emit at least one ", " — ArrayDeclaration mutant would emit nothing
  assert.ok(contractError.includes(', '), `error must include ", " from BUNDLE_VOCAB list; got: ${contractError}`);
});

// ─── validateExtendsPhaseContract: contract undefined returns early (no error) ─

test('Given extends.phases with a phase omitting contract entirely, when validateManifest runs, then ok:true (contract is optional)', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness' }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `contract: undefined must be fine; errors: ${JSON.stringify(result.errors)}`);
});

// ─── validateExtendsPhaseStringArray: value undefined returns early (no error) ─

test('Given extends.phases with a phase omitting consumes entirely, when validateManifest runs, then ok:true (consumes is optional)', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness' }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `consumes: undefined must be fine; errors: ${JSON.stringify(result.errors)}`);
});

// ─── extends.agents: whitespace-only ref is rejected ────────────────────────

test('Given extends.agents with a whitespace-only string element, when validateManifest runs, then ok:false with error naming "agents"', () => {
  const result = validateManifest(
    { extends: { agents: ['  '] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('agents')), `errors: ${JSON.stringify(result.errors)}`);
});

// ─── extends.profiles: hasOwn archetype check ────────────────────────────────

test('Given extends.profiles.audit omitting harness key, when validateManifest runs, then ok:false with error naming "harness" as missing', () => {
  const result = validateManifest(
    {
      extends: {
        profiles: {
          audit: {
            setup: 'inline',
            specification: 'agent',
            construction: 'agent',
            // harness deliberately omitted
            refinement: 'agent',
            delivery: 'inline',
          },
        },
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  const missingError = result.errors.find(e => e.includes('harness') && e.includes('missing'));
  assert.ok(missingError, `expected a "missing archetype harness" error; errors: ${JSON.stringify(result.errors)}`);
});

// ─── extends.profiles guard: null and non-object inputs ──────────────────────

test('Given extends.profiles as null, when validateManifest runs, then ok:false with error matching /profiles must be an object/', () => {
  const result = validateManifest(
    { extends: { profiles: null } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /profiles must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.profiles as a string, when validateManifest runs, then ok:false with error matching /profiles must be an object/', () => {
  const result = validateManifest(
    { extends: { profiles: 'lean' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /profiles must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

// ─── extends.backlog-adapters guard: null, non-object, array adapter entries ──

test('Given extends.backlog-adapters with a null entry, when validateManifest runs, then ok:false with error matching /must be an object/', () => {
  const result = validateManifest(
    { extends: { 'backlog-adapters': [null] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.backlog-adapters with an array entry (nested array), when validateManifest runs, then ok:false with error matching /must be an object/', () => {
  const result = validateManifest(
    { extends: { 'backlog-adapters': [['name', 'val']] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

test('Given extends.backlog-adapters with a non-object primitive entry (string), when validateManifest runs, then ok:false with error matching /must be an object/', () => {
  const result = validateManifest(
    { extends: { 'backlog-adapters': ['plain-string'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => /must be an object/.test(e)), `errors: ${JSON.stringify(result.errors)}`);
});

// ─── extends.backlog-adapters: name and ref whitespace trim guard ─────────────

test('Given extends.backlog-adapters with a whitespace-only name, when validateManifest runs, then ok:false with error naming "name" and "non-empty"', () => {
  const result = validateManifest(
    { extends: { 'backlog-adapters': [{ name: '   ', ref: '.claude/workflow/x.sh' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('name') && e.includes('non-empty')),
    `errors: ${JSON.stringify(result.errors)}`,
  );
});

test('Given extends.backlog-adapters with a whitespace-only ref, when validateManifest runs, then ok:false with error naming "ref" and "non-empty"', () => {
  const result = validateManifest(
    { extends: { 'backlog-adapters': [{ name: 'acme-tracker', ref: '  ' }] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('ref') && e.includes('non-empty')),
    `errors: ${JSON.stringify(result.errors)}`,
  );
});

// ─── extends.backlog-adapters: checkFileRef label text ───────────────────────

test('Given extends.backlog-adapters with a ref that fileExists rejects, when validateManifest runs, then error names the adapter label including its index', () => {
  const result = validateManifest(
    { extends: { 'backlog-adapters': [{ name: 'acme-tracker', ref: 'missing.sh' }] } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, false);
  const refError = result.errors.find(e => e.includes('backlog-adapters') && e.includes('[0]'));
  assert.ok(refError, `error must name the adapter label with index [0]; errors: ${JSON.stringify(result.errors)}`);
  assert.ok(refError.includes('ref'), `error must include "ref" in the label; got: ${refError}`);
});

// ─── validateExtends: backlog-adapters absent does not produce spurious error ─

test('Given extends block with only phases (no backlog-adapters key), when validateManifest runs, then ok:true (no spurious backlog-adapters error)', () => {
  const result = validateManifest(
    {
      extends: {
        phases: [{ id: 'bench', procedure: 'acme:bench', archetype: 'harness' }],
      },
    },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

// ─── extends.backlog-adapters error message: must continue after object-guard ─

test('Given extends.backlog-adapters with a null entry at index 1, when validateManifest runs, then error names index 1', () => {
  const result = validateManifest(
    { extends: { 'backlog-adapters': [{ name: 'a', ref: 'x.sh' }, null] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('backlog-adapters[1]') && e.includes('must be an object')),
    `error must name index 1; errors: ${JSON.stringify(result.errors)}`,
  );
});

// ─── KILL: validateMemory null guard (L242) ───────────────────────────────────
// Kills the ConditionalExpression mutant that replaces `memory === null` with false.
// Without the null guard, Object.keys(null) would throw instead of returning an error.

test('Given memory is null, when validateManifest runs, then it returns an error containing "memory must be an object" and does not throw', () => {
  const sut = validateManifest;

  let result;
  assert.doesNotThrow(() => {
    result = sut(
      { memory: null },
      { fileExists: ALWAYS_EXISTS },
    );
  }, 'validateManifest must not throw on null memory');

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('memory must be an object')),
    `expected "memory must be an object" error; got: ${JSON.stringify(result.errors)}`,
  );
});

// Kills the ConditionalExpression mutant that replaces Array.isArray check with false.

test('Given memory is an array, when validateManifest runs, then error contains "memory must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: [{ source: 'file', ref: 'some/file.md' }] },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('memory must be an object')),
    `expected "memory must be an object" error; got: ${JSON.stringify(result.errors)}`,
  );
});

// ─── KILL: validateMemory source === 'file' branch (L267) ─────────────────────
// Kills the ConditionalExpression mutant that flips source === 'file' to true,
// which would incorrectly run checkFileRef for custom sources.

test('Given memory { source: custom, ref: non-empty-string } with NEVER_EXISTS fileExists, when validateManifest runs, then ok:true and no file-reference error', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'custom', ref: './scripts/custom-mem.sh' } },
    { fileExists: NEVER_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
  assert.ok(
    !result.errors.some(e => e.includes('references missing file')),
    'custom source must not trigger file-existence check',
  );
});

// ─── KILL: validateMemory custom ref typeof/trim guards (L268) ────────────────
// Kills ConditionalExpression (typeof ref !== 'string' → false),
// StringLiteral (ref.trim() → "" always empty), and
// MethodExpression (ref.trim() → ref — no trim call).

test('Given memory { source: custom } with ref as a non-string number, when validateManifest runs, then error contains "memory.ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'custom', ref: 42 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('memory.ref is required')),
    `expected "memory.ref is required" error; got: ${JSON.stringify(result.errors)}`,
  );
});

test('Given memory { source: custom, ref: whitespace-only string }, when validateManifest runs, then error contains "memory.ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'custom', ref: '   ' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('memory.ref is required')),
    `whitespace-only ref must be rejected; got: ${JSON.stringify(result.errors)}`,
  );
});

test('Given memory { source: custom, ref: empty string }, when validateManifest runs, then error contains "memory.ref is required"', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'custom', ref: '' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some(e => e.includes('memory.ref is required')),
    `empty string ref must be rejected; got: ${JSON.stringify(result.errors)}`,
  );
});

// ─── policy block validation ──────────────────────────────────────────────────

test('Given policy { always: [integrate] } when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { always: ['integrate'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given policy { never: [nonsense-action] } when validateManifest runs, then error includes "unknown policy action"', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { never: ['nonsense-action'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown policy action')));
});

test('Given policy { always: non-list } when validateManifest runs, then error includes "must be a list"', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { always: 'integrate' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('must be a list')));
});

test('Given policy naming an engine floor when validateManifest runs, then error includes "unknown policy action"', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { never: ['never-commit-on-red'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown policy action')));
});

test('Given policy { maybe: [integrate] } when validateManifest runs, then error includes "unknown policy verdict"', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { maybe: ['integrate'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown policy verdict')));
});

test('Given policy as a bare string when validateManifest runs, then error includes "policy must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: 'always' },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('policy must be an object')));
});

test('Given policy { always: [integrate], ask: [integrate] } (same action in two verdict lists) when validateManifest runs, then error includes "policy action assigned to multiple verdicts"', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { always: ['integrate'], ask: ['integrate'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('policy action assigned to multiple verdicts')));
});

test('Given manifest with no policy key when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { memory: { source: 'file', ref: 'some/file.md' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `missing policy must not error; got: ${JSON.stringify(result.errors)}`);
});

test('Given policy { always: [integrate, push] } with multiple valid actions when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { always: ['integrate', 'push'], never: ['propose'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given policy { always: [integrate], never: [nonsense-action] } when validateManifest runs, then errors accumulate for both issues', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { always: ['integrate'], never: ['nonsense-action'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown policy action')));
});

// ─── policy null top-level type guard ────────────────────────────────────────

test('Given policy: null when validateManifest runs, then it returns error "policy must be an object"', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: null },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('policy must be an object')));
});

// ─── policy verdict error names valid verdicts with comma-space separator ────

test('Given policy with unknown verdict when validateManifest runs, then error lists valid verdicts with comma-space separation', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { maybe: ['integrate'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  const verdictError = result.errors.find(e => e.includes('unknown policy verdict'));
  assert.ok(verdictError, `expected a verdict error, got: ${JSON.stringify(result.errors)}`);
  assert.match(verdictError, /always, ask, never|always,ask,never/);
  assert.ok(verdictError.includes(', '), `expected comma-space separator in: ${verdictError}`);
});

// ─── policy action error names valid actions with comma-space separator ───────

test('Given policy with unknown action when validateManifest runs, then error lists valid actions with comma-space separation', () => {
  const sut = validateManifest;

  const result = sut(
    { policy: { never: ['bogus-action'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  const actionError = result.errors.find(e => e.includes('unknown policy action'));
  assert.ok(actionError, `expected an action error, got: ${JSON.stringify(result.errors)}`);
  assert.ok(actionError.includes(', '), `expected comma-space separator in: ${actionError}`);
  assert.match(actionError, /isolate.*commit|commit.*push|integrate/);
});

// ─── KILL: manifest.js:70 TECHNIQUE_SCOPES StringLiteral mutant ──────────────
// Mutant: Set(['per-hunk', 'per-file']) → Set(['per-hunk', ''])
// A technique with scope 'per-file' must validate OK (proving 'per-file' is accepted).

test('Given phases.validation.harness.techniques with scope per-file, when validateManifest runs, then ok:true (per-file is a valid scope)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', scope: 'per-file' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

// ─── KILL: manifest.js:376 LogicalOperator + ConditionalExpression mutants ────
// Mutant A (||→&&): !hasOwn(tech,'id') && typeof!=='string' — misses the absent-id case
// Mutant B (typeof!=='string'→false): misses the non-string-id case
// Kill: assert each guard arm independently produces the id error.

test('Given phases.validation.harness.techniques with technique id as a number, when validateManifest runs, then ok:false with id error (non-string type guard)', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 42 }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('id')), `expected id error, got: ${JSON.stringify(result.errors)}`);
});

// ─── KILL: manifest.js:380 ArrayDeclaration + StringLiteral mutants ──────────
// Mutant A: [...TECHNIQUE_MODES].join(', ') → [].join(', ') — empty list
// Mutant B: join(', ') → join('') — no separator
// Kill: assert the error message names both valid mode values with comma-space.

test('Given phases.validation.harness.techniques with bad mode, when validateManifest runs, then error message lists gate and triage with comma-space', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', mode: 'invalid' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  const modeError = result.errors.find(e => e.includes('mode'));
  assert.ok(modeError, `expected mode error, got: ${JSON.stringify(result.errors)}`);
  assert.ok(modeError.includes('gate'), `expected 'gate' in error: ${modeError}`);
  assert.ok(modeError.includes('triage'), `expected 'triage' in error: ${modeError}`);
  assert.ok(modeError.includes(', '), `expected comma-space separator in: ${modeError}`);
});

// ─── KILL: manifest.js:383 ArrayDeclaration + StringLiteral mutants ──────────
// Mutant A: [...TECHNIQUE_RUN_STYLES].join(', ') → [].join(', ') — empty list
// Mutant B: join(', ') → join('') — no separator
// Kill: assert the error message names both valid run-style values with comma-space.

test('Given phases.validation.harness.techniques with bad run-style, when validateManifest runs, then error message lists background and sync with comma-space', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', 'run-style': 'parallel' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  const runStyleError = result.errors.find(e => e.includes('run-style'));
  assert.ok(runStyleError, `expected run-style error, got: ${JSON.stringify(result.errors)}`);
  assert.ok(runStyleError.includes('background'), `expected 'background' in error: ${runStyleError}`);
  assert.ok(runStyleError.includes('sync'), `expected 'sync' in error: ${runStyleError}`);
  assert.ok(runStyleError.includes(', '), `expected comma-space separator in: ${runStyleError}`);
});

// ─── KILL: manifest.js:386 ArrayDeclaration + StringLiteral mutants ──────────
// Mutant A: [...TECHNIQUE_SCOPES].join(', ') → [].join(', ') — empty list
// Mutant B: join(', ') → join('') — no separator
// Kill: assert the error message names both valid scope values with comma-space.

test('Given phases.validation.harness.techniques with bad scope, when validateManifest runs, then error message lists per-hunk and per-file with comma-space', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { validation: { harness: { techniques: [{ id: 'mutation', scope: 'per-line' }] } } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  const scopeError = result.errors.find(e => e.includes('scope'));
  assert.ok(scopeError, `expected scope error, got: ${JSON.stringify(result.errors)}`);
  assert.ok(scopeError.includes('per-hunk'), `expected 'per-hunk' in error: ${scopeError}`);
  assert.ok(scopeError.includes('per-file'), `expected 'per-file' in error: ${scopeError}`);
  assert.ok(scopeError.includes(', '), `expected comma-space separator in: ${scopeError}`);
});

// ─── structured DoD sidecar validation via injected readFile ──────────────────

const STRUCTURED_DOD_VALID = [
  '---',
  'criteria:',
  '  - id: gate-check',
  '    kind: auto',
  '    text: gates must be green',
  '    assert:',
  '      gate: validation',
  '  - id: human-review',
  '    kind: judgment',
  '    text: reviewed by human',
  '---',
  '',
].join('\n');

test('Given paths.dod set and readFile returning valid structured criteria, when validateManifest runs, then it returns ok with no criteria errors', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { dod: 'docs/DOD.md' } },
    { fileExists: ALWAYS_EXISTS, readFile: () => STRUCTURED_DOD_VALID },
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test('Given paths.dod set and readFile returning criteria with a missing id, when validateManifest runs, then it surfaces a criteria id error', () => {
  const sut = validateManifest;
  const content = [
    '---',
    'criteria:',
    '  - kind: judgment',
    '    text: no id here',
    '---',
    '',
  ].join('\n');

  const result = sut(
    { paths: { dod: 'docs/DOD.md' } },
    { fileExists: ALWAYS_EXISTS, readFile: () => content },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('.id must be a non-empty string')));
});

test('Given paths.dod set and readFile returning a frontmatter block with malformed YAML, when validateManifest runs, then it fails loud with a malformed-frontmatter error', () => {
  const sut = validateManifest;
  const content = '---\ncriteria: [\n  broken: yaml: {{{\n---\n';

  const result = sut(
    { paths: { dod: 'docs/DOD.md' } },
    { fileExists: ALWAYS_EXISTS, readFile: () => content },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('malformed YAML frontmatter')));
});

test('Given paths.dod set and readFile returning a criterion with an invalid kind, when validateManifest runs, then it surfaces a kind error', () => {
  const sut = validateManifest;
  const content = [
    '---',
    'criteria:',
    '  - id: bad',
    '    kind: execute',
    '    text: bad kind',
    '---',
    '',
  ].join('\n');

  const result = sut(
    { paths: { dod: 'docs/DOD.md' } },
    { fileExists: ALWAYS_EXISTS, readFile: () => content },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('kind')));
});

test('Given paths.dod set and readFile returning an auto criterion with non-string assert.gate, when validateManifest runs, then it surfaces a gate error', () => {
  const sut = validateManifest;
  const content = [
    '---',
    'criteria:',
    '  - id: bad-gate',
    '    kind: auto',
    '    text: bad gate type',
    '    assert:',
    '      gate: 99',
    '---',
    '',
  ].join('\n');

  const result = sut(
    { paths: { dod: 'docs/DOD.md' } },
    { fileExists: ALWAYS_EXISTS, readFile: () => content },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('gate')));
});

test('Given paths.dod set and readFile returning an auto criterion with non-string assert.file-exists, when validateManifest runs, then it surfaces a file-exists error', () => {
  const sut = validateManifest;
  const content = [
    '---',
    'criteria:',
    '  - id: bad-file',
    '    kind: auto',
    '    text: bad file-exists type',
    '    assert:',
    '      file-exists: 42',
    '---',
    '',
  ].join('\n');

  const result = sut(
    { paths: { dod: 'docs/DOD.md' } },
    { fileExists: ALWAYS_EXISTS, readFile: () => content },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('file-exists')));
});

test('Given paths.dod set and readFile returning plain free-text markdown (no frontmatter), when validateManifest runs, then it returns ok with no criteria errors (back-compat)', () => {
  const sut = validateManifest;
  const freeText = '# DoD\n\n- criterion one\n- criterion two\n';

  const result = sut(
    { paths: { dod: 'docs/DOD.md' } },
    { fileExists: ALWAYS_EXISTS, readFile: () => freeText },
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test('Given paths.dod set but no readFile injected, when validateManifest runs, then no criteria check is performed and existing behavior is preserved', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { dod: 'docs/DOD.md' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

// ── tool-name length bound: a pathological name must fail, not hang ──────────
// `_` is in both MCP segment classes AND is the separator, so a non-matching
// `mcp__` + `_`*n input makes a bare regex try every split point. The guard is
// a length bound, and this asserts the SCALING RATIO rather than a wall-clock
// figure or an error message — a quadratic implementation fails it on any box.

test('Given an adversarially long mcp__ tool name, when validatePhases runs, then it is rejected', () => {
  const sut = validatePhases;
  const errors = [];

  sut({ design: { tools: [`mcp__${'_'.repeat(60_000)}`] } }, () => true, errors);

  assert.equal(errors.length > 0, true, 'a name past the length bound is not a valid tool name');
  assert.match(errors[0], /phases\.design\.tools/);
});

test('Given tool names 12x apart in length, when validatePhases runs, then the cost does not grow quadratically', () => {
  const sut = validatePhases;
  const cost = (n) => {
    const started = process.hrtime.bigint();
    sut({ design: { tools: [`mcp__${'_'.repeat(n)}`] } }, () => true, []);
    return Number(process.hrtime.bigint() - started);
  };

  cost(5_000);
  const small = Math.max(cost(5_000), 1);
  const large = cost(60_000);

  assert.ok(
    large / small < 100,
    `12x the input must not cost ~144x the time (quadratic); ratio was ${(large / small).toFixed(1)}`,
  );
});

test('Given a tool name at the length bound, when validatePhases runs, then a well-formed name is still accepted', () => {
  const sut = validatePhases;
  const errors = [];
  const server = 'a'.repeat(50);
  const tool = 'b'.repeat(50);

  sut({ design: { tools: [`mcp__${server}__${tool}`] } }, () => true, errors);

  assert.deepStrictEqual(errors, [], 'the bound must not reject a realistic MCP tool name');
});

// ─── lessons ─────────────────────────────────────────────────────────────────

test('Given phases.impact-triage with a turn_budget, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { 'impact-triage': { turn_budget: 20 } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given phases.lessons with a turn_budget, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { phases: { lessons: { turn_budget: 20 } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given pipeline.skip [lessons] and phases.lessons.required true, when validateManifest runs, then the only error is the skip and required conflict', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { skip: ['lessons'] }, phases: { lessons: { required: true } } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.deepEqual(result.errors, ['phases.lessons.required: true conflicts with pipeline.skip: [lessons] — a phase cannot be both skipped and required']);
});

test('Given pipeline.skip [lessons] alone, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { pipeline: { skip: ['lessons'] } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given lessons { max_injected: 3 }, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { lessons: { max_injected: 3 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given lessons { max_injected: 0 }, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { lessons: { max_injected: 0 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

test('Given lessons.max_injected -1, when validateManifest runs, then the error says it must be a non-negative integer', () => {
  const sut = validateManifest;

  const result = sut(
    { lessons: { max_injected: -1 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('lessons.max_injected must be a non-negative integer')));
});

test('Given lessons.max_injected 1.5, when validateManifest runs, then the error says it must be a non-negative integer', () => {
  const sut = validateManifest;

  const result = sut(
    { lessons: { max_injected: 1.5 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('lessons.max_injected must be a non-negative integer')));
});

test('Given lessons.max_injected a string, when validateManifest runs, then the error says it must be a non-negative integer', () => {
  const sut = validateManifest;

  const result = sut(
    { lessons: { max_injected: '3' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('lessons.max_injected must be a non-negative integer')));
});

test('Given lessons { bogus: 1 }, when validateManifest runs, then the error names an unknown lessons field', () => {
  const sut = validateManifest;

  const result = sut(
    { lessons: { bogus: 1 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('unknown lessons field: bogus')));
});

test('Given lessons as an array, when validateManifest runs, then the error says lessons must be an object', () => {
  const sut = validateManifest;

  const result = sut(
    { lessons: [] },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('lessons must be an object')));
});

test('Given paths.lessons as an absolute path, when validateManifest runs, then the error says it must be a repo-relative directory path', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { lessons: '/abs/lessons' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('paths.lessons must be a repo-relative directory path')));
});

test('Given paths.lessons as a tilde path, when validateManifest runs, then the error says it must be a repo-relative directory path', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { lessons: '~/lessons' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('paths.lessons must be a repo-relative directory path')));
});

test('Given paths.lessons as a dot-dot segment, when validateManifest runs, then the error says it must be a repo-relative directory path', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { lessons: 'docs/../lessons' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('paths.lessons must be a repo-relative directory path')));
});

const UNSAFE_LESSONS_DIRS = [
  ['a shell separator', 'docs/x; touch y'],
  ['a command substitution', '$(id)'],
  ['a backtick form', 'docs/`id`'],
  ['a space', 'docs/my lessons'],
  ['a variable expansion', '$HOME/notes'],
];

for (const [label, unsafe] of UNSAFE_LESSONS_DIRS) {
  test(`Given paths.lessons with ${label}, when validateManifest runs, then the error says it must be a repo-relative directory path`, () => {
    const sut = validateManifest;

    const result = sut(
      { paths: { lessons: unsafe } },
      { fileExists: ALWAYS_EXISTS },
    );

    assert.equal(result.ok, false);
    assert.ok(result.errors.some(e => e.includes('paths.lessons must be a repo-relative directory path')));
  });
}

test('Given paths.lessons docs/contributing/lessons, when validateManifest runs, then no paths.lessons error is raised', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { lessons: 'docs/contributing/lessons' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.ok(!result.errors.some(e => e.includes('paths.lessons')));
});

test('Given paths.lessons as an empty string, when validateManifest runs, then the error says it must be a repo-relative directory path', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { lessons: '' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('paths.lessons must be a repo-relative directory path')));
});

test('Given paths.lessons as a number, when validateManifest runs, then the error says it must be a repo-relative directory path', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { lessons: 42 } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes('paths.lessons must be a repo-relative directory path')));
});

test('Given paths.lessons as a relative directory, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { paths: { lessons: 'docs/lessons' } },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

for (const [label, lessons] of [['a string', 'text'], ['null', null]]) {
  test(`Given lessons as ${label}, when validateManifest runs, then the only error says lessons must be an object`, () => {
    const sut = validateManifest;

    const result = sut(
      { lessons },
      { fileExists: ALWAYS_EXISTS },
    );

    assert.deepEqual(result.errors, ['lessons must be an object { max_injected }']);
  });
}

test('Given an empty lessons object, when validateManifest runs, then ok:true', () => {
  const sut = validateManifest;

  const result = sut(
    { lessons: {} },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true, `expected ok but got: ${JSON.stringify(result.errors)}`);
});

const REFERENCE_PROBLEM = 'reference must be a non-empty one-line string of visible characters and plain spaces, such as "git 2.56.1"';

test('Given a reference naming a tool and its version, when validateManifest runs, then ok:true with no error', () => {
  const sut = validateManifest;

  const result = sut(
    { reference: 'git 2.56.1' },
    { fileExists: ALWAYS_EXISTS },
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

for (const [label, reference] of [
  ['a number', 2.56],
  ['null', null],
  ['a list', ['git']],
  ['an object', { name: 'git' }],
  ['empty', ''],
  ['three blanks', '   '],
  ['a text with an inner line feed', 'git\n2.56.1'],
  ['a text with a trailing line feed', 'git 2.56.1\n'],
  ['a text with a tab', 'git\t2.56.1'],
  ['a text with a line separator', 'git\u20282.56.1'],
  ['a text with a paragraph separator', 'git\u20292.56.1'],
]) {
  test(`Given reference as ${label}, when validateManifest runs, then the only error says what the text may hold`, () => {
    const sut = validateManifest;

    const result = sut(
      { reference },
      { fileExists: ALWAYS_EXISTS },
    );

    assert.deepEqual(result.errors, [REFERENCE_PROBLEM]);
  });
}

const VISIBLE_REFERENCES = [
  ['accents', 'éditeur 2'], ['a decomposed accent', 'e\u0301diteur 2'], ['another script', '編集 2.1'],
  ['an astral symbol', 'git \u{1F680}'], ['quotes and signs', '"git" <2.56.1> + (lfs) #1'],
];
for (const [label, reference] of VISIBLE_REFERENCES) {
  test(`Given a reference with ${label}, when validateManifest runs, then it is accepted`, () => {
    const sut = validateManifest;

    const result = sut({ reference }, { fileExists: ALWAYS_EXISTS });

    assert.deepEqual(result.errors, []);
  });
}

// One row per way a character reaches the agent and not the reader.
const HIDDEN_CHARACTERS = [
  ['a zero-width space', '\u200B'],
  ['a right-to-left override', '\u202E'],
  ['a bidi isolate', '\u2066'],
  ['a soft hyphen', '\u00AD'],
  ['a tag character', '\u{E0041}'],
  ['a variation selector', '\uFE0F'],
  ['a Hangul filler', '\u3164'],
  ['a lone surrogate', '\uD800'],
  ['a private-use character', '\uE000'],
  ['an unassigned character', '\uFFFF'],
  ['a no-break space', '\u00A0'],
  ['an ideographic space', '\u3000'],
  ['a blank Braille cell', '\u2800'],
  ['a null notehead', '\u{1D159}'],
  ['a blank hieroglyph', '\u{13441}'],
  ['a half-blank hieroglyph', '\u{13442}'],
];
for (const [label, hidden] of HIDDEN_CHARACTERS) {
  for (const [place, reference] of [['alone', hidden], ['inside a text', `git ${hidden}2.56.1`]]) {
    test(`Given a reference that holds ${label} ${place}, when validateManifest runs, then it is refused`, () => {
      const sut = validateManifest;

      const result = sut({ reference }, { fileExists: ALWAYS_EXISTS });

      assert.deepEqual(result.errors, [REFERENCE_PROBLEM]);
    });
  }
}

const REFERENCE_SEED = 20261228;
const REFERENCE_SAMPLES = 2000;
const HIDDEN_RANGES = [[0x00, 0x1F], [0x7F, 0xA0], [0x2000, 0x200F], [0x2028, 0x202F], [0x205F, 0x206F],
  [0xD800, 0xDFFF], [0xE000, 0xF8FF], [0xFE00, 0xFE0F], [0xE0000, 0xE0FFF]];
const VISIBLE_TEXTS = ['git', '2.56.1', ' ', 'é', '編', '\u{1F680}', '-', '(', '"'];

test('Given random visible texts, when one hidden character lands in each, then the text alone is accepted and the mixed one is refused', () => {
  const random = seeded(REFERENCE_SEED);
  const drawHidden = () => {
    const [first, last] = oneOf(HIDDEN_RANGES, random);
    return String.fromCodePoint(first + Math.floor(random() * (last - first + 1)));
  };
  const drawText = () => `git${Array.from({ length: Math.floor(random() * 6) }, () => oneOf(VISIBLE_TEXTS, random)).join('')}`;
  const cases = Array.from({ length: REFERENCE_SAMPLES }, () => ({ before: drawText(), hidden: drawHidden(), after: drawText() }));
  const sut = (reference) => validateManifest({ reference }, { fileExists: ALWAYS_EXISTS }).ok;

  const result = cases.filter(({ before, hidden, after }) => !sut(before + after) || sut(before + hidden + after));

  assert.deepEqual(result.map((wrong) => JSON.stringify(wrong)), []);
});
