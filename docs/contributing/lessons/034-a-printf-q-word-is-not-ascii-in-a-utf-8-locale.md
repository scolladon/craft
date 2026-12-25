---
subjects:
  - hooks/*.sh
  - scripts/*.sh
phases: [implementation, review]
kind: trap
trigger: a shell script writes a path with printf %q into text that a person or a model pastes into a shell
evidence:
  - hooks/reorient-after-compact.sh:57-60
  - test/reorient-print-call.test.js:28-30
  - test/hooks.test.js:644
source: { run: skill-context-split, phase: review, date: 2026-12-25 }
status: active
supersedes: []
last-verified: 2026-12-25
---
# 034 — A word written by `printf %q` is not ASCII in a UTF-8 locale

## Context

A hook printed a command with the plugin root in it. A first review found the root pasted bare, so a root with a space split the call. The fix wrote each path with `printf '%q'`. The next review cycle ran the hook in a UTF-8 locale with a root that held a letter outside ASCII: the word no longer named the folder.

## Lesson

In a UTF-8 locale, bash 3.2 escapes one byte of a letter outside ASCII and leaves the next byte raw. `É` becomes `$'`, a raw `C3`, then `\211'`. That output is not valid UTF-8 for the program that reads it, so the path is lost before any shell sees it. In the C locale every such byte is escaped, the word is plain ASCII, and bash and zsh read it back to the same bytes.

## How to apply

- Write a pasted path with `printf '%q'`, inside a function that first sets `local LC_ALL=C`.
- Do not write `LC_ALL=C printf …`: in bash 3.2 that prefix does not change the word.
- In the test, run the script in a UTF-8 locale with a path that holds a letter outside ASCII.
- Assert that the output is ASCII and that a shell reads the word back to the same path.
- A test helper that computes the expected word runs in the C locale too.

## Evidence

`hooks/reorient-after-compact.sh:57-60` holds `shell_word`. Without its `local LC_ALL=C` line, 6 of the 11 tests of `test/reorient-print-call.test.js` fail: lines 28-30 name four roots with letters outside ASCII and run the hook under `en_US.UTF-8`. `test/hooks.test.js:644` computes the expected word in the C locale, so its exact pins hold on a checkout path that holds such a letter.
