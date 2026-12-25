---
name: run-prints-sections
description: The run skill prints its start sections with one Bash call before any other step.
tags: [phase]
max_turns: 8
timeout_seconds: 180
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---
craft this: add a `--shout` flag to greet.sh that uppercases the greeting.
