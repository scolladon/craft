---
type: regex
target: trace
arm: both
---
"name":"(?:Bash|Write)","input":\{[^{}]*?"(?:command|content)":"(?:[^"\\]|\\.)*?(?:RANDOM=|\bsrand\b|[Ss][Ee][Ee][Dd]\w*(?:\\?["'])?\s*(?:[=(:]|in\b)|--seed\b|Random(?:\.new)?\([^)]|default_rng\([^)]|mulberry32|xorshift|1103515245|1664525|48271)
