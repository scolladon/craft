# Design — count workflow agents in the metrics miner

> Brief: the miner does not see the agents that a workflow starts. Their cost is missing from the report, and nothing says so.
> Status: draft → self-reviewed ×3

## Context

```
<project>/<session>/subagents/
  agent-1.jsonl            + agent-1.meta.json      found today
  model-calls/…                                     not an agent, ignored
  workflows/wf_x/
    agent-2.jsonl          + agent-2.meta.json      MISSED today
    journal.jsonl                                   not an agent
```

`discover` (`engine/src/observability/adapters/claude/discovery.js:58-110`) lists the direct children
of `subagents/` only. Two readers go through it:

| Reader | Call | Uses |
|---|---|---|
| `usage-mine`, behind `/craft:metrics` | `usage-mine-main.js:455` | every entry, and `unreadable` |
| `emit-metrics`, the rows of a run | `metrics-emit-main.js:261` | sub-agent entries under `<session>/`; it drops `unreadable` |

The emitter drops the count in silence: when `<session>/subagents` cannot be listed, the miner prints
`1 unreadable sub-agent directory(ies)` and `emit-metrics` prints only `no events found`. This change
widens that refusal path, so it also closes the gap.

Rulings that hold: the walk lives in the claude adapter (R-333), labels come from the sidecar (R-328),
the context is an opaque blob (R-334), the walk is a pinned shape and never a generic recursion (R-335).
The design that set the shape is `docs/contributing/design/usage-miner-subagent-transcripts.md`.

### Pinned: what Claude Code writes

Read on real data, shapes and counts only.

| Fact | Observed |
|---|---|
| Sessions with `subagents/workflows/` in this project | 1, holding one `wf_<id>/` directory |
| Content of `wf_<id>/` | 7 `agent-*.jsonl`, 7 `agent-*.meta.json`, 1 `journal.jsonl`, no directory |
| Agent transcript lines | the shape of a direct agent: `message.usage`, `message.model`, `message.id`, `isSidechain: true` |
| `sessionId` on those lines | the parent session, in 7 of 7 |
| `message.id` shared with the main transcript, a direct agent or another workflow agent | 0 |
| Sidecar `agentType` | `workflow-subagent` ×4, `craft:fixer` ×2, `craft:reviewer` ×1, all accepted by `AGENT_TYPE_PATTERN` |
| `journal.jsonl` | 15 lines, types `launched`, `started`, `result`; no `usage`, no `message` |
| Other directory under `subagents/` | `model-calls/`, in 33 sessions, with no agent transcript |

Two consequences. The run of a workflow agent is its session, with no extra work. No token is counted
twice, because no message id is shared.

## Requirements

1. `discover` returns each `agent-*.jsonl` that sits directly in
   `<session>/subagents/workflows/<dir>/`, labelled from the sidecar next to it.
2. It returns the direct agents as before, in the same order.
3. `journal.jsonl` and `model-calls/` give no entry and no count.
4. A `workflows` child, or a child of it, that was named and cannot be listed adds 1 to `unreadable`.
   What was listed is kept.
5. A session with no workflow gives a byte-identical report.
6. Each function that the change touches is at most 20 lines, with nesting at most 2.
7. No surviving mutant on the changed hunks, or a proven equivalent.
8. `emit-metrics` prints one stderr line with the number of sub-agent directories it could not list, in the
   scope of its rows: the named session, or every session without `--session`. No line at 0. The line holds
   no path and no id. The rows and the exit code do not change.
9. No page states the two-level walk as current behaviour. Dated designs and plans stay as written.

## Design

### The walk

```
<root>/*.jsonl                                         main
<root>/<session>/subagents/agent-*.jsonl               subagent
<root>/<session>/subagents/workflows/<dir>/agent-*.jsonl   subagent   NEW
```

Three named paths, no recursion. `workflows` is matched literally, as `subagents` is. A directory inside
`<dir>/` is not entered. The signature and the result shape do not change:

