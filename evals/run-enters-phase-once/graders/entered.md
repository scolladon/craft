---
type: tool_used
tool: Bash
# Misses a bin path in a shell variable or an unquoted $(...), and a node option with its value apart.
# Accepts the call written as text, not run.
input_match: '(?<=\\[nt]|[^\w.\-])node(\\"|''|\))*(\s|\\t|\\\\\\n)+(-[^\s\\]*(\s|\\t|\\\\\\n)+)*(\\"[^"\\]*\\"|''[^''\\]*''|\\\\[^\\]|[^\s\\"''|;&])*(\\"[^"\\]*|''[^''\\]*)?bin\/phase-enter\.js(\\"|'')?(\s|\\t|\\\\\\n)+(\\"|'')?[$a-z0-9][^\s\\"'']*(\\"|'')?(\s|\\t|\\\\\\n)+(\\"|'')?[$a-z]'
---
