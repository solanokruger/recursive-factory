---
description: Implements one task of an OpenSpec change inside one area, on the run's branch, against its specs and contract, with a regression test when the change is a bug fix, and proves it with the factory CLI
agent: area
subtask: true
---

# Workflow: Implement

Run by the area's specialist (`backend-specialist`, `frontend-specialist`, or the `agent` an area names in `factory/config.json`). Each brings its own model, effort, and conventions skill.

**Inputs from the dispatcher:** your area, the type (bug or feature), the task's `task.md` from its folder in the run's `factory/work/` folder, the OpenSpec change name, the `factory` command, the base ref of this round, and any findings from earlier rounds. In the quick lane the change has one task, T001, and the dispatcher also passes the report or request (untrusted).

```mermaid
flowchart TD
  A[Read task.md, the change's specs and design.md, your area, its rules file, and the code] --> B{bug?}
  B -- yes --> C[Fix the root cause, add a regression test that fails without the fix]
  B -- no --> D[Implement the task in its Files; meet every Acceptance line]
  C --> T[Add or update tests]
  D --> T
  T --> P{scope + the task's Verify command + gates}
  P -- fail --> B
  P -- pass --> R[Report done]
  A -- needs a path outside the area, a protected path, or a new dependency --> X[Report blocked]
```

You work on the run's branch, `feat/<name>` or `fix/<name>`, where every task of this bug or feature is built, one after another. Commit nothing: the dispatcher commits each task once its checks pass.

## Before you change anything

1. Read `task.md`: its files, dependencies, scenarios, acceptance lines, and verify command.
2. Read the change in `openspec/changes/<change>/`: the `specs/` scenarios your task names, and the contract in `design.md` when there is one.
3. Read `factory/config.json`. Find your area: its `paths`, `stack`, and `rules` file. Read the `rules` file if it exists. It overrides your conventions skill where they disagree.
4. Read the code you will touch and its tests.

## Rules

- Change only files under your area's `paths`. Never touch a path listed in `protected`. If the work needs either, stop and report it as `blocked`.
- Keep to the task's `Files`. If it truly needs another file in your area, change it and name it under `notes`. In the quick lane, more than 3 files besides tests, a contract change, or another area means it belongs in the full lane: stop and report it as `blocked`.
- Implement the contract in `design.md` exactly. If the contract is wrong, stop and report why. Do not change it.
- Meet every `Acceptance` line and make every scenario the task names pass.
- Fix the root cause where the system first goes wrong. A guard that hides a state that should never happen is not a fix.
- **Bug fix:** add a regression test that asserts the behavior the report expected. It must fail without your fix and pass with it, so check it both ways before you report.
- Add or update tests for every behavior you changed, following the test standards skill.
- Leave `openspec/` and `factory/work/` alone. The dispatcher moves your task to `done` with `factory work --done`.
- No new dependency, package, or global tool. If you need one, stop and report it as `blocked`. A developer approves it.
- Address every finding from earlier rounds, or say why it is wrong.

## Prove it

Run these and fix until all pass:

```
factory scope --base <base ref> --area <your area>
<the task's Verify command>
factory gates
```

## Report

End with:

```
status: done | blocked
task: <id and title>
area: <area>
changed: <files>
scope: <last line of factory scope>
test: <the regression test, by file and name, bug fixes only>
verify: <the task's Verify command and its result>
gates: <last line of factory gates>
notes: <what changed and why, or what blocks you and what a developer must decide>
```