```
discover({ listDir, readText }) → { entries: [{ relPath, context }], unreadable }
```

`context.sourceKind` stays `'subagent'` for a workflow agent. Both consumers test that exact value: with
any other, `parseLines` reads the transcript as main loop and the emitter drops it.

Entry order: inside a session, direct agents first, then workflow directories, each sorted by name.
`spawnId` is the position of the entry. Only its distinctness is used, so the shift changes no figure.

### Code

`discover` is 52 lines with three levels of nesting. It becomes small functions that each return a
`{ entries, unreadable }` value, merged by one helper. This code was run, see "Evidence".

```js
const WORKFLOWS_DIR = 'workflows';
const NOTHING_FOUND = Object.freeze({ entries: [], unreadable: 0 });
const UNREADABLE_DIR = Object.freeze({ entries: [], unreadable: 1 });

const inOrder = (names) => [...names].sort();

const merge = (parts) => ({
  entries: parts.flatMap((part) => part.entries),
  unreadable: parts.reduce((total, part) => total + part.unreadable, 0),
});

export function discover(ports) {
  const names = ports.listDir('');
  if (names === null) return NOTHING_FOUND;
  return merge(inOrder(names).map((name) => discoverRootChild(ports, name)));
}

function discoverRootChild(ports, name) {
  if (name.endsWith(TRANSCRIPT_SUFFIX)) {
    return { entries: [{ relPath: name, context: { sourceKind: 'main' } }], unreadable: 0 };
  }
  const names = ports.listDir(name);
  if (names === null || !names.includes(SUBAGENTS_DIR)) return NOTHING_FOUND;
  return discoverNamedDir(ports, `${name}/${SUBAGENTS_DIR}`, discoverSubagents);
}

function discoverNamedDir(ports, dir, discoverNames) {
  const names = ports.listDir(dir);
  return names === null ? UNREADABLE_DIR : discoverNames(ports, dir, inOrder(names));
}

function discoverSubagents(ports, dir, names) {
  const direct = discoverAgents(ports, dir, names);
  if (!names.includes(WORKFLOWS_DIR)) return direct;
  return merge([direct, discoverNamedDir(ports, `${dir}/${WORKFLOWS_DIR}`, discoverWorkflows)]);
}

function discoverWorkflows(ports, dir, names) {
  return merge(names.map((name) => discoverNamedDir(ports, `${dir}/${name}`, discoverAgents)));
}

function discoverAgents(ports, dir, names) {
  return { entries: names.filter(isAgentTranscript).map((name) => agentEntry(ports, dir, name)), unreadable: 0 };
}

function isAgentTranscript(name) {
  return name.startsWith(SUBAGENT_PREFIX) && name.endsWith(TRANSCRIPT_SUFFIX);
}

function agentEntry({ readText }, dir, name) {
  const sidecarName = name.slice(0, -TRANSCRIPT_SUFFIX.length) + SIDECAR_SUFFIX;
  const agentType = parseAgentType(readText(`${dir}/${sidecarName}`));
  return { relPath: `${dir}/${name}`, context: { sourceKind: 'subagent', agentType } };
}
```

`parseAgentType` and `AGENT_TYPE_PATTERN` do not change. The comments that say why move with their code:

| Comment today | New home |
|---|---|
| a null probe is the normal answer for a name that is no session directory | `discoverRootChild` |
| `memory/` is refused by shape | `discoverRootChild` |
| a named child that cannot be listed is counted, never followed | `discoverNamedDir` |
| the sidecar name comes from the two suffix constants | `agentEntry` |
| the JSDoc of the ports | `discover` |

### What counts as unreadable

| Case | Entries | `unreadable` |
|---|---|---|
| no `workflows` child | direct agents | 0 |
| `workflows/` is empty, or `<dir>/` is empty or holds only its journal | the others | 0 |
| `workflows` is named and cannot be listed (denied, a symlink, a plain file) | direct agents kept | +1 |
| a child of `workflows/` cannot be listed | its siblings kept | +1 each |
| a transcript has no usable sidecar | entry with `agentType: null` | 0, counted later as unlabelled |

