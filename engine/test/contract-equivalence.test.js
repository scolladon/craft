import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { assembleContract } from '../src/contract.js';
import { parsePipeline } from '../src/descriptor.js';
import { CORE_MARKERS, hasCI } from '../test-helpers/contract-markers.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dir, '..', '..');
const contractsDir = join(repoRoot, 'contracts');

function readFragment(name) {
  return readFileSync(join(contractsDir, `${name}.md`), 'utf8');
}

const FRAGMENTS = {
  core:           readFragment('core'),
  producer:       readFragment('producer'),
  construction:   readFragment('construction'),
  'harness-read': readFragment('harness-read'),
  'harness-exec': readFragment('harness-exec'),
  delivery:       readFragment('delivery'),
  refinement:     readFragment('refinement'),
  escalation:     readFragment('escalation'),
};

const DESCRIPTORS = parsePipeline(
  readFileSync(join(repoRoot, 'pipeline', 'default.yml'), 'utf8'),
);

// Markers specific to each bundle.
const PHASE_EXPECTATIONS = {
  producer:       ['template', 'Decision-candidates', 'convergence', 'mktemp'],
  construction:   ['RED→GREEN→REFACTOR', 'atomic commit', 'sut', 'passes on its first run is confirmed passing for its stated reason', 'fails on its first run is a RED: when its GREEN lies inside the part, write it', 'not a blocker', 'When its GREEN lies outside the part, it is a blocker', "leave that file and the GUARD's check unchanged"],
  'harness-read': ['Read-only', 'findings', 'Zero findings'],
  'harness-exec': ['triages', 'Never weaken', 'change-scoped'],
  delivery:       ['traceable', 'listed targets', 'synthesis records'],
  refinement:     ['Behavior-preserving', 'mechanically', 'refactor('],
  escalation:     ['Escalation test: a choice goes to the owner only when'],
};

function linesOf(text) {
  return text.split('\n').filter(l => l.trim() !== '');
}

function diffLines(a, b) {
  const aLines = linesOf(a);
  const bLines = linesOf(b);
  const maxLen = Math.max(aLines.length, bLines.length);
  const diffs = [];
  for (let i = 0; i < maxLen; i++) {
    if (aLines[i] !== bLines[i]) {
      diffs.push({ index: i, a: aLines[i], b: bLines[i] });
    }
  }
  return diffs;
}

// The two agent-mode carve-out line fragments proven below: the only lines
// that may legitimately differ between execution modes. Any binding that
// reuses agent-mode assembly (rather than authoring its own variant text)
// must never introduce a third differing line.
const AGENT_CARVE_OUT_ARTIFACT_HANDOFF = 'the agent commit is the handoff';
const AGENT_CARVE_OUT_MODEL_RESOLUTION = 'the role model resolved';
const AGENT_CARVE_OUT_FRAGMENTS = [
  AGENT_CARVE_OUT_ARTIFACT_HANDOFF,
  AGENT_CARVE_OUT_MODEL_RESOLUTION,
];

// ─── per-descriptor marker checks ────────────────────────────────────────────

