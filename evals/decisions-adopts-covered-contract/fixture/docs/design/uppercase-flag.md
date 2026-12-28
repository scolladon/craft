# Design — uppercase flag for greet.sh

> Brief: add a flag to greet.sh that uppercases the greeting.
> Status: draft → self-reviewed ×1 → accepted

## Context

greet.sh prints `Hello, <name>!` for its first argument, `world` by default. It must stay
portable to bash 3.2 (R-001). It has no flag today. Scripts in other repositories call it.

## Requirements

1. With the new flag and `Ada`, greet.sh prints `HELLO, ADA!`.
2. `greet.sh Ada` still prints `Hello, Ada!`.

## Design

The flag is an optional first argument. Its name is decision candidate 1. The greeting is built
once and piped through `tr '[:lower:]' '[:upper:]'` (bash 3.2 portable).

## Decision candidates

| # | Choice | Alternatives (≤3) | Recommendation | Why |
|---|---|---|---|---|
| 1 | Name of the public flag that uppercases the greeting | (a) `--shout`; (b) `-s` | **(a)** | (a) reads well in a caller's script, (b) is shorter to type. Callers in other repositories will rely on the name. Level: contract. |

## Test strategy

A bash test runs greet.sh with and without the flag, on a terminal and piped, and compares
stdout.

## Out of scope

- Other flags: not requested.
