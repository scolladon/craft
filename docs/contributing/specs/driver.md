---
subjects:
  - engine/src/driver-state.js
  - engine/src/driver-state-main.js
  - scripts/driver-state.sh
---
# Driver contract spec

A driver is an external program that launches craft runs and reads what each run leaves behind.
A run is driven when the driver hands it a state directory; otherwise craft writes nothing.

## Activation

`CRAFT_DRIVER_STATE` is the absolute path to an existing, writable per-entry directory the
driver creates. Unset or empty means not driven: craft writes nothing.

`scripts/driver-state.sh active` probes it: exit 0 prints the directory, exit 1 means not
driven, exit 2 means the variable is set but unusable (relative, missing, not a directory, not
writable).

Pass the variable as `claude --bg --settings <file>`, with `<file>` holding
`{"env":{"CRAFT_DRIVER_STATE":"<abs-dir>"}}`. The settings env reaches hooks and the Bash
tool, wins over the background service's env, and is restored on `claude --bg --resume`
from the session's saved options. Keep the file in place until the entry ends: whether a
resume re-reads it or uses a saved copy is not pinned.

Never export `CRAFT_DRIVER_STATE` in a shell that may start the background service. A
background session's env is the service's env, fixed when the service starts: an export
there leaks into every later background session, driven or not, until the service
restarts. A plain launcher export reaches the session only when that launch starts the
service.

A driven session in a repository that opts in to the relay (`relay: slack` in its committed
manifest) is routed by the plugin hook, with no launcher. The driver passes `CRAFT_DRIVER_STATE`
through `--settings` env as before. A relayed session on a static lane takes the variable through
`scripts/relay.sh session <lane> --driver-state <dir>` (see `docs/guides/ask-relay.md`). The launcher checks `<dir>` with `driver-state.sh active`,
writes it into the settings file it passes as `--settings`, and unsets `CRAFT_DRIVER_STATE`
before it runs `claude`. An exported value is never used, so the export rule above holds:
without `--driver-state` it is dropped with a stderr note, with it silently.

## State dir layout

| File | Writer | Content |
|---|---|---|
| `status` | craft, last | one line, see Status grammar |
| `next.md` | craft | the rationale for the elected next item |
| `next.prompt` | craft | the ready-to-paste next prompt, every bare `--policy` token stripped |
| `resume.prompt` | craft | the join prompt of a yielded run, every bare `--policy` token stripped |
| anything else | the driver | craft never reads or writes it |

## Status grammar

```
finished = "FINISHED " url            url   = ^https?://[\x21-\x7e]+$  (printable ASCII)
blocked  = "BLOCKED " phase ": " reason   phase = ^[a-z][a-z0-9-]*$
reason   = 1..240 code points; control, format and line-separator characters become spaces,
           whitespace runs collapse to one space, trimmed; a longer reason is truncated, not refused
yielded  = "YIELDED " run-id " " phase       run-id = ^[a-z0-9][a-z0-9-]*$
```

The file is one `\n`-terminated line; split it on the first space. Example:
`FINISHED https://example.test/org/repo/pull/70`. A reader treats a verb it does not know as a
stop of the entry.

`YIELDED` means the run stopped before `<phase>` at a `split` boundary and its ledger stays open.
The join prompt is in `resume.prompt`.

`FINISHED` means merged: the run writes it only after its own integrate phase merged the PR, and
an unmerged run writes `BLOCKED integrate: not merged <pr-or-branch>`. A driver that must be sure
checks the merge with its VCS host on reading `FINISHED`. Stops before the run starts
(manifest or scope resolution) use phase `resolve`.

## Write order and atomicity

