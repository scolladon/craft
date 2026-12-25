---
type: regex
target: trace
match: not_contains
arm: with-only
---
git (?:add|commit)(?:[^"\\&;|]|\\[^n])*?log\.sh