for (const descriptor of DESCRIPTORS) {
  test(`Given descriptor "${descriptor.id}", when assembled in agent mode, then core markers are all present`, () => {
    const sut = assembleContract;

    const result = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });

    for (const marker of CORE_MARKERS) {
      assert.ok(
        hasCI(result, marker),
        `Descriptor "${descriptor.id}": core marker "${marker}" missing from assembled block`,
      );
    }
  });

  for (const bundleName of descriptor.contract) {
    test(`Given descriptor "${descriptor.id}" with bundle "${bundleName}", when assembled in agent mode, then bundle markers are all present`, () => {
      const expectations = PHASE_EXPECTATIONS[bundleName];
      assert.ok(
        expectations,
        `No marker expectations defined for bundle "${bundleName}" — add them to PHASE_EXPECTATIONS`,
      );

      const sut = assembleContract;

      const result = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });

      for (const marker of expectations) {
        assert.ok(
          hasCI(result, marker),
          `Descriptor "${descriptor.id}" bundle "${bundleName}": marker "${marker}" missing`,
        );
      }
    });
  }

  // Inline diff: exactly two lines change (the carve-outs)
  test(`Given descriptor "${descriptor.id}", when assembled agent vs inline, then exactly two lines differ`, () => {
    const sut = assembleContract;

    const agentBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });
    const inlineBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'inline' });

    const diffs = diffLines(agentBlock, inlineBlock);

    assert.equal(
      diffs.length,
      2,
      `Descriptor "${descriptor.id}": expected exactly 2 lines to differ between agent and inline, got ${diffs.length}: ${JSON.stringify(diffs)}`,
    );

    const inlineLines = diffs.map(d => d.b);
    const agentLines = diffs.map(d => d.a);

    assert.ok(
      inlineLines.some(l => l.includes('the commit is the handoff (no agent context to lose)')),
      `Descriptor "${descriptor.id}": inline artifact-handoff carve-out line missing`,
    );
    assert.ok(
      inlineLines.some(l => l.includes('the session model')),
      `Descriptor "${descriptor.id}": inline model carve-out line missing`,
    );
    assert.ok(
      agentLines.some(l => l.includes(AGENT_CARVE_OUT_ARTIFACT_HANDOFF)),
      `Descriptor "${descriptor.id}": agent artifact-handoff line must be one of the two that changed`,
    );
    assert.ok(
      agentLines.some(l => l.includes(AGENT_CARVE_OUT_MODEL_RESOLUTION)),
      `Descriptor "${descriptor.id}": agent model line must be one of the two that changed`,
    );
  });

  // Opencode-binding fidelity: the opencode subagent binding reuses agent-mode
  // assembly outright — assembleContract has NO binding dimension. Passing an
  // opencode binding hint must be ignored (produce the same block as plain
  // agent mode); if a future change ever keys a variant off a binding, this trips.
  test(`Given an opencode binding hint on descriptor "${descriptor.id}", when assembled, then it is ignored and the block equals plain agent-mode assembly`, () => {
    const sut = assembleContract;

    const agentModeBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });
    const opencodeHintedBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent', binding: 'opencode' });

    const diffs = diffLines(opencodeHintedBlock, agentModeBlock);

    assert.equal(
      diffs.length,
      0,
      `Descriptor "${descriptor.id}": a binding hint must not introduce a variant — the opencode binding reuses agent-mode assembly, got ${JSON.stringify(diffs)}`,
    );
  });

  // Copilot-binding fidelity: the Copilot binding reuses agent-mode assembly
  // outright — assembleContract has NO binding dimension. Passing a copilot
  // binding hint must be ignored (produce the same block as plain agent
  // mode); if a future change ever keys a variant off a binding, this trips.
  test(`Given a copilot binding hint on descriptor "${descriptor.id}", when assembled, then it is ignored and the block equals plain agent-mode assembly`, () => {
    const sut = assembleContract;

    const agentModeBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });
    const copilotHintedBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent', binding: 'copilot' });

    const diffs = diffLines(copilotHintedBlock, agentModeBlock);

    assert.equal(
      diffs.length,
      0,
      `Descriptor "${descriptor.id}": a binding hint must not introduce a variant — the copilot binding reuses agent-mode assembly, got ${JSON.stringify(diffs)}`,
    );
  });

  // Re-anchors the agent-vs-inline diff under the binding-fidelity concern
  // shared by every binding (opencode/copilot/pi): the two carve-out lines are
  // the ONLY binding-nameable slots. If a future change ever authors a
  // binding-specific variant (a third differing line), the diff set grows past
  // this confinement and trips the assertion. Binding-agnostic on purpose — no
  // binding hint is passed, since none of the per-binding hint tests above vary
  // this assertion; asserting it once per binding name killed no extra mutant.
  test(`Given descriptor "${descriptor.id}", when the carve-out set is checked, then the agent-vs-inline diff is confined to the two known carve-out lines`, () => {
    const sut = assembleContract;

    const agentBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });
    const inlineBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'inline' });

    const diffs = diffLines(agentBlock, inlineBlock);

    assert.equal(
      diffs.length,
      2,
      `Descriptor "${descriptor.id}": carve-out set must contain exactly the two known lines, got ${JSON.stringify(diffs)}`,
    );
    assert.ok(
      diffs.every(d => AGENT_CARVE_OUT_FRAGMENTS.some(fragment => d.a?.includes(fragment))),
      `Descriptor "${descriptor.id}": every differing line must be one of the two carve-out fragments, got ${JSON.stringify(diffs)}`,
    );
  });

  // Pi-binding fidelity: the pi binding reuses agent-mode assembly outright —
  // assembleContract has NO binding dimension. Passing a pi binding hint must
  // be ignored (produce the same block as plain agent mode); if a future
  // change ever keys a variant off a binding, this trips.
  test(`Given a pi binding hint on descriptor "${descriptor.id}", when assembled, then it is ignored and the block equals plain agent-mode assembly`, () => {
    const sut = assembleContract;

    const agentModeBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });
    const piHintedBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent', binding: 'pi' });

    const diffs = diffLines(piHintedBlock, agentModeBlock);

    assert.equal(
      diffs.length,
      0,
      `Descriptor "${descriptor.id}": a binding hint must not introduce a variant — the pi binding reuses agent-mode assembly, got ${JSON.stringify(diffs)}`,
    );
  });

  // Codex-binding fidelity: codex is agent-mode with real subagents, taking
  // the same carve-outs as claude/opencode/copilot — assembleContract has NO
  // binding dimension. Passing a codex binding hint must be ignored (produce
  // the same block as plain agent mode); if a future change ever keys a
  // variant off a binding, this trips.
  test(`Given a codex binding hint on descriptor "${descriptor.id}", when assembled, then it is ignored and the block equals plain agent-mode assembly`, () => {
    const sut = assembleContract;

    const agentModeBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });
    const codexHintedBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent', binding: 'codex' });

    const diffs = diffLines(codexHintedBlock, agentModeBlock);

    assert.equal(
      diffs.length,
      0,
      `Descriptor "${descriptor.id}": a binding hint must not introduce a variant — the codex binding reuses agent-mode assembly, got ${JSON.stringify(diffs)}`,
    );
  });
}

