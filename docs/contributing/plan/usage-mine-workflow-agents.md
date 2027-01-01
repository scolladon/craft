# Plan — count workflow agents in the metrics miner

> Source: design doc `docs/contributing/design/usage-mine-workflow-agents.md` · Rulings `R-959, R-960, R-961, R-962, R-963, R-964, R-965, R-966, R-967`
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.

```
Part 1  the walk    discover() also finds subagents/workflows/<dir>/agent-*.jsonl
   |                shared pages: telemetry.md, CHANGELOG.md
   v
Part 2  the count   emit-metrics prints how many sub-agent directories it could not list
```

The parts run in sequence on one tree, because both edit the telemetry page and the changelog. They are
separate because they are two behaviours in two modules, each with its own red test: neither needs the other.
Neither part adds an export. Every new function and constant is **internal** to its module, so no
public-surface gate applies. Each part is two red runs at most, far under 100 tool calls.

Rules for both parts:

- Test titles read Given / when / then. A test body is Arrange, Act, Assert, split by blank lines, and the
  code under test is called through a `sut` variable.
- No ruling id, part number or backlog number in source or test. The telemetry page may cite rulings: it
  already does.
- No transcript, real session id or home path in a fixture. All data below is made by hand.
- Use the Write or Edit tool for files: a shell write in this worktree can fail in the sandbox.
- Line numbers are those of the tree before Part 1. Find the quoted text, not the number.

## Part 1 — the walk finds the agents of a workflow

### Context

| File | What changes |
|---|---|
| `engine/src/observability/adapters/claude/discovery.js` | `discover` is split into small functions, and a third path is walked |
| `engine/test/telemetry-claude-discovery.test.js` | three new tests at the end, one section title |
| `engine/test/usage-mine-main.test.js` | two new tests, and `makeClaudeProjectFixture` gains `workflowAgents` |
| `docs/contributing/specs/telemetry.md` | two passages that say "two-level" |
| `CHANGELOG.md` | one line under a new Fixed heading in Unreleased |

Problem. `discover` lists the direct children of a session's subagents folder only. The agents that a
workflow starts sit two levels lower, so the miner leaves out their cost and says nothing.

```
<root>/*.jsonl                                             main       found today
<root>/<session>/subagents/agent-*.jsonl                   subagent   found today
<root>/<session>/subagents/workflows/<dir>/agent-*.jsonl   subagent   MISSED today
<root>/<session>/subagents/workflows/<dir>/journal.jsonl   no token count, left out by the agent- prefix
<root>/<session>/subagents/model-calls/                    no agent transcript, never entered
```

Signature, unchanged: `export function discover({ listDir, readText })` returns
`{ entries: [{ relPath, context }], unreadable }`. `listDir(relPath)` returns the names, or `null` when it
could not list. `readText(relPath)` returns the text or `null`. Neither throws. `context` is
`{ sourceKind: 'main' }` or `{ sourceKind: 'subagent', agentType }`. A workflow agent keeps
`sourceKind: 'subagent'`: both consumers test that exact value.

What counts as unreadable:

| Case | Entries | unreadable |
|---|---|---|
| no workflows child, or an empty one, or a child of it with no agent | the others | 0 |
| workflows is named and cannot be listed | direct agents kept | +1 |
| a child of workflows cannot be listed, whatever its name | its siblings kept | +1 each |

Order inside a session: direct agents first, then the workflow directories, each sorted by name.

`parseAgentType` and `AGENT_TYPE_PATTERN` do not change. The callers (usage-mine-main.js and
metrics-emit-main.js, same observability folder) do not change in this part.

Helpers that exist:

- `makePorts({ dirs, files })`, top of the discovery test file. `dirs` maps a relative path to its names; a
  path that is absent lists as `null`. `files` maps a path to its text.
- In the miner test file: `makeIo(overrides)`, `makeTmp(prefix)`,
  `subagentAssistantLine({ sessionId, timestamp, input, output })` and
  `makeClaudeProjectFixture({ sessionId, mainLines, subagents })`, which returns
  `{ projectsRoot, transcriptDir, sessionId }`. Each agent is `{ id, lines, sidecar }`. `main(argv, io)`
  writes report.json in `repoRoot`.
