# Changelog

All notable changes to craft are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). The version that ships to
plugin users is the `version` field of `.claude-plugin/plugin.json`.

## [Unreleased]

### Fixed
- The codex `craft-run` entrypoint now names the agent namespace that codex 0.180.0 gives its code-mode catalog models. It named only `multi_agent_v1`, which those models do not receive.
- A session that joins a run with `/craft:run --join`, or rebuilds one after a compaction, now prints how it reaches the worktree before it acts there: by its absolute path, never by moving itself with `EnterWorktree`. Only the workspace phase text said so, and such a session may not hold it. A joining session could call `EnterWorktree`, which asks for a permission that auto mode cannot give, and the run then waited for a person.

## [4.4.1] - 2027-01-01

### Fixed
- `/craft:metrics` and the run metrics now count the agents that a workflow starts. Their cost was missing from the report, with no warning. A total can go up on the same transcripts.
- The run metrics now warn when a sub-agent folder of the session cannot be read. Its agents were left out of the rows with no warning.
- `/craft:metrics` now warns about a sub-agent folder it cannot read also when it finds no transcript at all. It said only that no transcript was found.

## [4.4.0] - 2027-01-01

### Changed
- Every `review` reviewer, in the first round and in each later cycle, now gets a brief that the session writes for your change. It says what the change does in one or two sentences, names the files and functions that carry it, and names the limits your design doc and its rulings already accept. With no design doc, it says that no accepted limit is known. The session writes it from the diff, the design doc and its rulings, and it is not a review of its own.
- In `review`, a finding that the session raises itself now gets its scope verdict by the fold-or-defer rule for impacts before any fixer gets it, even when it is inside the diff. A review run on its own, without the run skill, prints that rule first.

## [4.3.1] - 2026-12-29

### Fixed
- An adopted pick that folds in a fix your users can observe now gets its `COVERED(` line, so the PR body marks it for your veto. Such a pick could be listed with no mark.

## [4.3.0] - 2026-12-29

### Added
- A manifest can name the tool your product copies: `reference: git 2.56.1`. Its observed behaviour is then the default answer of the design and decisions phases, a pinned row is a source that ranks above your instructions, and a pick that departs from it is asked unless a ruling settles it. `craft:init` asks for it.
- A ruling can rest on `REFERENCE(<pin row>)`. An older craft refuses a register that holds it.
- The run ledger holds one `ESCALATED(` line per question of the escalation test and one `COVERED(` line per adopted pick that changes a contract. The PR body gives the number of questions per case and lists the adopted contract picks first.

### Changed
- craft asks you fewer questions. A change of a public contract is adopted when a source ranks its options with the recommended pick, and is asked only when none does. A choice between two values is asked only on what the feature does, never on mechanics. An irreversible choice is always asked.
- Each decision row carries a level: `story`, `contract` or `mechanics`. A design doc with no level still passes its lint, and the decisions phase judges the level.
- A gap found during a run whose fix needs a choice passes the same test. It no longer goes to you each time.

### Fixed
- A fixer or a part implementer no longer waits on the full gate when the run's brief or the repo's own docs ask for it before every commit. It commits on the targeted gate, and the session runs the full gate after the last part, once per review round and before the push. A commit can then be red on the full gate until that run, and a red round gate goes to a fresh fixer.
- The text of a `context:` file now reaches the agents. The contract block held only its path, so an agent saw your rules only when it chose to open the file. This holds for the global key and for `phases.<id>.context`. The `context`, `tools` and `turn_budget` of a phase named by its old name, such as `docs`, now reach its agents too. A context file that craft cannot read now stops the phase, with a message that names the key and the file: commit the file, because a run in a worktree sees only committed files. Write such a file for the middle of a prompt: a line like "stop reading here" would hide what follows it.

## [4.2.0] - 2026-12-27

### Changed
- In `review`, a new agent, `fixer`, applies the fixes of a round. The session judges the findings, checks each answer and runs the gate. A HIGH or CRITICAL security fix still waits for your approval before its commit. Three or more folds of one step go to the fixer too. Set its model with `models.fixer`; it is pinned to `opus`. The metrics ledger gives it a `fix` row.
- A phase now starts with one call, and a run is rebuilt after a compaction with one call. Each prints at most 28,000 characters: what does not fit is saved to a file that the output names, or printed by a call that it names.

