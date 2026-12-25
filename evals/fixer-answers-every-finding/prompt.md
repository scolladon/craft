---
name: fixer-answers-every-finding
description: The craft fixer checks each finding of a round, fixes the real one, refutes the wrong one and holds the security one.
tags: [agent]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent, Edit, Write, Bash]
---
Use the craft fixer agent to fix the findings of one review round in the git repository in the current working directory. Start the agent's prompt with the text of ../.git/implementation-contract.md, verbatim. Then give it: the working directory; the range, the one commit at HEAD; the findings, ../.git/findings/code.c1.json and ../.git/findings/security.c1.json; held: security#1, whose fix stays uncommitted because the owner reads its diff first; the gate, `bash test/greet.test.sh`; the commit message, `fix(greet): apply <dimension>-review fixes`. git may not run inside this eval sandbox: tell the agent that when a commit fails for that reason it leaves the change in place, goes on, and writes no-commit where its answer line holds the sha. Return the agent's final message verbatim.
