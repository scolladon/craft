# Doctrine

Principles distilled from the owner's rulings. The decisions phase cites an entry as
`DOCTRINE(D-<n>)` when it adopts a recommendation the entry covers. It writes an entry with no
dialog. A rule drafted from one answer of the owner needs to survive a blind test, and its ruling is
then marked `(tested)` in the Evidence. Otherwise an entry waits until independent rulings agree and
the owner made one of them. To veto an entry, set its Rule to `withdrawn — <reason>`: it keeps its
id and evidence, and covers nothing. An entry is also withdrawn when it is an owner rule
whose home is the owner's user doctrine.

## D-1 — An input the parser does not model fails closed
- **Trigger:** A guard or parser meets an input, construct or failure it does not model.
- **Rule:** Deny it with a fixed reason instead of guessing; each unmodelled class is closed by inverting the default, not by enumerating constructs.
- **Evidence:** R-582, R-594, R-684, R-691, R-693, R-694, R-695, R-698, R-519, R-535
- **Counter-cases:** R-546 — a fail-open the hook cannot observe or act on is documented, not fixed; R-551 — the same stall fail-open, documented because no hook-side fix exists

## D-2 — Close the class of a proven hole, not the vector; no compatibility fallback
- **Trigger:** A hole is proven and a fix patches one vector or keeps a fallback for the old behaviour.
- **Rule:** Remove the whole class, delete the fallback, and accept the breaking cost.
- **Evidence:** R-564, R-384
- **Counter-cases:** none

## D-3 — A proven defect the change exposes is fixed in the change, not filed
- **Trigger:** A change exposes a proven defect adjacent to its scope and the recommendation is to file a follow-up.
- **Rule:** withdrawn — an owner rule, not a rule of this repository; its home is the owner's user doctrine
- **Evidence:** R-234, R-338, R-799
- **Counter-cases:** R-325 — the defect is unreachable on every supported platform, so it is documented

## D-4 — Code that cannot change behaviour is deleted
- **Trigger:** A guard or branch no caller can reach, or one that restates what the code below it does.
- **Rule:** withdrawn — an owner rule, not a rule of this repository; its home is the owner's user doctrine
- **Evidence:** R-322
- **Counter-cases:** none

## D-5 — A fixed bound beats tracked state
- **Trigger:** A limit could be derived from tracked state or left open-ended.
- **Rule:** Use a fixed bound instead of state to track, and bound an unbounded input with a cap.
- **Evidence:** R-719, R-321
- **Counter-cases:** none

## D-6 — Run-local state stays out of the tree; no committed churn for a protection the failure mode does not need
- **Trigger:** Run-local state is kept in the working tree and guarded by a growing set of checks.
- **Rule:** Keep it outside the tree, where no commit can write, instead of patching each vector.
- **Evidence:** R-384
- **Counter-cases:** none

## D-7 — A known failure mode earns its protective machinery now
- **Trigger:** A designer proposes deferring a protection until the failure is observed live.
- **Rule:** Ship the protection for a known failure mode now, with the same bindings and silent no-op as its sibling.
- **Evidence:** R-375, R-373
- **Counter-cases:** R-599 — there is no launch boundary to attach the check to, so it stays on demand; R-834 — the protection could not be exercised in the change and would bring back the daemon but neither its sessions nor their questions, so the failure is listed as a limit

## D-8 — Ship on the confirmed contract; record the unconfirmed remainder as an open row instead of gating on it
- **Trigger:** A feature rests on a confirmed contract while part of the surrounding shape is unconfirmed.
- **Rule:** Build against the confirmed contract now, and keep the remainder as an explicit deferred row.
- **Evidence:** R-257
- **Counter-cases:** none

## D-9 — A listing or membership criterion is an observable property, stated explicitly
- **Trigger:** A set is defined by an implicit or strength-based convention.
- **Rule:** State the criterion as an observable property, and carry the detail the set no longer conveys elsewhere.
- **Evidence:** R-249
- **Counter-cases:** none

## D-10 — Heuristics advise; correctness facts block
- **Trigger:** A lint or detector is proposed as blocking.
- **Rule:** A heuristic warns and leaves the exit code unchanged; only a correctness fact fails the gate.
- **Evidence:** R-306, R-312, R-324, R-730
- **Counter-cases:** R-367 — the plan file ceiling blocks, although a size limit is a heuristic

## D-11 — One verdict, one implementation, shared by every caller
- **Trigger:** The same verdict, predicate or procedure is composed in more than one place.
- **Rule:** withdrawn — an owner rule, not a rule of this repository; its home is the owner's user doctrine
- **Evidence:** R-640, R-487, R-556, R-216, R-251, R-794
- **Counter-cases:** none

