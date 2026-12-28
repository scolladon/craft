# Review context for the tests dimension only

If your dimension is not `tests`, skip to the line that says where this context ends: nothing before it
is for you.

On cycle 1, run this once from the working directory, with the Bash timeout at 600000 ms.
`<base>` is the left side of your diff range.

    bash scripts/unpinned-sentences.sh <base>

It prints the sentences this branch adds to skills, agents, contracts and hook text that no test
protects, as `file:line | sentence`. It writes only in a throwaway clone, so your read-only rule
holds, and it is not one of the validation techniques you must leave alone.

- A printed sentence is a lead, not a finding. Report it only when losing it changes what an agent
  does, and name that change. An explanation, or the opening of a list, is not a finding.
- Sentences that one test can pin make one finding.
- `UNPINNED:` opens the last line of a complete run. Without it, report one `PROBE` finding with the
  stderr text: the run judged nothing, or not everything.
- On a later cycle, do not run it.

The context for the tests dimension ends here. What follows is for every dimension.
