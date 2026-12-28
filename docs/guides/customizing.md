# Customizing craft — the mental model + injection catalog

> The one doc to read before you tailor craft. It gives you the **mental model** (what craft is and
> what it guarantees), the **injection catalog** (every way to customize it, cheapest first), and an
> **examples index** (a runnable sample per injection point). By the end you should be able to write
> a `.claude/workflow.md` for your repo in one sitting.
>
> Deeper provenance: [PRD](../contributing/prd/PRD-customizable-engine.md) (intent) ·
> [DESIGN](../contributing/prd/DESIGN-customizable-engine.md) (architecture) ·
> [../contributing/RULINGS.md](../contributing/RULINGS.md) (rulings).

---

## 1. The mental model (five minutes)

This page is task-oriented — how you customize craft. For the orientation-level *why*
behind these mechanisms, see [concepts.md](concepts.md).

### A run is a pipeline of phases

A **run** is a pipeline of phases; each phase is one software-engineering activity. The default,
zero-config sequence is:

```
workspace → design → decisions → planning → implementation → review
          → refactoring → validation → documentation → lessons
          → impact-triage → propose → integrate
```

Two more phases ship **default-off** and turn on with one line: `requirements` (front-of-pipeline
product spec) and `architecture` (a dependency/layering harness). Phases fall into a few
**archetypes** — *setup* (`workspace`), *specification* (`requirements`/`design`/`decisions`/`planning`),
*construction* (`implementation`), *harness* (`review`/`validation`/`architecture`/…), *refinement*
(`refactoring`), *delivery* (`documentation`/`lessons`/`impact-triage`/`propose`/`integrate`). A **harness** is the reusable
one: an automated, repeatable verification of a single concern, expressed as *a gate plus an optional
AI triage step*, configurable per repo. Review, validation, and architecture are all executing-harnesses;
declare techniques per repo — see `examples/`. You can tune them or add your own.

### Zero-config on any toolchain

The default pipeline runs zero-config on any non-JS repo provided it has a test command the
gate probe can discover (`pytest`, `go test`, `cargo test`, a `make test`/CI script, …) — the
precondition every useful repo already satisfies. `validation` and the
default-off `architecture` **no-op with a note** when their configured tools are
absent; `propose`/`integrate` no-op without a git remote; a repo with no discoverable test
command hits the gate-floor refusal by design. See
[docs/contributing/archive/SC5-second-instantiation-record.md](../contributing/archive/SC5-second-instantiation-record.md) for
the empirical proof on a Python/pytest repo.

### The hexagon — core, ports, adapter

craft is built **hexagonally**. This is the whole model:

```
                 ┌──────────────────────── Domain core (provider-neutral) ─────────────────────────┐
                 │  pipeline walk · phase model + dependency graph + self_supply · §11 guiderail     │
   user input ──▶│  contract injection · gate discipline (policy) · model resolution (policy)        │──▶ run record
                 │  harness config (policy) · run record · alias map · default descriptor list        │
                 └───┬───────────┬───────────┬──────────────┬───────────────┬───────────────┬──────────┬──────┘
        Execution ◀──┘   Model ◀─┘   Gate ◀──┘  Code-access ◀┘   Backlog ◀───┘    VCS ◀───────┘  Memory ◀┘  Policy ◀┘  Intention ◀┘  (9 ports = mechanism)
            │            │            │            │  (env-sourced,        │               │           │
            ▼            ▼            ▼            ▼   NOT adapter)         ▼               ▼           ▼
        Task /        model        Bash gate    runtime+settings        file / gh /     git worktree  .claude/
        in-thread     param        + hooks      (LSP/RAG/RTK/Serena      jira / linear   + VCS host CLI craft-memory.md
        (Claude Code adapter)                    /native Read+Grep)      / custom        (Claude Code adapter)
```

- **Domain core (you cannot inject this)** — the pipeline walk, the dependency graph, the invariant
  guiderail (§2 below), contract injection, gate discipline, model resolution, the run record. It
  knows *what* must happen, never *how* a runtime carries it out. The core decides "plan **consumes**
  design," not "design precedes plan."
- **Ports (you configure or swap these)** — nine thin seams the core uses to reach a mechanism:
  **Execution**, **Model**, **Gate**, **Code-access/retrieval**, **Backlog SoT**, **VCS/integration**,
  **Memory**, **Policy**, **Intention**. A port exposes *mechanism*; the core keeps *policy*. The Model
  port only `select`/`isAvailable` — the core owns the *fallback order*. The Gate port only
  `run(cmd)` — the core owns *never commit on red*. The Memory port only `load`/`save` — the core
  owns the advisory-only invariant (deleting the store changes run cost, never correctness). The
  Intention port only `consult`/`record`/`assert-fresh` — the core owns the gate choice
  (`intention.gate: advisory|blocking`).
