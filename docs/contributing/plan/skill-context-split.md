# Plan — skill context split

> Source: design doc `docs/contributing/design/skill-context-split.md` · Rulings R-864 to R-872
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.
> `plan-lint.sh` enforces the schema below — the plan phase cannot close without it.

## Overview

```
 part  lands                                   core chars   shims in core
 1     the printer + the section reader          73,350        19
 2     walk step 2 prints the phase skills       73,760        20
 3     done.md                                   67,850        19
 4     resolve.md, load.md, Run ledger           54,545        14
 5     rebuild.md, the 45,000 bound              44,135        13
 6     reorient block, run-record page
 7     one eval case, not run
```

The figures come from a full trial of this plan: every pin was green after each move, and the whole
root suite and the static lints were green at the end.

**Why seven parts and not the four of the design.** The move touches about twenty files, and the plan
lint refuses a part that declares more than six. The design says that the pins are red with half of the
move. The section reader of part 1 removes that: it maps each section to the file that holds it. The
pins name their section first, while every section is still in the core. Each move then flips one line of
the map, and its pins follow. So parts 1 to 3 each carry some of the test files that must name their
section before the move. No part is test-only.

**Correction to the design's table.** It gives 12 shims in the core (11 before the phase-skill change).
That count predates the print call of the **Boundary crossing** stub. Measured: 13 at the end.

Parts run in order, in one shared working tree.

Requirements: 1 → part 5 · 2 → parts 3, 4, 5 · 3 → parts 1, 4, 5 · 4 → parts 1, 4 · 5 → part 4 ·
6 → part 6 · 7 → part 2 · 8 → parts 1 to 6 · 9 → the phase gate, run once after the last part.

### Rules for every part

- **Writes.** A sandboxed Bash call cannot write into this worktree ("operation not permitted"). The
  Write and Edit tools work. A Bash command that writes there (a cut script, `chmod`, `git add`,
  `git commit`) runs with the sandbox off.
- **Commits.** Signed. Run `git commit` with the sandbox off from the first try, never turn signing off.
  Check `git log --format='%h %G? %s' -1`: it shows `G`. Stage explicit paths, never `commit -am`. Write
  paths literally in git commands, with no shell variable. `git diff` and `git show` take `--no-ext-diff`.
- **Test output.** `node --test test/<file>.test.js 2>&1 | tail -25`. For a count, pipe through
  `grep -E '^# (tests|pass|fail)|^not ok'`.
- **Shipped files.** No ruling, decision, phase or backlog number in `scripts/`, `skills/`, `hooks/` or
  test code and comments. No home-rooted path. No lint silenced.
- **Comparisons.** Inside the sandbox `diff` cannot read standard input: compare files.
- **Moved text is cut by a script, never retyped.** No sentence is reworded beyond the edits listed.
- Test titles are Given/When/Then; bodies are Arrange, Act, Assert, with a `sut` where the file uses one.

## Part 1 — The printer and the section reader

### Context

Files this part creates or edits:

- `scripts/skill-text.sh` — new, executable. Prints a skill, or sections of one.
- `test/skill-text.test.js` — new.
- `test/helpers/run-skill.js` — new. Exports `readRunSkill(section)` and `readWholeRunSkill()`.
- `test/lessons-prose.test.js` — reads the run skill through the constant `RUN_SKILL`.
- `test/no-op-token.test.js` — six reads of the run skill through its local `read` function.
- `test/model-retry-token.test.js` — constants `RUN_SKILL_PATH` and `runSkill`.

Public or internal: the script is a plugin entry point called by skills and by one hook. It is not
listed in any README, guide or registry, and no other script of its kind is, so no surface gate applies.
The test helper is internal.

Script contract:

- Usage: skill-text.sh, then a skill name, then zero or more section names. No section: the SKILL.md
  file of the skill. Sections: their md files, printed in the order asked.
- Root: from the script's own place with `pwd -P`. It reads neither `CLAUDE_PLUGIN_ROOT` nor `CRAFT_ROOT`.
- It drops the frontmatter block when line 1 is `---`. A later `---` in the body stays.
- It replaces each literal `${CLAUDE_PLUGIN_ROOT}` with the root and nothing else. So the text
  `${CRAFT_ROOT:-` stays.
- Exit 2 with a usage line on stderr: no argument, or a name outside `^[a-z][a-z0-9-]*$`.
- Exit 1 with `skill-text: no file skills/<skill>/<section>.md` on stderr: a missing file. All files are
  checked before anything is printed, so stdout stays empty.
- /bin/bash is version 3.2 here. Its pattern replacement keeps quotes around the root, so the
  replacement is done in awk with `index` and `substr`. The root travels through the environment, since
  awk expands backslashes in a `-v` value. The variable's name is built from two strings, because a
  single-quoted literal fails shellcheck SC2016.

