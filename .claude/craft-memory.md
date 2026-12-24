---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: f3226400520cedbe
    confidence: 5
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 4
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
findings: []
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 2
    provenance:
      run: remove-slack-port
      commit: 62cd0a2
      date: '2026-12-23'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 2
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
  - concern: part-sizing
    size: main-module
    outcome: pass
    confidence: 1
    provenance:
      run: remove-slack-port
      commit: 62cd0a2
      date: '2026-12-23'
  - concern: part-sizing
    size: role-mirrors
    outcome: pass
    confidence: 1
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
  - concern: part-sizing
    size: role-registration
    outcome: pass
    confidence: 1
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
  - concern: part-sizing
    size: skill-prose
    outcome: pass
    confidence: 1
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
  - concern: part-sizing
    size: eval-fixture
    outcome: pass
    confidence: 1
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: bd3da19 / 2026-12-24

## gate-cmd
- confidence: 5 | provenance: bd3da19 / 2026-12-24
- confidence: 5 | provenance: bd3da19 / 2026-12-24

## validation-tool
- confidence: 4 | provenance: bd3da19 / 2026-12-24

## findings
_(none)_

## part-sizing
- confidence: 2 | provenance: 62cd0a2 / 2026-12-23
- confidence: 2 | provenance: bd3da19 / 2026-12-24
- confidence: 1 | provenance: 62cd0a2 / 2026-12-23
- confidence: 1 | provenance: bd3da19 / 2026-12-24
- confidence: 1 | provenance: bd3da19 / 2026-12-24
- confidence: 1 | provenance: bd3da19 / 2026-12-24
- confidence: 1 | provenance: bd3da19 / 2026-12-24
