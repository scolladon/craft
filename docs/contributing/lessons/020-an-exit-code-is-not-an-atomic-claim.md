---
subjects:
  - scripts/run-ledger.sh
  - test/run-ledger.test.js
phases: [implementation, review, validation]
kind: trap
trigger: a shell script claims a name with an external command's exit code as the lock
evidence:
  - scripts/run-ledger.sh:336
  - test/run-ledger.test.js:753
  - test/run-ledger.test.js:775
source: { run: ledger-claim-race, phase: validation, date: 2026-12-14 }
status: active
supersedes: []
last-verified: 2026-12-15
---
# 020 — An exit code is not an atomic claim

## Context

`defer` claimed each impact id with `until mkdir "$claims/I$n"`, on the belief that mkdir is atomic. The concurrent-defer test failed once on CI (`7 !== 8`) and never on macOS in more than 1,000 runs. On the ubuntu-26.04 runner it failed in 47 of 200 runs. A syscall trace of 86 failures showed the same thing each time: the kernel answered `mkdir(…/I5) = -1 EEXIST`, and the `mkdir` process still exited 0. Two calls then printed `I5`. That `mkdir` checks first and treats `EEXIST` as success, so its exit code says "the directory exists", not "I created it".

## Lesson

The mkdir syscall is atomic, but a `mkdir` binary's exit code is not guaranteed to report it. A coreutils build may legally answer "the directory is there". A lock that rests on an external command's exit code inherits that command's semantics, and those differ by platform and distribution.

## How to apply

- Claim with something the shell does itself: `(set -C; : > "$dir/$name") 2>/dev/null`.
  Under noclobber, bash opens the file with `O_CREAT|O_EXCL`, and only one caller wins.
- Treat a refused claim as taken only when `[ -e ]` confirms it. Otherwise die, rather than spinning.
- Pin the contract with a `PATH` shim that mimics the permissive binary, not with a concurrency loop.
  The shim test is deterministic; the loop failed in about 1 run in 4 on one OS and never on the other.
- When a concurrency test fails only on one platform, trace the syscalls (`strace -f`) of a kept failing run before theorising.

## Evidence

The claim at `scripts/run-ledger.sh:336` uses the noclobber redirect. The concurrent test at `test/run-ledger.test.js:753` failed on ubuntu-26.04 before the fix. The shim test at `test/run-ledger.test.js:775` prints `I1` instead of `I2` when the claim trusts `mkdir`, and passes with the redirect.