Section reader contract: `readRunSkill` takes `core`, `resolve`, `load`, `rebuild` or `done` and returns
the text of the file that holds that section. In this part every section maps to the core. Later parts
flip one entry per move. An unknown name throws a `TypeError`. `readWholeRunSkill()` returns every md file
of the run skill's folder, core first, then the others sorted by name.

Region helpers already exist in test/helpers/region-slice.js (read only): `sliceProse(content, start, end)`,
`sliceRegion`, `assertIncludesAll`, `normaliseWhitespace`, and the sentinels `FROM_TOP` and `TO_END`. A
region whose boundary regexp matches nothing fails its test.

### TDD steps

1. **RED** in the skill-text test: "Given a skill with frontmatter and no section, when skill-text runs,
   then it prints the body without the frontmatter". Fails: the script does not exist, the test's copy of
   it throws `ENOENT`. Harness: a function that makes a temp tree (`fs.realpathSync` of an `mkdtempSync`
   folder), copies the script into its `scripts/` folder and writes small skill files; a second one that
   calls `spawnSync('bash', [script, ...args], { encoding: 'utf8', env: { PATH, ...env } })`. Remove the
   tree in a `finally`. Use a body that also holds a `---` line.
2. **GREEN** — the script. This form passed `shellcheck` and every case below:

```bash
#!/usr/bin/env bash
# craft — print a skill, or named sections of one, as the Skill tool puts it in the
# context: frontmatter dropped, the plugin-root variable replaced by this root.
#
# Usage: skill-text.sh <skill> [<section>...]
#   no section: skills/<skill>/SKILL.md
#   sections:   skills/<skill>/<section>.md, in the order given
# Exit 1: a file is missing, nothing is printed. Exit 2: usage.
set -euo pipefail

readonly EXIT_MISSING=1
readonly EXIT_USAGE=2
readonly NAME_PATTERN='^[a-z][a-z0-9-]*$'

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
craft_root="${script_dir%/*}"

usage() {
  printf 'usage: skill-text.sh <skill> [<section>...]\n' >&2
  exit "$EXIT_USAGE"
}

print_text() {
  CRAFT_TEXT_ROOT="$craft_root" awk '
    BEGIN { variable = "$" "{CLAUDE_PLUGIN_ROOT}"; root = ENVIRON["CRAFT_TEXT_ROOT"] }
    FNR == 1 && $0 == "---" { in_frontmatter = 1; next }
    in_frontmatter { if ($0 == "---") in_frontmatter = 0; next }
    {
      rest = $0
      out = ""
      while ((at = index(rest, variable)) > 0) {
        out = out substr(rest, 1, at - 1) root
        rest = substr(rest, at + length(variable))
      }
      print out rest
    }
  ' "$1"
}

[ "$#" -ge 1 ] || usage
for name in "$@"; do
  [[ "$name" =~ $NAME_PATTERN ]] || usage
done

skill="$1"
shift
files=()
if [ "$#" -eq 0 ]; then
  files=("skills/${skill}/SKILL.md")
fi
for section in "$@"; do
  files+=("skills/${skill}/${section}.md")
done

for file in "${files[@]}"; do
  if [ ! -f "${craft_root}/${file}" ]; then
    printf 'skill-text: no file %s\n' "$file" >&2
    exit "$EXIT_MISSING"
  fi
done
for file in "${files[@]}"; do
  print_text "${craft_root}/${file}"
done
```

3. **GUARD** entries, written after the GREEN above because it satisfies them all. Each passes for the
   reason given:
   - two sections print both, in the order asked — the loop follows the arguments;
   - `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/x"` twice on one line: both replaced, `${CRAFT_ROOT:-` kept —
     literal search;
   - a root folder named `a b&c\d` appears unchanged — the root travels through the environment;
   - `CLAUDE_PLUGIN_ROOT` and `CRAFT_ROOT` set to other folders give the same output as neither set — the
     script reads no variable;
   - a missing section after a valid one: exit 1, the exact stderr line, empty stdout — files are checked
     first;
   - no argument, `../x`, `SKILL`: exit 2, `usage:` on stderr, empty stdout — the name pattern;
   - over the real tree, each `procedure: craft:<id>` of `pipeline/default.yml` (15 ids) prints under
     28,000 characters and holds no `${CLAUDE_PLUGIN_ROOT}` — the longest is `decisions`, about 17,200.
     Assert that the id list is not empty. Name the bound as a constant.
4. **GREEN** — the section reader:

```js
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const RUN_SKILL_DIR = path.resolve(__dirname, '..', '..', 'skills', 'run');
const CORE_FILE = 'SKILL.md';
const FILE_OF = {
  core: CORE_FILE,
  resolve: CORE_FILE,
  load: CORE_FILE,
  rebuild: CORE_FILE,
  done: CORE_FILE,
};

const readFile = (file) => fs.readFileSync(path.join(RUN_SKILL_DIR, file), 'utf8');

function readRunSkill(section) {
  if (!Object.hasOwn(FILE_OF, section)) throw new TypeError(`unknown run skill section: ${section}`);
  return readFile(FILE_OF[section]);
}

function readWholeRunSkill() {
  const sections = fs.readdirSync(RUN_SKILL_DIR).filter((file) => file.endsWith('.md') && file !== CORE_FILE).sort();
  return [CORE_FILE, ...sections].map(readFile).join('\n');
}

module.exports = { readRunSkill, readWholeRunSkill };
```

