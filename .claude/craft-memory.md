---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: 86b6f717303422e2
    confidence: 5
    provenance:
      run: relay-driven-session
      commit: f60f518
      date: '2026-12-13'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: relay-driven-session
      commit: f60f518
      date: '2026-12-13'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: relay-driven-session
      commit: f60f518
      date: '2026-12-13'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 5
    provenance:
      run: relay-driven-session
      commit: f60f518
      date: '2026-12-13'
findings: []
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 5
    provenance:
      run: relay-driven-session
      commit: f60f518
      date: '2026-12-13'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 4
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
  - concern: part-sizing
    size: main-module
    outcome: pass
    confidence: 2
    provenance:
      run: relay-driven-session
      commit: f60f518
      date: '2026-12-13'
  - concern: part-sizing
    size: shell-script
    outcome: pass
    confidence: 2
    provenance:
      run: relay-driven-session
      commit: f60f518
      date: '2026-12-13'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: f60f518 / 2026-12-13

## gate-cmd
- confidence: 5 | provenance: f60f518 / 2026-12-13
- confidence: 5 | provenance: f60f518 / 2026-12-13

## validation-tool
- confidence: 5 | provenance: f60f518 / 2026-12-13

## findings
_(none)_

## part-sizing
- confidence: 5 | provenance: f60f518 / 2026-12-13
- confidence: 4 | provenance: 945d11d / 2026-12-11
- confidence: 2 | provenance: f60f518 / 2026-12-13
- confidence: 2 | provenance: f60f518 / 2026-12-13
