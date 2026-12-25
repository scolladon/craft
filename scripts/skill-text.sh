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