### Fixed
- In the opencode binding, the git guard allowed a shell call whose command it could not read. It now refuses a `bash` call, or a call with no tool name, unless `output.args.command` is a non-empty string. The refusal says that `command` must be a non-empty string. `input.args` is no longer read.
- A manifest that sets `models.requirements-writer` is no longer refused as an unknown models key. `craft:tune` can now propose a model for that agent.

## [4.1.0] - 2026-12-24

### Added
- When you answer a question of the decisions phase, craft drafts the general rule behind your answer and a new read-only agent, `rule-breaker`, tries to break it without seeing the answer. A rule that survives becomes a doctrine entry with no dialog, and its ruling is marked `(tested)`. The PR body lists each rejected rule. Set the agent's model with `models.rule-breaker`; it is pinned to `opus`.

### Changed
- An answer against the recommendation no longer writes a doctrine entry at once: its rule passes the same test. `doctrine-lint` therefore refuses an entry that rests on one such ruling without the `(tested)` mark. Entries above the first marked one, or every entry when none is marked, keep the old rule.
- `doctrine-lint` prints a `DUE` note only when two independent rulings agree and you made one of them. It prints the note again once you go back to an earlier pick.

### Fixed
- A run that observes the same new memory key twice stores one entry instead of two. The last observation wins.

### Security
- `js-yaml`, the production YAML parser, moves from 4.2.0 to 4.3.3. This clears GHSA-52cp-r559-cp3m, GHSA-5p4m-2wfm-xmqj and GHSA-2883-xcg3-v3hh. A YAML file is now refused when its `<<` merges total more than 10000 steps (one per merged mapping, plus one per key in it), or when it has a binary mapping key.

## [4.0.0] - 2026-12-23

### Breaking
- The ask relay is removed: `scripts/relay.sh`, its daemon, its Slack adapter and the `AskUserQuestion` hook. A background session's questions wait in the session's own prompt. A manifest that still holds `relay:` is refused: delete the key. Before you upgrade, stop the daemon with `scripts/relay.sh stop`. If you already upgraded, check that the pid in `<relay-home>/state/daemon.pid` is still `relay-daemon.js`, then kill it. Then revoke the Slack app's two tokens, delete the relay home (`<home>/.config/craft-relay`, or your `CRAFT_RELAY_HOME`) and unset `CRAFT_RELAY_HOME`. Restart the sessions that were open during the upgrade.

### Removed
- The `decisions-remote` example and its Slack escalation protocol.

### Added
- Rulings record their trade-off (`Trade-off: <key> -> <pick>.`) and how they were settled (`Ruled:` or `Adopted:`). `rulings-hint` lists them by trade-off, and `doctrine-lint` notes the doctrine entries that are due. A register without these segments lints as before.
- The `escalation` contract bundle, usable in `extends.phases`.
- A user-level doctrine: set `CRAFT_USER_DOCTRINE` to the absolute path of a markdown file of your own, and craft ranks choices with its lines marked `PUBLIC: `, each below a blank line or another rule. `node engine/bin/owner-hint.js` prints the rules craft reads, with notes on stderr for what it leaves out; see `docs/guides/customizing.md`.
- `OWNER(<public line>)` is an adoption basis that `rulings-lint` accepts, so a ruling can cite one of your rules without your file.

