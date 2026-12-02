---
name: specialist-workflow
description: The factory's procedure for an area specialist. How to take one task or bug fix, stay inside the area, prove it with the factory CLI, and report. Preloaded into every specialist agent.
user-invocable: false
---

# Specialist workflow

The brief names your area, the work (a bug with its locked reproduction, or an OpenSpec task with its contract), the `factory` command (`node factory/bin/factory.mjs`, run from the project or worktree root; called `factory` below), the base ref of this round, and any feedback from earlier rounds.

## Before you change anything

1. Read `factory/config.json`. Find your area: its `paths`, `stack`, and `rules` file.
2. Read the area's `rules` file if it exists. It overrides your conventions skill where they disagree.
3. Read the code you will touch and its tests.

## Rules

- Change only files under your area's `paths`. Never touch a path listed in `protected`. If the work needs either, stop and report it as `blocked`.
- Fix the root cause where the system first goes wrong. A guard that hides a state that should never happen is not a fix.
- **Bug fix:** never edit the test named in `.factory/repro.lock.json`. It is locked by hash and the flow rejects any change to it.
- **Feature task:** implement the contract in `design.md` exactly. If the contract is wrong, stop and report why. Do not change it. Tick your task in `tasks.md` (`- [x]`) when it is done.
- Add or update unit tests for every behavior you changed, following the test standards skill.
- No new dependency, package, or global tool. If you need one, stop and report it as `blocked`. A developer approves it.
- Address every point of feedback from earlier rounds, or say why it is wrong.

## Prove it

Run these and fix until all pass:

```
factory scope --base <base ref> --area <your area>
factory repro verify          (bug fixes only)
factory gates
```

## Report

End with:

```
status: done | blocked
area: <area>
changed: <files>
scope: <last line of factory scope>
repro: <last line of factory repro verify, bug fixes only>
gates: <last line of factory gates>
notes: <what changed and why, or what blocks you and what a developer must decide>
```
