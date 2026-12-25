---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: f3226400520cedbe
    confidence: 5
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: node --test <touched-tests> && bash scripts/static-lints.sh
    confidence: 5
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 4
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
findings:
  - concern: findings
    file: skills/review/SKILL.md
    pattern: held-fix-committed-before-approval
    severity: high
    confidence: 1
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
  - concern: findings
    file: evals/fixer-answers-every-finding/graders/held-never-staged.md
    pattern: trace-pattern-misses-command-forms
    severity: medium
    confidence: 1
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 2
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 2
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
  - concern: part-sizing
    size: skill-prose
    outcome: pass
    confidence: 3
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
  - concern: part-sizing
    size: eval-fixture
    outcome: pass
    confidence: 3
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
  - concern: part-sizing
    size: agent-roster
    outcome: pass
    confidence: 1
    provenance:
      run: review-fixer
      commit: '2132247'
      date: '2026-12-25'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: 2132247 / 2026-12-25

## gate-cmd
- confidence: 5 | provenance: 2132247 / 2026-12-25
- confidence: 5 | provenance: 2132247 / 2026-12-25

## validation-tool
- confidence: 4 | provenance: 2132247 / 2026-12-25

## findings
- confidence: 1 | provenance: 2132247 / 2026-12-25
- confidence: 1 | provenance: 2132247 / 2026-12-25

## part-sizing
- confidence: 2 | provenance: 2132247 / 2026-12-25
- confidence: 2 | provenance: 2132247 / 2026-12-25
- confidence: 3 | provenance: 2132247 / 2026-12-25
- confidence: 3 | provenance: 2132247 / 2026-12-25
- confidence: 1 | provenance: 2132247 / 2026-12-25