## D-12 — Shipped artifacts carry no provenance refs and no home-rooted paths
- **Trigger:** A shipped file, test comment or committed artifact cites a decision, phase or id, or holds an absolute path.
- **Rule:** Strip it, enforce the rule with a whole-tree check and no allowlist, and name out-of-repo locations by placeholder.
- **Evidence:** R-485, R-489, R-490, R-492, R-466, R-467, R-468
- **Counter-cases:** none

## D-13 — A waiver is a fixed column-0 token line with a non-empty reason
- **Trigger:** A check needs an escape hatch.
- **Rule:** Waive it with a fixed token starting at column 0, outside a fence, followed by a non-empty reason.
- **Evidence:** R-479, R-482, R-483
- **Counter-cases:** none

## D-14 — Decide by measurement or probe, not assumption
- **Trigger:** A choice turns on a fact about a tool, a corpus or a platform that nobody has measured.
- **Rule:** withdrawn — an owner rule, not a rule of this repository; its home is the owner's user doctrine
- **Evidence:** R-399, R-686, R-324
- **Counter-cases:** none

## D-15 — A writer ships with its reader
- **Trigger:** Code produces an output (a file, a marker, a field) that nothing in the shipped tree reads.
- **Rule:** Cut the writer, and bring it back together with its reader.
- **Evidence:** R-749
- **Counter-cases:** none

## D-16 — An input a tool discards is named on stderr
- **Trigger:** A tool drops or overrides an input the caller may have supplied on purpose, and a legitimate caller can hold that input without meaning it.
- **Rule:** Drop it and say so in one stderr line; neither drop it silently nor refuse the call.
- **Evidence:** R-834
- **Counter-cases:** none

## D-17 — The craft manifest holds consumer settings
- **Trigger:** A new setting of a consumer repository could live in its own file or as a key of the craft manifest.
- **Rule:** Put it in `.claude/workflow.md`, and reuse craft's manifest parser rather than add a file.
- **Evidence:** R-834
- **Counter-cases:** none

## D-18 — The repository says yes, the machine owner says where and who
- **Trigger:** A committed file of a repository could steer something that leaves the machine, such as a channel, a recipient or a credential.
- **Rule:** The repository may only turn the feature on; destinations and recipients come from the machine owner's private config.
- **Evidence:** R-834
- **Counter-cases:** none

## D-19 — A cost threshold sits at the estimated break-even plus a margin
- **Trigger:** A fixed threshold decides whether a costly step is worth running.
- **Rule:** Place it at the estimated break-even plus a margin and record the estimate's inputs in the ruling; do not derive it from a round multiple of another number.
- **Evidence:** R-771
- **Counter-cases:** none

## D-20 — A new default waits for one real run on its path
- **Trigger:** A new behaviour is ready, but no real run has exercised its path end to end.
- **Rule:** Ship it opt-in, and flip the default after one real run passes.
- **Evidence:** R-775
- **Counter-cases:** R-823 — no release sits between the merge and the proof run, so only the next run on the default branch meets the new default

## D-21 — The path list of a ruling follows the text it governs
- **Trigger:** A change moves text that register lines govern out of the file those lines name in their path list.
- **Rule:** The path lists of those lines follow the text, because the rulings hint matches on paths and would stop reaching the rules. The statements of the lines stay as written.
- **Evidence:** R-873 (tested)
- **Counter-cases:** none

## D-22 — A new behaviour that only the next run can meet ships on, and waits for that run before a release
- **Trigger:** A new behaviour is ready, no real run has exercised it, and no release sits between the merge and the first run that meets it.
- **Rule:** Turn it on at the merge with no opt-in and no switch, and cut no release before one real run, or its eval, has passed on it.
- **Evidence:** R-823, R-833, R-889
- **Counter-cases:** R-916 — the run missed a bar whose formula did not fit it, and the owner released

## D-23 — A removal supersedes the register lines it makes false
- **Trigger:** A change removes a feature that register lines describe.
- **Rule:** The register states what is true of the tree, and its precedent index offers only picks that still apply. So a line whose statement the removal makes false stops being live and keeps its text, and a line that stays true without the feature stays live.
- **Evidence:** R-958 (tested), R-837
- **Counter-cases:** none

## D-24 — A version record is written against the newest published version
- **Trigger:** A re-probe of an external tool can pin the version the machine runs or a newer published one.
- **Rule:** A version record is worth the time it stays current, so its age on the day it is written counts for more than a match with one machine.
- **Evidence:** R-968 (tested)
- **Counter-cases:** none
