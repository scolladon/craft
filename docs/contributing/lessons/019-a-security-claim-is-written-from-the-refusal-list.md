---
subjects:
  - docs/guides/**
  - scripts/relay.sh
phases: [design, planning, implementation, review]
kind: trap
trigger: writing a sentence that says what a launcher or guard never lets a caller do
evidence:
  - scripts/relay.sh:144-158
  - docs/guides/ask-relay.md:169-170
  - engine/test/relay/relay-sh.test.js:460
source: { run: relay-driven-session, phase: review, date: 2026-12-11 }
status: retired
supersedes: []
last-verified: 2026-12-23
---
# 019 — A security claim is written from the refusal list, not from the intent

## Context

During relay-driven-session the plan gave the guide a new security line: a caller can add one setting, never another env name, hook or permission. The launcher refuses three flag families and forwards every other argument to `claude`. The security review ran the launcher against a stub `claude` and saw permission, plugin and MCP flags arrive. The sentence was false when it was written, and the forwarding was older than the change.

## Lesson

A sentence with "never", "only" or "cannot" about a boundary is a claim about every input. The code enforces a list. The two agree only when the sentence names what the list covers.

## How to apply

- Write the sentence from the code's refusal list: name what is refused and the object it protects.
- Say what passes through unchecked, in the same paragraph.
- Before committing the sentence, probe one input the list does not name, with a stub in place of the real tool.
- In review, read each new "never", "only" and "cannot" of the docs diff against the code.

## Evidence

`scripts/relay.sh:144-158` is `refuse_settings_flags`: three flag families and nothing else. `docs/guides/ask-relay.md:169-170` is the corrected wording, which names the settings file and says the other arguments pass through. `engine/test/relay/relay-sh.test.js:460` is the row whose stub records the caller's extra arguments after the launcher's own.
