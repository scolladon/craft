---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: 86b6f717303422e2
    confidence: 5
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 5
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
findings:
  - concern: findings
    file: engine/src/precedents.js
    pattern: a promotion rule satisfied by a forged register shape
    severity: high
    confidence: 1
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 5
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 5
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
  - concern: part-sizing
    size: main-module
    outcome: pass
    confidence: 2
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
  - concern: part-sizing
    size: contract-bundle
    outcome: pass
    confidence: 1
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
  - concern: part-sizing
    size: pipeline-config
    outcome: pass
    confidence: 1
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
  - concern: part-sizing
    size: eval-cases
    outcome: pass
    confidence: 1
    provenance:
      run: doctrine-learning
      commit: cd65aad
      date: '2026-12-22'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: cd65aad / 2026-12-22

## gate-cmd
- confidence: 5 | provenance: cd65aad / 2026-12-22
- confidence: 5 | provenance: cd65aad / 2026-12-22

## validation-tool
- confidence: 5 | provenance: cd65aad / 2026-12-22

## findings
- confidence: 1 | provenance: cd65aad / 2026-12-22

## part-sizing
- confidence: 5 | provenance: cd65aad / 2026-12-22
- confidence: 5 | provenance: cd65aad / 2026-12-22
- confidence: 2 | provenance: cd65aad / 2026-12-22
- confidence: 1 | provenance: cd65aad / 2026-12-22
- confidence: 1 | provenance: cd65aad / 2026-12-22
- confidence: 1 | provenance: cd65aad / 2026-12-22
