---
description: The full lane, for a bug or feature too big or too risky for the quick lane. Proposes an OpenSpec change from the exploration, waits for approval, plans the contract and atomic tasks, waits for approval, builds the tasks one by one on the run's branch, and checks them
agent: dispatcher_agent
model: opus
effort: medium
subtask: false
---

# Workflow: Full lane

The bug or feature workflow sends you here when the exploration picked `full`, or when the developer resumes with `--approved <name>`. **Inputs:** the type, `<name>`, `<base>`, `<work>`, the report or request, and the explore report. The OpenSpec change is named `<name>`, so `<change>` below is `<name>`, and the branch is `fix/<name>` or `feat/<name>`.

```mermaid
flowchart TD
  B[[sdd-architect: propose-change, from the exploration]] --> C[You verify: openspec validate, only openspec/changes changed]
  C --> A1{A1: developer approves the proposal?}
  A1 -- notes --> B
  A1 -- headless --> H1[Print the resume command, stop]
  A1 -- yes --> P[[sdd-architect: plan-change]]
  P --> V[You verify: openspec validate, factory tasks]
  V --> A2{A2: developer approves the plan, waves, and decisions?}
  A2 -- notes --> P
  A2 -- headless --> H2[Print the resume command, stop]
  A2 -- yes --> W[Next task, in wave order]
  W --> T[factory work --start: the task enters implementation]
  T --> I[[area specialist: implement the task, on the run's branch]]
  I --> M{scope + verify}
  M -- fail, rounds left --> I
  M -- pass --> D[factory work --done, commit the task]
  D --> W2{more tasks?}
  W2 -- yes --> W
  W2 -- no --> K{scope + gates, validate-tests, review-code}
  K -- fail, rounds left --> F[[area specialist: implement the findings]]
  F --> K
  K -- rounds out --> S[REPORT.md, stop: A5]
  K -- pass --> E[Back to the caller for evidence]
```

## Where to start

- From the exploration: step 1.
- `--approved <name>`: the developer approved the last stage.
  - If `factory tasks <change>` passes, the plan was approved, so go to step 5.
  - Otherwise the proposal was approved, so go to step 3.

`openspec/config.yaml` must exist. If it does not, stop and point to the factory's `setup/setup.sh`.

## Steps

1. **Propose.** Spawn `sdd-architect` with `mode: propose`, the change name `<change>`, the type, the report or request (fenced as untrusted), and the explore report. When it finishes, confirm it yourself:
   - `openspec validate <change> --strict` passes.
   - `git status --porcelain` lists only files under `openspec/changes/<change>/`.

   Commit as `docs(openspec): propose <change>`.

2. **Approval A1, the proposal.** Show the developer:
   - the proposal's why and what changes, and for a bug the cause the exploration found;
   - every requirement and scenario in `specs/`;
   - every open question, and any design the architect flagged as contested.

   In an interactive session, ask with `AskUserQuestion`: approve, or adjust with notes. For notes, spawn `sdd-architect` again with `mode: propose`, the change name, and the notes fenced as untrusted. Verify, commit, and ask again.

   In a headless run, stop and print `claude -p --agent dispatcher_agent "<type> --approved <change>"`. **Nothing past this step runs without the developer's approval.**

3. **Plan.** Record `HEAD` as `<plan>`. Spawn `sdd-architect` with `mode: plan` and the change name. When it finishes, confirm it yourself:
   - `openspec validate <change> --strict` passes.
   - `git diff --name-only <plan>` lists only files under `openspec/changes/<change>/`.
   - `factory tasks <change>` passes. It checks every task's fields, files, and dependencies, and that every scenario is covered.

   If `blocked`, show what the developer must decide and stop. Otherwise commit as `docs(openspec): plan <change>`, then run `factory work`. It copies the change to `<work>/spec/`, makes one folder per task, `<work>/T001-<title>/` with its `task.md`, and writes `<work>/task-registry.html` with every task pending.

4. **Approval A2, the plan.** Show the developer:
   - the contract from `design.md`;
   - the tasks per layer, each with its area, files, and verify command;
   - the waves `factory tasks <change>` prints, and its warnings, and `<work>/task-registry.html`;
   - every decision the architect listed, such as an expand and contract migration or a phase 2 to split off. Each needs the developer's explicit yes.

   Ask, take notes back to `sdd-architect` with `mode: plan`, or stop headless, exactly as in step 2. **No code is written before this approval.**

5. **Build.** Every task is built on the run's branch, `fix/<name>` or `feat/<name>`, one at a time, so each task's checks see only its own change. Run `factory work --json`. It lists every task with its `wave`, `folder`, and `status`. Take the tasks in wave order, skipping those already `done`. For each task:
   - Record `HEAD` as `<task>`.
   - Run `factory work --start <id>`. The task moves to `implementation` in the registry.
   - Spawn a fresh agent of the task's area type, with `<work>/<folder>/task.md`, the area, the type, the change name, the `factory` command, and `<task>` as its base ref. Save its report as `<work>/<folder>/report.md`.
   - Run `factory scope --base <task> --area <area>`, then the task's verify command, and save that output as `<work>/<folder>/verify.log`.
   - If either fails, spawn a fresh agent with the failure verbatim, up to `maxAttempts` rounds for the task. When they run out, write `<work>/REPORT.md`, leave the branch, and stop. **Developer decides (A5).**
   - Run `factory work --done <id>`, which ticks the task in `tasks.md` and moves it to `done`, and commit as `fix(<name>): <id> <title>` for a bug or `feat(<name>): <id> <title>` for a feature.

6. **Check loop.** At most `maxAttempts` rounds (from `factory/config.json`), counted across every check below. Run each check in order. Any failure, verbatim, goes to a fresh agent of the area that owns the failing files, with `HEAD` as its base ref.
   1. Run `factory scope --base <base>` and `factory gates` yourself.
   2. Spawn `sdd-test-validator` with `<base>` and the change name. A reject fails the round.
   3. Spawn `sdd-code-review` with `<base>` and the change name. A reject fails the round.

   - **Agent blocked:** stop and show what it needs. **Developer decides (A3).**
   - **Rounds run out:** write `<work>/REPORT.md` with each round's failure, leave the branch, and stop. **Developer decides (A5).**
   - **All checks pass:** check that `factory work` shows every task `done`, and go back to the caller's evidence step.
