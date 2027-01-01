# craft

**A feature-delivery pipeline for your coding agent.** Your agent writes code fast —
craft makes it *deliver*: design docs, ratified decisions, TDD implementation,
multi-dimension review, validation, docs, and a PR, in one gated, resumable run.

[![CI](https://github.com/scolladon/craft/actions/workflows/ci.yml/badge.svg)](https://github.com/scolladon/craft/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fscolladon%2Fcraft%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version)](CHANGELOG.md)
[![Open in Codespaces](https://img.shields.io/badge/Open%20in-Codespaces-blue)](https://codespaces.new/scolladon/craft)

Shipped as a Claude Code plugin, with native bindings for seven other runtimes
([`adapters/`](adapters/)). Works zero-config on any repo with a discoverable test command.

```mermaid
flowchart LR
  W[workspace] --> spec
  subgraph spec [specify]
    D[design] --> DC{{"decisions 🧑"}} --> P[planning]
  end
  spec --> I[implementation] --> verify
  subgraph verify [verify]
    R[review] --> RF[refactoring] --> V[validation]
  end
  verify --> ship
  subgraph ship [ship]
    DO[documentation] --> LE[lessons] --> IT[impact-triage] --> PR[propose] --> IN{{"integrate 🧑"}}
  end
```

🧑 = you decide. Everything else is agents, wired and gated by the engine. Two more
phases ship default-off and turn on with one manifest line: `requirements`
(front-of-pipeline product spec) and `architecture` (a dependency/layering harness).

## Why

Coding agents are great at writing code and bad at *delivering features*: the design
rationale dies with the chat session, nothing forces a review or a green test suite
before commit, and three days later nobody knows why a load-bearing choice was made.

craft externalizes the delivery loop so it survives the transcript:

- **Every rule lives on disk** — in a hook, a script, or versioned instruction text.
  Kill the session mid-run; the next agent resumes from the last committed artifact.
- **Never commit on red.** The engine runs your repo's gate at every cadence boundary.
  Non-negotiable.
- **Decisions are yours, captured as rulings.** craft settles a design choice from your rulings,
  doctrine, instructions, code and the rules you mark public in your own file. It asks you when its pick conflicts with a ruling, a doctrine
  entry or the reference your product copies, when the choice is irreversible, when two values you hold
  collide on what the feature does, or when it changes a contract others consume and no source ranks the
  options.
  Every pick is recorded, and you can veto it in the PR.
- **Review and validation are real phases**, not vibes — configurable dimensions,
  convergence rounds, and triage, each gating the PR.
- **Big work stays bounded** — git-worktree isolation, a parted TDD plan where each
  part carries its own pre-chewed context block, one role agent per phase.

New to this way of working? [docs/guides/concepts.md](docs/guides/concepts.md) maps
craft onto five frames you may already know — Karpathy's *write-the-loop*, Böckeler's
harness taxonomy, config layering, Osmani's inner/outer loop, and Fowler's *orchestrator
tax*.

## What craft is not

- **Not a prompt pack.** Behavior lives in hooks, scripts, and versioned contracts —
  swap any agent, the contract still binds.
- **Not an autonomy maximizer.** The two human checkpoints are the point: you rule on the
  choices your sources cannot settle and can veto the rest, you confirm the merge.
- **Not a hosted service.** A plugin you install; nothing runs anywhere you didn't
  put it.
- **Not a spec generator.** Specs are one optional phase; the unit of work is a
  delivered PR — designed, decided, tested, reviewed, validated, documented.

## How craft compares

Categories, not products: each cell says what the approach provides by construction.
A given tool in a category may add more — check it.

| | Plain agent prompting | Spec-driven kits | craft |
|---|---|---|---|
| Where the process lives | in the prompt you wrote | in templates and instructions the agent follows | in hooks, scripts and versioned [contracts](contracts/) |
| Committing on a red test suite | not prevented by the approach itself | varies by tool | forbidden by contract, with a gate run at every code-producing phase boundary — [the contract](contracts/core.md) |
| Why a choice was made survives the session | not by the approach itself | in the spec, when written | as a ratified [ruling](docs/contributing/RULINGS.md) |
| Review and validation before the PR | when you ask | varies by tool | gated phases — [the review phase](skills/review/SKILL.md) |
| Resume after a killed session | from the transcript, if the tool keeps one | from the spec files | from the last committed artifact — [plans](docs/contributing/plan/) |
| Cost against a plain prompt | baseline | varies by tool | higher — [measured, with where craft lost](docs/guides/comparison.md#where-craft-lost) |

## Quickstart

```bash
claude plugin marketplace add https://github.com/scolladon/craft
claude plugin install craft@scolladon
```

Then, in any repo that has a test command:

```
/craft:run "add rate limiting to the public API"
/craft:run BACKLOG-42            # or a backlog id
/craft:run path/to/spec.md       # or a spec/PRD file
```

Requirement: **a discoverable test command** (`pytest`, `go test`, `cargo test`,
`make test`, …) and `node` (^22.18 or ≥24.2) on `PATH` (the Claude Code guard hook denies
every Bash call without it, or with an older one). No test command → craft refuses to run, by design.

No local setup: open a Codespace from the badge above, then run `claude --plugin-dir .` and
try `/craft:review` on a branch, or `/craft:run` on a brief.

## What a run looks like

```text
/craft:run "add rate limiting to the public API"

workspace       → feature branch + isolated git worktree, deps installed
design          → designer agent writes the design doc, self-reviews to convergence
decisions   🧑  → you rule on conflicts, irreversible choices, colliding feature values and public contracts no source settles; the rest are adopted with their basis and listed in the PR
planning        → TDD plan split into parts, each with its own pre-chewed context block
implementation  → one implementer agent per part; RED → GREEN → REFACTOR; one commit per part
review          → parallel reviewers, one dimension each; fixes applied until convergence
refactoring     → whole-codebase lens, behavior-preserving; may be an honest no-op
validation      → your repo's engineering harness runs; findings fixed or proven benign
documentation   → affected pages refreshed, backlog entry ticked
lessons         → evidence-backed lessons harvested from the run, linted, committed
impact-triage   → deferred findings re-verified, triaged, filed to the backlog
propose         → pre-PR gate, push, PR created
integrate   🧑  → CI to green; you confirm the merge; worktree torn down
```

Every phase hands off through a committed artifact — never through chat context — and
the run record accounts for every skip, swap, gate result, and model degradation.

Phases also run standalone, on any branch:

| Command | What it does |
|---|---|
| `/craft:review` | multi-dimension review battery on the current branch |
| `/craft:validation` | scoped harness run + finding triage |
| `/craft:init` | interview-driven manifest generator |
| `/craft:metrics` | mines your transcript history into a usage report |

## Every run teaches the next

craft practises compound engineering: what one run learned the hard way is fed back into
every later run on the same code, so craft improves with each run.

```mermaid
flowchart LR
  RUN[run] -->|ledger events| LP[lessons phase]
  LP -->|drafts on the branch| PR{{"PR review 🧑"}}
  PR -->|merge ratifies| LD[(lessons corpus)]
  LD -->|filter by subject and phase| C[consult at phase entry]
  C -->|index line + How to apply| NX[next run]
  NX --> RUN
```

- **Evidence or nothing.** A lesson without proof is rejected by the linter.
- **Ratified by review.** Drafts land on the PR branch; merging the PR is the approval.
- **Advisory.** Lessons inform an agent's context, they never gate a phase.
- **Scoped and small.** Frontmatter filters by subject and phase, then each lesson costs an
  index line and a short rule, nothing more.
- **Optional.** `pipeline.skip: [lessons]` turns it off.

How it works: [docs/guides/lessons.md](docs/guides/lessons.md). The corpus, starting with
its first real lesson, lives in [docs/contributing/lessons/](docs/contributing/lessons/).

## What it costs, measured

One controlled comparison (n=1): the same behaviour-preserving refactor on the same
repo and base commit, three processes, isolated worktrees. Metrics derived from
transcripts, not self-reported. Quality scored blind by an independent judge on
anonymized diffs, mapping revealed only after scoring.

| | plain prompt | design+plan+impl | craft |
|---|---|---|---|
| Interactions | 1 | 3 | 1 |
| Tokens | 61.3M | 93.3M | 273.1M |
| Cost | $39.13 | $57.77 | $145.67 |
| Agent time | 41m | 1h 8m | 4h 49m |
| Gates | 5/5 pass | 5/5 pass | 5/5 pass |
| Blind quality | 25/35 | 23/35 | **27/35** |
| Mergeable as-is | **no** | with 2 fixes | with 1 fix |

craft cost **3.7x** the plain run. What that bought:

- The plain run passed every gate — build, lint, integration, functional, 1343 unit
  tests at a **100% coverage threshold** — and silently changed generated output.
  Nothing in the repo's tooling would have caught it; the one CI job that might
  have was itself broken.
- craft's review phase found two HIGH test defects that 100% coverage hid (assertion
  legs wired but never asserted), each **proven red by injection** before being
  accepted.
- It root-caused a 6.9x benchmark "regression" to a self-referential fixture instead
  of shipping the false alarm.
- It surfaced a pre-existing broken CI gate, proved it independent of its own change,
  and declined to fix it as out of scope.

craft also *lost* dimensions: the plain run scored higher on purity, and
craft's scope discipline was worse. And more process is not automatically
better — the middle arm spent 48% more than the plain run and scored
**worse**, having invented three role interfaces, a 173-line builder and a
visitor protocol nobody asked for.

> **These figures were corrected in August 2026.** The original collector counted
> one usage record per transcript *line*, but a single assistant response is
> written as one line per content block, each repeating the same request's input
> and cache-read counts. That over-counted every arm — unevenly (1.45x plain,
> 1.99x craft), so the published multiple was 4.7x rather than the true 3.7x.
> The numbers above are counted once per billed turn.

Full method, per-dimension scoring, where craft lost, and the caveats:
[docs/guides/comparison.md](docs/guides/comparison.md).

## When not to use craft

- **Low blast radius.** A one-file fix, a copy change, a dependency bump — the
  pipeline costs more than the risk it retires.
- **Exploration.** Spikes and throwaway prototypes want a fast loop, not gated
  delivery.
- **No usable gate.** craft leans on your repo's test command. Without one, the
  never-commit-on-red invariant has nothing to stand on.
- **Tight token budget.** Expect single-digit-x the cost of an unguided run.
  Sub-agents dominate — 74% of tokens in the run above.

craft earns its cost when the change is wide, behaviour-preserving, or lands
in code where a silent regression is expensive to discover later.

## craft builds craft

Every feature in this repo was delivered by a craft run, and the artifacts are the
receipts: [123 design docs](docs/contributing/design/), [120 parted plans](docs/contributing/plan/),
[950 rulings](docs/contributing/RULINGS.md), [41 lessons](docs/contributing/lessons/), and [raw telemetry for 25 runs](docs/contributing/metrics-baseline.report.json)
— plus an [instantiation record](docs/contributing/archive/SC5-second-instantiation-record.md)
proving the zero-config pipeline on a second, unrelated Python/pytest repo.

The README itself is gated: its example config, pipeline diagram, and cost numbers
are recomputed and checked in CI by [`scripts/readme-drift.sh`](scripts/readme-drift.sh),
so these claims can't silently drift out of sync.

Current status: `v4.3.1`. The engine and Claude Code plugin are dogfooded daily; the
seven adapter bindings are portability proofs, not supported products. The roadmap is
the [BACKLOG](BACKLOG.md), maintained by craft's own documentation phase.

## Make it yours

No manifest = sensible defaults via capability probing. To customize, commit a
`.claude/workflow.md`:

```yaml
pipeline:
  skip: [refactoring]   # dependency-checked: a skip that strands a
                        # downstream phase is refused, not silently applied
```

That's the cheapest of a dozen injection points — skip, insert, reorder, swap
agents/skills, route models per role, tune each harness, change the backlog source,
profiles, up to a derived plugin. Each one has a runnable sample in
[`examples/`](examples/) and a chapter in
[docs/guides/customizing.md](docs/guides/customizing.md) — the one doc to read before
tailoring. Named configs (`.claude/craft-<name>.md`, repo or user scope) select whole
manifests per run: `/craft:run --config <name> …`.

What you *cannot* configure is the invariant core: never commit on red, a gate must
exist for code-producing phases, artifacts (never chat context) are the handoff, and
the run record logs every deviation. Misconfiguration fails loudly
(`scripts/manifest-lint.sh` refuses unknown keys).

## Beyond Claude Code

craft is built hexagonally: a provider-neutral core behind nine ports (execution,
model, gate, backlog, VCS, memory, …). Claude Code is the primary adapter; seven
native bindings under [`adapters/`](adapters/) drive the same engine elsewhere —
proof the seams are real:

| Runtime | Binding shape |
|---|---|
| [pi](adapters/pi/) | headless subprocess — full 12-phase walk (original portability proof) |
| [opencode](adapters/opencode/) | native commands + subagents + enforcing plugin |
| [copilot](adapters/copilot/) | native plugin, shares craft skills by reference |
| [codex](adapters/codex/) | local marketplace + blocking PreToolUse guard, armed by a scriptable trust step |
| [cursor](adapters/cursor/) | headless one-turn agent, live-proven end to end |
| [aider](adapters/aider/) | edit-loop binding; guard declined honestly (no deny surface) |
| [antigravity](adapters/antigravity/) | GUI-driven customization, not a runnable port |

Guard postures and contract-discovery records: [adapters/README.md](adapters/README.md).

## FAQ

**What does a run cost?** Across the [25 telemetered runs](docs/contributing/metrics-baseline.report.json)
that built this repo: the median run logs ≈1.4 hours of role-agent activity, from
under 10 minutes for a small change to ≈4 hours for the largest feature (parallel
fan-outs mean wall-clock is lower). Time concentrates in implementation, validation,
and review. Heavy-reasoning roles (design, review) run on the frontier model;
mechanical roles (implementation, validation, docs) run on a cheaper tier — all
routable per role from the manifest. `/craft:metrics` mines the same report from
your own history.

**Does it work on an existing, messy repo?** Yes — the only precondition is a
discoverable test command. Phases whose tools are absent no-op with a note;
`propose`/`integrate` no-op without a git remote.

**Which model should run the session?** opus or sonnet. The session model runs `/craft:run`,
the phase skills, and every phase set to `execution: inline`. A haiku session is not
supported: in the behavioural eval sweep it loaded the planning skill and ended its turn
without spawning the planner. haiku stays routable per agent through `models.<agent>` and
`models.fallback`.

**What happens when a gate goes red?** Nothing gets committed — the invariant is
orchestrator-enforced. The phase enters its fix loop; if it can't reach green, the
blocker protocol escalates to you rather than papering over it.

**Can I stop mid-run?** Yes. Every handoff is a committed artifact, so a killed
session resumes from the last artifact — the plan's context blocks, not scrollback.

## Docs

| | |
|---|---|
| [guides/customizing.md](docs/guides/customizing.md) | mental model + full injection catalog |
| [guides/concepts.md](docs/guides/concepts.md) | why craft is shaped this way, in five familiar frames |
| [DESIGN-customizable-engine.md](docs/contributing/prd/DESIGN-customizable-engine.md) | living architecture: phases, ports, enforcement |
| [docs/contributing/RULINGS.md](docs/contributing/RULINGS.md) | rulings register |
| [examples/](examples/) | one runnable sample per injection point |

Contributing to craft itself? Start at [CONTRIBUTING.md](CONTRIBUTING.md).

Behavioural evals (local, on demand, never CI): `docs/contributing/maintainer-smokes.md`.

## License

[MIT](LICENSE) © Sébastien Colladon
