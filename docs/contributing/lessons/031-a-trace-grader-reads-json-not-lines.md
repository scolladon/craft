---
subjects:
  - evals/**/graders/*.md
phases: [implementation, review]
kind: gotcha
trigger: writing a regex grader with target trace that looks for a word in a command or in a file the model wrote
evidence:
  - evals/reviewer-security-invariant/graders/search-ran.md:7
source: { run: security-invariant-first-cycle, phase: review, date: 2026-12-23 }
status: active
supersedes: []
last-verified: 2026-12-25
---
# 031 — A trace grader reads JSON, where a line start is not a word start

## Context

A grader had to see that a seeded script ran. It listed the usual ways to seed a generator, each behind a word boundary. Three reviews in a row found calls it missed: other spellings first, then `srand(7)` alone on its line, then generators written by hand.

## Lesson

The trace holds each command as a JSON string. A new line in it is a backslash and an `n`, so the word at the start of a line follows the letter `n` and `\b` does not match there. A list of spellings also misses the next one.

## How to apply

- Test the pattern on `JSON.stringify` of a real tool call, with the word at the start of a line.
- Put no `\b` before the word. Anchor on the tool name and its input field instead.
- Match a short stem that every form shares, not a list of spellings.
- Run it on calls that must not match too, and write the limits that stay in the design.

## Evidence

`evals/reviewer-security-invariant/graders/search-ran.md:7` holds the pattern: a call that writes or runs a command, then one of four stems. With `\bsrand` in place of the stems it misses `{"command":"perl - <<EOF\nsrand(7);\nEOF"}`.
