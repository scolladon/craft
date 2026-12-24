---
subjects:
  - engine/src/precedents.js
  - engine/src/doctrine-lint-main.js
phases: [design, implementation, review]
kind: trap
trigger: changing when a lint note that names an action is printed or silenced
evidence:
  - engine/src/precedents.js:239-247
  - engine/test/precedents.test.js:619
source: { run: derive-rule-from-escalation, phase: review, date: 2026-12-24 }
status: active
supersedes: []
last-verified: 2026-12-24
---
# 033 — A note must clear once the action it names is done

## Context

A `DUE` note asks for a doctrine entry that cites the lines it names, and the phase runs the lint again until no note remains. A review fix changed which cited lines silence a note. On one rare register, the entry the note asked for no longer silenced it, so the phase could never end.

## Lesson

A rule that silences a note has two readers: the one that decides when to ask, and the loop that waits for silence. A fix for the first can break the second. The tests asked when a note appears, and none asked whether obeying it makes it go.

## How to apply

- For each note, write a test that does what the note says and expects silence.
- Let the action itself clear the note, apart from any other rule that silences it.
- After a change to a silence rule, search random registers for a note that obeying does not clear.
- Check that this search fails on the broken code before you keep it as a test.

## Evidence

`engine/src/precedents.js:239-247` clears a note when every line it names is cited, whatever the other rule says. `engine/test/precedents.test.js:619` holds the register that got stuck: drop `|| isWritten` from line 246 and it fails.
