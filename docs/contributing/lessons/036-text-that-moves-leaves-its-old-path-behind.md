---
subjects:
  - skills/*/*.md
phases: [planning, implementation, review]
kind: trap
trigger: a change moves text from one file to another file
evidence:
  - docs/contributing/RULINGS.md:879
  - docs/contributing/lessons/029-a-wrong-resume-line-must-not-shrink-the-work.md:2-6
  - engine/src/contract-assemble-main.js:170
  - test/decision-tokens.test.js:105
source: { run: skill-context-split, phase: review, date: 2026-12-25 }
status: active
supersedes: []
last-verified: 2026-12-25
---
# 036 — Text that moves leaves its old path behind

## Context

A change moved four sections of one skill file into four new files. Every test that read a moved sentence was re-pointed, and the gate was green. Review and refactoring then found the old path in five kinds of places that no test reads.

## Lesson

A path is a key in more places than the tests. Here 52 register lines listed only the old file, so the rulings hint returned 3 rulings for a section file against 55 for the core. Two lessons named the old file in their subjects, so the hint would not inject them for the new files. Two code comments, two test titles and a plan note cited a step where it no longer was.

## How to apply

- After the move, run `git grep -n '<old path>'` over the whole tree, docs and comments included.
- Re-point register path lists and lesson subjects first: lookups match on them.
- Then comments, test titles and plan notes: each names the file that now holds the sentence.
- A path list may name the folder when the text is spread over several files.
- Check one lookup from a new file: the rulings hint returns the same rules as for the old one.

## Evidence

`docs/contributing/RULINGS.md:879` rules that the path lists follow the text. `docs/contributing/lessons/029-a-wrong-resume-line-must-not-shrink-the-work.md:2-6` now lists `skills/run/rebuild.md`. `engine/src/contract-assemble-main.js:170` cites `run/load.md`. The title at `test/decision-tokens.test.js:105` names `skills/run/rebuild.md`, the file its body reads.
