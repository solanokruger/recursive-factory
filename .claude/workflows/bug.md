---
description: Fixes a reported bug end to end. Reproduces it with a locked failing test, fixes it inside one area, checks it, and opens a draft PR with before and after evidence
agent: dispatcher_agent
model: opus
effort: high
subtask: false
---

# Workflow: Bug

Input is a bug report: text, a file path, or an issue body.

```mermaid
flowchart TD
  A[Preflight: clean tree, factory check, branch] --> B[[bug-reproducer: reproduce-bug]]
  B --> C{status}
  C -- not-reproduced --> S1[REPORT.md, stop: A4]
  C -- cross-area --> S2[Recommend the feature workflow, stop: A4]
  C -- reproduced --> D[You verify the lock and scope, commit the test]
  D --> E[[area specialist: implement]]
  E --> F{scope + repro verify + gates}
  F -- fail --> R{rounds left?}
  F -- pass --> G[[sdd-test-validator: validate-tests]]
  G -- reject --> R
  G -- approve --> H[[sdd-code-review: review-code]]
  H -- reject --> R
  H -- approve --> I[Commit the fix, write the evidence]
  R -- yes --> E
  R -- no --> S3[REPORT.md, stop: A5]
  E -- blocked --> S4[Stop: A3]
  I --> J[Draft PR: the developer merges, A6]
```

1. **Preflight.**
   - The project is a git repository with a clean working tree.
   - `factory check --json` passes. If it fails, stop and point to the setup workflow.
   - Record the current commit as `<base>`. Create the branch `factory/bug-<slug>`, with `<slug>` a short kebab-case name for the bug.
   - Set `<evidence>` to the `evidence` path from `factory/config.json` plus `/<slug>`.

2. **Reproduce.** Spawn `bug-reproducer` with the report (fenced as untrusted), the `factory` command, and `<evidence>`.
   - `not-reproduced`: write `<evidence>/REPORT.md` with what it tried, and stop. **Developer decides (A4).**
   - `cross-area: yes`: stop and recommend the feature workflow, because the fix needs an approved plan. **Developer decides (A4).**
   - `reproduced`: confirm it yourself.
     - `factory repro verify` fails with "still fails".
     - `factory scope --base <base> --area <area>` passes.
     - Copy `.factory/repro.lock.json` to `<evidence>/before.json`, and commit the test alone as `test: reproduce <slug>`.

3. **Fix loop.** At most `maxAttempts` rounds (from `factory/config.json`), counted across every check below.

   Each round:
   - Record `HEAD` as `<round>`.
   - Spawn a fresh agent of the area's type with the area name, the report, the lock, the `factory` command, `<round>`, and every finding from earlier rounds.

   Then run each check in order. Any failure, verbatim, becomes the next round's feedback.
   1. Run `factory scope --base <round> --area <area>`, `factory repro verify`, and `factory gates` yourself.
   2. Spawn `sdd-test-validator` with `<base>` and the lock. A reject fails the round.
   3. Spawn `sdd-code-review` with `<base>`, the report, and the lock. A reject fails the round.

   - **Blocked:** if the agent reports `blocked`, stop and show what it needs. **Developer decides (A3).**
   - **All checks pass:** commit as `fix: <slug>`.
   - **Rounds run out:** write `<evidence>/REPORT.md` with each round's failure, leave the branch, and stop. **Developer decides (A5).**

4. **Evidence.**
   - Run `factory repro verify --json` and save it as `<evidence>/after.json`.
   - Run `factory gates --json` and save it as `<evidence>/gates.json`.
   - Run `factory scope --base <base>` and keep its output.
   - Write `<evidence>/PR.md`:
     - **Bug**: the report in one or two sentences.
     - **Cause**: where the system first went wrong.
     - **Fix**: what changed, by file.
     - **Before / After**: the failure line from `before.json`, the passing run from `after.json`, and links to `before.png` and `after.png` if they exist.
     - **Checks**: one line per gate, plus the scope result and both agent verdicts.
     - **Closes**: the issue number, when the report came from an issue.
     - **Audit**: run `factory report` and link `.claude/work/bug/<slug>/report.html`, the timeline of every agent with its prompts, gates, costs, and outputs.

5. **Draft PR.** If `gh` is installed and the repository has a GitHub remote, push the branch and run `gh pr create --draft --body-file <evidence>/PR.md`. Otherwise say where `PR.md` and the branch are. **Developer approves and merges (A6).** Never merge, never mark the PR ready, never push to the default branch.
