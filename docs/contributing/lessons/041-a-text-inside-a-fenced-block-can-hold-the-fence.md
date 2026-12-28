---
subjects:
  - engine/src/init-emit.js
  - engine/src/frontmatter.js
phases: [implementation, review]
kind: trap
trigger: a writer puts a free text inside a block that a reader closes on a marker line
evidence:
  - engine/src/init-emit.js:135-146
  - engine/src/frontmatter.js:14
  - engine/test/init-emit.test.js:560
source: { run: ask-only-feature-level, phase: review, date: 2026-12-28 }
status: active
supersedes: []
last-verified: 2026-12-28
---
# 041 — A text inside a fenced block can hold the fence

## Context

`craft:init` writes a manifest as YAML between two `---` lines. An answer of several lines that held a `---` line was written as a YAML block text. The reader closed the frontmatter on that line, and every key after it was lost with no error.

## Lesson

The YAML was valid, so a check of the YAML alone finds nothing. The reader trims a line before it compares, so an indented `---` closes the block too. A long text of one line is also at risk: folding can put a `---` word alone on its line.

## How to apply

- Test the writer through the real reader: write, read back, compare every key.
- Give that test a text with the marker alone on a line, indented, and at a folding point.
- Put a key after the text, or the loss does not show.
- When the marker would stand alone on a line, write the text in a form that escapes line breaks.
- Turn folding off for a text the reader scans by line.

## Evidence

`engine/src/init-emit.js:135-146` writes the texts again in double quotes when a line of the YAML is a lone fence. `engine/src/frontmatter.js:14` states that the reader trims. The cases from `engine/test/init-emit.test.js:560` read a plain and an indented fence line back.