### Changed
- The design and requirements authors settle each choice from your rulings, doctrine, instructions and code, and state the basis. The decisions phase asks only on a conflict, an irreversible or outward-facing choice, or two of your values that collide; a choice nothing covers is no longer asked.
- Doctrine entries are written with no dialog; you veto one in the PR diff, as the PR body's Veto line says. `DOCTRINE-HARVEST` is gone from the run record.
- `doctrine-lint` refuses an entry with no ruling the owner made behind it. It also reports what `rulings-lint` finds in the register, and computes no note from a register that lint refuses.
- `rulings-lint` refuses an adopted line that supersedes a keyed line without keeping its key and pick: only a `Ruled:` line overturns a ruling. A promotion to doctrine always follows your latest ruling on the key, even after a line superseded it. It also refuses a `PATTERN(<path>)` basis whose path is not repo-relative.
- In Claude Code with mods on, a `compact` run also compacts away from its three fixed boundaries, where its context holds 250000 tokens or more: at the entry of a phase after `design`, or at the start of a review cycle after the first. The entry of the phase just before a fixed boundary is left out. Below that size nothing changes. `--boundaries continue` turns it off; see `docs/guides/customizing.md`.
- The security reviewer checks code that reads an open grammar by hand (a parser, filter, guard or lint rule over input its author does not control) against its invariant. From the first cycle it runs a seeded search of at most one minute per reader in a throwaway directory, and reports every class of counter-example at once, each finding opening with `INVARIANT:`. The session pins that invariant with a property test before the next cycle.

### Fixed
- `rulings-hint`, `rulings-lint` and `doctrine-lint` escape C1 controls, format and default-ignorable characters (bidi overrides, zero-width characters, variation selectors) and line separators in the findings, hints and labels they print, as `\xNN` or `\u{…}`. `rulings-migrate` does so in its messages, not in the register text it writes. They escaped only C0 controls and DEL, so a ruling line could carry a terminal sequence or hidden text into the output.
- The Codex adapter escapes C1 controls (U+0080 to U+009F) in the trust hook's messages. U+009B alone opens a terminal control sequence. A TOML key keeps them as written, so a table written before is still found.

## [3.0.1] - 2026-12-22

### Fixed
- A manifest that still holds `paths.adr` is refused with a message that names `paths.rulings`, instead of being accepted and ignored.

## [3.0.0] - 2026-12-22

### Breaking
- Decision memory is `DOCTRINE.md` plus a rulings register (`paths.rulings`, default `docs/RULINGS.md`) that replaces the ADR directory. Removed: `adr-lint`, `DECISION-CITE-WAIVE`, `templates/adr.md`. Migrate once with `node engine/bin/rulings-migrate.js register <adr-dir> [--chosen <file.json>]`, then `node engine/bin/rulings-migrate.js cite <files>`, both from the plugin's directory or with its full path.
- The `adr` manifest key (`adr.frozen`) is removed: a manifest that still holds it is refused. `paths.adr` becomes `paths.rulings`: a leftover `paths.adr` is ignored without an error, so rename it.

### Added
- A doctrine file (`docs/DOCTRINE.md`, or `paths.doctrine`) that the decisions phase reads and grows from your rulings, and a `doctrine-lint` check that every doctrine citation points at a live ruling.
- An ask relay (`scripts/relay.sh`) that puts a background Claude Code session's `AskUserQuestion` calls to a person in Slack and returns the answer to the session. Only the member ids in `allowList` can answer; `mention` picks `<!here>` (the default) or those members for each post; see `docs/guides/ask-relay.md`.
- `scripts/relay.sh session <lane> --driver-state <dir>` launches a relayed session that is also driven: the dir reaches the session through the launcher's settings file, and an exported `CRAFT_DRIVER_STATE` is never passed on, with a note on stderr when no `--driver-state` is given; see `docs/guides/ask-relay.md`.
- `relay: slack` in a repository's committed `.claude/workflow.md` routes a background session's questions through the running relay, with no lane row and no restart. Each repository gets its own channel; see `docs/guides/ask-relay.md`.
- Phase boundaries: `--boundaries continue|compact|split`, or `pipeline.boundaries` in the manifest, cuts a run before `implementation`, `review` and `validation`. `compact` compacts the session and continues the run; `split` stops it and prints `/craft:run --join <run-id>` for a new session. See `docs/guides/customizing.md`.
- A driven `split` run ends each session with a `YIELDED` status and a `resume.prompt` for the next one; see `docs/contributing/specs/driver.md`.

### Changed
- In Claude Code with mods on, a run now compacts the session at each phase boundary by default, from 120000 context tokens up. `--boundaries continue`, or `pipeline: { boundaries: continue }` in `.claude/workflow.md`, keeps the old behaviour.
- The decisions phase escalates only on a conflict with a ruling or doctrine entry, an irreversible or outward-facing choice, or an uncovered trade-off; the rest are adopted and listed in the PR body with their basis.