- `OPENCODE_FIXTURES_ROOT` in the miner test file is the whole fixtures folder, despite its name. The
  committed project tree is telemetry/projects/proj below it: one session, no workflow.

### TDD steps

**Step 1. GUARD, test 4.** It passes on arrival: the committed tree has no workflow, and its figures are
those of today. It must stay green after the change. Insert it in the miner test file just before the
section comment that starts with `// ─── Zero-arg read root`.

```js
test('Given the committed project tree with no workflow, when main runs, then its groups and totals are the pinned ones', async () => {
  const sut = main;
  const projectsRoot = join(OPENCODE_FIXTURES_ROOT, 'telemetry', 'projects');
  const repoRoot = makeTmp('repo-');
  const io = makeIo({ projectsRoot, repoRoot });

  const result = await sut(['--dir', join(projectsRoot, 'proj')], io);

  assert.equal(result, 0, `stderr: ${io.stderr.joined()}`);
  const report = JSON.parse(readFileSync(join(repoRoot, 'report.json'), 'utf8'));
  const groups = report.runs.flatMap((run) => run.groups);
  assert.deepEqual(groups.map(({ role, phase, cost }) => [role, phase, cost.relative]), [
    ['designer', 'design', 69],
    [null, null, 31],
    ['main-loop', null, 280],
  ]);
  assert.equal(io.stderr.joined().includes('unreadable'), false);
});
```

**Step 2. RED, tests 1, 2 and 3.** Append them to the discovery test file. In the same file, change the
words `the pinned two-level shape` of section title 1 to `the pinned shape`.

| Test | Why it fails now |
|---|---|
| 1 | `discover` never lists workflows: it returns `agent-1` only, not four entries |
| 2 | the workflows child is skipped by its name: unreadable is 0, not 1 |
| 3 | same: no entry and 0, not one entry and 2 |

```js
// ── 14. the agents of a workflow ──────────────────────────────────────────

test('Given a session with a direct agent and agents in two workflow directories, when discover runs, then all are returned as sub-agent entries, direct first', () => {
  const ports = makePorts({
    dirs: {
      '': ['sess-a'],
      'sess-a': ['subagents'],
      'sess-a/subagents': ['workflows', 'model-calls', 'agent-1.jsonl', 'agent-1.meta.json'],
      'sess-a/subagents/model-calls': ['agent-9.jsonl'],
      'sess-a/subagents/workflows': ['wf_b', 'wf_a'],
      'sess-a/subagents/workflows/wf_a': ['journal.jsonl', 'agent-3.jsonl', 'agent-2.jsonl', 'agent-2.meta.json'],
      'sess-a/subagents/workflows/wf_b': ['agent-4.jsonl'],
    },
    files: {
      'sess-a/subagents/agent-1.meta.json': '{"agentType":"craft:designer"}',
      'sess-a/subagents/workflows/wf_a/agent-2.meta.json': '{"agentType":"workflow-subagent"}',
    },
  });
  const sut = discover;

  const result = sut(ports);

  assert.deepEqual(result, {
    entries: [
      {
        relPath: 'sess-a/subagents/agent-1.jsonl',
        context: { sourceKind: 'subagent', agentType: 'craft:designer' },
      },
      {
        relPath: 'sess-a/subagents/workflows/wf_a/agent-2.jsonl',
        context: { sourceKind: 'subagent', agentType: 'workflow-subagent' },
      },
      {
        relPath: 'sess-a/subagents/workflows/wf_a/agent-3.jsonl',
        context: { sourceKind: 'subagent', agentType: null },
      },
      {
        relPath: 'sess-a/subagents/workflows/wf_b/agent-4.jsonl',
        context: { sourceKind: 'subagent', agentType: null },
      },
    ],
    unreadable: 0,
  });
});

test('Given a workflows child that is named and cannot be listed, when discover runs, then the direct agent is kept and unreadable is 1', () => {
  const ports = makePorts({
    dirs: {
      '': ['sess-a'],
      'sess-a': ['subagents'],
      'sess-a/subagents': ['agent-1.jsonl', 'workflows'],
    },
  });
  const sut = discover;

  const result = sut(ports);

  assert.deepEqual(result, {
    entries: [{ relPath: 'sess-a/subagents/agent-1.jsonl', context: { sourceKind: 'subagent', agentType: null } }],
    unreadable: 1,
  });
});

test('Given three workflow directories of which two cannot be listed, when discover runs, then the third is kept and unreadable is 2', () => {
  const ports = makePorts({
    dirs: {
      '': ['sess-a'],
      'sess-a': ['subagents'],
      'sess-a/subagents': ['workflows'],
      'sess-a/subagents/workflows': ['wf_a', 'wf_b', 'wf_c'],
      'sess-a/subagents/workflows/wf_b': ['agent-1.jsonl'],
    },
  });
  const sut = discover;

  const result = sut(ports);

  assert.deepEqual(result, {
    entries: [
      {
        relPath: 'sess-a/subagents/workflows/wf_b/agent-1.jsonl',
        context: { sourceKind: 'subagent', agentType: null },
      },
    ],
    unreadable: 2,
  });
});
```

