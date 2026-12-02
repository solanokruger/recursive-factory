# Feature flow

Built on OpenSpec. Input is a request, or `--approved <change>`. Copy these steps into the todo list.

## Where to start

- `<request>`: start at step 1.
- `--approved <change>`: the developer approved the last stage. Check out `factory/feat-<change>`.
  - If every task line in `openspec/changes/<change>/tasks.md` starts with a known `[area]`, the plan was approved, so go to step 6.
  - Otherwise the proposal was approved, so go to step 4.

## Steps

1. **Preflight.**
   - The project is a git repository with a clean working tree.
   - `factory check --json` passes. If it fails, stop and point to `/factory setup`.
   - `openspec/config.yaml` exists. If it does not, stop and point to the factory's `setup/setup.sh`.
   - Record the current commit as `<base>`.

2. **Propose.** Spawn `sdd-architect` in `propose` mode with the request, fenced as untrusted. It runs the `openspec-propose` skill and pstack's architect skill, and creates `openspec/changes/<change>/`. When it finishes, confirm it yourself:
   - `openspec validate <change> --strict` passes.
   - `git status --porcelain` lists only files under `openspec/changes/<change>/`.

   Then create the branch `factory/feat-<change>` and commit as `docs(openspec): propose <change>`.

3. **Approval A1, the proposal.** Show the developer:
   - the proposal's why and what changes;
   - every requirement and scenario in `specs/`;
   - every open question, and any design the architect flagged as contested.

   In an interactive session, ask with `AskUserQuestion`: approve, or adjust with notes. Apply the notes, revalidate, commit, and ask again.

   In a headless run, stop and print `/factory feature --approved <change>`. **Nothing past this step runs without the developer's approval.**

4. **Plan.** Record `HEAD` as `<plan>`. Spawn `sdd-architect` in `plan` mode with the change name. When it finishes, confirm it yourself:
   - `openspec validate <change> --strict` passes.
   - `git diff --name-only <plan>` lists only files under `openspec/changes/<change>/`.
   - Every task line in `tasks.md` starts with an `[area]` from `factory/config.json`, and every scenario is named by at least one task.

   If `blocked`, show what the developer must decide and stop. Otherwise commit as `docs(openspec): plan <change>`.

5. **Approval A2, the plan.** Show the developer:
   - the contract from `design.md`;
   - the tasks per area;
   - the order.

   Ask, apply notes, or stop headless, exactly as in step 3. **No code is written before this approval.**

6. **Build.** Follow the `## Order` in `design.md`. For each wave of parallel tasks:
   - Record `HEAD` as `<wave>`.
   - Spawn one agent per task, of its area's type, with `isolation: "worktree"`. Give it the task line, the area, the change name, the `factory` command, and `<wave>` as its base ref.
   - Merge each worktree branch into `factory/feat-<change>`.
   - Run `factory scope --base <wave>`.

   A merge conflict means two tasks shared a file. Stop and show the developer, because the plan needs fixing.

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
     - **After merge**: run `/openspec-archive-change <change>`.

9. **Draft PR.** If `gh` is installed and the repository has a GitHub remote, push the branch and run `gh pr create --draft --body-file <evidence>/PR.md`. Otherwise say where `PR.md` and the branch are. **Developer approves and merges (A6).** Never merge, never mark the PR ready, never push to the default branch.
