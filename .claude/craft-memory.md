---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: f3226400520cedbe
    confidence: 5
    provenance:
      run: opencode-guard-fail-loud
      commit: ed5f0c7
      date: '2026-12-26'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: node --test <touched-tests> && bash scripts/static-lints.sh
    confidence: 5
    provenance:
      run: opencode-guard-fail-loud
      commit: ed5f0c7
      date: '2026-12-26'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: opencode-guard-fail-loud
      commit: ed5f0c7
      date: '2026-12-26'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 5
    provenance:
      run: opencode-guard-fail-loud
      commit: ed5f0c7
      date: '2026-12-26'
findings: []
part-sizing:
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 5
    provenance:
      run: opencode-guard-fail-loud
      commit: ed5f0c7
      date: '2026-12-26'
  - concern: part-sizing
    size: skill-prose
    outcome: pass
    confidence: 2
    provenance:
      run: bookkeeping-calls
      commit: 3dcf594
      date: '2026-12-25'
  - concern: part-sizing
    size: eval-fixture
    outcome: pass
    confidence: 2
    provenance:
      run: bookkeeping-calls
      commit: 3dcf594
      date: '2026-12-25'
  - concern: part-sizing
    size: bin-with-main
    outcome: pass
    confidence: 1
    provenance:
      run: session-holder
      commit: 79f4a40
      date: '2026-12-26'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: ed5f0c7 / 2026-12-26

## gate-cmd
- confidence: 5 | provenance: ed5f0c7 / 2026-12-26
- confidence: 5 | provenance: ed5f0c7 / 2026-12-26

## validation-tool
- confidence: 5 | provenance: ed5f0c7 / 2026-12-26

## findings
_(none)_

## part-sizing
- confidence: 5 | provenance: ed5f0c7 / 2026-12-26
- confidence: 2 | provenance: 3dcf594 / 2026-12-25
- confidence: 2 | provenance: 3dcf594 / 2026-12-25
- confidence: 1 | provenance: 79f4a40 / 2026-12-26