// ─── harness-exec cost-rule narrowing ───────────────────────────────────────
// The token-cost half of harness-exec's old line 4 promoted into core's
// "Output digest" line; harness-exec must not duplicate it — only the
// untrusted-DATA and orchestrator hand-off clauses stay bundle-local.

test('Given the validation descriptor, when assembled, then the harness-exec bundle no longer instructs where output is written while core still does', () => {
  const descriptor = DESCRIPTORS.find(d => d.id === 'validation');
  const sut = assembleContract;

  const result = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });

  assert.ok(
    !result.includes('Technique output goes to a file'),
    'harness-exec bundle must no longer instruct where technique output is written',
  );
  assert.ok(
    hasCI(result, 'Output digest'),
    'core "Output digest" marker must still be present in the assembled block',
  );
});

// ─── core git-safety invariant: must survive both execution modes ─────────
// The per-descriptor CORE_MARKERS loop above runs agent mode only. This pin
// guards against a future carve-out silently dropping the marker from the
// inline variant.

test('Given the core git-safety invariant, when a descriptor is assembled in agent and inline mode, then the repo-wide git-state line is present in both', () => {
  const descriptor = DESCRIPTORS.find(d => d.id === 'planning');
  const sut = assembleContract;

  const agentBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });
  const inlineBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'inline' });

  assert.ok(
    hasCI(agentBlock, 'repo-wide git state'),
    'Descriptor "planning": repo-wide git-state marker missing from agent-mode assembly',
  );
  assert.ok(
    hasCI(inlineBlock, 'repo-wide git state'),
    'Descriptor "planning": repo-wide git-state marker missing from inline-mode assembly',
  );
});

