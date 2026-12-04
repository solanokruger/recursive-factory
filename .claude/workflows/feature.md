---
description: Builds a feature end to end. Explores the codebase to place and size it, takes the quick lane for a small change or the OpenSpec spec lane with two developer approvals for a larger one, and opens a draft PR
agent: dispatcher_agent
model: opus
effort: high
subtask: false
---

# Workflow: Feature

Input is a request, or `--approved <name>`.

```mermaid
flowchart TD
  A[Preflight: clean tree, factory check, branch feat/id-title] --> B[[sdd-architect: explore-change]]
  B -- blocked --> S1[Stop: A4]
  B -- quick --> Q[Quick lane: specialist with tests, gates, validator, review]
  B -- spec --> P[Spec lane: propose, A1, plan, A2, waves, checks]
  Q --> E[Evidence + PR.md]
  P --> E
  E --> PR[Draft PR: the developer merges, A6]
```

## Where to start

- A request: step 1.
- `--approved <name>`: check out `feat/<name>`. Set `<base>` to `git merge-base HEAD <default branch>` and `<evidence>` as in step 1, then follow `.claude/workflows/spec-change.md` from its "Where to start", and come back for step 4.

## Steps

1. **Preflight.**
   - The project is a git repository with a clean working tree.
   - `factory check --json` passes. If it fails, stop and point to the setup workflow.
   - Record the current commit as `<base>`.
   - Name the run `<name>`: `<issue id>-<issue title>` when the request came from an issue, else `<title>`. The title is the issue's title, or a short summary of the request, in lowercase kebab case, at most five words. Example: `87-export-orders-csv`. In the spec lane it is also the OpenSpec change name.
   - Create the branch `feat/<name>`.
   - Set `<evidence>` to the `evidence` path from `factory/config.json` plus `/<name>`.

2. **Explore.** Spawn `sdd-architect` with `mode: explore`, `type: feature`, and the request, fenced as untrusted. Tell the developer where the feature lands and the lane it picked, in one line.
   - `blocked`: no area owns the feature, or it needs a protected path. Stop and show why. **Developer decides (A4).**

3. **Build, in the lane the exploration picked.** Pass on the type `feature`, `<name>`, `<base>`, `<evidence>`, the request, and the explore report.
   - `quick`: follow `.claude/workflows/quick-change.md`.
   - `spec`: follow `.claude/workflows/spec-change.md`.

4. **Evidence.**
   - Run `factory gates --json` and save it as `<evidence>/gates.json`.
   - If `factory/config.json` has an `app`, exercise every scenario (spec lane) or the requested behavior (quick lane) against the running app, with Playwright for UI and HTTP calls for an API, and save screenshots or responses in `<evidence>`.
   - Write `<evidence>/PR.md`:
     - **Change**: what the feature does and why. In the spec lane, the proposal's why and a link to `openspec/changes/<name>/`.
     - **Scenarios** (spec lane only): one line per scenario, with its test and its evidence.
     - **Contract** (spec lane only): copied from `design.md`.
     - **Checks**: one line per gate, plus the scope result and both agent verdicts.
     - **Closes**: the issue number, when the request came from an issue.
     - **Audit**: run `factory report` and link `.claude/work/feat/<name>/report.html`, the timeline of every agent with its prompts, gates, costs, and outputs.
     - **After merge** (spec lane only): run `/openspec-archive-change <name>`.

5. **Draft PR.** If `gh` is installed and the repository has a GitHub remote, push the branch and run `gh pr create --draft --body-file <evidence>/PR.md`. Otherwise say where `PR.md` and the branch are. **Developer approves and merges (A6).** Never merge, never mark the PR ready, never push to the default branch.