- **Adapter (you don't touch this)** — the binding of those ports to concrete Claude Code primitives
  (Task subagents, the model param, Bash + PreToolUse hooks, VCS host CLI / git, the Skill tool). **craft *is*
  the Claude Code adapter today.** Code-access is the deliberate exception: it is environment-sourced
  (your LSP/RAG/RTK/Serena/native tools), never bound by the adapter. Seven native bindings under
  `adapters/` (pi, opencode, copilot, codex, cursor, aider, antigravity) re-bind the same ports to
  other runtimes — proof the seams are real; see the bindings table in [adapters/README.md](../../adapters/README.md).

**The whole catalog below is just "configure or swap a port."** Customizing = answering a few
questions per phase: *does it run? · which agent/model? · inline or subagent? · which harness config?
· what gates it?* — from a one-line edit up to a derived plugin.

> **The frame to keep:** you bring the rules, agents, and tools; **craft wires and gates them.**
> craft is opinion-free about *what* you inject — it owns only the orchestration guarantees.

---

## 2. The invariant core — what you cannot inject (the floor)

Some things are **not** injectable, deliberately. They hold for every phase, profile, inserted step,
and derived plugin — changing them is an *engine* change, not a customization:

- **Never commit on a red gate.** (orchestrator-enforced — it runs the craft gate at each cadence
  boundary; this is the *craft gate*, not the repo's local git hook, so `--no-verify` is the
  consumer's discretion, not framework law.)
- **A gate must exist** for code-producing phases.
- **Contract injection itself** — swap the agent, never drop the contract.
- **Artifact-is-the-handoff** — a phase hands off via a commit/artifact, never via agent context.
- **Gate cadence** — a targeted gate per fix; the phase gate once per round.
- **Model resolution + fallback** and the **blocker protocol**.
- **Dependency graph honored** — a skip/reorder that strands a consumer-without-fallback is
  refused/flagged.
- **Auto-skip bounded by the same strand guard** — before entering an eligible phase, craft evaluates
  whether that phase has any work for this change; if it provably has none, craft auto-skips it and
  records `auto-skip: <phase> — evaluated unnecessary (<signal>)` in the run record. The four floor
  phases (`workspace`, `implementation`, `propose`, `integrate`) are categorically ineligible and
  never auto-skipped. The strand guard that protects `pipeline.skip` equally protects auto-skip —
  a phase whose artifact a later enabled phase needs is never auto-skipped. Pin `phases.<id>.required:
  true` (Tier 0) to force a specific phase to always run regardless of the evaluation.
- **The run record** logs every skip / insert / swap / inline / override / auto-skip / degradation — flexibility
  *with visible accountability*.
- **Adapter failure is a blocker, never a silent pass** — an unreachable backlog `resolve`/`complete`,
  gate, or model escalates via the blocker protocol; the closing tick is never silently skipped.

This is why customization is *safe*: every injection point below changes *what* a phase does or *who*
does it — none can lower this floor. (One narrow transform: under `execution: inline`,
*artifact-is-the-handoff* becomes "the commit is the handoff" and *model fallback* collapses to the
session model — the invariants transform, they don't drop.)

---

## 3. The injection catalog

Six questions per phase — pick the axes you need:

| Axis | What it covers |
|---|---|
| **WHO runs it** | model · execution · profile · role |
| **WHAT it does** | override file · procedure |
| **HOW it's checked** | gate · harness config |
| **Reshape the spine** | skip · required · context · insert · reorder · extends |
| **The floor** *(untouchable)* | invariant preamble · core contract · gate cadence — §2, not an injection point |
| **Ports** *(cross-cutting)* | backlog · memory · policy · DoD · intention |

Tier = effort: **0** = one line in `.claude/workflow.md` · **1** = add a file · **2** = local plugin.

### WHO runs it — model · execution · profile · role · tools · turn_budget

| Point | What it buys | Cost | Sample |
|---|---|---|---|
| **model** per agent *(Tier 0)* | cheap model routing per concern | wrong tier hurts quality (never safety) | [`model-routing/`](../../examples/model-routing/) |
| **execution** inline/agent *(Tier 0)* | speed / token control per phase | inline loses subagent isolation | [`lean-profile/`](../../examples/lean-profile/) |
| **profile** *(Tier 0)* | a whole-flow mode in one word (`solo`/`lean`/`full`) | coarse — a preset, not a scalpel | [`lean-profile/`](../../examples/lean-profile/) |
| **role** swap (`role:`) *(Tier 1)* | domain-specific agent, contract still injected | your agent must do the job | [`role-swap/`](../../examples/role-swap/) |
| **tools** declaration (`tools:`) *(Tier 0)* | documents the phase's expected tool surface as a line in the injected contract; manifest-lint validates the names | declarative only — the Agent/Task spawn surface takes no `tools` parameter, so this knob never widens or narrows what the spawned agent can call; only the agent definition's own tool allowlist binds at spawn | — |
| **turn_budget** per phase (`turn_budget:`) *(Tier 0)* | a per-phase tool-call budget the agent applies to itself, injected into the contract | honest-unreliable by construction — enforcement is self-counted, not a spawn-side hard limit; the metrics ledger's per-phase tool-call counts make an overrun visible and correctable, not silently absorbed | — |

Resolution when a phase declares no budget of its own: `phases.<id>.turn_budget` in the
manifest → the descriptor's own `turn_budget` → the archetype table — first one present
wins. Archetype defaults (`ARCHETYPE_TURN_BUDGET` / `EXECUTING_HARNESS_TURN_BUDGET` in
`engine/src/contract.js`): specification 100, construction 150, refinement 130, delivery
150, harness 60 for a read-only harness phase and 150 for an executing one, setup none
(runs to completion). The shipped `pipeline/default.yml` declares no `turn_budget`, so
the archetype table governs every shipped phase unless the manifest overrides.

### WHAT it does — override file · procedure

| Point | What it buys | Cost | Sample |
|---|---|---|---|
| **override file** (procedure body) *(Tier 1)* | a fully project-shaped procedure | you own that body; the preamble still binds | [`override-procedure/`](../../examples/override-procedure/) |
| **procedure** swap (`procedure:`) *(Tier 1)* | dispatch to a namespaced procedure, contract still injected | your agent must do the job | [`role-swap/`](../../examples/role-swap/) |

### HOW it's checked — gate · harness config

| Point | What it buys | Cost | Sample |
|---|---|---|---|
| **gate** command *(Tier 0)* | your harness, any tech | a weak gate weakens your own floor | [`gate-command/`](../../examples/gate-command/) |
| **harness config** *(Tier 0)* | tune rigor per concern (dimensions / passes / cycles / convergence / tool) | mis-tuning over/under-verifies | [`review-harness/`](../../examples/review-harness/) |

#### `hygiene.gate` — stub + prose lint posture

`hygiene: { gate: advisory|blocking }` *(Tier 0)* is the shared posture knob for the two
touched-diff lints `ci.sh` runs on every branch — the stub-marker lint and the anti-slop
prose lint. Default `advisory`: findings print but the run stays green. `blocking` promotes
both lints together — there is no separate knob per lint. The value is validated against the
same fixed set as `intention.gate`, fail-closed on anything else.

Sample: [`hygiene-gate/`](../../examples/hygiene-gate/)

### Reshape the spine — skip · required · context · insert · reorder · extends

| Point | What it buys | Cost | Sample |
|---|---|---|---|
| **skip** a phase *(Tier 0)* | drop a step; dependency-checked | over-skipping erodes guarantees (refused if it strands a consumer) | [`skip-phase/`](../../examples/skip-phase/) |
| **required** *(Tier 0)* | pin a phase so craft never auto-skips it — `phases.<id>.required: true` forces the phase to run even when craft's necessity evaluation would otherwise skip it. Does not override an explicit `pipeline.skip` or `enabled: false` (the operator's own waiver still wins); setting both `required: true` and a `pipeline.skip` for the same phase is a manifest-lint error. | over-pinning forfeits the cost saving that auto-skip provides | [`phase-required/`](../../examples/phase-required/) |
| **context file** (global / per-phase) *(Tier 1)* | additive constraints, contract-safe: the text of the file goes into the contract block of every agent, or of one phase. The path is relative to the folder above the one that holds the manifest: the repository root for `.claude/workflow.md`. Commit the file, because a run in a worktree sees only committed files | drift if unmaintained; a file that craft cannot read stops the phase | [`karpathy-as-context/`](../../examples/karpathy-as-context/) |
| **insert** a phase *(Tier 1)* | a new SE step with full guarantees | you supply its procedure | [`everything-claude-toolkit/`](../../examples/everything-claude-toolkit/) † |
| **reorder** (pipeline op) *(Tier 1)* | change phase sequence; dependency-checked | must not strand a consumer — refused/flagged if it does | [`pipeline-reorder/`](../../examples/pipeline-reorder/) |
| **extends** — derived local plugin *(Tier 2)* | register phases/agents/profiles/backlog-adapters from your own plugin | deepest power; shareable; versioned; most setup; depends on cross-plugin dispatch | [`derived-plugin/`](../../examples/derived-plugin/) |

† Phase **dispatch** and *contract execution* for an inserted phase both ship: the walk passes the
resolved descriptor to `phase-enter.js`, which assembles the contract from it, so a brand-new
inserted id executes under the engine-owned contract. The toolkit example shows insert alongside four other points.

Default-off phases turn on the same way (one line): see [`requirements/`](../../examples/requirements/)
and [`architecture/`](../../examples/architecture/).

### The floor (untouchable) — invariant preamble · core contract · gate cadence

Not an injection point. Every injection point above changes *what* a phase does or *who* does it;
none can lower this floor. See [§2](#2-the-invariant-core--what-you-cannot-inject-the-floor).

### Ports (cross-cutting) — backlog · memory · policy · DoD · intention · lessons · doctrine

| Point | What it buys | Cost | Sample |
|---|---|---|---|
| **backlog source** *(Tier 0)* | use your tracker (`file` or `custom`) | a custom ref is resolved at runtime | [`backlog-custom/`](../../examples/backlog-custom/) |
| **tracker adapter** *(Tier 2)* | register a named backlog source via `extends.backlog-adapters`; selectable as `backlog.source: <name>`; the adapter script is verified at lint time | the host CLI lives only in your adapter script | see [`examples/`](../../examples/) for a worked tracker adapter |
| **memory** *(Tier 0)* | per-repo advisory cache (`memory: { source: file, ref }`) — stores mechanically-derived learnings (toolchain, gate commands, findings, part sizing) so subsequent runs skip re-probing; default store at `.claude/craft-memory.md`, committed via a `.gitignore` re-include. Advisory-only: deleting it changes run cost, never correctness. See [`docs/contributing/specs/memory.md`](../contributing/specs/memory.md) for the port contract. | a custom `ref` that escapes the repo root is silently skipped — the port never reads or writes outside the repo | [`memory-cache/`](../../examples/memory-cache/) |
| **intention** *(Tier 0)* | per-repo architectural-intention corpus (`intention: { source: file, ref, gate, covers }`) — `consult` prepends the phase's matching living pages into the design/planning contract slot (advisory, slot 1 — no second injection surface); `record` routes ruling/page writes through the same seam the `file` adapter already uses; `assert-fresh` flags a changed path whose covering page went untouched (`INTENTION-DRIFT`), waivable per page (`INTENTION-WAIVE`). `intention.gate` chooses `advisory` (default) or `blocking`; `intention.covers` names load-bearing scopes a page must exist for. See [`docs/contributing/specs/intention.md`](../contributing/specs/intention.md) for the port contract. | a `blocking` gate on a thin/under-adopted corpus stalls on false positives — start `advisory` and promote once the corpus is populated | [`intention-corpus/`](../../examples/intention-corpus/) |
| **policy** *(Tier 0)* | per-repo/per-user permission layer over outward/hard-to-reverse VCS-port actions. The `policy:` manifest key accepts `always`, `ask`, and `never` verdict lists over the action vocabulary (`isolate`, `commit`, `push`, `propose`, `integrate`, `teardown`, `external-send`, `backlog-write` — note `integrate` = merge, `propose` = pr-create). Per-action defaults are keyed by reversibility: local reversible actions (`isolate`, `commit`, `backlog-write`) default to `always`; remote/hard-to-reverse actions (`push`, `propose`, `integrate`, `teardown`, `external-send`) default to `ask`, so an unconfigured repo behaves as today (merge still stops for confirmation). Three scopes fold in one direction (`per-invocation > project > user`): user `~/.claude/craft-policy.md` < project manifest `policy:` < per-invocation `--policy`. An explicit `always` verdict for `integrate` or `propose` supersedes craft's hardcoded merge/PR confirmation, enabling unattended headless auto-merge. The three engine floors (`never-commit-on-red`, `validation-triage-gates-propose`, `artifact-handoff`) are not nameable actions and cannot be reached by any verdict. See [`docs/contributing/specs/policy.md`](../contributing/specs/policy.md) for the port contract. | a misconfigured policy (unknown action or verdict, non-list value, intra-scope double-verdict) fails manifest-lint loudly, never silently | [`policy-headless-merge/`](../../examples/policy-headless-merge/) |
| **lessons** *(Tier 0)* | per-repo corpus of evidence-bound lessons (`paths.lessons`, default `docs/lessons/`) — the default-on `lessons` phase harvests them from the run ledger and `consult` injects the few matching a phase (`lessons.max_injected`, default 3). Advisory, never a gate; `pipeline.skip: [lessons]` turns the harvest off. See the [lessons guide](lessons.md). | a lesson without repo-path evidence is never drafted | [`lessons-corpus/`](../../examples/lessons-corpus/) |
| **doctrine** *(Tier 0)* | per-repo principles distilled from your rulings (`paths.doctrine`, default `docs/DOCTRINE.md`) — the decisions phase adopts a recommendation an entry covers, and writes new entries with no dialog: when a rule drafted from your answer survives one blind test by a sub-agent (its ruling is then marked `(tested)`), otherwise when independent rulings agree and you made one of them. The PR body lists each rule the test rejected. When you reverse a ruling, the entry that cites it is withdrawn, or lists your new ruling as a counter-case. You veto in the PR: set the entry's Rule to `withdrawn — <reason>`. `doctrine-lint` keeps every citation pointing at a live ruling and refuses an entry with no ruling of yours behind it | a live entry citing a superseded ruling fails the lint until re-pointed | — |
| **user doctrine** *(Tier 0)* | your own rules, on your machine: set `CRAFT_USER_DOCTRINE` to the absolute path of a markdown file, and craft ranks choices with the lines you mark `PUBLIC: ` (see [below](#your-own-rules-on-your-machine)) | no default and no manifest key; only marked lines in a publishable form are read | — |
| **reference** *(Tier 0)* | one line, `reference: git 2.56.1`, names the tool your product copies — the design runs it and pins what it does, a pinned row is cited as `REFERENCE(<pin row>)` and ranks above your instructions, and a pick that departs from it is asked unless a ruling settles it | each cited behaviour is pinned by a run of the reference | — |
| **rulings register** *(Tier 0)* | the register of ratified rulings (`paths.rulings`, default `docs/RULINGS.md`) — checked by `rulings-lint`, surfaced to phases by `rulings-hint` with an index of precedents by trade-off, and imported from an existing ADR corpus by `rulings-migrate`. Append ` Rejected: <reason>.` to an adopted line to veto it. Only a `Ruled:` line overturns a ruling: `rulings-lint` refuses an adopted line that supersedes a keyed line without keeping its key and pick | a ruling the register does not list is not a ruling | — |
| **DoD artifact** (`docs/DOD.md` or `paths.dod`) *(Tier 1)* | per-criterion acceptance-criteria check in the `validation` phase (default-ON); absence warns, never blocks | you own and maintain the checklist | [`dod-artifact/`](../../examples/dod-artifact/) |

#### Your own rules, on your machine

Some rules are yours in every repository. Keep them in a markdown file you keep anywhere, outside
the repository. Then set `CRAFT_USER_DOCTRINE` to its absolute path, in your shell profile or your
harness's user settings. There is no default path and no manifest key. With the variable unset,
craft behaves as before.

Only a line that starts with `PUBLIC: `, at the very start of the line and outside a fenced block,
is passed on. The rest of the file stays private. craft never prints the path and never writes the
file.

```markdown
## Types first
Learned on the billing work, see my notes.

PUBLIC: types over runtime checks
PUBLIC: measure or probe a fact before a choice rests on it
```

Here the two `PUBLIC: ` lines are rules. The heading and the note are not passed on.

**Where a marked line counts.** At the top of the file, below a blank line, below the end of a
fenced block, or below another rule. Right under a heading or a prose line it is left out. So leave
a blank line above each rule or block of rules.

**The form of a rule.** At most 80 characters. Words of letters and digits, with single spaces
between them. `'` and `-` go only inside a word, before a letter. A line in another form is left out.
At most the first 20 rules are read.

**What stops the reading.** craft stops at the first line it cannot place the way a markdown reader
would. It leaves out every marked line from there to the end of the file. Such a line is:

- a fence that is indented, or that sits behind a list or quote marker;
- a line that starts with `<`, at most three spaces in and outside a fenced block. It may open an
  HTML block, a comment or a tag. An autolink at the start of a line counts too;
- a line that holds a lone carriage return.

To withdraw a rule, delete its mark or comment the line out.

**Check your file.** From the plugin's root, with the variable set:

```
$ node engine/bin/owner-hint.js
Owner principles (rank options with these):
- OWNER(types over runtime checks)
- OWNER(measure or probe a fact before a choice rests on it)
```

Standard output is exactly what craft reads from your file. Notes go to standard error, each
prefixed `craft-owner-hint: `. A note about a line gives its number and a reason, never its text:

| Note | Meaning |
|---|---|
| `CRAFT_USER_DOCTRINE is not an absolute path; ignored` | set an absolute path |
| `CRAFT_USER_DOCTRINE names no readable file; ignored` | no file there, or it cannot be read; a read error adds its code, such as `(EACCES)`, before `; ignored` |
| `the user doctrine holds no PUBLIC line` | nothing is marked |
| `line <n>: not a publishable rule; left out` | reword the rule to the form above |
| `line <n>: needs a blank line above it; left out` | add the blank line |
| `line <n>: a markdown reader may hide or fence what follows; PUBLIC lines left out: <k>` | fix line `<n>`, or move your rules above it |
| `<n> rules over the cap of 20; left out` | only the first 20 are read |

**How craft uses the rules.** The `requirements` and `design` authors and the `decisions` phase get
them as one more source that ranks options. They rank below the repository's own rulings, precedents
and doctrine. A ruling that rests on one cites it as `OWNER(<public line>)`, so a reader needs no
access to your file. `rulings-lint` accepts that basis only when its text has the publishable form.

craft does not move a rule into your file. To move a repository rule there yourself, add the
`PUBLIC: ` line by hand, then set the doctrine entry's Rule to `withdrawn — <reason>`.

### How Tier 2 works — the `extends:` block

A derived plugin B (`dependencies: ["craft"]`) ships skill and agent *content* addressed by
namespaced name (e.g. `pluginB:my-phase`, `pluginB:my-agent`). **The content lives in the
derived plugin; the wiring lives in the repo manifest.** Because a plugin cannot read another
plugin's files (SP2 file-access constraint), the engine never reads plugin B's files directly —
the descriptor data is carried by the repo `.claude/workflow.md` that craft already reads.

Add a top-level `extends:` block to your manifest. Four sub-blocks are accepted:

```yaml
extends:
  phases:              # registered SE steps — all descriptor data is manifest-carried
    - id: bench
      procedure: pluginB:bench        # namespaced dispatch target
      role: pluginB:bench-runner      # must appear in agents: below
      archetype: harness              # required; one of setup, specification, construction,
                                      #   harness, refinement, delivery
      contract: [harness-exec]        # optional; values drawn from the closed bundle vocab:
                                      #   core, producer, construction, harness-read,
                                      #   harness-exec, delivery, refinement, escalation
      consumes: [change]              # optional string arrays
      produces: [bench-report]
      after: validation               # optional insert anchor
      gate: "pluginB-bench --check"   # optional gate command
  agents:              # registered roles — the roleExists "installed" set
    - pluginB:bench-runner
    - pluginB:domain-planner
  profiles:            # registered whole-flow modes (full + typed — all six archetypes required)
    audit:
      setup: inline
      specification: agent
      construction: agent
      harness: agent
      refinement: agent
      delivery: inline
  backlog-adapters:    # registered backlog ports; ref must exist at lint time
    - name: acme-tracker
      ref: .claude/workflow/acme-backlog.sh
```

**Insert vs. replace.** A registered phase whose `id` matches a default phase id *replaces* that
default wholesale — a full descriptor swap, no field inheritance. A registered phase with a new id
*inserts* using the same anchor/graph path as `pipeline.insert`. In both cases the engine applies
the same graph, strand, and gate discipline; the insert or replace never bypasses it.

**The invariant core still binds.** A registered phase's `contract:` must draw only from the
closed `BUNDLE_VOCAB`; the engine-owned core bundle is always prepended unconditionally. A derived
plugin can re-home a default slot, but it cannot lower the floor — there is no `extends` key that
reaches the invariant core (§2).

A phase whose template has a Decision-candidates section lists both `producer` and `escalation`: the
first tells the author to resolve each row, the second holds the test for asking you.

### Always available (any tier), and never injectable

- **Mechanical:** repo `.claude/hooks` (unforgettable rules) + lifecycle `scripts:`
  (`post-setup`/`pre-teardown`). Automatic — not even named in the manifest.
- **Derived, not wired by you:** the **retrieval strategy** (how agents read code —
  LSP/RAG/RTK/Serena/native) is sourced from your project/user settings + auto-detected env, then
  injected by the engine. Declare `retrieval:` only to override detection; never encode it in a
  plugin (G14).
- **Not injectable:** the invariant core (§2). Changing it is an engine change.

### Precedence — when two settings touch the same knob

The four-layer story — engine defaults < user scope < project manifest < per-invocation
flags — is stated once in [concepts.md](concepts.md) Frame 3; what follows is
the exact per-knob fold order underneath it.

- **Execution:** `phases.<id>.execution` > `pipeline.profile` > top-level `execution:`.
- **Model:** manifest `models.<agent>` > the agent's pin > `models.fallback` > the session model.
- **Per-invocation flags** (`--profile`, `--skip`, `--harness`, `--policy`, `--boundaries`, `--config`, …) fold over the manifest at **highest**
  precedence — tailor a single run without editing the file.
- **`--config <name>`** selects *which manifest file is read* for the run, instead of
  `.claude/workflow.md`. It does not fold a knob inside the manifest — it chooses which file the
  other flags fold over. `--config` and `--profile` compose: both may appear together.

Resolution folds across two scopes, mirroring the `~/.claude/craft-policy.md` user layer above (one
scope shallower — `--config` is itself the per-invocation selector, so there's no third file layer
on top):

| Order | Candidate | Wins when |
|---|---|---|
| 1 (local) | `./.claude/craft-<name>.md` | present — always wins |
| 2 (user) | `~/.claude/craft-<name>.md` | local absent and user present |
| — | — | neither present ⇒ loud stop naming **both** paths |

An absent user-scope file is never an error — it's simply "no user layer" — but an absent target at
*both* scopes is a loud stop, never a silent fallback to `.claude/workflow.md`.

#### `--harness <phase>.<knob>=<value>` — per-invocation harness override

Repeatable (one knob per flag; repeat for several). The `.harness.` path segment is implied —
`--harness review.passes=2` writes `phases.review.harness.passes = 2` for that invocation only,
winning over both the manifest harness and `pipeline/default.yml`.

**Grammar:** `<phase>.<knob>=<value>` — exactly one dot separating phase from knob, then `=` and the value.

**Coercion** — value is type-coerced by knob name:

| Knob | Coerces to | Note |
|---|---|---|
| `passes`, `max_cycles` | integer | non-integer string → rejected |
| `convergence` | number **or** string | `low-only`/`none` stay as-is; otherwise parsed as a number |
| `dimensions` | comma-split list | e.g. `code,security,tests` |
| `techniques` | comma-or-object list | repo-declared technique names or config objects |
| `scope` | string | identity |
| *(unknown knob)* | string | passes through; `validateHarness` allows unknown sub-keys |

**Fail-closed:** malformed grammar (no `=`, empty phase or knob, more than one `.` before `=`) exits 2
with `pipeline-resolve: --harness expects <phase>.<knob>=<value>`. Reserved names (`__proto__`,
`constructor`, `prototype`) as phase or knob also exit 2. An unknown phase id exits 2 with
`unknown phase: <id>`; a bad knob value (e.g. `passes=2.5`, `passes=0`) exits 2 with the same
per-knob message a bad manifest produces (e.g. `phases.review.harness.passes must be a positive integer`).

**Example:**

```bash
/craft:run --harness review.passes=2 --harness review.convergence=3 TICKET-42
```

Runs the review harness with 2 reviewers per dimension and stops when ≤ 3 non-LOW findings remain
(numeric convergence, R-097), for this invocation only.

**Cost basis for the fan-out advisory.** This repo's own committed telemetry puts a reviewer
spawn at a pooled median near 92,500 tokens across 72 records, so eight reviewers is roughly 740,000
tokens for round one alone, and the phase passes a million once the default `max_cycles: 3` adds its
fix-delta rounds (measured median 58,052 each). Pipeline resolution records an advisory line when the
resolved `dimensions.length × passes` exceeds eight — double the shipped default of four — and it caps
nothing. This is not the "2-4 agents" case: craft's reviewers are read-only, independently-oriented
lenses over the same diff (`contracts/harness-read.md:1`), so independence is the feature and cost is
the only thing the advisory speaks to.

#### `--policy <action>=<verdict>` — per-invocation policy override

Repeatable (one action per flag; repeat for several). Sets a single action's verdict at highest
precedence for that run only — overrides both the project manifest `policy:` block and the user
`~/.claude/craft-policy.md`. The primary use is the **headless pre-approval channel**: an outer
harness passes `--policy integrate=always` to authorize an unattended merge for that run without
editing the manifest (R-130).

**Grammar:** `<action>=<verdict>` — exactly one `=`; `action` must be one of `POLICY_ACTIONS`
(`isolate`, `commit`, `push`, `propose`, `integrate`, `teardown`, `external-send`, `backlog-write`);
`verdict` must be one of `always`, `ask`, `never`.

**Fail-closed:** missing `=`, an unknown action, or an unknown verdict → exit 2 with
`pipeline-resolve: --policy expects <action>=<verdict>`.

**Example:**

```bash
/craft:run --policy integrate=always --policy propose=always TICKET-42
```

Authorizes unattended merge and PR creation for this invocation only (the headless end-to-end
auto-merge path). An unconfigured or `ask`-defaulting repo is not changed; only this run is
affected.

---

## 4. Examples index — a sample per point

Every Tier-0/1 injection point maps to a runnable [`examples/`](../../examples/) sample. Each example's
`workflow.md` is a real, lint-clean manifest with prose; the `examples-lint` CI gate keeps them valid.

| Point | Sample | Notes |
|---|---|---|
| #1 skip | [`skip-phase/`](../../examples/skip-phase/) | dependency-checked skip |
| #2 model | [`model-routing/`](../../examples/model-routing/) | per-agent model + fallback |
| #3 gate | [`gate-command/`](../../examples/gate-command/) | supply the gate command |
| #4 execution / #5 profile | [`lean-profile/`](../../examples/lean-profile/) | profiles are sugar over per-phase `execution:` |
| #6 harness config | [`review-harness/`](../../examples/review-harness/) | tune the review harness |
| #7 backlog source | [`backlog-custom/`](../../examples/backlog-custom/) | `custom` resolver script |
| #8 context file | [`karpathy-as-context/`](../../examples/karpathy-as-context/) | global behavioral pack |
| #9 override file | [`override-procedure/`](../../examples/override-procedure/) | project-shaped procedure body |
| #10 agent/skill swap | [`role-swap/`](../../examples/role-swap/) | `role:` / `procedure:`, contract preserved |
| #11 insert a phase | [`everything-claude-toolkit/`](../../examples/everything-claude-toolkit/) | five points in one grab-bag |
| #12 DoD artifact | [`dod-artifact/`](../../examples/dod-artifact/) | author `docs/DOD.md` or set `paths.dod`; validation asserts it (default-ON) |
| #13 derived-plugin extension | [`derived-plugin/`](../../examples/derived-plugin/) | `extends:` block — phases/agents/profiles |
| enable a default-off phase | [`requirements/`](../../examples/requirements/) · [`architecture/`](../../examples/architecture/) | `phases.<id>.enabled: true` |
| methodology declination (opt-in) | [deliberation-review/](../../examples/deliberation-review/) | per-phase role swap for a high-stakes review lens; ~2× cost, not a default |
| policy — headless auto-merge | [`policy-headless-merge/`](../../examples/policy-headless-merge/) | `policy: { always: [integrate, propose] }` — supersedes merge/PR confirmation |
| intention corpus | [`intention-corpus/`](../../examples/intention-corpus/) | `intention: { source: file, gate, covers }` — living pages into the design/plan contract |
| lessons corpus | [`lessons-corpus/`](../../examples/lessons-corpus/) | `paths.lessons` · `lessons.max_injected` — evidence-bound lessons injected per phase |
| memory cache | [`memory-cache/`](../../examples/memory-cache/) | `memory: { source: file }` — advisory per-repo learning cache |
| phase required | [`phase-required/`](../../examples/phase-required/) | `phases.<id>.required: true` — pin a phase against auto-skip |
| pipeline reorder | [`pipeline-reorder/`](../../examples/pipeline-reorder/) | `pipeline: { reorder: [...] }` — dependency-checked phase reordering |
| hygiene gate | [`hygiene-gate/`](../../examples/hygiene-gate/) | `hygiene: { gate: blocking }` — promote the two touched-diff lints together |

Samples that reference a context/override body keep those files under
[`examples/.claude/workflow/`](../../examples/.claude/workflow/) so each manifest lints as-is; in your
repo they'd sit at your project root's `.claude/workflow/`.

To generate a manifest covering the full catalog interactively rather than hand-writing it, use `craft:init` (see §5).

### Running craft in a loop — a use-pattern

The loop is an operator-owned outer harness, not an engine feature: craft runs one gated pass per
invocation and does not loop internally. The canonical interactive form is Claude Code's `/loop`
self-paced over the printed run record, e.g. `/loop /craft:run TICKET-42`; after each pass the model
reads the run record's `verify:` verdict — stop on `verify: DoD met`, run another pass on a
`verify: … unmet`, surface-and-halt on any other blocker or a `NO-OP(verify):`. The headless form
(no model in the loop) drives `craft-pi`, which prints no run record — the operator's harness keys
on its binary exit code (`0` = met, `2` = another pass needed or blocked) under a DoD-presence
precondition that makes `exit 0 ⇒ met` sound. Both forms are bounded and loud: a small iteration cap prevents an infinite
spin; non-convergence is surfaced, never swallowed. See the recipe for the full stop-condition tables
and the engine-native-loop rejection: [examples/loop/](../../examples/loop/).

### Long sessions — auto-compaction (Claude Code)

Claude Code auto-compacts a session's context once it crosses a threshold computed from
`autoCompactWindow`: compaction fires at `autoCompactWindow − 33000` (the 1M-context default
fires at 967000). Recommended for a craft run: `autoCompactWindow: 233000`, which fires at
200000 — comfortably inside every phase's working context.

Set it per session with `claude --settings '{"autoCompactWindow":233000}'`, or once in your
user settings to apply it everywhere. The value is read at launch only and inherited
unchanged by every spawn for the life of the process — a sub-agent spawned above the
threshold will compact mid-task exactly like the orchestrator would.

craft ships two hooks that fire on an automatic compaction and are silent outside a craft
run: `reorient-after-compact.sh` (`SessionStart`, matcher `compact`) prints the run ledger's
path and the one call that rebuilds the run back into context, and `steer-compact-summary.sh`
(`PreCompact`) steers the summariser to keep the run-id, ledger path and in-flight phase.
Both no-op when no run is active.

craft never writes the user's settings — no script and no orchestrator instruction edits
`autoCompactWindow`. Raising the window is a one-time choice you make in your own
configuration.

### Phase boundaries — --boundaries / pipeline.boundaries

A run has three fixed boundaries, where it can stop and start again with a smaller context. They
sit before the first phase of the next block: before `implementation`, before `review` and
before `validation`. When the run skips all the phases of a block, the boundary moves to the
next phase that runs. Two boundaries that land on the same phase stop once. A boundary with no
phase left after it does nothing. A `compact` run can also be cut elsewhere, where its context
is large.

| Mode | What happens at a boundary |
|---|---|
| `continue` | Nothing. The run walks on in the same session. |
| `compact` | The session ends a turn, craft compacts it, and the run continues. This is the default. |
| `split` | The run stops. You continue it in a new session. |

Pick a mode for one run:

```bash
/craft:run --boundaries continue add a CSV format to the export command
```

To keep the 2.1.0 behaviour for the repository, copy this line into the frontmatter of
`.claude/workflow.md`. The flag wins over the manifest.

```yaml
pipeline: { boundaries: continue }
```

When the manifest already has a `pipeline:` key, add `boundaries: continue` under it.

- At a `compact` boundary, an interactive or background session, driven or not, continues by
  itself after the compaction. Nobody has to type. While it compacts, the status line reads
  `waiting on you — <phase>`.
- At the three fixed boundaries, `compact` compacts from 120000 context tokens up. Below that the
  session still ends its turn, then goes on uncompacted and the ledger records why.
- Elsewhere, `compact` also cuts the run where it holds 250000 context tokens or more: at the
  entry of a phase after `design`, or at the start of a review cycle after the first. The entry
  of the phase just before a fixed boundary is left out, because that boundary compacts right
  after the phase. Below that nothing shows: no pause and no line in the ledger. The size has no
  setting. `continue` and `split` runs get no size cut.
- With `autoCompactWindow: 233000`, Claude Code compacts the session at 200000 tokens, before a
  size cut can be offered.
- A `claude -p` or SDK session walks on uncompacted: no boundary mod answers there. A tool with
  no craft mod also walks on uncompacted.
- The status line reads `boundary before <next> — type to continue` when a compact boundary
  stalls. Type anything to continue without the compaction.
- `split` prints a command: `/craft:run --join <run-id>`. Run it in a new session started in
  the same directory. Approvals given in the old session do not carry over. Add your own
  `--policy` to the command if you want one.
- After a `split` stop, a message typed in the old session that does not ask to continue the
  run there is answered and leaves the boundary alone, so the new session can still join. When
  you ask, the old session crosses with `continued in the yielding session`. Once another
  session has joined, the old one can no longer take the run back.

### Run progress — status line (Claude Code)

craft ships a Claude Code mod that shows where a run stands. Inside a craft run the line under
the prompt reads:

```
craft ■■■■■▶□□□□□ 5/11 · ▸ review c2 · next refactoring · working
```

- the bar has one cell per pipeline phase: `■` done, `▶` in progress, `□` pending;
- `5/11` counts done phases over total phases;
- `▸` names the phase in flight; parallel phases are joined with `∥`, a review cycle shows as `c<n>`;
- `next` names the first pending phase not already shown after `▸`;
- the last field is the attention value:
  - `working` — the run is mid-turn;
  - `waiting on you — <phase>` — the turn ended or a question is open, and the run needs your
    input. It also shows during the compaction at a `compact` boundary, which needs nothing from you;
  - `waiting on background — <phase>` — the turn ended while a background validation job is alive;
  - `closed` — the run's ledger is gone; the line clears at your next turn.

The line fits 80 cells whatever the terminal. Past that, `next` goes first, then the bar;
`<done>/<total> · ▸ <phase> · <attention>` always stays. A terminal narrower than 80 columns may
clip or wrap it.

A run opened before the `EFFECTIVE:` line existed shows
`craft <run-id> · <phase> · <done>/<total> · <attention>`, with no bar and no `next`.

For more detail than the line gives, ask Claude in the chat.

Mods must be turned on in Claude Code for the line to draw; with mods off, craft's command
hooks keep working, the status line is missing, and a `compact` boundary walks on uncompacted.
The mod reads the run ledger and never writes it. In a `compact` run it adds one line to a tool
result, to acknowledge a boundary or to offer a size cut. It acts on the session only at a
`compact` boundary, where it compacts and submits the message that continues the run. It is
fail-open: outside a craft run nothing is drawn, and a failure inside the mod is logged at debug
level and skipped.

Claude Code loads the mod and craft's agents when it starts, and `/clear` keeps them. After an
update of craft, run `/reload-plugins` or restart Claude Code before the next run. Otherwise the
run follows the new skills with the old mod and the old agents: a mod older than the size cut, for
example, never offers one.

---

## 5. Tailor in one sitting

The whole point: a few small modifications, maximum power. Say you want to **route review to a
deeper model**, **tune the review harness**, **skip refactoring**, and **add house rules** — that's
points #2, #6, #1, and #8, in one file:

```yaml
# .claude/workflow.md (at your repo root)
---
context: .claude/workflow/house-rules.md   # #8 — global rules into every agent
models:
  reviewer: opus                           # #2 — deeper model for the review harness
  fallback: sonnet
pipeline:
  skip: [refactoring]                      # #1 — drop the structure pass (dependency-checked)
phases:
  review:
    harness:
      dimensions: [code, security, tests]  # #6 — tune the review harness
      max_cycles: 2
---
```

Then:

```bash
# 1. Validate — misconfiguration fails loudly, never silently.
node engine/bin/manifest-lint.js .claude/workflow.md     # or: scripts/manifest-lint.sh

# 2. Run.
/craft:run "<backlog-id | path/to/spec.md | feature description>"
```

`manifest-lint` refuses on any unknown key, a missing context/override file, or a malformed value —
so a typo is caught before the run, not midway through it. A nested `pipeline.insert` entry (the
`phase:{}` wrapper) is also rejected; use the flat `{ after, id, … }` sibling shape instead. No manifest at all = strong defaults via
capability probing (lockfile detection, test-script discovery, technique-config probe, remote probe);
declare only what probing can't infer.

That's the loop: pick the points, write the lines, lint, run. Reach for Tier 1 when one line isn't
enough (your own agent, your own procedure body, a new phase), and Tier 2 when you want to package it
as a shareable plugin — see [`derived-plugin/`](../../examples/derived-plugin/) and §3 above.

### Interactive alternative — `craft:init`

Rather than hand-authoring, run `craft:init` inside the repo to get an interview-driven guided
on-ramp. It probes the repo (ecosystem, test command, remote, validation/architecture tooling), walks
you through the full Tier-0/1 catalog with probe-grounded defaults, and writes a **named** manifest
— a complete, lint-clean sibling of `.claude/workflow.md`:

```bash
# Generate a named customization interactively (lands at .claude/craft-<name>.md by default).
/craft:init

# Pre-fill the land scope instead of answering the interview question.
/craft:init --scope user

# Load it for a run — resolves local-then-user, per the --config precedence above.
/craft:run --config <name> "<backlog-id | path/to/spec.md | feature description>"
```

The interview asks where the config should land — this repo (`local`, the default, unchanged
behavior) or your user config (`user`, portable across every repo) — and `--scope user|local` can
pre-fill that answer for a headless run; either way the interview question still confirms it.
Landing at user scope while a local config of the same name already exists **warns** (the local
copy shadows it at read time, per the resolution order above) but still lands — it never silently
overwrites the local file.

A user-scope config must be self-contained: its file references resolve from your home folder, not from the
repository, so one that carries a repo-relative reference (e.g. `context: docs/house-rules.md`) is
rejected before the move, unless your home folder holds a file at that path. Stick to repo-agnostic knobs for a user-scope config —
`pipeline.skip`, `models.*`, `policy` verdicts, `phases.<id>.execution`/`role`/`harness`, and
similar — anything file-ref-bearing belongs at local scope instead.

Named configs coexist as siblings of `.claude/workflow.md` at either scope; the live default
manifest is never touched by a named run. Multiple named configs can coexist per scope (e.g. `ci`,
`strict-review`, `solo`). Re-running `craft:init` for an existing name regenerates that file in
place; a failed lint leaves the prior version untouched. The hand-author path above is still the
direct route if you know exactly what you want — `craft:init` is the guided on-ramp for exploring or
bootstrapping.

### Relocating a named config — `craft:promote-config`

To move a named config to the other scope after the fact, without re-authoring it, run
`craft:promote-config <name>`. By default it **promotes** local → user — a move, not a copy: the
local file is removed once the user-scope copy lands clean, so the config lives at exactly one scope
afterward, never both. Pass `--demote` to go the other way, user → local.

```bash
# Move .claude/craft-ci.md to ~/.claude/craft-ci.md.
/craft:promote-config ci

# Move it back.
/craft:promote-config ci --demote
```

The destination is linted before anything moves — the same self-contained-config rule that governs
`craft:init`'s user-scope landing holds here too, so a config carrying a repo-relative reference is
refused at the destination and the source is left untouched. If a config of that name already exists
at the destination, the move refuses unless you pass `--force`.
