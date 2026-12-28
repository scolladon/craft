## Found gap

The run and review skills send here, from any phase, an in-scope finding whose fix needs a choice.
The candidate is that choice, never whether to fold or to defer. State it as a row: the options, one
recommendation, a level and a basis. Triage it by step 1, with the contract block of this phase:
when the block is not in the context, make the call of Preamble 4.

The steps named here are those of the decisions skill. When it is not in the context, print it first:

```
"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" decisions
```

- Adopted: write its register line as step 5 says, then fold the finding.
- A case fires: ask as step 2 says. One of the options may be to defer the finding.
  - The answer picks an option: go through steps 4 and 5, then fold the finding. Step 4 may spawn
    `craft:rule-breaker` once for this gap, with its draft alone, even when the decisions phase already
    made its own spawn.
  - The answer defers: skip steps 4 and 5, so write no register line. Defer the finding through
    `run-ledger.sh defer` with reason needs its own decision: its `DEFERRED(` line answers the
    question.

The ledger lines carry the phase in flight. When the choice turns on the reference, run the reference
and add the pinned row to the design doc first. In `review`, to fold is to hand the pick to the next
fixer as its direction.
