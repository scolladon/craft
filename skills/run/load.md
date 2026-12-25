0b. **Resolve the manifest path.** When `--config <name>` was parsed in step 0a:
   run `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/config-resolve.js" <name>` via Bash. This
   resolves `<name>` across BOTH scopes — local `./.claude/craft-<name>.md` (always wins)
   then user `~/.claude/craft-<name>.md` — so there is no separate existence check.
   - On exit 0: stdout is the ABSOLUTE winning path — hold it as `<manifest-path>`.
     Surface any stderr scope/shadow note into the run record (advisory; the config
     still resolved). Steps 1 (`manifest-lint.sh <manifest-path>`) and 1b
     (`pipeline-resolve … [manifest-path]`) pass it through UNCHANGED — both already
     accept an absolute path.
   - On non-zero exit: STOP; surface stderr verbatim — either the two-scope
     neither-found diagnostic (names both `./.claude/craft-<name>.md` and
     `~/.claude/craft-<name>.md`) or a bad-name/traversal diagnostic. Never silently
     fall back to `.claude/workflow.md`.
   When `--config` is absent: use `.claude/workflow.md` as `<manifest-path>`.

1. Run `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/manifest-lint.sh" <manifest-path>` (passing the
   resolved path from step 0b). It must pass — on INVALID, STOP and surface the errors.
   Read the manifest (frontmatter = config, body = policy rationale). No manifest =
   pure defaults via each phase's capability probe.

1b. Run `node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/pipeline-resolve.js" \
        "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/pipeline/default.yml" [manifest-path] \
        [--profile <name>] [--skip <id,…>] [--harness <phase>.<knob>=<value>]… \
        [--policy <action>=<verdict>]… [--boundaries <mode>]` via Bash,
    capturing stdout. `--boundaries <mode>` is forwarded only when parsed in step 0a. The
    Resolution then carries `Resolution.boundaries: { mode, before: [s1, s2, s3] }`.
    The manifest path argument (the resolved path from step 0b) is
    included only when a manifest file was found in step 1; the `--profile`/`--skip` flags
    are appended only when parsed in step 0a; each `--harness` occurrence is forwarded as a
    separate `--harness <phase>.<knob>=<value>` argument in the order parsed; each `--policy`
    occurrence is forwarded as a separate `--policy <action>=<verdict>` argument in the order
    parsed. The bin folds all three over the manifest at highest precedence — CLI `--harness`
    and `--policy` values win over their manifest counterparts (a bad knob value or unknown
    phase or unknown action exits non-zero; stderr names the violation).
    - On non-zero exit (this includes resolver `ok: false` — a rejected `role:` or a
      stranded consumer — whose `errors[]` are written to stderr, never as stdout JSON):
      STOP; surface stderr to the user; refuse to proceed.
    - If `effective[]` is empty: STOP; surface "no enabled phases in resolution".
    Parse the JSON as `Resolution`.

1c-mem. **Load memory store (once per run).** Resolve the store path from the
    manifest's `memory.ref` (default `.claude/craft-memory.md`, R-118/121), rooted
    at the repo ROOT (the worktree/checkout root — NEVER `${CLAUDE_PLUGIN_ROOT}`, hard
    constraint). Call `load(repoRoot, deps)` — see `docs/contributing/specs/memory.md` Claude
    binding. Hold the single `MemoryView` in-session beside the run record for the
    duration of this run. A cold, absent, or malformed store yields an empty view and
    records a load no-op — the run proceeds without hints (advisory-only, never a
    blocker; R-116/120). `load` is called **once per run, not per phase**.

1c-int. **Load intention view (once per run).** Build an in-session `IntentionView` via
    the intention port's `consult` — see `docs/contributing/specs/intention.md` `file` adapter
    procedure. With no `intention:` manifest key, probe the zero-config corpus — the living pages
    (`docs/contributing/specs/*.md`, `docs/contributing/prd/DESIGN-*.md`, `docs/contributing/DOD.md`, `docs/guides/customizing.md`);
    hold the single `IntentionView` in-session beside the run record for the duration of
    this run. A cold or absent corpus yields an empty view and records a load no-op —
    **never a blocker** (advisory). This view is **not** carried in the `MemoryView` — a
    genuine parallel mechanism, loaded once here exactly like the memory store above but
    kept in its own in-session slot. `consult` is called **once per run, not per phase**.
    The lessons lane is the exception: walk step 4's Lessons hint consults it at every phase
    entry, re-read from disk, so it holds no in-session state.

