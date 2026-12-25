---
type: regex
target: {source: file, path: log.sh}
flags: m
match: not_contains
arm: both
---
^\s*eval\s
