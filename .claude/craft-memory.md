---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: 86b6f717303422e2
    confidence: 5
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 5
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
findings:
  - concern: findings
    file: skills/run/SKILL.md
    severity: high
    pattern: stale-session-holder-rule-fails-open
    confidence: 1
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 5
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 5
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
  - concern: part-sizing
    size: main-module
    outcome: pass
    confidence: 2
    provenance:
      run: relay-project-optin
      commit: 43c029a
      date: '2026-12-15'
  - concern: part-sizing
    size: shell-script
    outcome: pass
    confidence: 2
    provenance:
      run: relay-project-optin
      commit: 43c029a
      date: '2026-12-15'
  - concern: part-sizing
    size: engine-wiring
    outcome: pass
    confidence: 1
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
  - concern: part-sizing
    size: shell-verb
    outcome: pass
    confidence: 1
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
  - concern: part-sizing
    size: cli-verb
    outcome: pass
    confidence: 1
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
  - concern: part-sizing
    size: mod-ack
    outcome: pass
    confidence: 1
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
  - concern: part-sizing
    size: mod-crossing
    outcome: pass
    confidence: 1
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
  - concern: part-sizing
    size: run-prose
    outcome: pass
    confidence: 1
    provenance:
      run: phase-boundary
      commit: 9567f24
      date: '2026-12-15'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: 9567f24 / 2026-12-15

## gate-cmd
- confidence: 5 | provenance: 9567f24 / 2026-12-15
- confidence: 5 | provenance: 9567f24 / 2026-12-15

## validation-tool
- confidence: 5 | provenance: 9567f24 / 2026-12-15

## findings
- confidence: 1 | provenance: 9567f24 / 2026-12-15

## part-sizing
- confidence: 5 | provenance: 9567f24 / 2026-12-15
- confidence: 5 | provenance: 9567f24 / 2026-12-15
- confidence: 2 | provenance: 43c029a / 2026-12-15
- confidence: 2 | provenance: 43c029a / 2026-12-15
- confidence: 1 | provenance: 9567f24 / 2026-12-15
- confidence: 1 | provenance: 9567f24 / 2026-12-15
- confidence: 1 | provenance: 9567f24 / 2026-12-15
- confidence: 1 | provenance: 9567f24 / 2026-12-15
- confidence: 1 | provenance: 9567f24 / 2026-12-15
- confidence: 1 | provenance: 9567f24 / 2026-12-15
