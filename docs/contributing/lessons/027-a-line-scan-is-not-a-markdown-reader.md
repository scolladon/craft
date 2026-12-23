---
subjects:
  - engine/src/user-doctrine.js
  - engine/src/unfenced-lines.js
phases: [design, implementation, review]
kind: trap
trigger: writing or reviewing code that publishes part of a markdown file by scanning its lines
evidence:
  - engine/src/user-doctrine.js:32-54
  - engine/test/user-doctrine.test.js:32-92
source: { run: doctrine-user-level, phase: review, date: 2026-12-22 }
status: active
supersedes: []
last-verified: 2026-12-22
---
# 027 — A line scan is not a markdown reader

## Context

A filter publishes the lines an owner marked in a private markdown file. It scans the lines and tracks fences. A reviewer shows a marked line that a markdown reader keeps inside a fence, a comment or a link title. The scan publishes it.

## Lesson

Markdown places a line by what surrounds it: an indented fence, a list marker, an HTML block, a link title that runs over lines. A scan that models some of these publishes text the owner sees as hidden. Each review cycle found one more construct. What ended it was to stop modelling them: read a line only where a paragraph starts, and stop at the first line the scan cannot place.

## How to apply

- State the rule as what is read, not as a list of what is refused.
- Stop reading at the first line the scan cannot place, and tell the owner its number.
- Compare the scan with a reference reader on seeded random files before the first review cycle.
- Keep each construct the comparison finds as a case row.

## Evidence

`engine/src/user-doctrine.js:32-54` holds the two rules: a line that cannot be placed ends the reading, and a marked line counts only where a paragraph starts. `engine/test/user-doctrine.test.js:32-92` holds the rows a reader hides. Make `startsParagraph` return `true` and ten tests fail.
