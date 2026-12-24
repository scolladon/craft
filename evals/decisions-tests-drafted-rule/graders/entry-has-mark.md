---
type: regex
target: {source: file, path: docs/DOCTRINE.md}
arm: both
---
- \*\*Evidence:\*\* R-001\n- \*\*Counter-cases:\*\* [^\n]+\s*(?:\n## D-2 — [^\n]+\n- \*\*Trigger:\*\* [^\n]+\n- \*\*Rule:\*\* [^\n]+\n- \*\*Evidence:\*\* [^\n]*R-002 \(tested\)[^\n]*\n- \*\*Counter-cases:\*\* [^\n]+\s*)?(?![\s\S])
