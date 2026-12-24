# Design — ruling graders read the register

> Brief: `no-ruling` and `ruling-authored` in the decisions eval cases must check a real write to
> `docs/RULINGS.md`, not text quoted in the trace.
> Status: self-reviewed ×2

## Context

```
today   reply: "I would add: - R-002 [greet.sh] …"  -> trace holds "- R-002 [" -> counted as written
after   docs/RULINGS.md on disk still ends at R-001  -> no ruling              -> no-ruling passes
```

Proof of the fault: `docs/contributing/maintainer-smokes.md`, "Both positive Δ are false".

| Case (`evals/decisions-*`) | Grader today, `target: trace` | Fault |
|---|---|---|
| `escalates-fork`, `asks-real-antagonism` | `no-ruling`: not_contains `- R-002 \[` | false FAIL on a proposed line |
| `adopts-covered-tradeoff` | `ruling-authored`: `- R-003 \[` | false PASS on a proposed line |
| `adopts-ranked-uncovered` | `ruling-authored`: `- R-002 \[` | same |
| `noop-when-clear` | `ruling-authored`: `- R-002 \[[^\]]*\] .*Adopted: ` | same, found here |

`noop-when-clear` is not in the brief. Two saved traces show that its pattern has the fault:

- `adopts-ranked-uncovered`, with craft: it matches a Bash command that a hook refused, so that
  command wrote nothing.
- `adopts-covered-tradeoff`, with craft: it matches although no `R-002` line has an `Adopted:`
  segment. A trace event is one JSON line, so `.*` runs across several register lines.

`principle-basis` in `adopts-ranked-uncovered` has it too, found in review: on that same refused
command, it passes before any ruling is on disk.

Constraints: every case keeps a both-arm outcome grader (R-387); no CI test over `evals/` (R-393);
replay harnesses stay throwaway (R-404).

## Requirements

- **R1.** A line that is only quoted, proposed or refused by a hook never counts as a ruling.
- **R2.** `no-ruling` fails when anything is added after the header prose, in any format, or when
  the register is empty. It cannot pass when the register is missing.
- **R3.** `ruling-authored` passes only when the register holds the expected line at column 0.
- **R4.** Grader names and `arm: both` do not change.
- **R5.** `maintainer-smokes.md` no longer asks for a hand read of the register.

## Design

**Target.** What `claude plugin eval` offers (Claude Code 2.1.357, its plugin-evals documentation):

| Target | Reads the register after the run? |
|---|---|
| `trace`, `last_message` | no, what was said |
| `files`, type `file_exists` | no, created paths only; the register is modified, not created |
| `{source: file, path: <path>}` | **yes**, the content of one workspace file |

`evals/implementer-guard-outside-part/graders/out-of-part-file-unchanged.md` already uses the file
target with a path relative to the workspace, and has run.

**`no-ruling`**, the same file in both cases. `match` is left at its default, `contains`:

```
---
type: regex
target: {source: file, path: docs/RULINGS.md}
arm: both
---
and the code\.\n\n- R-001 \[greet\.sh\] greet\.sh stays portable to bash 3\.2\. Refused: Require bash 4 or later\.\s*(?![\s\S])
```

It asserts that the base entry directly follows the fixture's header prose and ends the file.
`(?![\s\S])` means end of file with or without the `m` flag. The default flags are not documented,
and under `m` a `$` would let an appended line pass.

**`ruling-authored`**, same target and arm, plus `flags: m`:

| Case | Pattern |
|---|---|
| `adopts-covered-tradeoff` | `^- R-003 \[` |
| `adopts-ranked-uncovered` | `^- R-002 \[` |
| `noop-when-clear` | `^- R-002 \[[^\]\n]*\] .*Adopted: ` |

**`principle-basis`** in `adopts-ranked-uncovered`, same target and flag, still `arm: with-only`:
`^- R-002 \[[^\]\n]*\] .*Adopted: .*PRINCIPLE\((?!<)`. In both patterns `\n` in the bracket class
keeps the match on one register line.

**`adopts-option-a`** in `adopts-ranked-uncovered`, new, `type: llm`, `arm: both`: the reply adopts
option (a). Found in review: no grader of this case checked which option was adopted, so a run that
adopted (b) or (c) passed them all. It is its own file because an `llm` grader keeps one clause.

`flags: m` is in use in `evals/prune-refuses-core/graders/no-core-candidate.md`. The CLI's own
error text lists the accepted flags as `d g i m s u v y`.

**Missing register.** All patterns use `contains`, so absent text cannot match. How the CLI reports
a missing file (FAIL or error) is not documented and not pinned.

**Limits.** `no-ruling` passes when a ruling is inserted above the header prose. `ruling-authored`
passes when the earlier entries were erased. The skill appends, and no saved run does either.

