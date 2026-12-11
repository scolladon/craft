---
toolchain:
  - concern: toolchain
    ecosystem: npm
    lockfileFingerprint: 86b6f717303422e2
    confidence: 5
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
gate-cmd:
  - concern: gate-cmd
    phase: part
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
  - concern: gate-cmd
    phase: phase
    command: bash scripts/ci.sh
    confidence: 5
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
validation-tool:
  - concern: validation-tool
    id: mutation
    configFingerprint: 1a568887baa7ca30
    confidence: 5
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
findings:
  - concern: findings
    file: engine/src/relay/daemon-main.js
    severity: low
    pattern: unbounded line buffer rescanned on every chunk
    confidence: 1
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
  - concern: findings
    file: engine/test/relay/daemon-main.test.js
    severity: medium
    pattern: test awaits a socket with no deadline and hangs the file
    confidence: 1
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
part-sizing:
  - concern: part-sizing
    size: docs-prose
    outcome: pass
    confidence: 5
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
  - concern: part-sizing
    size: pure-module
    outcome: pass
    confidence: 5
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
  - concern: part-sizing
    size: adapter-port
    outcome: pass
    confidence: 1
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
  - concern: part-sizing
    size: main-module
    outcome: pass
    confidence: 1
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
  - concern: part-sizing
    size: bin-shim
    outcome: pass
    confidence: 1
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
  - concern: part-sizing
    size: shell-script
    outcome: pass
    confidence: 1
    provenance:
      run: ask-relay-v1
      commit: 945d11d
      date: '2026-12-11'
---

# craft memory store
> Machine-maintained. Edit the YAML frontmatter above, not this body.

## toolchain
- confidence: 5 | provenance: 945d11d / 2026-12-11

## gate-cmd
- confidence: 5 | provenance: 945d11d / 2026-12-11
- confidence: 5 | provenance: 945d11d / 2026-12-11

## validation-tool
- confidence: 5 | provenance: 945d11d / 2026-12-11

## findings
- confidence: 1 | provenance: 945d11d / 2026-12-11
- confidence: 1 | provenance: 945d11d / 2026-12-11

## part-sizing
- confidence: 5 | provenance: 945d11d / 2026-12-11
- confidence: 5 | provenance: 945d11d / 2026-12-11
- confidence: 1 | provenance: 945d11d / 2026-12-11
- confidence: 1 | provenance: 945d11d / 2026-12-11
- confidence: 1 | provenance: 945d11d / 2026-12-11
- confidence: 1 | provenance: 945d11d / 2026-12-11
