---
description: Fixes a reported bug end to end. Explores the codebase to find the cause and size the fix, takes the quick lane for a small fix or the spec lane for a larger one, and opens a draft PR
agent: dispatcher_agent
model: opus
effort: high
subtask: false
---

# Workflow: Bug

Input is a bug report (text, a file path, or an issue body), or `--approved <name>`.

```mermaid
flowchart TD
  A[Preflight: clean tree, factory check, branch fix/id-title] --> B[[sdd-architect: explore-change]]
  B -- blocked --> S1[Stop: A4]
  B -- quick --> Q[Quick lane: specialist with regression test, gates, validator, review]
  B -- spec --> P[Spec lane: propose, A1, plan, A2, waves, checks]
  Q --> E[Evidence + PR.md]
  P --> E
  E --> PR[Draft PR: the developer merges, A6]
```

## Where to start

- A report: step 1.
- `--approved <name>`: check out `fix/<name>`. Set `<base>` to `git merge-base HEAD <default branch>` and `<evidence>` as in step 1, then follow `.claude/workflows/spec-change.md` from its "Where to start", and come back for step 4.

## Steps

1. **Preflight.**
   - The project is a git repository with a clean working tree.
   - `factory check --json` passes. If it fails, stop and point to the setup workflow.
   - Record the current commit as `<base>`.
   - Name the run `<name>`: `<issue id>-<issue title>` when the report came from an issue, else `<title>`. The title is the issue's title, or a short summary of the report, in lowercase kebab case, at most five words. Example: `142-refund-missing-on-cancel`.
   - Create the branch `fix/<name>`.
   - Set `<evidence>` to the `evidence` path from `factory/config.json` plus `/<name>`.

2. **Explore.** Spawn `sdd-architect` with `mode: explore`, `type: bug`, and the report, fenced as untrusted. Tell the developer the cause it found and the lane it picked, in one line.
   - `blocked`: no area owns the bug, or it needs a protected path. Stop and show why. **Developer decides (A4).**

3. **Fix, in the lane the exploration picked.** Pass on the type `bug`, `<name>`, `<base>`, `<evidence>`, the report, and the explore report.
   - `quick`: follow `.claude/workflows/quick-change.md`.
   - `spec`: follow `.claude/workflows/spec-change.md`.

4. **Evidence.**
   - Run `factory gates --json` and save it as `<evidence>/gates.json`.
   - Run `factory scope --base <base>` and keep its output.
   - Write `<evidence>/PR.md`:
     - **Bug**: the report in one or two sentences.
     - **Cause**: where the system first went wrong, from the exploration.
     - **Fix**: what changed, by file.
     - **Regression test**: the test that covers the bug, by file and name.
     - **Spec** (spec lane only): a link to `openspec/changes/<name>/`, and one line per scenario with its test.
     - **Checks**: one line per gate, plus the scope result and both agent verdicts.
     - **Closes**: the issue number, when the report came from an issue.
     - **Audit**: run `factory report` and link `.claude/work/fix/<name>/report.html`, the timeline of every agent with its prompts, gates, costs, and outputs.
     - **After merge** (spec lane only): run `/openspec-archive-change <name>`.

5. **Draft PR.** If `gh` is installed and the repository has a GitHub remote, push the branch and run `gh pr create --draft --body-file <evidence>/PR.md`. Otherwise say where `PR.md` and the branch are. **Developer approves and merges (A6).** Never merge, never mark the PR ready, never push to the default branch.
