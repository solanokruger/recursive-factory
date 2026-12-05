---
description: Prepares a project for the factory. Fills factory/config.json from the repository, proves every gate on the current code, and lists the convention templates left to write
agent: dispatcher_agent
model: opus
effort: medium
subtask: false
---

# Workflow: Setup

`setup/setup.sh` from the factory repository has already copied `factory/` and `.claude/` here. This workflow fills in the parts that belong to the project, and proves them.

```mermaid
flowchart TD
  A[Read the repository] --> B[Fill factory/config.json]
  B --> C{factory check passes?}
  C -- no --> B
  C -- yes --> D{factory gates pass on the current code?}
  D -- no --> E[Fix the gate command, or report the broken baseline]
  E --> D
  D -- yes --> F[List the templates left to write]
  F --> V{develop exists?}
  V -- no --> W[Warn: bug and feature stop at preflight]
  V --> G[Report to the developer]
  W --> G
```

1. **Fill `factory/config.json`** with real values. Read the repository first, and ask the developer only for what it cannot tell you.
   - **areas**: one per independently built part. Each area has:
     - `paths`: the folders it owns.
     - `stack`: the language, framework, and test framework.
     - `rules`: a conventions file, if the project has one.
     - `agent`: defaults to `<area>-specialist`. The factory ships `backend-specialist` and `frontend-specialist`. Any other area needs its own agent in `.claude/agents/`: copy a specialist and change its conventions skill. Then add it to the `Agent(...)` list in `dispatcher_agent`'s tools.
   - **gates**: the exact commands CI or the README uses to build, test, and lint. Each must be non-interactive, must not rewrite files (no `--fix`, no snapshot updates), and must exit non-zero on failure. Add a `smoke` gate with `needsApp: true` only when a smoke test exists.
   - **app**: the start command and the URL that answers once the app is up. Leave it out if there is no runnable app.
   - **protected**: paths no agent may change. Keep the defaults (`factory/` and `.claude/` among them, so no branch edits the checks it is judged by), and add the project's own: auth, payments, infrastructure, and migrations that need a DBA.
2. **Check.** Run `factory check` until it passes. It validates the config, every factory agent, and every workflow.
3. **Gates.** Run `factory gates`. Every gate must pass on the current code. A gate that fails here blocks every workflow, so fix the command, or report the broken baseline to the developer.
4. **develop.** Bug and feature branches are created from `develop`. Check that it exists: `git rev-parse --verify develop`, or `git ls-remote --heads origin develop` when there is a remote. If it does not, tell the developer to create it, because every bug and feature run stops at preflight without it. Never create it yourself.
5. **Templates.** `factory check` warns for every skill in `.claude/skills/` still shipped as a template. List them, and say which agent uses each one. Writing them is the developer's job.
6. **Report** the final `factory/config.json`, the gates output, whether `develop` exists, and the template list.
