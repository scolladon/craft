---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: f3226400520cedbe
    confidence: 5
    provenance:
      run: codex-reprobe-2027-01
      commit: db97590
      date: '2027-01-02'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: node --test <touched-tests> && bash scripts/static-lints.sh
    confidence: 5
    provenance:
      run: codex-reprobe-2027-01
      commit: db97590
      date: '2027-01-02'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: codex-reprobe-2027-01
      commit: db97590
      date: '2027-01-02'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: ed39464ece83601a
    confidence: 5
    provenance:
      run: codex-reprobe-2027-01
      commit: db97590
      date: '2027-01-02'
findings: []
part-sizing:
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 2
    provenance:
      run: usage-mine-workflow-agents
      commit: 86c89ec
      date: '2027-01-01'
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 1
    provenance:
      run: codex-reprobe-2027-01
      commit: db97590
      date: '2027-01-02'
  - concern: part-sizing
    size: test-plus-prose
    outcome: pass
    confidence: 1
    provenance:
      run: codex-reprobe-2027-01
      commit: db97590
      date: '2027-01-02'
  - concern: part-sizing
    size: comments-only
    outcome: pass
    confidence: 1
    provenance:
      run: codex-reprobe-2027-01
      commit: db97590
      date: '2027-01-02'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: db97590 / 2027-01-02

## gate-cmd
- confidence: 5 | provenance: db97590 / 2027-01-02
- confidence: 5 | provenance: db97590 / 2027-01-02

## validation-tool
- confidence: 5 | provenance: db97590 / 2027-01-02

## findings
_(none)_

## part-sizing
- confidence: 2 | provenance: 86c89ec / 2027-01-01
- confidence: 1 | provenance: db97590 / 2027-01-02
- confidence: 1 | provenance: db97590 / 2027-01-02
- confidence: 1 | provenance: db97590 / 2027-01-02