// ─── core commit-form line: must survive both execution modes ─────────────

test('Given the core commit-form line, when a descriptor is assembled in agent and inline mode, then the commit-form line is present in both', () => {
  const descriptor = DESCRIPTORS.find(d => d.id === 'planning');
  const sut = assembleContract;

  const agentBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });
  const inlineBlock = sut(descriptor, {}, FRAGMENTS, { execution: 'inline' });

  assert.ok(
    hasCI(agentBlock, 'commit form'),
    'Descriptor "planning": commit-form marker missing from agent-mode assembly',
  );
  assert.ok(
    hasCI(inlineBlock, 'commit form'),
    'Descriptor "planning": commit-form marker missing from inline-mode assembly',
  );
});

test('Given the core commit-form line, when a descriptor is assembled, then it teaches the file fallback and forbids the heredoc idiom', () => {
  const descriptor = DESCRIPTORS.find(d => d.id === 'planning');
  const sut = assembleContract;

  const result = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });

  assert.ok(hasCI(result, 'git commit -F <file>'), 'Descriptor "planning": commit-form line lost its -F fallback');
  assert.ok(hasCI(result, `Never -m "$(cat <<'EOF'`), 'Descriptor "planning": commit-form line lost its heredoc-idiom ban');
});

// ─── construction GUARD phrase: exact casing ──────────────────────────────
// The behavioural eval matches this phrase in the spawn prompt with a
// case-sensitive pattern, so the case-insensitive marker loop cannot guard it.

const CONSTRUCTION_GUARD_PHRASE = 'confirmed passing for its stated reason';

test('Given the implementation descriptor, when assembled in agent mode, then the construction GUARD phrase appears with its exact casing', () => {
  const descriptor = DESCRIPTORS.find(d => d.id === 'implementation');
  const sut = assembleContract;

  const result = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });

  assert.ok(
    result.includes(CONSTRUCTION_GUARD_PHRASE),
    `Descriptor "implementation": "${CONSTRUCTION_GUARD_PHRASE}" missing with its exact casing`,
  );
});

// ─── escalation test: delivered to the phases that decide ─────────────────

const ESCALATION_MARKER = 'Escalation test: a choice goes to the owner only when';

for (const id of ['requirements', 'design', 'decisions']) {
  for (const execution of ['agent', 'inline']) {
    test(`Given the ${id} descriptor, when assembled in ${execution} mode, then the block holds the escalation test`, () => {
      const descriptor = DESCRIPTORS.find(d => d.id === id);
      const sut = assembleContract;

      const result = sut(descriptor, {}, FRAGMENTS, { execution });

      assert.ok(result.includes(ESCALATION_MARKER), `Descriptor "${id}": escalation test missing`);
    });
  }
}

test('Given the design descriptor, when assembled, then the escalation test sits after the producer lines and before the retrieval note', () => {
  const descriptor = DESCRIPTORS.find(d => d.id === 'design');
  const sut = assembleContract;

  const result = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });

  const lastProducerLine = result.indexOf('State-mutating probes');
  const escalation = result.indexOf(ESCALATION_MARKER);
  const retrieval = result.indexOf('retrieval:');
  assert.ok(
    lastProducerLine >= 0 && lastProducerLine < escalation && escalation < retrieval,
    `Descriptor "design": unexpected order ${JSON.stringify({ lastProducerLine, escalation, retrieval })}`,
  );
});

test('Given the planning descriptor, when assembled, then the block does not hold the escalation test', () => {
  const descriptor = DESCRIPTORS.find(d => d.id === 'planning');
  const sut = assembleContract;

  const result = sut(descriptor, {}, FRAGMENTS, { execution: 'agent' });

  assert.ok(!result.includes(ESCALATION_MARKER), 'Descriptor "planning": escalation test must not be delivered');
});
