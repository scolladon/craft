---
name: design
description: Craft phase 2 - produce the feature design doc via the designer agent; returns decision candidates for the decisions phase.
---

# craft:design

## Preamble (always runs — non-overridable)

1. `manifest-lint.sh` must pass (skip if the orchestrator already ran it this turn);
   read manifest. Standalone: scope defaults to the current branch vs the default
   branch; establish global-context preconditions against the current checkout root.
2. Probe: design docs directory (`paths.design`, else `docs/design/`, create if
   absent); repo's own design template, else `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/templates/design.md"`.
3. If a `requirements` artifact was produced this run, treat it as a hard input (read
   it, design against it); else self-supply requirements in the design doc's own section.
4. **Intention consult surface (advisory).** The phase receives the intention consult
   slice on slot 1 — the `IntentionView` entries whose subjects intersect this phase's
   change scope, prepended into the injected contract block alongside the memory hint
   (see `skills/run/SKILL.md` step 4). An empty slice means the phase runs its own probes.
5. **Owner sources surface (advisory).** The spawn receives the rulings hint with its precedent
   index and the owner hint on slot 1 (see `skills/run/SKILL.md` step 4), and the doctrine path.
   Standalone, build both hints with the calls of `skills/decisions/SKILL.md` Preamble 3, the brief
   path in place of the design doc path. An absent one is omitted and never stops the phase.
6. **Contract block.** Skip this item when the run already assembled the block. Standalone, run
   ```
   node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/contract-assemble.js" \
     --descriptor-id design [--manifest <manifest-path>]
   ```
   with `--manifest` when the repository has one, and prepend its output to the spawn;
   a non-zero exit stops the phase.

## Procedure (default body — a manifest `override:` replaces everything below)

1. Spawn **craft:designer** with: the resolved brief; the absolute working directory;
   the output path `<design-dir>/<slug>.md`; the template; the commit message
   `docs(design): <slug>`; the manifest's global + design-phase `context:` files
   verbatim; the resolved doctrine path (`paths.doctrine`, else `docs/DOCTRINE.md`)
   when the file exists; the two hints of Preamble 5.
2. When it returns: READ THE DOC (not the agent's exploration). Sanity-check it
   against the brief; verify the commit exists and the Decision-candidates section is
   present (possibly empty), and that each row holds `Level:` and ends with `Basis:` or
   `ASK(`. A row that lacks one is triaged from its prose.
3. Carry the decision candidates forward to the decisions phase with their verdicts. The
   verdicts are proposals; nothing is asked in this phase. Record the outcome in the run record.
4. Dead agent → respawn fresh from the brief + whatever the doc already contains.
