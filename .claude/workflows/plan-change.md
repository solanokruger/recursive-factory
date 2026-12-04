---
description: Turns an approved OpenSpec change into a contract and atomic tasks grouped by layer, with a dependency graph that factory tasks checks and turns into build waves
agent: sdd-architect
model: opus
effort: xhigh
subtask: true
---

# Workflow: Plan a change

**Inputs from the dispatcher:** `mode: plan`, the change name, and any notes from the developer (untrusted).

```mermaid
flowchart TD
  A[Load pstack's architect skill] --> B[Read the approved proposal, specs, and the code]
  B --> C[Sketch two boundary shapes, pick one]
  C --> D[Write the contract in design.md]
  D --> E[Task breakdown: layers, atomic tasks, fields, Depends on]
  E --> F{factory tasks + openspec validate --strict}
  F -- fail --> E
  F -- pass --> R[Report the waves and the decisions]
```

The developer approved the proposal. `proposal.md` and `specs/` are read-only to you. If they are wrong or incomplete, stop and report what the developer must decide.

1. Following pstack's architect skill, sketch two shapes for the boundary, meaning the types, endpoints, and module ownership, and pick one. Write the one you picked, and in one line why it beat the other, into `design.md`.
2. Write the contract into `design.md`, as the contract design skill says.
3. Rewrite `tasks.md` as the task breakdown skill says: find the layers the change touches, slice them into atomic tasks of 1 to 3 files, write each with its fields, and let `Depends on` form the graph.
4. Keep it small. Use the fewest tasks that cover every scenario, with no layer or abstraction the specs do not need.
5. Run `node factory/bin/factory.mjs tasks <change>` and `openspec validate <change> --strict` until both pass.
6. Edit only files under `openspec/changes/<change>/`.

## Report

End with:

```
status: planned | blocked
mode: plan
change: <name>
pstack: <version used, or "not installed">
tasks: <count per area and per layer>
waves: <the waves factory tasks printed>
validate: <last line of openspec validate, and of factory tasks>
decisions: <decision points the developer must approve at A2: expand and contract migrations, a phase 2 to split off>
questions: <open questions for the developer>
```
