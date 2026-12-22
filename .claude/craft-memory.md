---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: 86b6f717303422e2
    confidence: 5
    provenance:
      run: default-compact-boundaries
      commit: 587b529
      date: '2026-12-22'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: default-compact-boundaries
      commit: 587b529
      date: '2026-12-22'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: default-compact-boundaries
      commit: 587b529
      date: '2026-12-22'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 5
    provenance:
      run: default-compact-boundaries
      commit: 587b529
      date: '2026-12-22'
findings: []
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 5
    provenance:
      run: default-compact-boundaries
      commit: 587b529
      date: '2026-12-22'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 5
    provenance:
      run: default-compact-boundaries
      commit: 587b529
      date: '2026-12-22'
  - concern: part-sizing
    size: main-module
    outcome: pass
    confidence: 1
    provenance:
      run: relay-project-optin
      commit: 43c029a
      date: '2026-12-15'
  - concern: part-sizing
    size: shell-script
    outcome: pass
    confidence: 1
    provenance:
      run: relay-project-optin
      commit: 43c029a
      date: '2026-12-15'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: 587b529 / 2026-12-22

## gate-cmd
- confidence: 5 | provenance: 587b529 / 2026-12-22
- confidence: 5 | provenance: 587b529 / 2026-12-22

## validation-tool
- confidence: 5 | provenance: 587b529 / 2026-12-22

## findings
_(none)_

## part-sizing
- confidence: 5 | provenance: 587b529 / 2026-12-22
- confidence: 5 | provenance: 587b529 / 2026-12-22
- confidence: 1 | provenance: 43c029a / 2026-12-15
- confidence: 1 | provenance: 43c029a / 2026-12-15
