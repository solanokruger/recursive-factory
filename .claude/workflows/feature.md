---
description: Builds a feature end to end on OpenSpec. Proposes, waits for approval, plans the contract and the atomic tasks, waits for approval, builds the tasks in waves, checks them, and opens a draft PR
agent: dispatcher_agent
model: opus
effort: high
subtask: false
---

# Workflow: Feature

Input is a request, or `--approved <change>`.

```mermaid
flowchart TD
  A[Preflight: clean tree, factory check, openspec] --> B[[sdd-architect: propose-change]]
  B --> C[You verify: openspec validate, only openspec/changes changed]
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
  K -- pass --> E[Evidence: gates, scenarios, PR.md]
  E --> PR[Draft PR: the developer merges, A6]
```

## Where to start

- `<request>`: start at step 1.
- `--approved <change>`: the developer approved the last stage. Check out `factory/feat-<change>`.
  - If `factory tasks <change>` passes, the plan was approved, so go to step 6.
  - Otherwise the proposal was approved, so go to step 4.

## Steps

1. **Preflight.**
   - The project is a git repository with a clean working tree.
   - `factory check --json` passes. If it fails, stop and point to the setup workflow.
   - `openspec/config.yaml` exists. If it does not, stop and point to the factory's `setup/setup.sh`.
   - Record the current commit as `<base>`.

2. **Propose.** Spawn `sdd-architect` with `mode: propose` and the request, fenced as untrusted. When it finishes, confirm it yourself:
   - `openspec validate <change> --strict` passes.
   - `git status --porcelain` lists only files under `openspec/changes/<change>/`.

   Then create the branch `factory/feat-<change>` and commit as `docs(openspec): propose <change>`.

3. **Approval A1, the proposal.** Show the developer:
   - the proposal's why and what changes;
   - every requirement and scenario in `specs/`;
   - every open question, and any design the architect flagged as contested.

   In an interactive session, ask with `AskUserQuestion`: approve, or adjust with notes. For notes, spawn `sdd-architect` again with `mode: propose`, the change name, and the notes fenced as untrusted. Verify, commit, and ask again.

   In a headless run, stop and print `claude -p --agent dispatcher_agent "feature --approved <change>"`. **Nothing past this step runs without the developer's approval.**

4. **Plan.** Record `HEAD` as `<plan>`. Spawn `sdd-architect` with `mode: plan` and the change name. When it finishes, confirm it yourself:
   - `openspec validate <change> --strict` passes.
   - `git diff --name-only <plan>` lists only files under `openspec/changes/<change>/`.
   - `factory tasks <change>` passes. It checks every task's fields, files, and dependencies, and that every scenario is covered.

   If `blocked`, show what the developer must decide and stop. Otherwise commit as `docs(openspec): plan <change>`.

5. **Approval A2, the plan.** Show the developer:
   - the contract from `design.md`;
   - the tasks per layer, each with its area, files, and verify command;
   - the waves `factory tasks <change>` prints, and its warnings;
   - every decision the architect listed, such as an expand and contract migration or a phase 2 to split off. Each needs the developer's explicit yes.

   Ask, take notes back to `sdd-architect` with `mode: plan`, or stop headless, exactly as in step 3. **No code is written before this approval.**

6. **Build.** Run `factory tasks <change> --json` and build its `waves` in order, skipping tasks already ticked. For each wave:
   - Record `HEAD` as `<wave>`.
   - Spawn one agent per task, of its area's type, with `isolation: "worktree"`. Give it the task with all its fields, the area, the change name, the `factory` command, and `<wave>` as its base ref.
   - Merge each worktree branch into `factory/feat-<change>`.
   - Run `factory scope --base <wave>`.
   - Run the verify command of each task in the wave, then tick those tasks in `tasks.md` (`- [x]`) and commit.

   A merge conflict means two tasks shared a file that `factory tasks` could not see. Stop and show the developer, because the plan needs fixing.

7. **Check loop.** At most `maxAttempts` rounds (from `factory/config.json`), counted across every check below. Run each check in order. Any failure, verbatim, goes to a fresh agent of the area that owns the failing files, with `HEAD` as its base ref.
   1. Run `factory scope --base <base>` and `factory gates` yourself.
   2. Spawn `sdd-test-validator` with `<base>` and the change name. A reject fails the round.
   3. Spawn `sdd-code-review` with `<base>` and the change name. A reject fails the round.

   - **Agent blocked:** stop and show what it needs. **Developer decides (A3).**
   - **Rounds run out:** write `<evidence>/REPORT.md` with each round's failure, leave the branch, and stop. **Developer decides (A5).**

8. **Evidence.** `<evidence>` is the `evidence` path from `factory/config.json` plus `/<change>`.
   - Run `factory gates --json` and save it as `<evidence>/gates.json`.
   - If `factory/config.json` has an `app`, exercise every scenario against the running app (Playwright for UI, HTTP calls for an API) and save screenshots or responses in `<evidence>`.
   - Check that every task in `tasks.md` is ticked.
   - Write `<evidence>/PR.md`:
     - **Change**: the proposal's why, and a link to `openspec/changes/<change>/`.
     - **Scenarios**: one line per scenario, with its test and its evidence.
     - **Contract**: copied from `design.md`.
     - **Checks**: one line per gate, plus the scope result and both agent verdicts.
     - **Audit**: run `factory report` and link `.claude/work/feature/<change>/report.html`, the timeline of every agent with its prompts, gates, costs, and outputs.
     - **After merge**: run `/openspec-archive-change <change>`.

9. **Draft PR.** If `gh` is installed and the repository has a GitHub remote, push the branch and run `gh pr create --draft --body-file <evidence>/PR.md`. Otherwise say where `PR.md` and the branch are. **Developer approves and merges (A6).** Never merge, never mark the PR ready, never push to the default branch.