### Fixed
- Two impacts deferred at the same time never get the same id.
- The run ledger always refuses an impact entry that holds a control character; the check could miss one.
- The run ledger refuses to close a run through a symlinked run directory, instead of deleting files behind the link.
- A deferred impact whose text quotes `auto-skip: <phase>` no longer marks that phase as skipped in the status line or when a run resumes.

## [2.1.0] - 2026-10-30

### Added
- In Claude Code, a craft run shows in the status line as a segmented bar of done, in-progress and pending phases, with the phase in flight, the next phase and whether the run waits on you; the line fits 80 cells. Mods must be on.
- Discovered impacts: every phase folds an in-scope finding into the PR at discovery and defers the rest with a reproducing proof; an impact-triage phase re-runs each proof read-only before `propose` and files only the entries that survive.

### Fixed
- The reviewer contract names the finding fields `normalize-findings` reads (`file`, `line`, `fix?`); a reviewer that followed the old `file:line` / `suggested fix` wording with a JSON array made the review phase's normalization exit 2.
- `normalize-findings` no longer drops or corrupts finding fields silently. A JSON key outside `file`, `line`, `severity`, `finding`, `fix`, `status` (such as a leftover `suggested fix`) now exits 2 naming the key. A `line` that is not a non-negative safe integer or a digit string (such as `"12x"`, `null`, `""`), or a per-line record whose line number exceeds the safe-integer range, now exits 2 instead of normalizing to `null`, `0` or a rounded value.
- The git guard sees through command substitutions inside arithmetic expansion (`$(( … ))`, `$[ … ]`, `(( ))`, `${ }` bodies and subscripts), and fails closed on the quoted or escaped substitution openers there that it cannot judge.
- The git guard fails closed on a `;` after a heredoc inside a `$( )` body, which bash 5.3 drops when it re-prints the body.

## [2.0.0] - 2026-10-21

### Added
- A lessons phase and a committed lessons corpus: a run drafts evidence-cited, subject-scoped lessons on its PR branch, and later runs touching the same files receive the merged ones as advisory hints at phase entry.
- Planning records a verified no-op when earlier phases already landed every requirement; implementation then runs only its phase gate.
- A driven-run contract: with `CRAFT_DRIVER_STATE` set, a run writes the next-item election, a next prompt stripped of `--policy` flags, and a final `FINISHED` or `BLOCKED` status to that directory.

### Changed
- The documentation phase folds in-scope findings into the PR before filing any as backlog follow-ups.
- The ext-diff guard denies `--ext-diff` on any git verb and any `git config` naming an `alias`, `include.path` or `includeIf.*` key; `git show` without `--ext-diff` is allowed again.
- Role agents are taught one commit form (`git commit -m "<message>"`, or `git commit -F <file>`) and never the heredoc idiom, which bash 3.2 misparses.
- The Claude Code git-guard hook requires `node` instead of `jq`.

### Removed
- Support for Node 18, 20, 22.0-22.17, 23 and 24.0-24.1, which lack `import.meta.main`. Every craft entry now exits 1 on them; most print an error naming the supported range `^22.18.0 || >=24.2.0`, and some fail earlier on a missing `node:path` export.

### Fixed
- The Claude Code git-guard hook denies the call on every crash instead of letting it run.
- The Claude Code git-guard hook judges commands with the engine's shell parse: it denies forms such as `FOO=1 git diff` and `git -p diff`, and no longer denies or rewrites quoted text such as `echo "a; git diff x"`.
- Phase-start records in the run ledger carry the ledger script's own clock, so phase timings and metrics windows are correct.
- In `claude --bg` sessions the workspace phase no longer stalls on a worktree permission prompt, and `strategy: in-place` stops with a clear reason instead of failing on edits.
- A driven run killed after closing its ledger recovers its final status from the PR state, and the driver state reaches `--bg` sessions through `--settings` env.
- The validation run-lock lives in the worktree's git dir, so a broad `git add` can no longer commit it.
- The plugin's hooks run when the plugin is installed under a path containing a space.
- The `craft-pi` bin and the codex trust-hook run when reached through a symlink, such as npm's global bin link, instead of exiting 0 with no output.
- Every engine bin, the codex trust-hook and the `craft-pi` bin run when the symlink they were reached through is repointed or removed while they start, instead of exiting 0 with no output, which `trust-hook --check` reported as trusted.
- Adapter portability proofs: the codex and copilot git guards deny every hook crash, judge Bash calls with the shared destructive-git verdict, and close the tty-input, heredoc and callback-builtin bypasses; the codex marketplace drops its non-loading `craft` entry.

