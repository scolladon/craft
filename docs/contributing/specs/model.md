---
subjects:
  - adapters/*/src/model-tier-map.js
---
# Model adapter spec

## Port interface

- `select(model) → handle` — bind the run to a model tier/id; the adapter maps the tier to its
  own worker-model primitive and returns an opaque handle the runtime passes back to the worker.
  - **pre**: `model` is already resolved by core policy (the orchestrator owns resolution order;
    the adapter only receives the resolved tier string).
  - **post**: the worker runs on that model. If the adapter cannot reach the model (model down /
    provider key absent) it raises a model-down signal, which core handles via its
    retry-then-degrade policy (Core policy retained) and respawn from the artifact — NOT via the
    blocker protocol.

- `isAvailable(model) → bool` — adapter probe; lets core skip a known-down tier during
  fallback re-resolution without attempting a spawn that will immediately fail.

## Core policy retained (NOT port verbs)

The following decisions are owned by the orchestrator/core and are not re-decided by any
adapter:

- **Resolution order**: `manifest models.<role>` → the descriptor's `model:` field (the
  canonical per-role tier; the agent-def frontmatter pin is the Claude binding of that same
  tier) → `models.fallback` → engine default `sonnet` → session model. For a role the descriptor
  does not name, its agent-def pin takes the place of the `model:` field. This is the single
  source of truth; keep it identical to the "Model resolution & fallback" block in
  `skills/run/SKILL.md`.
- **Transient-overload retry**: a spawn that dies on a transient overload is respawned once on
  the same tier, immediately, before the tier is degraded; any other availability error degrades
  at once, and when an error text matches both classes the permanent class wins. The allowance is
  per spawn; once the tier is degraded, later spawns and retries skip straight to the fallback
  and a retry already in flight finishes on its tier. Keep identical to the "Model resolution &
  fallback" block in `skills/run/SKILL.md`.
- **Degraded-tier memory**: once a tier is known degraded this run, later spawns skip straight
  to the fallback — never pay the same dead spawn twice.
- **Supported class**: Haiku-4.5-and-up. The port exposes only bind + probe; the supported-class
  floor is a core invariant, not a per-adapter decision.
- **model-down is not a task blocker**: it triggers the core retry-then-degrade policy above
  (one same-tier retry on a transient overload, else fallback re-resolution) + respawn from
  artifact. Only a tier that resolves to no provider/key with no fallback available is a
  runtime blocker.

## Binding set

The valid bindings are **`{ claude, pi, opencode, copilot, codex }`**.

## Claude binding

`select`: pass the resolved tier as the `model` param on the Task spawn. The tier-to-SKU
mapping is the agent-def frontmatter `model:` pin in `agents/<role>.md` — each pin names a
Claude SKU for that tier. The descriptor's `model:` field carries the tier string
(`opus|sonnet|haiku`); the frontmatter pin is the Claude binding of that same tier.

`isAvailable`: attempt a minimal probe against the Claude API for the given tier; a
model-availability error returns `false`; core decides whether that degrades the tier.

## Pi binding

`select`: the adapter maps the craft tier (`opus|sonnet|haiku`) to a `provider/model` pair via
the tier map (`adapters/pi/src/model-tier-map.js`, `resolvePiModel` over a committed
`DEFAULT_TIER_MODELS` default — the pi-native `anthropic/claude-{opus,sonnet,haiku}-4-5` ids).
The default map is fully swappable via settings/manifest overrides; `.claude/workflow.md` stays
provider-neutral — `models.<role>` carries tier strings only, never a `provider/model` pin. The
tier→provider mapping is the adapter's concern; the resolution order is core policy, restated
nowhere. The tier map is now a pure unit-tested seam — the same pattern the opencode binding
already holds.

`isAvailable`: checks whether the tier-mapped provider is configured (credentials/key present).
Returns `false` if the tier maps to no configured provider.

## opencode binding

`select`: bind `provider/model` via the agent def's `model:` frontmatter (`agents/craft-<role>.md`),
or `opencode.json`'s `agent.<role>.model`, or `opencode run -m provider/model`. The adapter maps
the craft tier (`opus|sonnet|haiku`) to a `provider/model` pair via the tier map
(`adapters/opencode/src/model-tier-map.js`). The tier→provider mapping is the adapter's concern;
the resolution order is core policy, restated nowhere in this binding.

`isAvailable`: probe whether the tier-mapped provider is configured (credentials/key present).
Returns `false` if the tier maps to no configured provider.

**Failure → blocker**: model-down triggers the core retry-then-degrade policy + respawn from the
artifact — NOT the blocker protocol. A tier that resolves to no provider after exhausting the
full resolution order is a runtime blocker. Semantics identical to the Claude and Pi bindings
above.

## Copilot binding

`select`: the craft tier (`opus|sonnet|haiku`) maps via `adapters/copilot/src/model-tier-map.js`
(`resolveCopilotModel`) to Copilot's `--model` value, with `--effort` as the tier's
reasoning-effort companion (`resolveCopilotEffort`) and `--context` available for the context
tier (`default|long_context`). The frontmatter `model:`/`effort:` pins on
`adapters/copilot/agents/craft-<role>.md` are the Copilot binding of that same tier string,
mirroring the Claude agent-def pin. Stated honestly: the committed default map ships the `auto`
sentinel for every tier, swappable to real model ids without a code change once an authenticated
seat pins them via the on-demand smoke.

`isAvailable`: probe whether the tier-mapped model is reachable for the configured seat or BYOK
provider; a model-availability error returns `false`; core decides whether that degrades the
tier.

## Codex binding

`select`: the craft tier (`opus|sonnet|haiku`) maps via `adapters/codex/src/model-tier-map.js`
(`resolveCodexModel`) to Codex's `-m/--model` value, with `resolveCodexEffort` supplying the
paired `model_reasoning_effort` (`low|medium|high|xhigh|max`; `ultra` exists only on `sol`/`terra`
and is mapped to no tier). **Unlike the Copilot binding, real model ids ship on day one** — the
catalog renders with `codex debug models` requiring no auth, so the committed default map names
real ids rather than an `auto` sentinel.

State the stake plainly: an unknown model id does not error on Codex — it falls back to default
metadata with a warning **and changes which tools are registered**: on 0.180.0 `apply_patch` is
gone and the agent tools arrive as `multi_agent_v1` instead of `collaboration`. That is why the
tier map fails loud on an unknown tier rather than falling back quietly, and why the committed ids
are cross-checked against the auth-free catalog rather than assumed. One committed id fails that
check: `gpt-5.4-mini` (haiku) is not in the bundled catalog of 0.162.1 or 0.180.0, so that tier runs
on fallback metadata.

`isAvailable`: probe whether the tier-mapped model id is present in the auth-free catalog; an
absent id returns `false`; core decides whether that degrades the tier.

## Failure → blocker

**model-down is NOT a task blocker.** A spawn that fails on a model-availability error triggers
the core retry-then-degrade policy (Core policy retained, above) + respawn-from-artifact. The
adapter raises the model-down signal; core handles the rest.

**A tier that resolves to no provider/key** — after exhausting the full resolution order and
all fallbacks — is a runtime blocker. Escalate via the blocker protocol that `contracts/core.md`
injects into every spawn (`{ unit, reason, ≤3 options }`). This spec relies on that injected
invariant and does not restate it.

Failures split by where they are detectable:

**Config errors** (knowable from the manifest alone, no I/O): an unknown tier string in
`models.<role>` or `models.fallback`; a Pi tier with no entry in the tier map and no override
configured. Caught at startup; surface as a non-zero exit before any phase begins.

**Runtime errors** (knowable only at spawn time): an overloaded model gets one same-tier retry,
then the degraded-tier path above; a model that is down, unknown, or refuses access takes the
degraded-tier path above at once. These are not blockers. Only when no tier in the entire
resolution order is reachable does the run escalate a blocker.