5. **REFACTOR** — three test files name their section. No asserted phrase changes. Every existing test of
   these files is a **GUARD**: it passes because all sections still map to the core.
   - lessons-prose: `RUN_SKILL = readRunSkill('core')`. The 1c-int region becomes
     `sliceProse(readRunSkill('load'), INT_LOAD_START, TO_END)`; delete the unused `NEXT_STEP_1D`. The
     region from `RESUME_START` to `RESUME_END` reads `readRunSkill('rebuild')`. The rest reads the core.
   - no-op-token: the two tests on `IMPLEMENTATION_ROW` read `readRunSkill('rebuild')`. The other four run
     skill reads (walk steps 1 and 7) read `readRunSkill('core')`.
   - model-retry-token: `runSkill = readRunSkill('core')`; delete `RUN_SKILL_PATH`. The test on
     `RETIRED_SKILL_PHRASE` reads `normaliseWhitespace(readWholeRunSkill())`.

### Gate

```
node --test test/skill-text.test.js test/lessons-prose.test.js test/no-op-token.test.js test/model-retry-token.test.js test/source-hygiene.test.js && bash scripts/static-lints.sh
```

### Commit

`feat(scripts): print a skill or its sections with the plugin root filled in`

## Part 2 — Walk step 2 prints the phase skills

### Context

Files this part creates or edits:

- `skills/run/SKILL.md` — walk step 2, lines 373 to 402 of the file as it stands (1,054 lines).
- `test/run-skill-split.test.js` — new.
- `test/craft-root-shim.test.js` — the `TARGET_FILES` table of shim counts per file.
- `test/run-record.test.js` — reads the run skill through `runSkill` and `RUN_SKILL_PATH`.
- `test/driver-contract.test.js` — reads it through the constant `run`.
- `test/decision-tokens.test.js` — `RUN_SKILL_PATH`, `readRegion(file, start, end)` and one raw slice.

Part 1 left scripts/skill-text.sh (prints a skill, exits 1 when its file is missing) and
test/helpers/run-skill.js (`readRunSkill(section)` for `core`, `resolve`, `load`, `rebuild`, `done`;
`readWholeRunSkill()`). All sections still map to the core.

Why the text changes: the harness attaches a skill loaded with the Skill tool again after every
compaction. A printed skill is not. The string `phase.procedure` still decides, with no table.

In-scope finding: the shim table has no row for skills/lessons/SKILL.md, which holds one shim. This part
adds it. Name it in the hand-back, so the orchestrator can record it.

A shim is the literal `${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/`. The run skill holds 19 today and 20 after
this part.

### TDD steps

1. **RED** in the run-skill-split test: "Given walk step 2, when a craft-native procedure is opened, then
   it is printed and never loaded through the Skill tool". Region: `sliceProse(readRunSkill('core'),
   /^2\. \*\*Resolve the skill\*\*/, /^3\. \*\*Resolve execution\*\*/)`. It includes
   `scripts/skill-text.sh" <id>`, ``- `craft:<id>`: print the skill``, `Never load it through the Skill tool`
   and `where `` `skill-text.sh` `` exits 1`. Fails: the step says "invoke `phase.procedure` **verbatim**"
   and names no printer.
2. **RED**, same file: "Given walk step 2, when a procedure has another namespace, then the Skill tool
   opens it". Same region, phrase `Any other namespace: invoke it with the Skill tool`. Fails: that
   sentence is absent.
3. **RED** in the shim test: change the count of the run skill from 19 to 20. Fails: 19 found.
4. **GREEN** — with the Edit tool. Replace the first three lines of step 2, up to and including
   "`acme:bench`). ", with the text below. The next words, "For every craft-native phase the procedure is",
   open a new paragraph of the step, indented by three spaces. Do not rewrap the rest.

````markdown
2. **Resolve the skill** — take `phase.procedure` **verbatim** (the descriptor's
   `procedure:` field — e.g. `craft:design`, or an inserted phase's `craft:bench` /
   `acme:bench`). The string says how to open it:
   - `craft:<id>`: print the skill with `"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" <id>`,
     in a Bash call of its own, and follow the whole output. Never load it through the Skill
     tool: the harness attaches a skill loaded that way again after every compaction.
   - Any other namespace: invoke it with the Skill tool.
