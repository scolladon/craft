---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: f3226400520cedbe
    confidence: 5
    provenance:
      run: reviewer-brief
      commit: 74af62e
      date: '2027-01-01'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: node --test <touched-tests> && bash scripts/static-lints.sh
    confidence: 5
    provenance:
      run: reviewer-brief
      commit: 74af62e
      date: '2027-01-01'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: reviewer-brief
      commit: 74af62e
      date: '2027-01-01'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: ed39464ece83601a
    confidence: 4
    provenance:
      run: ask-only-feature-level
      commit: '6983e02'
      date: '2026-12-28'
findings: []
part-sizing:
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 4
    provenance:
      run: ask-only-feature-level
      commit: '6983e02'
      date: '2026-12-28'
  - concern: part-sizing
    size: skill-prose
    outcome: pass
    confidence: 3
    provenance:
      run: reviewer-brief
      commit: 74af62e
      date: '2027-01-01'
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 1
    provenance:
      run: ask-only-feature-level
      commit: '6983e02'
      date: '2026-12-28'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: 74af62e / 2027-01-01

## gate-cmd
- confidence: 5 | provenance: 74af62e / 2027-01-01
- confidence: 5 | provenance: 74af62e / 2027-01-01

## validation-tool
- confidence: 4 | provenance: 6983e02 / 2026-12-28

## findings
_(none)_

## part-sizing
- confidence: 4 | provenance: 6983e02 / 2026-12-28
- confidence: 3 | provenance: 74af62e / 2027-01-01
- confidence: 1 | provenance: 6983e02 / 2026-12-28
