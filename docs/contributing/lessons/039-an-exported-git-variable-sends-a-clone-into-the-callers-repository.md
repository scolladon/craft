---
subjects:
  - engine/src/**/*.js
  - scripts/*.sh
phases: [design, implementation, review]
kind: trap
trigger: a script or a bin runs a git command that writes, in a folder that is not the caller's repository
evidence:
  - engine/src/unpinned-sentences-main.js:33-50
  - engine/test/unpinned-sentences-main.test.js:375-396
source: { run: unpinned-sentences, phase: review, date: 2026-12-27 }
status: retired
supersedes: []
last-verified: 2027-01-01
---
# 039 — An exported git variable sends a clone into the caller's repository

## Context

A script clones the branch into a temp folder and works only there. Its first version removed `GIT_DIR`, `GIT_WORK_TREE` and `GIT_INDEX_FILE` from the environment of its children. The security review exported `GIT_COMMON_DIR` and ran it: the clone wrote into the caller's own `.git`.

## Lesson

The working directory does not decide which repository git writes in: the environment does. `GIT_DIR` is one of fifteen variables that aim git at a repository, an object store, an index or a ref namespace. A git hook exports some of them, so a caller can have them set without knowing.

## How to apply

- Take every such variable out of the environment of each git child, not `GIT_DIR` alone: reuse the list of the evidence.
- Test one variable at a time, once aimed at the caller's repository and once at another one.
- Compare the state of both repositories before and after, not only the exit code.

## Evidence

`engine/src/unpinned-sentences-main.js:33-50` holds the list. `engine/test/unpinned-sentences-main.test.js:375-396` aims each variable at a fixture repository. Take `GIT_COMMON_DIR` out of the list: the rows of that variable fail.
