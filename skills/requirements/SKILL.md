---
name: requirements
description: Craft requirements phase - produce the product-requirements doc via the requirements-writer agent; returns decision candidates for the rulings conversation.
---

# craft:requirements

## Preamble (always runs — non-overridable)

1. `manifest-lint.sh` must pass (skip if the orchestrator already ran it this turn);
   read manifest. Standalone: scope defaults to the current branch vs the default
   branch; establish global-context preconditions against the current checkout root.
2. Probe: requirements docs directory (`paths.requirements`, else `docs/requirements/`,
   create if absent); repo's own requirements template, else
   `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/templates/requirements.md"`.
3. **Owner sources surface (advisory).** The spawn receives the rulings hint with its precedent
   index and the owner hint on slot 1 (see `skills/run/SKILL.md` step 4), and the doctrine path.
   Standalone, build both hints with the calls of `skills/decisions/SKILL.md` Preamble 3, the brief
   path in place of the design doc path. An absent one is omitted and never stops the phase.
4. **Contract block.** Skip this item when the run already assembled the block. Standalone, run
   ```
   node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/contract-assemble.js" \
     --descriptor-id requirements [--manifest <manifest-path>]
   ```
   with `--manifest` when the repository has one, and prepend its output to the spawn;
   a non-zero exit stops the phase.

## Procedure (default body — a manifest `override:` replaces everything below)

1. Spawn **craft:requirements-writer** with: the resolved brief (and any source
   PRD/spec path); the absolute working directory; the output path
   `<requirements-dir>/<slug>.md`; the template; the commit message
   `docs(requirements): <slug>`; the manifest's global + requirements-phase
   `context:` files verbatim; the resolved doctrine path (`paths.doctrine`, else
   `docs/DOCTRINE.md`) when the file exists; the two hints of Preamble 3.
2. When it returns: READ THE DOC (not the agent's exploration). Sanity-check it
   against the brief; verify the commit exists and the decision-candidates were
   returned, and that each row holds `Level:` and ends with `Basis:` or `ASK(`. A row
   that lacks one is triaged from its prose.
3. The **`design` phase consumes the produced `requirements` artifact**. Carry the
   decision candidates forward to the decisions phase with their verdicts. The verdicts
   are proposals; nothing is asked in this phase. Record the outcome in the run record.
4. Dead agent → respawn fresh from the brief + whatever the doc already contains.
