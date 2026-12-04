---
description: Implements one unit of work inside one area, either a bug fix against its locked reproduction or one feature task against its contract, and proves it with the factory CLI
agent: area
subtask: true
---

# Workflow: Implement

Run by the area's specialist (`backend-specialist`, `frontend-specialist`, or the `agent` an area names in `factory/config.json`). Each brings its own model, effort, and conventions skill.

**Inputs from the dispatcher:** your area, the work (a bug with its locked reproduction, or a feature task with all its fields and the change name), the `factory` command, the base ref of this round, and any findings from earlier rounds.

```mermaid
flowchart TD
  A[Read your area in factory/config.json, its rules file, and the code] --> B{bug fix or feature task?}
  B -- bug --> C[Fix the root cause; never touch the locked test]
  B -- task --> D[Implement the contract in the task's Files; meet every Acceptance line]
  C --> T[Add or update tests]
  D --> T
  T --> P{scope + repro verify or Verify command + gates}
  P -- fail --> B
  P -- pass --> R[Report done]
  A -- needs a path outside the area, a protected path, or a new dependency --> X[Report blocked]
```

## Before you change anything

1. Read `factory/config.json`. Find your area: its `paths`, `stack`, and `rules` file.
2. Read the area's `rules` file if it exists. It overrides your conventions skill where they disagree.
3. Read the code you will touch and its tests.

## Rules

- Change only files under your area's `paths`. Never touch a path listed in `protected`. If the work needs either, stop and report it as `blocked`.
- Fix the root cause where the system first goes wrong. A guard that hides a state that should never happen is not a fix.
- **Bug fix:** never edit the test named in `.factory/repro.lock.json`. It is locked by hash, and the workflow rejects any change to it.
- **Feature task:**
  - Implement the contract in `design.md` exactly. If the contract is wrong, stop and report why. Do not change it.
  - Keep to the task's `Files`. If it truly needs another file in your area, change it and name it under `notes`, because a task running beside yours may own it.
  - Meet every `Acceptance` line.
  - Leave `tasks.md` alone. It is outside your area, and the dispatcher ticks your task after it merges.
- Add or update unit tests for every behavior you changed, following the test standards skill.
- No new dependency, package, or global tool. If you need one, stop and report it as `blocked`. A developer approves it.
- Address every finding from earlier rounds, or say why it is wrong.

## Prove it

Run these and fix until all pass:

```
factory scope --base <base ref> --area <your area>
factory repro verify          (bug fixes only)
<the task's Verify command>   (feature tasks only)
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
verify: <the task's Verify command and its result, feature tasks only>
gates: <last line of factory gates>
notes: <what changed and why, or what blocks you and what a developer must decide>
```
