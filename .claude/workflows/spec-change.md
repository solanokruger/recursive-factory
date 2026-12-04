---
description: The spec lane, for a bug or feature too big or too risky for the quick lane. Proposes an OpenSpec change from the exploration, waits for approval, plans the contract and atomic tasks, waits for approval, builds the tasks in waves, and checks them
agent: dispatcher_agent
model: opus
effort: high
subtask: false
---

# Workflow: Spec lane

The bug or feature workflow sends you here when the exploration picked `spec`, or when the developer resumes with `--approved <name>`. **Inputs:** the type, `<name>`, `<base>`, `<evidence>`, the report or request, and the explore report. The OpenSpec change is named `<name>`, so `<change>` below is `<name>`, and the branch is `fix/<name>` or `feat/<name>`.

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
  A2 -- yes --> W[Next wave from factory tasks]
  W --> I[[one area specialist per task: implement, in worktrees]]
  I --> M[Merge, scope, verify commands, tick the tasks]
  M --> W2{more waves?}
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

   If `blocked`, show what the developer must decide and stop. Otherwise commit as `docs(openspec): plan <change>`.

4. **Approval A2, the plan.** Show the developer:
   - the contract from `design.md`;
   - the tasks per layer, each with its area, files, and verify command;
   - the waves `factory tasks <change>` prints, and its warnings;
   - every decision the architect listed, such as an expand and contract migration or a phase 2 to split off. Each needs the developer's explicit yes.

   Ask, take notes back to `sdd-architect` with `mode: plan`, or stop headless, exactly as in step 2. **No code is written before this approval.**

5. **Build.** Run `factory tasks <change> --json` and build its `waves` in order, skipping tasks already ticked. For each wave:
   - Record `HEAD` as `<wave>`.
   - Spawn one agent per task, of its area's type, with `isolation: "worktree"`. Give it the task with all its fields, the area, the change name, the `factory` command, and `<wave>` as its base ref.
   - Merge each worktree branch into the run's branch.
   - Run `factory scope --base <wave>`.
   - Run the verify command of each task in the wave, then tick those tasks in `tasks.md` (`- [x]`) and commit.

   A merge conflict means two tasks shared a file that `factory tasks` could not see. Stop and show the developer, because the plan needs fixing.

6. **Check loop.** At most `maxAttempts` rounds (from `factory/config.json`), counted across every check below. Run each check in order. Any failure, verbatim, goes to a fresh agent of the area that owns the failing files, with `HEAD` as its base ref.
   1. Run `factory scope --base <base>` and `factory gates` yourself.
   2. Spawn `sdd-test-validator` with `<base>` and the change name. A reject fails the round.
   3. Spawn `sdd-code-review` with `<base>` and the change name. A reject fails the round.

   - **Agent blocked:** stop and show what it needs. **Developer decides (A3).**
   - **Rounds run out:** write `<evidence>/REPORT.md` with each round's failure, leave the branch, and stop. **Developer decides (A5).**
   - **All checks pass:** check that every task in `tasks.md` is ticked, and go back to the caller's evidence step.
