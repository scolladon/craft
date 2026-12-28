---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: f3226400520cedbe
    confidence: 5
    provenance:
      run: unpinned-sentences
      commit: 0d948f7
      date: '2026-12-28'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: node --test <touched-tests> && bash scripts/static-lints.sh
    confidence: 5
    provenance:
      run: unpinned-sentences
      commit: 0d948f7
      date: '2026-12-28'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: unpinned-sentences
      commit: 0d948f7
      date: '2026-12-28'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: ed39464ece83601a
    confidence: 5
    provenance:
      run: unpinned-sentences
      commit: 0d948f7
      date: '2026-12-28'
findings: []
part-sizing:
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 5
    provenance:
      run: unpinned-sentences
      commit: 0d948f7
      date: '2026-12-28'
  - concern: part-sizing
    size: skill-prose
    outcome: pass
    confidence: 1
    provenance:
      run: bookkeeping-calls
      commit: 3dcf594
      date: '2026-12-25'
  - concern: part-sizing
    size: eval-fixture
    outcome: pass
    confidence: 1
    provenance:
      run: bookkeeping-calls
      commit: 3dcf594
      date: '2026-12-25'
  - concern: part-sizing
    size: bin-with-main
    outcome: pass
    confidence: 2
    provenance:
      run: unpinned-sentences
      commit: 0d948f7
      date: '2026-12-28'
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 1
    provenance:
      run: unpinned-sentences
      commit: 0d948f7
      date: '2026-12-28'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: 0d948f7 / 2026-12-28

## gate-cmd
- confidence: 5 | provenance: 0d948f7 / 2026-12-28
- confidence: 5 | provenance: 0d948f7 / 2026-12-28

## validation-tool
- confidence: 5 | provenance: 0d948f7 / 2026-12-28

## findings
_(none)_

## part-sizing
- confidence: 5 | provenance: 0d948f7 / 2026-12-28
- confidence: 1 | provenance: 3dcf594 / 2026-12-25
- confidence: 1 | provenance: 3dcf594 / 2026-12-25
- confidence: 2 | provenance: 0d948f7 / 2026-12-28
- confidence: 1 | provenance: 0d948f7 / 2026-12-28