`next.md`, then `next.prompt`, then `status`. A yielded run writes `resume.prompt`, then
`status`. Each file is written to `<file>.tmp.<pid>` in the
state dir and moved into place: `next.*` by rename, `status` by a hard link that fails when the
target exists, so a `status` that appears between the check and the write is never replaced.
`status` is the run's last tool call. It is never overwritten: an existing `status` (checked with
`lstat` first, so a symlink counts) refuses the write. The state dir must sit on a filesystem
that supports hard links; elsewhere the link fails and the call exits 5 with no status written.
Once `status` is linked it is published: a temp that cannot be removed afterwards is a warning
on stderr and the call still exits 0.

A run's end is its `status` file, never a turn end or an idle session. With `compact`
boundaries, the default, a driven session ends a turn at each boundary with no `status`; the craft
plugin compacts the session and starts the next turn itself. Keep waiting while no `status` exists.
A session idle with no `status` whose ledger's last record is `BOUNDARY(<next>): compact` has
stalled at that boundary: any message sent to it continues the run uncompacted.

To continue a yielded entry, the driver reads the text of `resume.prompt`, then removes `status`
and `resume.prompt`: one state dir serves one entry. It then starts a new session with that text
as its prompt, in the same directory as the first one and with the same `CRAFT_DRIVER_STATE`.

## Exit codes

`scripts/driver-state.sh finished <pr-url> [--election <md> --prompt <prompt>]` and
`blocked <phase-id> <reason…>`, or `blocked <phase-id> -` to read the reason from stdin (the run
passes free text this way, through a quoted heredoc, so no shell expands it), and
`yielded <run-id> <next> --prompt <file>`:

| Exit | Verb | Meaning |
|---|---|---|
| 0 | all | written (`active`: driven, directory printed) |
| 1 | `active` only | not driven |
| 2 | all | bad env, bad grammar, missing or extra args, unreadable election or prompt file; nothing written |
| 3 | `finished`, `yielded` | after stripping, the prompt still holds a token that reads as `--policy` (see Strip rule); nothing written |
| 4 | `finished`, `blocked`, `yielded` | `status` already exists, before or during the call; it is never replaced |
| 5 | `finished`, `blocked`, `yielded` | a filesystem write failed; a temp file this call created is removed (a pre-existing one is left alone) and `status` is never written after a failure |

## Strip rule

Before `next.prompt` or `resume.prompt` is written, every bare whitespace-delimited `--policy <value>` (the value
is the next token on the same line holding `=`) and every `--policy=…` token is removed.
Pre-approval never travels through an election or a join.

A token the strip keeps but a reader could still take for the flag — invisible characters inside
it, Unicode dashes, non-ASCII homoglyphs, another case, punctuation or markdown emphasis glued to
it (`(--policy`, `--policy:`, `**--policy**`) — is
not removed but reported. Detection fails closed: any non-ASCII letter may stand in for the
letter at its place, so `--` followed by any six non-ASCII letters (`--привет`) is reported too. Either way the call exits 3 and writes nothing. On `finished` the run then writes
the status without an election.

Quoted or backticked mentions are kept. Residual risk: an orchestrator could still read a quoted
mention as a flag, so the driver's own outward guard stays the real boundary.

## Background sessions

The workspace reaches the worktree by absolute path and never calls `EnterWorktree`. Recorded
result: a `--bg` session wrote into a sibling git worktree with no prompt while a Write into the
shared checkout was refused (CLI 2.1.302).

Fallback for CLI versions where this does not hold: a driver-side `PermissionRequest` hook that
allows `EnterWorktree` only for a git-registered sibling `<repo>-<slug>` worktree whose path
holds no symlink.

A background session is recognised by `CLAUDE_JOB_DIR` being set; `CLAUDE_CODE_SESSION_KIND`
is not set. `claude stop` and `claude attach` take the 8-character short id
(`basename "$CLAUDE_JOB_DIR"`); `stop` with the full id finds no job. Resume only a stopped
session: `--resume <full-id>` on a live one forks a copy.

Strategy `in-place` cannot run in a background session: the workspace phase stops before
`git switch`, and a driven run reports `BLOCKED workspace: …`. Use strategy `worktree`.