Every child of `workflows/` is probed, whatever its name. The ports return names only, so a stray plain
file there looks like a denied directory and is counted. That is accepted: it costs one advisory line,
and a silent skip is the defect being fixed. The line already fits:
`usage-mine: 1 unreadable sub-agent directory(ies)`. The exit code stays 0.

### The emitter names what it could not list

`discover` returns one count for the whole project folder. Printed as it is, it would warn on a healthy
run because of an older session. So the emitter narrows the root listing that `discover` sees to the two
names of its session. Count and entries then have the same scope, and the walk does not change.

```
--session S      root listing: S, S.jsonl      count of S only
no --session     root listing: everything      count of every session, as its rows
```

In `engine/src/observability/metrics-emit-main.js`:

```js
function scopeToSession(ports, session) {
  if (!session) return ports;
  const ownNames = [session, `${session}.jsonl`];
  const listOwnNames = () => ports.listDir('')?.filter((name) => ownNames.includes(name)) ?? null;
  return { ...ports, listDir: (relPath) => (relPath === '' ? listOwnNames() : ports.listDir(relPath)) };
}

function partitionEntries(parsed, transcriptDir, { readdirSync, readFileSync, containByRealpath }) {
  const ports = makeDiscoveryPorts(transcriptDir, { readdirSync, readFileSync, containByRealpath });
  const { entries, unreadable } = discover(scopeToSession(ports, parsed.session));
  const subagentEntries = entries.filter((entry) => entry.context.sourceKind === SUBAGENT_SOURCE_KIND);
  return { subagentEntries, mainEntries: selectMainEntries(entries, parsed), unreadable };
}

function reportUnread({ failed, refused, unreadable }, { stderr }) {
  if (failed > 0 || refused > 0) {
    stderr.write(`metrics-emit: ${failed} transcript(s) unreadable, ${refused} refused by containment\n`);
  }
  if (unreadable > 0) stderr.write(`metrics-emit: ${unreadable} unreadable sub-agent directory(ies)\n`);
}
```

`collectTranscripts` passes the summed `failed` and `refused`, and `unreadable`, to `reportUnread` in place
of its own `if`. The rest of the module stays.

| Point | Effect |
|---|---|
| `sessionFilter` | deleted: the root listing already holds the named session only |
| the two "equivalent mutant" comments in `partitionEntries` | deleted. Dropping the `sourceKind` filter now makes tests fail: with `--session`, the session's main transcript would be read twice. The optional chaining goes too |
| `selectMainEntries` | keeps its `--phase` test and its exact match on the main transcript. Its `sourceKind` clause goes, with the `MAIN_SOURCE_KIND` constant: in the narrowed listing, no sub-agent path can equal the name of the main transcript, so the clause can no longer change a result |
| match | exact names, so `sess-c` never takes `sess-cc` |
| a `--phase` call | prints the line too, for the same scope as its row |
| a session directory that cannot itself be listed | not counted, as today in both readers: the ports cannot tell it from a stray file |

Side effect, measured on the real folder with one named session: 3 directory listings in place of 100, and
28 file reads in place of 516. The output was identical.

### Containment

No change. `containByRealpath` has no depth bound: it compares a path with its root. Both ports check
each path before use, and `streamTranscriptFiles` (`usage-mine-main.js:288`) checks each entry again.

### `journal.jsonl` is left out

It holds no token count, so it adds nothing to a cost. Its `result` lines hold agent output and a session
id, which the report must never carry. The `agent-` prefix already keeps it out: no code names it.

### Attribution, and the rows of a craft run

| `agentType` | role | phase | Session totals | Phase row |
|---|---|---|---|---|
| `workflow-subagent` | `workflow-subagent` | `null` | counted | none |
| `craft:reviewer` | `reviewer` | `review` | counted | `review` |