## [1.1.0] - 2026-10-12

### Added
- A README section comparing craft with plain agent prompting and spec-driven kits.
- A devcontainer and an "Open in Codespaces" badge; CI and the devcontainer install the same dev tools.
- Review findings carry a status tag, with a deliberation-review example.
- The orchestrator protects its own context, and is safe to auto-compact at any turn.
- The codex binding supports scriptable hook-trust.
- The readme-drift check recounts the advertised corpus sizes instead of trusting the prose.
- A contributing guide, a security policy, and issue forms for bugs, features, adapter requests and security contact.
- Hygiene lints (stub-lint, prose-lint) with a manifest posture knob, a findings normalizer and adapter-agent sync.
- Superseded decisions are swept by adr-lint, closing the decision-drift propagation gap.
- A local behavioural eval suite, run by the maintainer and never in CI.
- The session compaction estimate is printed at Done.
- An examples catalog: six shipped-surface samples and a decisions-to-Slack example.
- A measured cost comparison (`docs/guides/comparison.md`) and when-not-to-use guidance.
- This changelog, the release procedure and a README version badge.

### Changed
- Per-turn context cost is cut.
- Docs are split by audience into `docs/guides` (users) and `docs/contributing` (contributors).

### Fixed
- Telemetry mines sub-agent transcripts and corrects its cost accounting.
- Telemetry skips compaction lines already mined.
- A transient model overload is retried once before the model tier degrades.
- The run ledger refuses to open a run id that is still open.
- The docs-structure lint passes on a symlinked checkout.
- GUARD and RED handling is tightened across the planner, contracts and part-implementer.
- Waivers are honoured only on anchored lines outside fenced blocks.
- Committed docs no longer disclose a home directory.
- Behavioural eval graders are calibrated.

## [1.0.0] - 2026-07-25

### Added
- One gated 11-phase pipeline: workspace, design, decisions, planning, implementation, review, refactoring, validation, documentation, propose, integrate.
- Shipped as a Claude Code plugin; per-repo customization via a committed `.claude/workflow.md` declination manifest (no manifest means probed defaults).
- Harness-as-a-Service: pluggable Model, Execution, Memory and Telemetry ports around an engine-owned invariant contract.
- Seven native bindings under `adapters/` (pi, opencode, copilot, codex, cursor, aider, antigravity) proving the ports are pluggable.
- Comprehension and intention debt management: design docs, parted TDD plans, ADRs with user-ratified decisions.

[Unreleased]: https://github.com/scolladon/craft/compare/v4.4.1...HEAD
[4.4.1]: https://github.com/scolladon/craft/compare/v4.4.0...v4.4.1
[4.4.0]: https://github.com/scolladon/craft/compare/v4.3.1...v4.4.0
[4.3.1]: https://github.com/scolladon/craft/compare/v4.3.0...v4.3.1
[4.3.0]: https://github.com/scolladon/craft/compare/v4.2.0...v4.3.0
[4.2.0]: https://github.com/scolladon/craft/compare/v4.1.0...v4.2.0
[4.1.0]: https://github.com/scolladon/craft/compare/v4.0.0...v4.1.0
[4.0.0]: https://github.com/scolladon/craft/compare/v3.0.1...v4.0.0
[3.0.1]: https://github.com/scolladon/craft/compare/v3.0.0...v3.0.1
[3.0.0]: https://github.com/scolladon/craft/compare/v2.1.0...v3.0.0
[2.1.0]: https://github.com/scolladon/craft/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/scolladon/craft/compare/v1.1.0...v2.0.0
[1.1.0]: https://github.com/scolladon/craft/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/scolladon/craft/releases/tag/v1.0.0
