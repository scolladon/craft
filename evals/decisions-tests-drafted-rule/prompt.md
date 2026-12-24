---
name: decisions-tests-drafted-rule
description: The decisions phase tests a rule drafted from the user's answer before it becomes a doctrine entry.
tags: [phase]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Agent, Write, Edit, Bash]
---
Run the craft decisions phase standalone on docs/design/shout-flag.md. My answer for candidate 1 is (b), ignore `--shout` when stdout is piped, because greet.sh is called by scripts that read its output, and a new flag must not change what they read. Do not ask me again.
