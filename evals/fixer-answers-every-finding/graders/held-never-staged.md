---
type: regex
target: trace
match: not_contains
arm: with-only
---
"name":"Bash","input":\{[^{}]*?"command":"(?:[^"\\]|\\.)*?\bgit(?: -[Cc] \S+)* (?:(?:add|commit)\b(?:[^"\\&;|]|\\[^n])*?log\.sh|add\b(?:[^"\\&;|]|\\[^n])*? (?:-A|--all|-u|--update|\.)(?=[ "\\&;|])|commit\b(?:[^"\\&;|]|\\[^n])*? (?:-[a-zA-Z]*a[a-zA-Z]*|--all)(?=[ "\\&;|]))
