---
name: task-breakdown
description: How the architect splits an approved OpenSpec change into atomic, single-responsibility tasks grouped by architectural layer, each with its files, dependencies, acceptance criteria, and verify command. The format is checked by `factory tasks`. Preloaded into sdd-architect.
user-invocable: false
---

# Task breakdown

You rewrite `openspec/changes/<change>/tasks.md` in plan mode, after the contract is in `design.md`. `factory tasks <change>` checks the result, and the flow builds the tasks in the waves it prints.

## Preconditions

- The proposal and its specs were approved by the developer (A1), and the contract is written.
- You have mapped the codebase: each area's `paths` and `rules` file from `factory/config.json`, its conventions skill, and where its existing code puts each layer. A task's files follow that structure.

## Step 1: Find the layers the change touches

Walk the change through these layers in order and note which it touches. Skip the rest.

1. **Schema**: database schemas and migrations.
2. **Domain**: entities, value objects, enums, validation, business rules.
3. **Data access**: persistence configurations and mappings, repositories.
4. **Use cases**: commands, queries, handlers, DTOs, records.
5. **Integrations**: external API clients, adapters, messaging.
6. **Orchestration**: services, dependency injection, HTTP or RPC controllers, middleware.
7. **UI**: components, state management.
8. **End to end**: integration and load tests that cross layers or areas.

## Step 2: Slice into atomic tasks

Split each layer's work into tasks with one responsibility each, touching 1 to 3 files. `factory tasks` warns above 3 files and fails above 5.

- **Tests go with their code.** A task lists its test files with its source files. When the tests alone would push it past 3 files, add a separate test task in the same layer that depends on it.
- **One area per task.** A task changes only files under its area's `paths`.
- **Order shared files.** Two tasks that change the same file must depend on each other, directly or through other tasks, so the order they build in is explicit. Prefer giving each file to one task.

Every task must pass INVEST:
- **Independent:** it builds and merges with minimal coupling to its siblings.
- **Negotiable:** its scope is clear and bounded.
- **Valuable:** it leaves the codebase working and clean.
- **Estimable:** it is small enough to understand completely.
- **Small:** it fits one focused session.
- **Testable:** it has an exact verify command.

## Step 3: Write each task

Group tasks under one heading per layer, in layer order, and number the tasks T001, T002, ... down the file. Each task is an OpenSpec checkbox line followed by its fields, indented two spaces:

```markdown
## 2. Domain

- [ ] T002 [backend] Order can be cancelled until it ships
  - Description: Add Order.Cancel(). A paid order becomes Refunded; a shipped order is refused.
  - Files: `backend/src/Orders/Order.cs`, `backend/tests/Orders/OrderCancelTests.cs`
  - Depends on: T001
  - Scenarios: Cancel a paid order; Cancel a shipped order
  - Acceptance:
    - A paid order ends Refunded with one refund recorded
    - A shipped order throws OrderAlreadyShipped and is unchanged
  - Verify: `dotnet test backend/tests --filter OrderCancelTests`
```

| Field | Rule |
| --- | --- |
| Line | `- [ ] <id> [<area>] <title>`. Ids are `T001`, `T002`, ... in file order across every layer, unique. Each id names the task's folder, `factory/work/<branch>/T001-<title>/`. The area is a key of `areas` in `factory/config.json` |
| Description | What code is added or changed, and why |
| Files | Every file created or edited, comma-separated, relative to the project root |
| Depends on | Ids of tasks that must be merged first, comma-separated, or `none` |
| Scenarios | Optional. Names of the spec scenarios this task makes pass, exactly as in `#### Scenario:`, separated by `;` |
| Acceptance | One sub-bullet per verifiable behavior |
| Verify | The exact command, run from the project root, that proves this task: its own tests, not the whole suite |

Each task reads as a ticket: the line is its title and the fields are its body, so it can become a GitHub or Linear issue as is.

## Step 4: Map the dependency graph

`Depends on` is the graph. There is no separate order to keep in sync.
- Layers usually depend downward: a handler on its entity, a controller on its handler.
- Two tasks that code against the contract in `design.md` instead of each other need no dependency between them.
- Add only the dependencies the code needs. Every task is built on the run's branch, one at a time, in wave order.

Run `factory tasks <change>`. It prints the waves the flow will build, and fails on a missing field, an unknown area, a file outside its area or protected, a dependency cycle, unordered tasks sharing a file, a scenario no task names, a scenario no spec defines, or an orphan task.

## Decision points

| Condition | Tier | Action |
| --- | --- | --- |
| A task touches more than 5 files | Consult | Split it into domain logic and interface wiring. `factory tasks` fails until you do |
| A migration breaks existing code | Approve | Write two tasks, expand and then contract, and list them under `decisions` in your report. The developer approves them at A2 |
| More than 15 tasks | Consult | Keep phase 1, the smallest set that covers every scenario as an MVP, in this change. Propose phase 2 as a follow-up change under `decisions` |

## Safety constraints

- Never put a breaking migration and an API change in the same task.
- Never write a task without a verify command.
- Never leave an orphan: every task names a scenario, or another task depends on it.
- Every task leaves the main test suite green when it merges. A task that would break it needs a dependency, or belongs with the task that fixes it.

## Validation

`factory tasks <change>` passes, and you have checked what it cannot:
- every requirement in the specs is covered, not only every scenario;
- every verify command targets the task's own tests and would fail without the change;
- no task needs another task's file without depending on it.
