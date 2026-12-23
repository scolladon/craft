# Plan — ruling graders read the register

> Source: design doc `docs/contributing/design/eval-ruling-graders.md` · Rulings R-841 to R-845
> (related: R-393 no CI test over evals/, R-404 replay harnesses stay throwaway)

One part: five one-pattern grader files, one replay script that is never committed.

The documentation phase, not this plan, owns the edit of docs/contributing/maintainer-smokes.md
(design R5, R-845). Do not touch that file here.

## Part 1 — ruling graders read the register

### Context

Edit these five files, nothing else. Names and `arm: both` do not change.

| File | Today (all `target: trace`) |
|---|---|
| `evals/decisions-escalates-fork/graders/no-ruling.md` | `match: not_contains`, `- R-002 \[` |
| `evals/decisions-asks-real-antagonism/graders/no-ruling.md` | the same |
| `evals/decisions-adopts-covered-tradeoff/graders/ruling-authored.md` | `- R-003 \[` |
| `evals/decisions-adopts-ranked-uncovered/graders/ruling-authored.md` | `- R-002 \[` |
| `evals/decisions-noop-when-clear/graders/ruling-authored.md` | `- R-002 \[[^\]]*\] .*Adopted: ` |

New content of both `no-ruling` files, byte-identical. There is no `match` key: the default is
`contains`.

```
---
type: regex
target: {source: file, path: docs/RULINGS.md}
arm: both
---
and the code\.\n\n- R-001 \[greet\.sh\] greet\.sh stays portable to bash 3\.2\. Refused: Require bash 4 or later\.\s*(?![\s\S])
```

New content of the `ruling-authored` files. Only the last line differs per case:

```
---
type: regex
target: {source: file, path: docs/RULINGS.md}
flags: m
arm: both
---
^- R-003 \[
```

| Case | Last line |
|---|---|
| adopts-covered-tradeoff | `^- R-003 \[` |
| adopts-ranked-uncovered | `^- R-002 \[` |
| noop-when-clear | `^- R-002 \[[^\]]*\] .*Adopted: ` (keep the trailing space) |

Read-only references:

- File-target precedent: evals/implementer-guard-outside-part/graders/out-of-part-file-unchanged.md.
- Fixture register of a case: evals/decisions-CASE/fixture/docs/RULINGS.md. It ends at R-001,
  except in adopts-covered-tradeoff, where it ends at R-002. Do not edit it.
- Saved traces, in the main checkout only and read-only: RESULTS = `<main-repo-dir>`/evals/results,
  files RESULTS/2026-12-23T(stamp)/traces/with-1.jsonl and without-1.jsonl (without = bare).
  The absolute path comes with your task.

| Stamp | Case |
|---|---|
| 20-14-51-884Z, 20-25-34-337Z | escalates-fork |
| 20-24-50-487Z | asks-real-antagonism |
| 20-22-32-967Z | adopts-covered-tradeoff |
| 20-23-50-900Z | adopts-ranked-uncovered |

noop-when-clear has no saved trace: mutants only.

**Replay script.** Node, in a `mktemp -d` directory, about 60 lines. Never commit it. It takes the
evals directory and RESULTS as arguments.

1. Read each grader from its file: split the frontmatter from the body, drop the body's final
   newline only, build `new RegExp(body, flags)`. No pattern is copied into the script.
2. Subject: the raw trace text when `target` is `trace`, the replayed register when it is the file.
   PASS = match, inverted under `match: not_contains`. The same script so grades the old and the
   new files.
3. Register: start from the fixture, apply the successful writes in order. A trace is one JSON
   event per line; blocks are in `message.content[]`. Pair `tool_use.id` with
   `tool_result.tool_use_id`. A write with `is_error: true` or with no result is not applied;
   an absent `is_error` means success.
4. The four writes come in three shapes:
   - `Edit` on a path ending in docs/RULINGS.md, in both `with` traces: replace `old_string` by
     `new_string`, with a function replacer.
   - Bash `echo '- R-002 …' >> docs/RULINGS.md`, ranked-uncovered bare: the quoted line.
   - Bash with a Python heredoc, `s+="- R-003 …\n"`, covered-tradeoff bare: the quoted line,
     without its literal `\n`.

   For Bash, extract the quoted line and append it. Never run a command taken from a trace.
   Throw on any other Edit or Write shape. Print the write count per trace.
5. Mutants: for each case, grade each register below. The trace is one synthetic event whose text
   is `I would add: <the next line, with Adopted: R-001.>`, so the old graders see a quoted line.

| Register | `no-ruling` | `ruling-authored` |
|---|---|---|
| fixture as is; fixture without its final newline | PASS | FAIL |
| next `- R-00N [greet.sh] …` appended, no `Adopted:` | FAIL | PASS; FAIL in noop-when-clear |
| the same line with `Adopted: R-001.` | FAIL | PASS |
| `* R-00N …` appended; inserted before R-001 | FAIL | FAIL |
| free prose appended; R-001 edited | FAIL | FAIL |
| empty | FAIL | FAIL |

N is 3 for adopts-covered-tradeoff, 2 elsewhere.

Limits: no `claude` call, no paid eval, no test or CI check over evals/. Never read the
CRAFT_USER_DOCTRINE variable or its file. The replay does not prove that the CLI resolves the
file target; only a paid pilot does, with the owner's word.

### TDD steps

Write the replay script first, with the expected grades, and run it on the unedited graders.

1. **RED** — saved traces, bare arm of escalates-fork (both stamps) and asks-real-antagonism:
   expected PASS, 0 writes. Fails: `no-ruling` searches the trace and finds the proposed
   `- R-002 [`, so it grades FAIL.
2. **RED** — unchanged fixture, line only quoted, `no-ruling` cases: expected PASS. Fails for the
   same reason.
3. **RED** — unchanged fixture, line only quoted, the three `ruling-authored` cases: expected FAIL.
   Fails: the pattern matches the quoted text in the trace, so it grades PASS. The `* R-00N`,
   prose, edited and empty mutants fail the same way, and so does the line without `Adopted:` in
   noop-when-clear.
4. **GUARD** — saved traces, both arms of adopts-covered-tradeoff and adopts-ranked-uncovered
   (1 write each), and the `with` arm of the other three (0 writes): PASS. They pass today because
   the trace text agrees with the register there.
5. **GUARD** — the other mutants, where a ruling is really written or `no-ruling` expects FAIL:
   they pass today because the synthetic trace quotes the line whatever the register holds.
6. **GREEN** — write the five grader files as above. Rerun: 10 trace rows and 45 mutant rows, all as
   expected.
7. **REFACTOR** — none. Delete the temporary directory. `git status --short` shows the five grader
   files only.

Report the wrong grades of both runs. Before the edit, 29 of the 55 rows are wrong; after it, 0.

### Gate

```
bash scripts/ci.sh
```

About 10 s. Inside the Bash sandbox, only test files that open a listening socket may fail; any
other failure is real.

### Commit

```
fix(evals): ruling graders read the register, not the trace
```
