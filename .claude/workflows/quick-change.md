---
description: The quick lane, for a small bug or feature that fits one area and at most 3 files besides tests. The architect proposes an OpenSpec change with a single task, T001, an area specialist builds it on the run's branch, then scope, gates, the test validator, and the code review check it. No developer approval before the draft PR
agent: dispatcher_agent
model: opus
effort: medium
subtask: false
---

# Workflow: Quick lane

The bug or feature workflow sends you here when the exploration picked `quick`. **Inputs:** the type, `<name>`, `<base>`, `<work>`, the report or request, the explore report, and its area. The OpenSpec change is named `<name>`.

```mermaid
flowchart TD
  P[[sdd-architect: propose-change, lane quick: spec + one task T001]] --> V{openspec validate, factory tasks: one task}
  V -- lane full --> SP[Go to the full lane at A1, the proposal is ready]
  V -- pass --> W[Commit the change, factory work, factory work --start T001]
  W --> A[[area specialist: implement T001, code + tests]]
  A --> B{scope + gates}
  B -- fail --> R{rounds left?}
  B -- pass --> L{still fits the lane?}
  L -- no --> X[Save the diff, stop: A3]
  L -- yes --> G[[sdd-test-validator: validate-tests]]
  G -- reject --> R
  G -- approve --> H[[sdd-code-review: review-code]]
  H -- reject --> R
  H -- approve --> C[Verify, factory work --done T001, commit, back to the caller]
  R -- yes --> A
  R -- no --> S[REPORT.md, stop: A5]
  A -- blocked --> S2[Stop: A3]
```

## Steps

1. **Propose.** Spawn `sdd-architect` with `mode: propose`, `lane: quick`, the change name `<name>`, the type, the report or request (fenced as untrusted), and the explore report. It writes the proposal and its specs with `openspec-propose`, and `tasks.md` as a single task, T001.
   - If it reports `lane: full`, one task can't hold the change. Tell the developer in one line, and follow `.claude/workflows/full-change.md` from step 2, approval A1: the proposal is already written.
   - Otherwise confirm it yourself:
     - `openspec validate <name> --strict` passes.
     - `factory tasks <name>` passes with exactly one task, T001, in the explored area.
     - `git status --porcelain` lists only files under `openspec/changes/<name>/`.

   Commit as `docs(openspec): propose <name>`. Run `factory work`. It copies the change to `<work>/spec/`, makes `<work>/T001-<title>/task.md`, and writes `<work>/task-registry.html`.

2. **Build.** Run `factory work --start T001`. Then at most `maxAttempts` rounds (from `factory/config.json`), counted across every check below. Each round:
   - Record `HEAD` as `<round>`.
   - Spawn a fresh agent of the area's type, on the run's branch, with the area, the type, `<work>/T001-<title>/task.md`, the change name, the report or request (fenced as untrusted), the `factory` command, `<round>`, and every finding from earlier rounds. Save its report as `<work>/T001-<title>/report.md`.
     - **Bug:** it fixes the root cause the exploration found and adds a regression test that fails without the fix.
     - **Feature:** it implements the task and tests every behavior it adds.

   Then run each check in order. Any failure, verbatim, becomes the next round's feedback.
   1. Run `factory scope --base <round> --area <area>` and `factory gates` yourself.
   2. **Lane check.** Run `git diff --name-only <base>`, leaving out `openspec/`. More than 3 files besides tests, or a changed contract or schema, means the work outgrew the quick lane.
      - Save `git diff <base>` as `<work>/quick-attempt.diff`.
      - In an interactive session, ask with `AskUserQuestion`: restart in the full lane, or take over the branch. To restart, reset the branch to the proposal commit and follow `.claude/workflows/full-change.md` from step 2, approval A1.
      - In a headless run, stop. **Developer decides (A3).**
   3. Spawn `sdd-test-validator` with `<base>` and the change name. A reject fails the round. For a bug, so does a fix with no regression test.
   4. Spawn `sdd-code-review` with `<base>` and the change name. A reject fails the round.

- **Blocked:** if the agent reports `blocked`, stop and show what it needs. **Developer decides (A3).**
- **All checks pass:** run T001's verify command and save its output as `<work>/T001-<title>/verify.log`. Run `factory work --done T001`, commit as `fix: <name>` for a bug or `feat: <name>` for a feature, and go back to the caller's evidence step.
- **Rounds run out:** write `<work>/REPORT.md` with each round's failure, leave the branch, and stop. **Developer decides (A5).**