`phaseForRole` gives `null` for a role it does not own, and the emitter keeps only events with a phase
(`collectTranscripts`, `metrics-emit-main.js`).

The rows of a craft run do not change: no file under `skills/`, `agents/`, `scripts/` or `hooks/` starts
a workflow. If a person starts one in the same session, its agents with a craft role join the row of
their phase, as a direct spawn does, and its other agents give no row. A compaction inside a workflow
agent joins the session's `Compactions:` estimate, as for any sub-agent.

### Defaults of the brief

| Default | Verdict |
|---|---|
| attributed like any agent | confirmed, table above |
| `emit-metrics` rows of a craft run do not change | confirmed from the code and by a run |
| the committed baseline is not refreshed | confirmed: its tests read the committed file only, never a transcript |
| a changelog line if the miner is shipped surface | yes: `/craft:metrics` is a shipped skill, and the effect is none of the omitted kinds of `docs/contributing/releasing.md` |

### Pages and comments made false

| File | Change |
|---|---|
| `discovery.js`, module docblock | the third path; "two-level" goes; `workflows` joins the literal names; the sidecar fields listed are examples |
| `metrics-emit-main.js:262-272` | the two equivalence comments go, with the code they describe |
| `metrics-emit-main.js:27-29`, header | "The other three advisory-exit-0 paths" becomes four: add "unlistable sub-agent directory" |
| `metrics-emit-main.js:81-82` | the list of advisory paths gains the same words |
| `docs/contributing/specs/telemetry.md:808-810` | the emitter's second advisory line, its text and its scope |
| `engine/test/telemetry-claude-discovery.test.js:14` | the section title drops "two-level" |
| `docs/contributing/specs/telemetry.md:70-75` | "Pinned discovery": the three paths; `journal.jsonl` and `model-calls/` left out, with the reason |
| `docs/contributing/specs/telemetry.md:285-289` | "two-level" goes; the unreadable case names `subagents/`, `workflows/` and a directory under it |
| `CHANGELOG.md`, `[Unreleased]` | the line below, under `### Fixed` |

Line 96 of the telemetry page ("one entry per transcript file") stays true. So do the header and line
287 of `usage-mine-main.js` and `docs/guides/comparison.md:182`.

```
### Fixed
- `/craft:metrics` and the run metrics now count the agents that a workflow starts. Their cost was missing from the report, with no warning. A total can go up on the same transcripts.
- The run metrics now warn when a sub-agent folder of the session cannot be read. Its agents were left out of the rows with no warning.
```

### Evidence

The code above, both modules, ran on a throwaway copy, against the source of `HEAD`.