````

   Then in the guard sentence of the same step, "(no `skills/<id>/` dir for a craft-native procedure; no
   installed plugin …" becomes "(no `skills/<id>/` dir for a craft-native procedure, where `skill-text.sh`
   exits 1; no installed plugin …".
5. **GUARD** in the shim test: add `{ file: 'skills/lessons/SKILL.md', count: 1 }` in alphabetical place.
   It passes: the file already holds one shim.
6. **REFACTOR** — three test files name their section. No asserted phrase changes unless said. Every
   existing test is a **GUARD**: it passes because all sections still map to the core.
   - run-record. Constants: `runSkill` = core, plus one each for `resolve`, `rebuild`, `done` and the
     whole. Delete `RUN_SKILL_PATH`.
     - The three regions from `/^4\. Open the \*\*run record\*\*/` read `resolve` and end with `TO_END`.
     - In the first of these tests, `FLUSH_PER_LINE` is asserted on `sliceProse(core, FROM_TOP,
       /^## Phase walk/)`, since that rule stays in the core. The absence of `buffer the lines in-session`
       is asserted on `normaliseWhitespace(whole)`.
     - The Rebuild region reads `rebuild` and ends with `TO_END`. All regions from `/^## Done/` or
       `/^Final message:/` read `done`.
     - `RUN_SKILL_TOKENS`, `LEDGER_PATH`, `STORE_PATH` as separate literals, and
       `<git-common-dir>/craft-runs/<run-id>.md` read the whole. This removes the local `runSkillText`.
     - The unknown-verb test lists every `skills/*/*.md`: `fs.readdirSync(skillsDir, { recursive: true })`
       filtered by `/^[^/]+\/[^/]+\.md$/`.
     - Everything else (path before the walk, walk steps 4 and 7, order of headings, token sentence)
       stays on the core.
   - driver-contract: `run` = core, for the two `DRIVEN_STOP_START` regions. `DRIVER_PROBE_START` reads
     `resolve`. `REBUILD_START`, `REBUILD_STEP_1` and `CLOSED_RUN_START` read `rebuild`. `DONE_START`,
     `HANDOFF_START`, `ELECTION_START` and `CLOSE_LINE` read `done`. The end `DONE_HEADING` becomes
     `TO_END`; delete that constant.
   - decision-tokens: the resume-row test uses `sliceProse(readRunSkill('rebuild'),
     /^## Rebuild after compaction/, TO_END)`. The Done test uses `sliceProse(readRunSkill('done'),
     /^## Done/, TO_END)` in place of the `indexOf` slice, which would find no line break before the first
     heading of a section file. `RUN_SKILL_PATH` stays for the token and walk tests.

### Gate

```
node --test test/run-skill-split.test.js test/craft-root-shim.test.js test/run-record.test.js test/driver-contract.test.js test/decision-tokens.test.js test/no-op-token.test.js && bash scripts/static-lints.sh
```

### Commit

`feat(run): print the craft phase skills instead of loading them`

## Part 3 — Move Done out of the core

### Context

Files this part creates or edits:

- `skills/run/SKILL.md` — its last section, "## Done".
- `skills/run/done.md` — new, 6,065 characters.
- `test/helpers/run-skill.js` — the map `FILE_OF`.
- `test/craft-root-shim.test.js` — the `TARGET_FILES` table.
- `test/boundary-prose.test.js` — reads the run skill through the constant `run`.
- `test/discovered-impacts.test.js` — reads it through `RUN_SKILL`.

The base file for line numbers is the run skill at `main`: 1,054 lines, 73,350 characters (73,772 bytes).
Lines 966 to 1054 are the whole Done section. Part 2 changed only walk step 2, so this block is still in
the core, byte for byte.

The stub text is in docs/contributing/design/skill-context-split.md, lines 227 to 233 (read only). The
heading "## Done" stays in the core, because other text refers to it.

`readRunSkill(section)` returns the file that `FILE_OF` gives. The files run-record, driver-contract and
decision-tokens already read `readRunSkill('done')`: they follow the flip without an edit.

Shims: the core goes from 20 to 19 (two leave, the stub brings one), the new file holds 2.

### TDD steps

1. **REFACTOR** first — the last two test files name their section. No asserted phrase changes. Every
   test is a **GUARD**: it passes because all sections still map to the core.
   - boundary-prose: `run` = core, plus one constant each for `resolve`, `load`, `rebuild`, `done`.
     - `resolve`: regions from `STEP_0A` and `JOIN_START`, which now end at `STEP_1C` instead of
       `STEP_0B`; and from `STEP_4`, which ends with `TO_END`. Delete `STEP_0B` and `STEP_4_END`.
     - `load`: the region from `STEP_1B`, which ends at a new `STEP_1C_MEM = /^1c-mem\. /`.
     - `rebuild`: regions from `CROSSING_START`, `REBUILD_STEP_2`, `REBUILD_STEP_3` and
       `REVIEW_RESUME_ROW`.
     - `done`: the two regions from `DONE_START` to `TO_END`.
     - core: regions from `WALK_START`, `WALK_STEP_0` and `TOKENS_START`. The two order tests that end at
       `REBUILD_START` and `DONE_START` stay on the core, whose stubs keep these headings.
   - discovered-impacts: `RUN_SKILL = readRunSkill('core')`. The resume-table test reads `rebuild` with
     `TO_END`. The close paragraph reads `done`. `<run-id>.impacts.md` is looked up in `resolve`.
2. **RED** in the shim test: add `{ file: 'skills/run/done.md', count: 2 }` and set the run skill to 19.
   Fails: `ENOENT` on the new file, and 20 found in the core.
3. **RED**: in the map, `done: 'done.md'`. Every Done pin now fails with `ENOENT`.
4. **GREEN** — cut by script, in one Bash call with the sandbox off, from the worktree root:

```bash
work="$(mktemp -d)"
git show --no-ext-diff main:skills/run/SKILL.md > "$work/base.md"
wc -lm "$work/base.md"   # 1054 73350
cat > "$work/cut.py" <<'EOF'
import sys
from pathlib import Path
base = Path(sys.argv[1]).read_text().split('\n')
design = Path('docs/contributing/design/skill-context-split.md').read_text().split('\n')
block = lambda first, last: '\n'.join(base[first - 1:last]) + '\n'
stub = '\n'.join(design[226:233]) + '\n'
assert stub.startswith('## Done\n') and stub.endswith('run done\n```\n')
core = Path('skills/run/SKILL.md')
text = core.read_text()
assert text.count(block(966, 1054)) == 1
Path('skills/run/done.md').write_text(block(966, 1054))
core.write_text(text.replace(block(966, 1054), stub))
EOF
python3 "$work/cut.py" "$work/base.md"
sed -n '966,1054p' "$work/base.md" > "$work/done.md"
diff "$work/done.md" skills/run/done.md && echo pure
wc -m skills/run/SKILL.md skills/run/done.md   # 67850 and 6065
```

5. Check: `pure` is printed, and `git diff --no-ext-diff --stat` shows no other skill file.

### Gate

```
node --test test/craft-root-shim.test.js test/boundary-prose.test.js test/discovered-impacts.test.js test/run-record.test.js test/driver-contract.test.js test/decision-tokens.test.js && bash scripts/static-lints.sh
```

### Commit

`refactor(run): move the Done section out of the run skill core`

## Part 4 — Move section 0 out of the core

### Context

Files this part creates or edits:

- `skills/run/SKILL.md` — "## 0 — Resolve" up to "### Run-record tokens", and one line of walk step 0.
- `skills/run/resolve.md` — new, 9,405 characters after its edits.
- `skills/run/load.md` — new, 4,630 characters, no edit.
- `test/helpers/run-skill.js` — the map `FILE_OF`.
- `test/craft-root-shim.test.js` — `TARGET_FILES` and `PRESERVED_PROSE`.
- `test/run-skill-split.test.js` — created in part 2.

The base file for line numbers is the run skill at `main`: 1,054 lines, 73,350 characters. Its lines 17 to
246 are still in the core, byte for byte. They go to:

| Lines of the base | Goes to |
|---|---|
| 17-80, 121-124, 146-174, 184-229, 236-239 | the resolve file, in this order |
| 81-120, 125-145 | the load file, in this order |
| 175-183 | dropped: the new "## Run ledger" text says it |
| 230-235, 240-246 | stay in the core under "## Run ledger", without their three-space indent |

A blank line goes with the block above it. The new core text ("## 0 — Resolve" and "## Run ledger") is in
docs/contributing/design/skill-context-split.md, lines 171 to 200 (read only).

Why the ledger rules stay: they hold for the whole run and must survive a compaction. The flush rule, the
one-ledger rule and the only-writer rule may not leave the core.

Listed edits, and no other: step 4's first lines, the `$ledger` reference of Join step 3, and the same
reference in walk step 0 of the core. Join step 5 is edited in part 5, when its target file exists.

The print-call pattern in the core is a line that ends with `skill-text.sh" run` and section names.
Printed sizes measured: resolve and load together about 14,400 characters, done about 6,150.

Shims: core 14, resolve 3, load 4. The preserved prose line "at the repo ROOT (the worktree/checkout root"
moves to the load file.

### TDD steps

1. **RED** in the run-skill-split test: "Given the start stub, when its steps are listed, then each one
   opens a line in the file it names". Region: core, `/^## 0 — Resolve/` to `/^## Run ledger/`. Read the
   ids from the sentences "`resolve` holds steps …", "`load` holds steps …" and "Take them in this order:
   …". Drop the `**` marks and split on `, ` and ` and `. `Join` opens with `**Join.**`, every other id
   with its name, a dot and a space. The ordered list equals the two lists together, without `Join`.
   Fails: the region end "## Run ledger" is not in the core.
2. **RED**, same file: "Given the Run ledger section, when read, then it holds the rules of the whole run".
   Region: core, `/^## Run ledger/` to `/^### Run-record tokens/`. Phrases: "appended in the tool call that
   produces it or in the orchestrator's very next tool call", `**One ledger, one place, the whole run.**`,
   `**Only the orchestrator ever appends to this file**`. Fails: no such heading.
3. **RED**, same file: "Given the print calls of the core, when run, then each moment is under 28,000
   characters with no unfilled root, and every section file is printed by at least one call". Collect them with
   `/skill-text\.sh" run ([a-z -]+)$/gm`. Assert that `resolve load` is one of them. Run each through the
   script with `execFileSync`. The set of named sections equals the md files beside the core. Fails: only
   the `done` call exists.
4. **RED** in the shim test: core 14, rows for the load file (4) and the resolve file (3), and the file
   of the preserved prose line set to `skills/run/load.md`. Fails: `ENOENT`, and 19 found in the core.
   Flip `resolve: 'resolve.md'` and `load: 'load.md'` in the map: their pins fail with `ENOENT`.
5. **GREEN** — cut by script, in one Bash call with the sandbox off, from the worktree root:

```bash
work="$(mktemp -d)"
git show --no-ext-diff main:skills/run/SKILL.md > "$work/base.md"
cat > "$work/cut.py" <<'EOF'
import sys
from pathlib import Path
base = Path(sys.argv[1]).read_text().split('\n')
design = Path('docs/contributing/design/skill-context-split.md').read_text().split('\n')
block = lambda first, last: '\n'.join(base[first - 1:last]) + '\n'
unindent = lambda text: '\n'.join(line[3:] if line.startswith('   ') else line for line in text.split('\n'))

def once(text, old, new):
    assert text.count(old) == 1, (text.count(old), old)
    return text.replace(old, new)

stub = '\n'.join(design[170:200]) + '\n\n'
assert stub.startswith('## 0 — Resolve\n') and stub.endswith('PLUGIN_ROOT}` path.\n\n')
core = Path('skills/run/SKILL.md')
text = once(core.read_text(), block(17, 246), stub + unindent(block(230, 235)) + unindent(block(240, 246)))
text = once(text, 'with `$ledger` expanded as in §0\n   step 4, and read', 'with `$ledger` expanded as in\n   **Run ledger**, and read')
resolve = block(17, 80) + block(121, 124) + block(146, 174) + block(184, 229) + block(236, 239)
resolve = once(resolve, 'for user confirmation.\n   Open the ledger',
               'for user confirmation.\n4. Open the **run record**, the ledger that **Run ledger** describes.\n\n   Open the ledger')
resolve = once(resolve, '`$ledger` is expanded as in\n   step 4 of §0, and', '`$ledger` is expanded as in\n   **Run ledger**, and')
Path('skills/run/resolve.md').write_text(resolve)
Path('skills/run/load.md').write_text(block(81, 120) + block(125, 145))
core.write_text(text)
EOF
python3 "$work/cut.py" "$work/base.md"
sed -n '81,120p;125,145p' "$work/base.md" > "$work/load.md"
diff "$work/load.md" skills/run/load.md && echo pure
sed -n '17,80p;121,124p;146,174p;184,229p;236,239p' "$work/base.md" > "$work/resolve.md"
diff "$work/resolve.md" skills/run/resolve.md
wc -m skills/run/*.md   # SKILL 54545, done 6065, load 4630, resolve 9405
```

6. Check: the load file is `pure`. The resolve diff shows two hunks: Join step 3, and the new step 4
   opening. Read the core from "## 0 — Resolve" to "### Run-record tokens" once.

### Gate

```
node --test test/run-skill-split.test.js test/craft-root-shim.test.js test/run-record.test.js test/boundary-prose.test.js test/driver-contract.test.js test/discovered-impacts.test.js test/lessons-prose.test.js && bash scripts/static-lints.sh
```

### Commit

`refactor(run): move the start of a run out of the run skill core`

## Part 5 — Move the rebuild out of the core and pin its size

### Context

Files this part creates or edits:

- `skills/run/SKILL.md` — "## Boundary crossing" up to "## Done".
- `skills/run/rebuild.md` — new, 11,053 characters after its edit.
- `skills/run/resolve.md` — Join step 5.
- `test/helpers/run-skill.js` — the map `FILE_OF`.
- `test/craft-root-shim.test.js` — the `TARGET_FILES` table.
- `test/run-skill-split.test.js` — print calls, start stub and Run ledger tests are already there.

The base file for line numbers is the run skill at `main`: 1,054 lines, 73,350 characters. Its lines 825 to
965 (Boundary crossing, Rebuild after compaction, Closed run) are still in the core, byte for byte.

The two stubs are in docs/contributing/design/skill-context-split.md, lines 208 to 225 (read only). The
crossing stub carries its own print call, for the message a person sends after a stop when no compaction
happened. Both headings stay in the core, in the order Boundary crossing, Rebuild after compaction, Done.

Listed edits, and no other: Join step 5 of the resolve file, and the first bullet of **Closed run**.

The bound of 45,000 counts the characters of the file on disk, frontmatter included. The harness cuts the
attached skill at 60,000 after it fills in the root and the arguments, so the bound leaves room for both.

Shims: core 13, rebuild 3. Printed sizes measured: rebuild and load about 16,000 characters, rebuild alone
about 11,200.

### TDD steps

1. **RED** in the run-skill-split test: "Given the core of the run skill, when its characters are counted,
   then they stay under the bound". `readRunSkill('core').length` is at most 45,000, a named constant whose
   comment says why: the harness cuts an attached skill at 60,000 characters. Fails: 54,545.
2. **RED**, same file, in the print-call test: the exact list of calls is `resolve load`, `rebuild`,
   `rebuild load`, `done`, in that order. Fails: the two rebuild calls are absent.
3. **RED**, same file: "Given the rebuild stub, when read, then it forbids a reload of the run skill".
   Region: core, `/^## Rebuild after compaction/` to `/^## Done/`. Phrase: "do not load this skill again:
   the harness attaches it whole". Fails: the sentence is absent.
4. **RED** in the shim test: core 13, a row for the rebuild file (3). Fails: `ENOENT`, and 14 found. Flip
   `rebuild: 'rebuild.md'` in the map: the rebuild pins fail with `ENOENT`.
5. **GREEN** — cut by script, in one Bash call with the sandbox off, from the worktree root:

```bash
work="$(mktemp -d)"
git show --no-ext-diff main:skills/run/SKILL.md > "$work/base.md"
cat > "$work/cut.py" <<'EOF'
import sys
from pathlib import Path
base = Path(sys.argv[1]).read_text().split('\n')
design = Path('docs/contributing/design/skill-context-split.md').read_text().split('\n')
block = lambda first, last: '\n'.join(base[first - 1:last]) + '\n'

def once(text, old, new):
    assert text.count(old) == 1, (text.count(old), old)
    return text.replace(old, new)

stub = '\n'.join(design[207:225]) + '\n\n'
assert stub.startswith('## Boundary crossing\n') and stub.endswith('run rebuild load\n```\n\n')
core = Path('skills/run/SKILL.md')
core.write_text(once(core.read_text(), block(825, 965), stub))
Path('skills/run/rebuild.md').write_text(once(block(825, 965),
    "§Done's **Driver hand-off** (rules in", "§Done's **Driver hand-off** (print the `done` section; rules in"))
resolve = Path('skills/run/resolve.md')
resolve.write_text(once(resolve.read_text(),
    '5. Rebuild with steps 3 to 6 of **Rebuild after compaction**: run-state, then walk from\n   `next`.',
    '5. Print the `rebuild` section, then rebuild with steps 3 to 6 of **Rebuild after\n   compaction**: run-state, then walk from `next`.'))
EOF
python3 "$work/cut.py" "$work/base.md"
sed -n '825,965p' "$work/base.md" > "$work/rebuild.md"
diff "$work/rebuild.md" skills/run/rebuild.md
sed -n '277,823p' "$work/base.md" > "$work/walk.md"
sed -n '/^## Phase walk/,/^## Boundary crossing/p' skills/run/SKILL.md > "$work/walk-now.md"
diff "$work/walk.md" "$work/walk-now.md"
wc -m skills/run/*.md   # SKILL about 44135, rebuild 11053
```

6. Check the pure move. The rebuild diff shows one hunk, the Closed run bullet. The walk diff shows only
   walk step 0 ("as in **Run ledger**"), walk step 2 (part 2), and the last lines, which hold the next
   heading. Any other hunk is a defect.

### Gate

```
node --test test/run-skill-split.test.js test/craft-root-shim.test.js test/run-record.test.js test/boundary-prose.test.js test/driver-contract.test.js test/discovered-impacts.test.js test/decision-tokens.test.js test/no-op-token.test.js test/lessons-prose.test.js && bash scripts/static-lints.sh
```

### Commit

`refactor(run): move the rebuild out of the run skill core and pin its size`

## Part 6 — The reorient block and the run-record page

### Context

Files this part creates or edits:

- `hooks/reorient-after-compact.sh` — the last `printf` (its format string and its arguments).
- `test/hooks.test.js` — the test "Given a bound run's ledger lines from this run and from another, when
  reorient-after-compact runs, then it prints the reorient block scoped to this run's tail".
- `docs/contributing/specs/run-record.md` — five citations. Its frontmatter `subjects` names the run skill,
  so this edit is the freshness update of that page.
- `test/plugin-evals-local-only.test.js` — the pattern list `AGENT_FACING_GLOBS`.

The hook computes `craft_root` already and passes it once, before the ledger path of the `run-state.js`
line. The format string is single-quoted and carries backticks through a variable; this change needs none.
The first paragraph, items 1 to 3 and the ledger tail stay. test/boundary-prose.test.js also reads the hook
file as text (read only): its phrases are in items 1 and 4 and stay.

The four section files now sit beside the core: resolve, load, rebuild and done.

### TDD steps

1. **RED** in the hooks test named above. Add, with the `repoRoot` it already computes: stdout includes the
   line `"${repoRoot}/scripts/skill-text.sh" run rebuild load`, and does not include
   `skills/run/SKILL.md`. Existing assertions stay. Fails: the block names the skill file and no print call.
2. **GREEN** in the hook. The line `Rebuild (skills/run/SKILL.md, "Rebuild after compaction"):` becomes:

```
Rebuild: print the rebuild text with this one Bash call and follow it. The craft run skill is already attached: do not load it again.
"%s/scripts/skill-text.sh" run rebuild load
```

   In item 4, "per step 3 of that section" becomes "per step 3 of the rebuild section". The arguments gain
   one `"$craft_root"`: `… "$ledger" "$craft_root" "$craft_root" "$ledger" "$run_id" "$tail_block"`.
3. **RED** in the plugin-evals test: "Given the sections of the run skill, when the agent-facing surfaces
   are listed, then each one is scanned". The labels of `agentFacingSurfaces()` include the four section
   files. Fails: the skills pattern accepts only files named SKILL.md.
4. **GREEN**: that pattern becomes `/\.md$/`.
5. **Docs** — the page, with the Edit tool. No test reads these citations; check with
   `grep -n 'skills/run' docs/contributing/specs/run-record.md`.
   - `subjects`: `skills/run/SKILL.md` becomes `skills/run/*.md`.
   - Lines 14 and 15: "`skills/run/SKILL.md` §0 step 4 is the binding statement" becomes
     "`skills/run/SKILL.md` **Run ledger** is the binding statement".
   - Lines 37 and 38, the run-id: `skills/run/resolve.md` §0 step 3.
   - Line 140, `MEMORY-RETRACT`: `skills/run/done.md` `## Done`.
   - Line 203, the rebuild: `skills/run/rebuild.md` "Rebuild after compaction".

### Gate

```
node --test test/hooks.test.js test/boundary-prose.test.js test/plugin-evals-local-only.test.js test/run-record.test.js test/intention-lint-ci.test.js && bash scripts/static-lints.sh
```

### Commit

`feat(hooks): give the rebuild print call after a compaction`

## Part 7 — One eval case for the printed sections

### Context

Files this part creates or edits:

- `evals/run-prints-sections/case.yaml`
- `evals/run-prints-sections/prompt.md`
- `evals/run-prints-sections/scaffold.sh`
- `evals/run-prints-sections/fixture/greet.sh`
- `evals/run-prints-sections/graders/printed.md`
- `docs/contributing/maintainer-smokes.md` — the unit table and the paragraph **Tags and cost**.

This is an eval fixture and docs, with no runtime code. The case is written and never run here: a run is
paid. No agent runs `claude plugin eval`.

The model is the case evals/run-fires-craft-this (read only). Copy its case.yaml, scaffold.sh and
fixture unchanged; both shell files are executable. Its prompt body is one line:
craft this: add a `--shout` flag to greet.sh that uppercases the greeting.

Tag: `phase`, not `trigger`. The trigger invocation never takes a tool grant, and this case needs Bash. The
phase invocation already grants it.

Trap: test/plugin-evals-local-only.test.js fails when a test file or a script names an evals path or the
eval command. So no test may check this case.

### TDD steps

1. **GUARD**: test/plugin-evals-local-only.test.js passes before and after, since nothing under `scripts/`
   or `test/` names the case and the page gains no command.
2. Copy the three files with the sandbox off (`cp -p`), then check the two modes with `ls -l`.
3. Write the prompt file: the frontmatter of the model with `name: run-prints-sections`,
   `description: The run skill prints its start sections with one Bash call before any other step.`,
   `tags: [phase]`, `max_turns: 8`, `timeout_seconds: 180`,
   `allowed_tools: [Read, Glob, Grep, Skill, Bash]`, and the same prompt line.
4. Write the one grader:

```
---
type: tool_used
tool: Bash
input_match: 'skill-text\.sh.*run resolve load'
---
```

5. Edit the maintainer page:
   - the `skills/run` row of the unit table gains `run-prints-sections`;
   - in **Tags and cost**, `phase` becomes "the six decisions cases, prune and `run-prints-sections`";
   - after the sentence on the `decisions-tests-drafted-rule` row, one short paragraph:
     "`run-prints-sections` has no row: it is written and not yet run. It checks that a session prints the
     start sections of the run skill. It carries the `phase` tag because it needs Bash."
   - Add no cost row and no score.
6. Check: `diff -r evals/run-fires-craft-this evals/run-prints-sections` shows only the prompt and the
   graders.

### Gate

```
node --test test/plugin-evals-local-only.test.js test/source-hygiene.test.js && bash scripts/static-lints.sh
```

### Commit

`test(evals): add an unrun case for the printed run sections`
