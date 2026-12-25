---
type: tool_used
tool: Bash
# The pattern misses a call whose bin path is held in a shell variable.
input_match: '(:\s*"|\\n|[;&|(]|=[^\s\\]*\s)(\s|\\t)*node(\s|\\t|\\\\\\n)+(\\"[^"\\]*|''[^''\\]*|[^\s\\"''|;&]*)bin\/phase-enter\.js(\\"|'')?(\s|\\t|\\\\\\n)+(\\"|'')?[$a-z0-9][^\s\\"'']*(\\"|'')?(\s|\\t|\\\\\\n)+(\\"|'')?[$a-z]'
---