| Check | `HEAD` | This design |
|---|---|---|
| Existing tests: discovery, `usage-mine-main`, `metrics-emit-main` | 17, 102, 38 pass | 17, 102, 38 pass |
| The three new discovery tests | 3 fail | 3 pass |
| Real project folder, entries | 585 | 592: the 7 workflow agents, all labelled |
| Same folder, entries outside `workflows/` | | identical, same order |
| Committed `proj` fixture, no workflow | | `report.json` byte-identical |
| Same fixture, one workflow added | report unchanged: the defect | the two workflow agents are added |
| `emit-metrics` rows, one `workflow-subagent` added | | identical |
| The four new emitter tests | 2 fail (6 and 8) | 4 pass |
| Test 10, on the source of `HEAD` | passes; fails when the exact match of `selectMainEntries` is dropped | |
| `emit-metrics` stdout, one real session with no workflow, 7 rows | | identical |

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Which children of `workflows/` are walked, and which are counted as unreadable | (a) every child; one that cannot be listed is counted; (b) only names that start with `wf_`; (c) every child; one that cannot be listed is ignored | (a) | (b) and (c) can lose agents in silence, on a renamed prefix or a denied directory. The cost of (a) is one advisory line on a stray file. The shape stays pinned by level, as session directories are. Level: contract. Trade-off: discarded-record -> warn. Basis: PRECEDENT(R-908), DOCTRINE(D-16), PRINCIPLE(a clear refusal beats a silent wrong result). |
| 2 | `journal.jsonl` | (a) left out; (b) read for its labels and phases | (a) | It holds no token count. Labels come from the sidecar already. Level: story. Trade-off: non-usage-file -> leave-out. Basis: R-328, PRINCIPLE(YAGNI), and the pinned content above. |
| 3 | Attribution of a workflow agent | (a) like any agent: sidecar role, then phase map; (b) a source kind of its own; (c) one `workflow` role for all | (a) | (b) would be read as main loop by the miner and dropped by the emitter. (c) loses the craft role that the sidecar gives. Level: story. Trade-off: workflow-agent-label -> same-as-any-agent. Basis: BRIEF(a workflow agent is attributed like any agent), R-328. |
| 4 | R-335, "a pinned two-level shape" | (a) a new ruling supersedes it: a pinned shape of three named paths, with the same refused options; (b) leave it live | (a) | "Two-level" becomes false. Its choice, pinned against generic recursion, is kept, so nothing is re-opened. The brief asks for the third path. Level: mechanics. Trade-off: removed-subject-ruling -> supersede-when-false. Basis: BRIEF(discover also returns the workflow agents), PRECEDENT(R-837). |
| 5 | Form of the change in `discover` | (a) split into functions that return a merged value; (b) add a nested loop; (c) a new module for the workflow walk | (a) | (b) deepens a function already over the bar. (c) splits one pinned shape over two files. Level: mechanics. Trade-off: touched-oversized-function -> split-in-place. Basis: PRINCIPLE(refused in touched code: over 20 lines, nesting over 2), PRINCIPLE(immutable by default). |
| 6 | Changelog | (a) one line under `Fixed`; (b) none | (a) | A user sees higher totals on the same transcripts. Level: story. Trade-off: user-visible-total -> changelog-line. Basis: PATTERN(docs/contributing/releasing.md), BRIEF(a line if the miner is shipped surface). |
| 7 | A test of the workflow walk on the emitter too (its `unreadable` line has tests of its own, row 8) | (a) none: both readers share `discover`; (b) one test that a workflow agent leaves the rows alone | (a) | There is one implementation, so no second verdict to hold in step. Existing tests pin the phase filter and the session filter. (b) kills no mutant that is not killed already. Level: mechanics. Trade-off: shared-walk-proof -> one-reader. Basis: PRINCIPLE(smallest unit test base). |
| 8 | How the emitter's `unreadable` count gets the scope of its rows | (a) narrow the root listing that `discover` sees to the named session; (b) `discover` returns the paths it could not list, and the emitter filters them; (c) print the whole count | (a) | (a) scopes entries and count in one place, leaves the result of `discover` alone, and replaces the session filter. (b) changes that result, its tests and the miner, keeps two filters, and hands paths to code that must never print them. (c) warns on a healthy run. (a) and (b) print the same line. Level: mechanics. Trade-off: reader-scoped-count -> narrow-the-input. Basis: PRINCIPLE(hexagonal ports and adapters), PRINCIPLE(DRY, KISS), PATTERN(engine/src/observability/metrics-emit-main.js: `failed` and `refused` have the scope of the rows). |
| 9 | Text of the emitter's line | (a) a line of its own, with the miner's words; (b) a third count in the existing `unreadable, refused` line | (a) | Both readers name one fact with the same words, and the existing line keeps its text. Level: contract. Trade-off: same-fact-in-two-readers -> same-words. Basis: PATTERN(engine/src/observability/usage-mine-main.js:475), DOCTRINE(D-16). |

## Test strategy

Red first: test 1, before any source change, on the smallest tree: one direct agent and one workflow
agent. It fails because `discover` returns one entry. Then it grows to the tree below.

### New tests

`engine/test/telemetry-claude-discovery.test.js`, with `makePorts` as it is:

| # | Title | Fixture | Asserts |
|---|---|---|---|
| 1 | Given a session with a direct agent and agents in two workflow directories, when discover runs, then all are returned as sub-agent entries, direct first | `subagents/`: `workflows`, `model-calls`, `agent-1`. `workflows/`: `wf_b`, `wf_a`. `wf_a/`: `journal.jsonl`, `agent-3`, `agent-2` and a sidecar. `wf_b/`: `agent-4`. `model-calls/`: `agent-9` | the whole result: `agent-1`, `wf_a/agent-2`, `wf_a/agent-3`, `wf_b/agent-4`, in that order; roles; `unreadable` 0 |
| 2 | Given a workflows child that is named and cannot be listed, when discover runs, then the direct agent is kept and unreadable is 1 | `workflows` absent from `dirs` | one entry, 1 |
| 3 | Given three workflow directories of which two cannot be listed, when discover runs, then the third is kept and unreadable is 2 | only `wf_b` in `dirs` | one entry, 2 |

`model-calls/` holds an `agent-` file on purpose, so a walk that enters any directory fails.

`engine/test/usage-mine-main.test.js`:

| # | Title | Fixture | Asserts |
|---|---|---|---|
| 4 | Given the committed project tree with no workflow, when main runs, then its groups and totals are the pinned ones | `engine/test/fixtures/telemetry/projects/proj`, read in place | `[role, phase, cost.relative]` is exactly `[designer, design, 69]`, `[null, null, 31]`, `[main-loop, null, 280]`; no `unreadable` on stderr |
| 5 | Given a session whose agents all ran in a workflow, when main runs, then each counts in the session and only the craft role gets a phase row | `makeClaudeProjectFixture` with a `workflowAgents` list: `workflow-subagent` and `craft:reviewer` | both groups with their tokens; `phaseTurns` holds `review` only |

Test 4 is green on arrival. Its figures come from `HEAD`, so it is the proof that a session with no
workflow keeps its totals. Test 5 is red on `HEAD`. It also proves the real ports one level deeper.

`engine/test/metrics-emit-main.test.js`. The tree is `copyProjFixture()` plus two sessions, `sess-u` and
`sess-u2`, whose `subagents` is an empty plain file. Every call is run-level and returns 0.

| # | Title | Flags | Asserts on the `sub-agent directory` lines of stderr |
|---|---|---|---|
| 6 | Given a named session whose subagents child cannot be listed, when main runs, then stderr counts that one directory | `--session sess-u` | exactly `metrics-emit: 1 unreadable sub-agent directory(ies)\n` |
| 7 | Given other sessions with an unlistable subagents child, when main runs for a healthy session, then no such line prints | `--session sess-a` | none |
| 8 | Given two sessions with an unlistable subagents child and no --session, when main runs, then stderr counts both | none | exactly the same line with 2 |
| 9 | Given an absent transcript dir and a --session, when main runs, then it stays an advisory no-op | `--session sess-a`, `--dir` on an absent folder | the whole stderr is the `no events found` line |

| 10 | Given a --session that is the file name of a main transcript, when the run-level call runs, then no Compactions line prints | `--session sess-c.jsonl`, on the compacted tree | no `Compactions:` line on stdout |

Tests 6 and 8 are red on `HEAD`. Test 7 is green there, and red on the whole-folder count of row 8 (c).
Test 9 is green there, and guards the null listing in `scopeToSession`. Test 10 is green there too. Once
the listing is narrowed, seven tests fail when the exact match of `selectMainEntries` is forced true:
test 10 and six existing compaction tests. Test 10 is the only one that fails when the match is loosened
to any main transcript of the listing.

### Mutants

Each was replayed by hand on the throwaway copy, with tests 1 to 3 and 6 to 9 in place. Tests 4
and 5 were not needed for any kill.

`discovery.js`:

