---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: f3226400520cedbe
    confidence: 5
    provenance:
      run: skill-context-split
      commit: 824dbe8
      date: '2026-12-25'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: node --test <touched-tests> && bash scripts/static-lints.sh
    confidence: 5
    provenance:
      run: skill-context-split
      commit: 824dbe8
      date: '2026-12-25'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: skill-context-split
      commit: 824dbe8
      date: '2026-12-25'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 3
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
findings:
  - concern: findings
    file: hooks/reorient-after-compact.sh
    pattern: pasted-path-quoting
    severity: medium
    confidence: 1
    provenance:
      run: skill-context-split
      commit: 824dbe8
      date: '2026-12-25'
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 1
    provenance:
      run: remove-slack-port
      commit: 62cd0a2
      date: '2026-12-23'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 1
    provenance:
      run: derive-rule-from-escalation
      commit: bd3da19
      date: '2026-12-24'
  - concern: part-sizing
    size: skill-prose
    outcome: pass
    confidence: 2
    provenance:
      run: skill-context-split
      commit: 824dbe8
      date: '2026-12-25'
  - concern: part-sizing
    size: eval-fixture
    outcome: pass
    confidence: 2
    provenance:
      run: skill-context-split
      commit: 824dbe8
      date: '2026-12-25'
  - concern: part-sizing
    size: cli-script
    outcome: pass
    confidence: 1
    provenance:
      run: skill-context-split
      commit: 824dbe8
      date: '2026-12-25'
  - concern: part-sizing
    size: hook-script
    outcome: pass
    confidence: 1
    provenance:
      run: skill-context-split
      commit: 824dbe8
      date: '2026-12-25'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: 824dbe8 / 2026-12-25

## gate-cmd
- confidence: 5 | provenance: 824dbe8 / 2026-12-25
- confidence: 5 | provenance: 824dbe8 / 2026-12-25

## validation-tool
- confidence: 3 | provenance: bd3da19 / 2026-12-24

## findings
- confidence: 1 | provenance: 824dbe8 / 2026-12-25

## part-sizing
- confidence: 1 | provenance: 62cd0a2 / 2026-12-23
- confidence: 1 | provenance: bd3da19 / 2026-12-24
- confidence: 2 | provenance: 824dbe8 / 2026-12-25
- confidence: 2 | provenance: 824dbe8 / 2026-12-25
- confidence: 1 | provenance: 824dbe8 / 2026-12-25
- confidence: 1 | provenance: 824dbe8 / 2026-12-25
