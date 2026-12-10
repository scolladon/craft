---
name: craft-build
description: Build one part of a plan as one commit, with a check that fails before the change and passes after, on a green gate. Fourth step of craft; also applies the fix for a proven finding.
---

# Build

One part, one commit. The check comes first.

## Ends on

A commit for the part, and a note `parts/<n>.md` in the run directory holding the failing check's command and output, then the commit id.

## Order

1. Write the failing check named by the part. Run it. Keep its failing output in the note. When the part only adds a check for behaviour that already works, show the check fails against the broken behaviour it guards, in a throwaway copy.
2. Make the smallest change that turns it green.
3. Improve the structure of what you touched, behaviour unchanged.
4. Stage the part's files, new ones included. Run the part's gate on what is staged.
5. Green: commit with the part's message. Red: fix or stop; never commit.

How tests are written and how structure is improved come from the profile (`test`, `refactor`). With no part (a single-part design), the design's "Must be true" and "Touches" stand in for it.

## Rules

- Stay inside the part's `claims`. A needed change outside them is returned to the caller, not made.
- Do not edit a shared file listed under `registers`; return the lines.
- A problem found outside the change is returned with its proof (a command and its output). Do not fix it.
- Never weaken or silence a check to get green: no skip, no ignore comment, no loosened assertion.
- Leave no trace of the run or the machine: no run id, step name or home path in code, tests or the commit, and no trailer naming a tool or a model.
- Stage explicit paths. Never change the branch, the stash or files you do not own.
- After 2 failed attempts at green, stop and return what blocks, with at most 3 options.

## Return

The commit id; the note's path; anything found outside the change; the `registers` lines.