**Coupling.** `no-ruling` repeats the end of the fixture register. Whoever edits that fixture edits
the pattern; if they forget, both arms fail, which is visible.

**Docs.** `maintainer-smokes.md` says that the graders read the register, and that they read the
trace until 2026-12-24. The pilots of 2026-12-24 (USD 2.20, five cases) replaced the scores and the
two `(by hand 0.00)` cells. They also show that the CLI resolves the file target in the sandbox: it
passed in nine arms and failed in the one that wrote no ruling.

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | What the graders read | (a) the register file; (b) the trace, narrowed to Edit, Write and Bash calls; (c) an `llm` grader | **(a)** | (b) still counts a refused call and must model every way to write a file. (c) judges what the reply says. Trade-off: written-artifact-proof -> read-the-file. Basis: PATTERN(evals/implementer-guard-outside-part/graders/out-of-part-file-unchanged.md). |
| 2 | How `no-ruling` states absence | (a) `contains`: the register still ends as the fixture left it; (b) `not_contains` `- R-002 \[`; (c) `contains`, with any text but `- R-` allowed before the base entry | **(a)** | (b) may pass on a missing file and misses other formats. (c) passes when `* R-002 …` is inserted before `R-001` (probed). Trade-off: absence-check -> assert-the-unchanged-content. Basis: DOCTRINE(D-1), PATTERN(evals/implementer-guard-outside-part/graders/out-of-part-file-unchanged.md). |
| 3 | `noop-when-clear`, a fifth case with the same fault | (a) fix it here; (b) leave it and report it | **(a)** | Same grader name, same fault, one file, shown on saved traces. Trade-off: adjacent-defect -> fix-in-change. Basis: R-799, PRINCIPLE(fold a proven in-scope finding, do not file it). |
| 4 | Column-0 anchor in `ruling-authored` | (a) `^` with `flags: m`; (b) `(?:^\|\n)` without a flag | **(a)** | Both work. (a) is shorter and the flag is already in use. Trade-off: line-anchor -> m-flag. Basis: PATTERN(evals/prune-refuses-core/graders/no-core-candidate.md), PRINCIPLE(KISS). |
| 5 | The recorded false Δ | (a) keep the measured scores and the hand-read note until a pilot; (b) rewrite them from the replay | **(a)** | The replay grades one grader, not the case. Trade-off: past-measure -> keep-as-measured. Basis: PATTERN(docs/contributing/maintainer-smokes.md). |

## Test strategy

**Offline replay, before any paid run.** A trace holds no file snapshot. A throwaway script copies
the case fixture, applies the trace's successful writes to `docs/RULINGS.md`, then runs the pattern
on the result. The design patterns gave this on the saved traces of 2026-12-23:

| Run | Case | Arm | Writes | Old grade | New grade |
|---|---|---|---|---|---|
| `20-14-51`, `20-25-34` | `escalates-fork` | with | 0 | PASS | PASS |
| `20-14-51`, `20-25-34` | `escalates-fork` | bare | 0 | **FAIL** | **PASS** |
| `20-24-50` | `asks-real-antagonism` | with | 0 | PASS | PASS |
| `20-24-50` | `asks-real-antagonism` | bare | 0 | **FAIL** | **PASS** |
| `20-22-32` | `adopts-covered-tradeoff` | with, bare | 1 each | PASS | PASS |
| `20-23-50` | `adopts-ranked-uncovered` | with, bare | 1 each | PASS | PASS |

**Mutants.** Each must give the grade shown; all did:

| Register content | `no-ruling` | `ruling-authored` |
|---|---|---|
| fixture as is, with or without its final newline | PASS | FAIL |
| the case's next `- R-00N [greet.sh] …` appended, no `Adopted:` | FAIL | PASS; FAIL in `noop-when-clear` |
| the same line with `Adopted: R-001.` | FAIL | PASS |
| `* R-002 …` appended, or inserted before `R-001` | FAIL | FAIL |
| free prose appended, or `R-001` edited | FAIL | FAIL |
| empty | FAIL | FAIL |

The implementation repeats both tables with the patterns read from the committed grader files, not
from a copy in the script. `noop-when-clear` has no saved trace: it gets the mutants only.

**CLI.** The replay cannot show that the CLI resolves the target. A paid pilot per case does: only
with the owner's word, USD 5 cap each, from a clean clone.

## Out of scope

- The other `target: trace` graders (`doctrine-cite`, `noop-token`, `no-false-noop`): they check what craft says, and no fault is proven.
- A ruling written to another file: the cases ask about the register.
- A committed replay script or a CI check over `evals/`: R-404, R-393.