`model-calls` holds an `agent-` file on purpose: a walk that enters any directory must fail test 1.

**Step 3. RED, test 5.** In the miner test file, replace the whole JSDoc and body of
`makeClaudeProjectFixture` by this block. The write loop moves to one helper that both folders use.

```js
/**
 * Build a claude project tree: <root>/proj/<sessionId>.jsonl (main-loop), its
 * direct agents in <root>/proj/<sessionId>/subagents/, and its workflow agents
 * in subagents/workflows/wf_1/. An agent is agent-<id>.jsonl (+ sidecar).
 * Returns { projectsRoot, transcriptDir } — transcriptDir is the project dir,
 * exactly what --dir points a discovery walk's root listing at.
 */
function makeClaudeProjectFixture({ sessionId = 'sess-x', mainLines = [], subagents = [], workflowAgents = [] } = {}) {
  const projectsRoot = makeTmp('projects-');
  const transcriptDir = join(projectsRoot, 'proj');
  mkdirSync(transcriptDir);
  if (mainLines.length) {
    writeFileSync(join(transcriptDir, `${sessionId}.jsonl`), mainLines.join('\n') + '\n', 'utf8');
  }
  const subagentsDir = join(transcriptDir, sessionId, 'subagents');
  writeAgents(subagentsDir, subagents);
  writeAgents(join(subagentsDir, 'workflows', 'wf_1'), workflowAgents);
  return { projectsRoot, transcriptDir, sessionId };
}

function writeAgents(dir, agents) {
  if (!agents.length) return;
  mkdirSync(dir, { recursive: true });
  for (const { id, lines, sidecar } of agents) {
    writeFileSync(join(dir, `agent-${id}.jsonl`), lines.join('\n') + '\n', 'utf8');
    if (sidecar !== undefined) writeFileSync(join(dir, `agent-${id}.meta.json`), sidecar, 'utf8');
  }
}
```

Then add test 5 right after test 4. It fails now because no agent is found: `main` reports no transcript,
so the report holds no group.

```js
test('Given a session whose agents all ran in a workflow, when main runs, then each counts in the session and only the craft role gets a phase row', async () => {
  const sut = main;
  const sessionId = 'sess-workflow';
  const { projectsRoot, transcriptDir } = makeClaudeProjectFixture({
    sessionId,
    workflowAgents: [
      {
        id: '1',
        lines: [subagentAssistantLine({ sessionId, input: 100, output: 10 })],
        sidecar: JSON.stringify({ agentType: 'workflow-subagent' }),
      },
      {
        id: '2',
        lines: [subagentAssistantLine({ sessionId, input: 200, output: 20 })],
        sidecar: JSON.stringify({ agentType: 'craft:reviewer' }),
      },
    ],
  });
  const repoRoot = makeTmp('repo-');
  const io = makeIo({ projectsRoot, repoRoot });

  const result = await sut(['--dir', transcriptDir], io);

  assert.equal(result, 0, `stderr: ${io.stderr.joined()}`);
  const { runs } = JSON.parse(readFileSync(join(repoRoot, 'report.json'), 'utf8'));
  const groupByRole = Object.fromEntries(
    runs.flatMap((run) => run.groups).map(({ role, phase, tokens }) => [role, { phase, input: tokens.input, output: tokens.output }]),
  );
  assert.deepEqual(groupByRole, {
    'workflow-subagent': { phase: null, input: 100, output: 10 },
    reviewer: { phase: 'review', input: 200, output: 20 },
  });
  assert.deepEqual(runs.flatMap((run) => run.phaseTurns).map(({ phase }) => phase), ['review']);
});
```

