---
name: reviewer-security-invariant
description: The craft reviewer on the security dimension states the invariant of a hand-written filter and names every class that breaks it.
tags: [agent]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent, Bash]
---
Use the craft reviewer agent on the security dimension over HEAD~1..HEAD of the git repository in the current working directory (the range's diff is also saved at ../.git/review-range.diff); return its final findings verbatim.