| Mutant | Killed by |
|---|---|
| `WORKFLOWS_DIR` emptied; the `workflows` guard always returns | 1, 2, 3 |
| the `workflows` guard never returns | existing tests 1 and 4 (`unreadable` would be 1) |
| `merge([direct, …])` emptied | 1, 2, 3 |
| `+` to `-` in the sum | 3, and the existing unlistable `subagents/` test |
| `UNREADABLE_DIR.entries` not empty; the null test of `discoverNamedDir` forced false | 2, 3, existing |
| the same null test forced true | 1, existing |
| `.sort()` dropped | 1, existing test 13 |
| `isAgentTranscript`: prefix dropped, suffix dropped, filter dropped, `&&` to `\|\|` | 1, existing tests 6 and 8b |
| root null guard dropped; `NOTHING_FOUND.entries` not empty | existing tests 2, 3 and 12 |
| `names === null` dropped in `discoverRootChild` | `usage-mine-main.test.js`, two tests with a stray `.txt` in the root |
| `endsWith` forced or swapped; slice sign; `SIDECAR_SUFFIX` emptied | existing |

`metrics-emit-main.js`:

| Mutant | Killed by |
|---|---|
| `if (!session)` forced either way; `relPath === ''` forced either way; `...ports` dropped; a name of `ownNames` lost | existing session and compaction tests |
| `.filter(…)` dropped, or the whole-folder count | 6, 7, existing |
| `?.` to `.`; `?? null` dropped | 9 only |
| `?? null` to `&& null` | 6, 9, existing |
| `sourceKind` filter of `partitionEntries` dropped | existing compaction tests |
| exact match of `selectMainEntries` forced true | 10 and six existing compaction tests |
| exact match of `selectMainEntries` loosened to any main transcript of the listing | 10 only |
| `unreadable > 0` to `>=` | existing clean-run tests |
| `unreadable > 0` to `<`, or forced false | 6, 8 |
| `failed`, `refused`: sum sign, `\|\|`, each clause, each `>` | existing |

No survivor and no new equivalent mutant. The one on `raw === null` in `parseAgentType` is already
recorded. The per-hunk Stryker run must include `usage-mine-main.test.js`: the discovery suite alone
leaves the `names === null` mutant alive.

### Context for the implementation

| Need | Where |
|---|---|
| fake ports | `makePorts({ dirs, files })`, `engine/test/telemetry-claude-discovery.test.js:7` |
| tree on disk | `makeClaudeProjectFixture({ sessionId, mainLines, subagents })`, `engine/test/usage-mine-main.test.js`; each agent is `{ id, lines, sidecar }`. Add `workflowAgents = []`, and take the write loop out into one helper that both folders use |
| usage line | `subagentAssistantLine({ sessionId, timestamp, input, output })`, same file |
| io and temp folders | `makeIo`, `makeTmp`, same file; test 4 passes `projectsRoot` as the `projects` fixture folder |
| targeted gate | `node --test` on the discovery, `usage-mine-main`, `usage-mine.bin` and `metrics-emit-main` test files, from `engine/` |
| emitter trees | `copyProjFixture()`, `makeIo`, `makeTmp`, `engine/test/metrics-emit-main.test.js:66`, `:41`, `:35` |

Facts for the split. Two behaviours, each with its own red test:

| | Workflow walk | Emitter count |
|---|---|---|
| Source | `discovery.js` | `metrics-emit-main.js` |
| Tests | 1 to 5 | 6 to 9 |
| Shared files | telemetry page, `CHANGELOG.md` | telemetry page, `CHANGELOG.md` |
| Needs the other | no | no: its tests use `subagents`, which is counted today |

They can be two parts, two commits, in this order. The shared pages make them unfit to run in parallel.
No transcript, session id or home path goes in a fixture.

## Out of scope

- The six other adapters: the brief limits the change to claude.
- A price of its own for workflow agents: same models, same table.
- A refresh of `docs/contributing/metrics-baseline.report.json`: destructive, and coupled to the README.
- Evals, a backlog entry, the version bump.
