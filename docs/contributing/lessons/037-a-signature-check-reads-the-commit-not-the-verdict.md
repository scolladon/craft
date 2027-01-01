---
subjects:
  - skills/review/SKILL.md
  - agents/fixer.md
phases: [design, implementation, review]
kind: trap
trigger: writing a rule or a check that tells a signed commit from an unsigned one
evidence:
  - skills/review/SKILL.md:120-121
  - test/review-fixer-prose.test.js:113
source: { run: review-fixer, phase: review, date: 2026-12-25 }
status: active
supersedes: []
last-verified: 2027-01-01
---
# 037 — A signature check reads the commit, not the verdict of a verification

## Context

The review skill checks the commits a fixer hands back. Its first wording refused every commit that `git log --format=%G?` reports as `N`, where the repo signs its commits. The next review showed that this refuses signed commits too: the letter says how a verification went in the shell that asked, not whether the commit carries a signature.

## Lesson

`%G?` prints `N` for a commit signed with ssh when no allowed-signers file is set, and `E` when the key or the signing program cannot be reached. Both commits are signed. Only the commit object says whether a signature is there.

## How to apply

- Decide "unsigned" from the object: `git cat-file commit <sha>` shows no `gpgsig` header.
- Read `%G?` as a hint. A `G` proves a signature; an `N` or an `E` proves nothing.
- Run the check in the shell that will run it: a sandbox that hides the keyring changes the letter.
- Pin the rule in a test, with the header named.

## Evidence

`skills/review/SKILL.md:120-121` holds the rule: a commit that reads `N` is unsigned only when `git cat-file commit <sha>` shows no `gpgsig` header. `test/review-fixer-prose.test.js:113` pins that sentence.

In a new repository, sign one commit with a new ssh key (`-c gpg.format=ssh -c user.signingkey=<key>.pub commit -S`) and set no allowed-signers file: `git log -1 --format=%G?` prints `N`, and `git cat-file commit HEAD` shows one `gpgsig` header.

In a shell whose keyring is hidden, `git log --format='%h %G?' main..HEAD` printed `E` for each of the 41 commits of the branch, and `git cat-file commit HEAD` showed one `gpgsig` header. The same log printed `G` for the same commits in a shell that reaches the keyring.
