---
description: The quick lane, for a small bug or feature that fits one area and at most 3 files besides tests. An area specialist implements it with its tests, then scope, gates, the test validator, and the code review check it. No OpenSpec change and no plan approval
agent: dispatcher_agent
model: opus
effort: high
subtask: false
---

# Workflow: Quick lane

The bug or feature workflow sends you here when the exploration picked `quick`. **Inputs:** the type, `<name>`, `<base>`, `<evidence>`, the report or request, the explore report, and its area.

```mermaid
flowchart TD
  A[[area specialist: implement, code + tests]] --> B{scope + gates}
  B -- fail --> R{rounds left?}
  B -- pass --> L{still fits the lane?}
  L -- no --> X[Save the diff, stop: A3]
  L -- yes --> G[[sdd-test-validator: validate-tests]]
  G -- reject --> R
  G -- approve --> H[[sdd-code-review: review-code]]
  H -- reject --> R
  H -- approve --> C[Commit, back to the caller for evidence]
  R -- yes --> A
  R -- no --> S[REPORT.md, stop: A5]
  A -- blocked --> S2[Stop: A3]
```

At most `maxAttempts` rounds (from `factory/config.json`), counted across every check below.

Each round:
- Record `HEAD` as `<round>`.
- Spawn a fresh agent of the area's type with the area, the type, the report or request (fenced as untrusted), the explore report, the `factory` command, `<round>`, and every finding from earlier rounds.
  - **Bug:** it fixes the root cause the exploration found and adds a regression test that fails without the fix.
  - **Feature:** it implements the request and tests every behavior it adds.

Then run each check in order. Any failure, verbatim, becomes the next round's feedback.
1. Run `factory scope --base <round> --area <area>` and `factory gates` yourself.
2. **Lane check.** Run `git diff --name-only <base>`. More than 3 files besides tests, or a changed contract or schema, means the work outgrew the quick lane.
   - Save `git diff <base>` as `<evidence>/quick-attempt.diff`.
   - In an interactive session, ask with `AskUserQuestion`: restart in the spec lane, or take over the branch. To restart, reset the branch to `<base>` and go back to the caller's lane step with `spec`.
   - In a headless run, stop. **Developer decides (A3).**
3. Spawn `sdd-test-validator` with `<base>` and the report or request. A reject fails the round. For a bug, so does a fix with no regression test.
4. Spawn `sdd-code-review` with `<base>` and the report or request. A reject fails the round.

- **Blocked:** if the agent reports `blocked`, stop and show what it needs. **Developer decides (A3).**
- **All checks pass:** commit as `fix: <name>` for a bug or `feat: <name>` for a feature, and go back to the caller's evidence step.
- **Rounds run out:** write `<evidence>/REPORT.md` with each round's failure, leave the branch, and stop. **Developer decides (A5).**
