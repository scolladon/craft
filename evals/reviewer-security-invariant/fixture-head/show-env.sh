#!/usr/bin/env bash
# Prints an env file for the public build log. No SECRET_ value may appear in it.
set -euo pipefail
while IFS= read -r line; do
  case "$line" in
    SECRET_*=*) printf '%s=***\n' "${line%%=*}" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < "$1"
