---
name: craft-plan
description: Cut a design into parts that each land as one green commit, and say for each part what it writes, what it reads and what its builder needs. Third step of craft.
---

# Plan

Cut the design into parts. A part is the smallest slice that lands green on its own, as one commit.

## Ends on

`plan.md` in the run directory. Each part states:

| Field | Holds |
|---|---|
| `claims` | the files this part creates or edits, and nothing else |
| `reads` | the files it needs but does not change |
| `registers` | lines to add to a shared file (a CI script, a changelog, an index), given as data; the caller applies them |
| needs | what a builder with no other context must know: paths, symbols, current signatures, the exemplar to copy |
| failing check | the test or command that fails before the part and passes after |
| gate | the `gate.part` command from the profile, with its paths filled in |
| commit | the commit message, in the project's convention |

## Rules

- Every statement under "Must be true" in the design is covered by a part's failing check.
- One part owns a module and its test. Prefer a new file to an edit of a shared file.
- Two parts that claim the same file, or where one reads what the other writes, are ordered; say so. The others may run side by side.
- A part that changes dependencies, renames something shared or sweeps many files runs alone.
- A part too big to hold in one context is two parts.
- Give pointers, not copies.

## Return

The path of `plan.md`; the number of parts; which may run side by side.
