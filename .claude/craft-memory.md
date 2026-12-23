---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: 86b6f717303422e2
    confidence: 5
    provenance:
      run: boundaries-on-context-size
      commit: 2af88dc
      date: '2026-12-23'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: boundaries-on-context-size
      commit: 2af88dc
      date: '2026-12-23'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: boundaries-on-context-size
      commit: 2af88dc
      date: '2026-12-23'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 5
    provenance:
      run: boundaries-on-context-size
      commit: 2af88dc
      date: '2026-12-23'
findings:
  - concern: findings
    file: skills/run/SKILL.md
    pattern: a resume line read from the ledger that fails open on an empty range
    severity: medium
    confidence: 1
    provenance:
      run: boundaries-on-context-size
      commit: 2af88dc
      date: '2026-12-23'
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 5
    provenance:
      run: boundaries-on-context-size
      commit: 2af88dc
      date: '2026-12-23'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 5
    provenance:
      run: boundaries-on-context-size
      commit: 2af88dc
      date: '2026-12-23'
  - concern: part-sizing
    size: main-module
    outcome: pass
    confidence: 4
    provenance:
      run: boundaries-on-context-size
      commit: 2af88dc
      date: '2026-12-23'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: 2af88dc / 2026-12-23

## gate-cmd
- confidence: 5 | provenance: 2af88dc / 2026-12-23
- confidence: 5 | provenance: 2af88dc / 2026-12-23

## validation-tool
- confidence: 5 | provenance: 2af88dc / 2026-12-23

## findings
- confidence: 1 | provenance: 2af88dc / 2026-12-23

## part-sizing
- confidence: 5 | provenance: 2af88dc / 2026-12-23
- confidence: 5 | provenance: 2af88dc / 2026-12-23
- confidence: 4 | provenance: 2af88dc / 2026-12-23