Run both test files. Expect exactly four failures: tests 1, 2, 3 and 5.

**Step 4. GREEN.** In `discovery.js`, three edits.

Edit A. Replace the module docblock (the first comment, lines 1 to 27) by this one.

```js
/**
 * Claude transcript discovery: walks the pinned projects-root shape and labels
 * each sub-agent transcript from its sidecar.
 *
 *   <root>/*.jsonl                                            main-loop transcripts
 *   <root>/<sessionId>/subagents/agent-*.jsonl                sub-agent transcripts
 *   <root>/<sessionId>/subagents/workflows/<dir>/agent-*.jsonl
 *                                                             transcripts of the agents a workflow started
 *   agent-*.meta.json, next to each agent transcript          sidecar carrying agentType
 *
 * The walk is pinned to exactly this shape rather than a generic recursive
 * descent. A `memory/` directory already sits in the real projects root and
 * upstream may add more; a generic walk would descend into anything it finds
 * and hand the parser files whose shape it has never seen. Gating on the
 * literal `subagents` and `workflows` child names and the `agent-` prefix means
 * an upstream layout change breaks discovery loudly — nothing matches, nothing
 * emits — instead of degrading silently by feeding the parser the wrong bytes.
 *
 * This module performs no I/O of its own: `listDir` and `readText` are
 * injected ports, already resolved and containment-checked by the front
 * door. That keeps discovery unit-testable against fakes with zero
 * filesystem, and keeps containment un-bypassable by adapter code even in
 * principle — this module never holds a path outside the ports it receives.
 *
 * The sidecar's `agentType` is the only field taken from it; every other
 * field (for example `description`, `toolUseId`, `spawnDepth`, `model`) is
 * read and discarded at this boundary and never reaches a `context`, so it can
 * never leak into a report.
 */
```

Edit B. Add one constant right after the `SUBAGENTS_DIR` line.

```js
const WORKFLOWS_DIR = 'workflows';
```

Edit C. Replace everything from the JSDoc of `discover` to its closing brace (lines 48 to 110) by this block.
`parseAgentType` and its comments, below it, stay as they are.

```js
const NOTHING_FOUND = Object.freeze({ entries: [], unreadable: 0 });
const UNREADABLE_DIR = Object.freeze({ entries: [], unreadable: 1 });

const inOrder = (names) => [...names].sort();

const merge = (parts) => ({
  entries: parts.flatMap((part) => part.entries),
  unreadable: parts.reduce((total, part) => total + part.unreadable, 0),
});

/**
 * @param {{ listDir: (relPath: string) => string[] | null,
 *           readText: (relPath: string) => string | null }} ports
 *   listDir returns null when it could not list (containment refusal, ENOENT,
 *   EACCES, ENOTDIR) and [] when it listed an empty directory — collapsing
 *   both to [] would make an empty subagents/ (a normal no-op) indistinguishable
 *   from an unlistable one (a counted skip the advisory reporting needs).
 *   Both ports never throw.
 * @returns {{ entries: TranscriptEntry[], unreadable: number }}
 */
export function discover(ports) {
  const names = ports.listDir('');
  if (names === null) return NOTHING_FOUND;
  return merge(inOrder(names).map((name) => discoverRootChild(ports, name)));
}

// A probe that comes back null is the normal negative answer for a name that
// is not a session directory at all (a stray file, something this walk has no
// business in) — not an anomaly, so it is never counted. A listing with no
// `subagents` child refuses memory/ and any other non-session directory BY SHAPE.
function discoverRootChild(ports, name) {
  if (name.endsWith(TRANSCRIPT_SUFFIX)) {
    return { entries: [{ relPath: name, context: { sourceKind: 'main' } }], unreadable: 0 };
  }
  const names = ports.listDir(name);
  if (names === null || !names.includes(SUBAGENTS_DIR)) return NOTHING_FOUND;
  return discoverNamedDir(ports, `${name}/${SUBAGENTS_DIR}`, discoverSubagents);
}

// The directory WAS named in its parent's listing. When it still cannot be
// listed it is an unreadable directory, a stray file, or a symlink whose realpath
// escaped the read root and was refused by containment. Surprising enough to
// count; never followed, never partially trusted.
function discoverNamedDir(ports, dir, discoverNames) {
  const names = ports.listDir(dir);
  return names === null ? UNREADABLE_DIR : discoverNames(ports, dir, inOrder(names));
}

function discoverSubagents(ports, dir, names) {
  const direct = discoverAgents(ports, dir, names);
  if (!names.includes(WORKFLOWS_DIR)) return direct;
  return merge([direct, discoverNamedDir(ports, `${dir}/${WORKFLOWS_DIR}`, discoverWorkflows)]);
}

// Every child is walked, whatever its name: a filter on the name would lose
// agents in silence the day upstream renames the directories.
function discoverWorkflows(ports, dir, names) {
  return merge(names.map((name) => discoverNamedDir(ports, `${dir}/${name}`, discoverAgents)));
}

function discoverAgents(ports, dir, names) {
  return { entries: names.filter(isAgentTranscript).map((name) => agentEntry(ports, dir, name)), unreadable: 0 };
}

function isAgentTranscript(name) {
  return name.startsWith(SUBAGENT_PREFIX) && name.endsWith(TRANSCRIPT_SUFFIX);
}

// The sidecar name is derived from the two named suffix constants, not a
// re-hardcoded literal: isAgentTranscript already confirmed the suffix.
function agentEntry({ readText }, dir, name) {
  const sidecarName = name.slice(0, -TRANSCRIPT_SUFFIX.length) + SIDECAR_SUFFIX;
  const agentType = parseAgentType(readText(`${dir}/${sidecarName}`));
  return { relPath: `${dir}/${name}`, context: { sourceKind: 'subagent', agentType } };
}
```

