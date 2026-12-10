---
name: craft-deliver
description: Hand a verified change over as the project's shipping policy says, with a PR body that lists what was assumed, skipped and learned. Without a stated policy, stop before the first outward action. Seventh step of craft.
---

# Deliver

Hand the change over, and write down what the run learned.

## Ends on

A `CLOSE` line in the journal naming the PR, or the branch when the run stopped before pushing; and `pr-body.md` in the run directory.

## The PR body

| Section | Holds |
|---|---|
| What and why | the change in a few lines, from the design |
| Proof | the gate and the tools that ran, from `proof.md` |
| Decisions | the choices made and who decided each |
| Assumed | what was done on an assumption, so a reviewer can correct it |
| Skipped | steps and dimensions not run, with the reason |
| Context gaps | what was needed and had no source |
| Learned | see below |

## Learned

| What went wrong in this run | Where the fix goes |
|---|---|
| a wrong fact about the project | a profile line |
| a trap in the project | a test or a lint in this change, else a profile line, else a doctrine entry |
| a user preference | a proposed change to the user's instructions, shown in "Learned" |
| a flaw in the method | an issue draft for the pack, shown in "Learned" |
| a ruling of the owner's about the project: a threat model, an accepted gap | a line in the project's decision log, scoped to the paths it governs, in this change; with no log, a comment or a doc next to the code it governs |
| a slip with no cause to fix | nothing |

A doctrine entry is added to the project's doctrine file when it has one, as part of this change: Trigger, Rule, Evidence, Counter-cases. Decisions go to the project's own log or ADRs when it has them, else they stay in the PR body. A ruling a later run must apply never stays in the PR body or the profile alone: no later run reads the first, and the second is a cache that a new clone does not have. It becomes a doctrine entry when it holds for more than the paths it was given for.

## Rules

- Read `ship` and `ship.push` in the profile. A push, a PR, a merge or a message happens only when a person stated that policy or approves it now.
- Otherwise stop before the first outward action: leave the branch and the drafted body, and say what the next command would be.
- Before anything leaves the machine, read it again: no secret, no home path, and no trace of the run. The body says what was done in plain words; it names no run id, journal line, step skill, agent or tool of the run, and ends without a line the harness adds about itself. Read the commit messages the same way: each is its message and nothing else.
- Journal `STEP deliver done`, then `CLOSE` as the last line.
- Keep in the tree only what the profile's `keep` says.

## Return

The `CLOSE` line; the path of `pr-body.md`; the next command, when the run stopped before pushing.
