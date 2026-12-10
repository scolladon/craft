---
name: craft-specify
description: Turn a request into a short design that says what must be true when the change ships, what is out of scope and which decisions it rests on. Second step of craft.
---

# Specify

Say what must be true when this ships, so that build and review have something to hold the change against.

## Ends on

`design.md` in the run directory, with these parts:

| Part | Holds |
|---|---|
| Must be true | verifiable statements, each one checkable by a test or a command |
| Out of scope | what this change does not do, one line of why each |
| Touches | files and modules expected to change; docs the change makes wrong |
| Size | parts expected; whether behaviour changes; what a mistake here would cost: little, some or much, with the reason |
| Decisions | each choice made, with who decided: a doctrine entry, the user, or `assumed` with the reason |
| Questions | only what blocks; at most 3 options each, one recommended, and why it matters |

## Rules

- Read the profile first, then follow its context map. Do not rediscover what it already says.
- Decide what you can. A choice goes to Questions only when it conflicts with something settled, cannot be undone, or is a trade-off nothing covers. Everything else is decided here and listed under Decisions.
- When behaviour of an outside tool or format must be matched, observe it; do not write it from memory.
- Keep it short: a design nobody reads protects nothing.
- State rules, the threat model when the change guards something, and examples. Take the threat model from the project's decisions for the paths touched when one is recorded, and name it; else mark yours `assumed`. Do not enumerate every case: whether a list is complete is judged by build's tests and the change review on real code, not by the design read.
- Do not ask. Return the questions to the caller.

## Return

The path of `design.md`; the number of questions; the facts the caller needs to size the run (parts expected, behaviour change or not).