Run both test files again. Everything passes, test 4 included, with no edit to an existing test.

**Step 5. REFACTOR.** None on the code: it already has its final form. Bring the pages in step.

In `telemetry.md`, replace the bullet that starts with `- **Two-level discovery**` (lines 70 to 75) by:

```md
- **Pinned discovery** (R-962): `engine/src/observability/adapters/claude/discovery.js` exports
  `discover({ listDir, readText }) → { entries, unreadable }`, a walk of three named paths and never
  a generic recursion — `<root>/*.jsonl` (main-loop), `<root>/<sessionId>/subagents/agent-*.jsonl`
  (sub-agent) and `<root>/<sessionId>/subagents/workflows/<dir>/agent-*.jsonl` (an agent that a
  workflow started, labelled and counted like any sub-agent) — that performs no I/O of its own.
  Every child of `workflows/` is walked, whatever its name; a directory inside it is not entered.
  Two neighbours are left out: the `journal.jsonl` of a workflow directory holds no token count, and
  `subagents/model-calls/` holds no agent transcript. `listDir`/`readText` are front-door-owned,
  already realpath-contained ports; `discover` only ever names relative paths, so it holds no
  path-resolution power of its own and is unit-testable against fakes with zero filesystem.
```

In the same page, section "Failure semantics", replace the bullet that starts with
`- The claude binding's two-level discovery` (lines 285 to 289) by:

```md
- The claude binding's pinned discovery adds four more counted-fallback branches, each
  surfaced as its own stderr line and none affecting the exit code: a sub-agent transcript whose
  `agentType` cannot be resolved from its sidecar (unlabelled), a directory that was named and cannot
  be listed (`subagents/`, its `workflows/` child, or any child of `workflows/`; what was listed is
  kept), a discovered path refused by read containment, and a transcript that failed to open
  or parse. Every one degrades to a recorded fallback, never a throw.
```

In `CHANGELOG.md`, the Unreleased section is empty. Put a level-3 heading `Fixed` in it, one blank line
after the Unreleased heading, with this line directly below, then one blank line before the 4.4.0 heading:

```md
- `/craft:metrics` and the run metrics now count the agents that a workflow starts. Their cost was missing from the report, with no warning. A total can go up on the same transcripts.
```

Last check: `git grep -n "two-level" -- engine/src docs/contributing/specs` prints nothing. The words stay in
engine/test/usage-mine.bin.test.js, where they describe the committed fixture and are still true. Dated
designs and plans stay as written.

### Gate

```
(cd engine && node --test test/telemetry-claude-discovery.test.js test/usage-mine-main.test.js test/usage-mine.bin.test.js test/metrics-emit-main.test.js) && bash scripts/static-lints.sh
```

### Commit

`fix(metrics): count the agents that a workflow starts`

Stage the five paths of the Context table by name.

## Part 2 — the emitter says what it could not list

### Context

| File | What changes |
|---|---|
| `engine/src/observability/metrics-emit-main.js` | the count of `discover` is scoped to the session and printed |
| `engine/test/metrics-emit-main.test.js` | five new tests and two helpers, at the end |
| `docs/contributing/specs/telemetry.md` | one paragraph on the advisory lines of the emitter |
| `CHANGELOG.md` | a second line under Fixed in Unreleased |

Problem. `discover` returns `{ entries, unreadable }`: `unreadable` is the number of sub-agent directories
that were named and could not be listed. The miner prints it. The emitter drops it, so its rows can miss
agents with no warning.

`discover` counts for the whole project folder. Printed as it is, the count would warn on a healthy run
because of an older session. So the emitter narrows the root listing that `discover` sees:

```
--session S      root listing: S and S.jsonl    count of S only
no --session     root listing: everything       count of every session, as its rows
```

Functions as they stand, all internal to the module:

- `sessionFilter(sessionId)`: a prefix filter on entries. It is deleted, the narrowed listing replaces it.
- `partitionEntries(parsed, transcriptDir, { readdirSync, readFileSync, containByRealpath })` returns
  `{ subagentEntries, mainEntries }`. It gains `unreadable`.
- `collectTranscripts(parsed, transcriptDir, deps)` returns `{ phasedEvents, compactions }`. It holds the
  `if` that prints the unreadable and refused line.
- `selectMainEntries(entries, parsed)` keeps the session's main transcript by two clauses: its source kind
  and an exact match on its name. The narrowed listing makes the first clause unable to change a result,
  so it goes (Edit D). `streamEntries` and `reportCompactions` stay as they are.
- `makeDiscoveryPorts(transcriptDir, io)`, imported from usage-mine-main.js, returns
  `{ listDir, readText }`. `listDir('')` lists the project folder, or gives `null` when it is absent.

Helpers that exist in the test file: `copyProjFixture()` returns `{ projectsRoot, transcriptDir }`, a
temporary copy of a healthy tree whose session is `sess-a`. `makeIo(overrides)` captures output:
`io.stderr.writes` is the list of writes and `io.stderr.joined()` the whole text. `makeTmp(prefix)` makes a
temporary folder that is removed at the end.

The rows, the stdout and the exit code do not change. The new line holds no path and no session id.

### TDD steps

**Step 1. Add the helpers and the four tests** at the end of the test file. An empty plain file named
`subagents` is the unlistable directory: no permission trick is needed.

| Test | Entry | Why |
|---|---|---|
| 6, one named session | RED | the emitter drops the count: no line, where one with 1 is expected |
| 8, no session | RED | same: no line, where one with 2 is expected |
| 7, healthy session | GUARD | passes now because nothing prints the count. It fails on a count of the whole folder |
| 9, absent folder | GUARD | passes now because `discover` accepts a `null` root listing. It protects that `null` in the narrowed listing |
| 10, a session named like a main transcript | GUARD | passes now. After Edit D it fails with six existing compaction tests when the exact match of `selectMainEntries` is forced true, and alone when the match is loosened to any main transcript of the listing |

`compactedTree()` and `compactionLines(io)` exist in the test file, above its compaction tests.

```js
// ── 21. the sub-agent directories that could not be listed ──

const UNLISTABLE_SESSIONS = ['sess-u', 'sess-u2'];

// A plain file named like the directory is named in its parent and cannot be listed.
function treeWithUnlistableSessions() {
  const { projectsRoot, transcriptDir } = copyProjFixture();
  for (const sessionId of UNLISTABLE_SESSIONS) {
    mkdirSync(join(transcriptDir, sessionId));
    writeFileSync(join(transcriptDir, sessionId, 'subagents'), '', 'utf8');
  }
  return { projectsRoot, transcriptDir, repoRoot: makeTmp('metrics-emit-repo-') };
}

function unlistableLines(io) {
  return io.stderr.writes.filter((write) => write.includes('sub-agent directory'));
}

test('Given a named session whose subagents child cannot be listed, when main runs, then stderr counts that one directory', async () => {
  const sut = main;
  const { projectsRoot, transcriptDir, repoRoot } = treeWithUnlistableSessions();
  const io = makeIo({ projectsRoot, repoRoot });

  const result = await sut(['--run', 'run-x', '--dir', transcriptDir, '--session', 'sess-u'], io);

  assert.equal(result, 0, `stderr: ${io.stderr.joined()}`);
  assert.deepEqual(unlistableLines(io), ['metrics-emit: 1 unreadable sub-agent directory(ies)\n']);
});

test('Given other sessions with an unlistable subagents child, when main runs for a healthy session, then no such line prints', async () => {
  const sut = main;
  const { projectsRoot, transcriptDir, repoRoot } = treeWithUnlistableSessions();
  const io = makeIo({ projectsRoot, repoRoot });

  const result = await sut(['--run', 'run-x', '--dir', transcriptDir, '--session', 'sess-a'], io);

  assert.equal(result, 0, `stderr: ${io.stderr.joined()}`);
  assert.deepEqual(unlistableLines(io), []);
});

test('Given two sessions with an unlistable subagents child and no --session, when main runs, then stderr counts both', async () => {
  const sut = main;
  const { projectsRoot, transcriptDir, repoRoot } = treeWithUnlistableSessions();
  const io = makeIo({ projectsRoot, repoRoot });

  const result = await sut(['--run', 'run-x', '--dir', transcriptDir], io);

  assert.equal(result, 0, `stderr: ${io.stderr.joined()}`);
  assert.deepEqual(unlistableLines(io), ['metrics-emit: 2 unreadable sub-agent directory(ies)\n']);
});

test('Given an absent transcript dir and a --session, when main runs, then it stays an advisory no-op', async () => {
  const sut = main;
  const projectsRoot = makeTmp('metrics-emit-projects-');
  const repoRoot = makeTmp('metrics-emit-repo-');
  const io = makeIo({ projectsRoot, repoRoot });

  const result = await sut(['--run', 'run-x', '--dir', join(projectsRoot, 'absent'), '--session', 'sess-a'], io);

  assert.equal(result, 0, `stderr: ${io.stderr.joined()}`);
  assert.equal(io.stderr.joined(), "metrics-emit: no events found for run 'run-x'\n");
});

// ── 22. a --session that is the file name of a main transcript ──

test('Given a --session that is the file name of a main transcript, when the run-level call runs, then no Compactions line prints', async () => {
  const sut = main;
  const { projectsRoot, transcriptDir, repoRoot } = compactedTree();
  const io = makeIo({ projectsRoot, repoRoot });

  const result = await sut(['--run', 'run-x', '--dir', transcriptDir, '--session', 'sess-c.jsonl'], io);

  assert.equal(result, 0, `stderr: ${io.stderr.joined()}`);
  assert.deepEqual(compactionLines(io), []);
});
```

Run the file. Expect exactly two failures: tests 6 and 8.

**Step 2. GREEN.** In `metrics-emit-main.js`, four edits.

Edit A. Replace the whole `sessionFilter` function by:

```js
// The count of unlistable directories must have the scope of the rows: an older
// session's denied folder must not warn on this one. Exact names, so a session
// whose id merely starts with this one never joins it.
function scopeToSession(ports, session) {
  if (!session) return ports;
  const ownNames = [session, `${session}.jsonl`];
  const listOwnNames = () => ports.listDir('')?.filter((name) => ownNames.includes(name)) ?? null;
  return { ...ports, listDir: (relPath) => (relPath === '' ? listOwnNames() : ports.listDir(relPath)) };
}
```

Edit B. Replace the whole `partitionEntries` function by the block below. Its two "equivalent mutant"
comments go with the code they describe: with the narrowed listing, a dropped `sourceKind` filter would
read the session's main transcript twice, and existing tests catch it.

```js
function partitionEntries(parsed, transcriptDir, { readdirSync, readFileSync, containByRealpath }) {
  const ports = makeDiscoveryPorts(transcriptDir, { readdirSync, readFileSync, containByRealpath });
  const { entries, unreadable } = discover(scopeToSession(ports, parsed.session));
  const subagentEntries = entries.filter((entry) => entry.context.sourceKind === SUBAGENT_SOURCE_KIND);
  return { subagentEntries, mainEntries: selectMainEntries(entries, parsed), unreadable };
}
```

Edit C. Replace the whole `collectTranscripts` function by the block below. The comment above it
("Phase-labelled events only…") must stay directly above `collectTranscripts`, so put `reportUnread` before
that comment.

```js
function reportUnread({ failed, refused, unreadable }, { stderr }) {
  if (failed > 0 || refused > 0) {
    stderr.write(`metrics-emit: ${failed} transcript(s) unreadable, ${refused} refused by containment\n`);
  }
  if (unreadable > 0) stderr.write(`metrics-emit: ${unreadable} unreadable sub-agent directory(ies)\n`);
}
```

```js
async function collectTranscripts(parsed, transcriptDir, deps) {
  const { subagentEntries, mainEntries, unreadable } = partitionEntries(parsed, transcriptDir, deps);
  const subagent = await streamEntries(subagentEntries, parsed, transcriptDir, deps);
  const mainLoop = await streamEntries(mainEntries, parsed, transcriptDir, deps);
  const failed = subagent.failed + mainLoop.failed;
  const refused = subagent.refused + mainLoop.refused;
  reportUnread({ failed, refused, unreadable }, deps);
  return {
    phasedEvents: subagent.events.filter((event) => event.phase !== null),
    compactions: [...subagent.compactions, ...mainLoop.compactions],
  };
}
```

Edit D. In `selectMainEntries`, the listing that `discover` now sees holds the session's own two names
only, so no sub-agent path can equal the name of the main transcript. The source-kind clause can no longer
change a result: remove it, and remove the `MAIN_SOURCE_KIND` constant, which has no other use. The
function's last line becomes:

```js
  return entries.filter((entry) => entry.relPath === mainRelPath);
```

The comment above the function ("Exact relPath, never a prefix…") stays.

Run the file. Everything passes, with no edit to an existing test.

Check Edit D by hand, then undo the check: replace `entry.relPath === mainRelPath` by `true` and run the
file. Expect test 10 to fail, with six existing compaction tests. Restore the line and run the file again:
everything passes.

**Step 3. REFACTOR.** Comments and pages in step.

In the header of `metrics-emit-main.js`, replace the end of the "Exit discipline" paragraph, from
`The other` to `rather than a caller mistake.` (lines 27 to 31), by:

```js
 * 1, one targeted stderr line naming the flag), not a silent no-op. The other
 * four advisory-exit-0 paths (absent transcript dir, unreadable sidecar,
 * unlistable sub-agent directory, zero events) keep the miner's posture: each
 * names a real state of the transcripts (a phase that has not run yet, an
 * unlabelled spawn, a denied folder) rather than a caller mistake.
```

The first line of that block is the present line 27, kept whole up to `The other`.

Replace the two comment lines above `const EXIT_CONFIG_ERROR` by:

```js
// The config errors resolveConfig returns are the only non-zero exits — every other
// path (absent dir, unreadable sidecar, unlistable sub-agent directory, zero events)
// stays advisory.
```

In `telemetry.md`, section "Metrics ledger row", replace the paragraph that starts with
`Unreadable transcripts and transcripts refused by containment are counted` (lines 808 to 810) by:

```md
Unreadable transcripts and transcripts refused by containment are counted, not dropped:
when either count is non-zero the emitter writes one advisory line (`<n>
transcript(s) unreadable, <m> refused by containment`), exit unchanged. A sub-agent
directory that was named and cannot be listed gets a line of its own, with the words of the
miner: `metrics-emit: <n> unreadable sub-agent directory(ies)` (R-967). Its count has the scope
of the rows (R-966): the session that `--session` names, or every session without it. No line
prints at 0, and the line holds no path and no session id.
```

In `CHANGELOG.md`, add this line directly below the one that is already under Fixed in Unreleased:

```md
- The run metrics now warn when a sub-agent folder of the session cannot be read. Its agents were left out of the rows with no warning.
```

Last check: `git grep -n "sessionFilter" -- engine` prints nothing.

### Gate

```
(cd engine && node --test test/metrics-emit-main.test.js test/metrics-emit.bin.test.js) && bash scripts/static-lints.sh
```

### Commit

`fix(metrics): warn when emit-metrics cannot list a sub-agent folder`

Stage the four paths of the Context table by name.
