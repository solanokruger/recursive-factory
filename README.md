# recursive-factory

A spec-driven development factory for Claude Code. One entry agent, `dispatcher_agent`, takes every request, and every bug or feature runs the same way:

1. **Explore.** The architect runs `openspec-explore` over the codebase. It maps the directories and areas the request touches, finds a bug's cause, and sizes the change.
2. **Pick a lane by size.**
   - **Quick lane:** the change fits one area and at most 3 files besides tests, with no contract change and no open question. The architect proposes an OpenSpec change with a single task, T001, with no approval stop. An area specialist builds it with its tests. Gates, a test validator, and a code review check it.
   - **Full lane:** anything bigger or riskier, and anything unsure. The architect proposes an OpenSpec change and a developer approves it. The architect then plans a contract and atomic tasks grouped by layer, and a developer approves that too. Specialists build the tasks one at a time, in wave order, and the same checks run.
3. **Draft PR**, with evidence and an audit report of the whole run. A developer merges it.

Both lanes write an OpenSpec change, so every bug and feature has its specs and scenarios. Each run has one branch, `feat/<issue id>-<issue title>` or `fix/<issue id>-<issue title>`, where every task is built and committed, and a folder of the same name under `factory/work/`.

It installs as plain files, `.claude/` and `factory/`, with no plugin. Everything checkable is checked by a Node script, and a developer approves every stage that matters and merges every PR. [DESIGN.md](DESIGN.md) explains how it works and why. [factory/RULES.md](factory/RULES.md) lists each rule, what enforces it, and each point where a developer approves.

## What gets installed

```
.claude/agents/dispatcher_agent.md   the entry point: routes a request, spawns every other agent, runs the checks
.claude/agents/                      five more agents, each with its model, effort, tools, and skills
.claude/workflows/                   one procedure per step, each with a mermaid diagram
.claude/skills/<name>/               task-breakdown, review-checklist, test-standards, and three templates
factory/bin/factory.mjs              check, gates, scope, tasks, work, report (Node 22+, no dependencies)
factory/config.json                  the only project-specific file
factory/RULES.md                     rules and developer approval points
.claude/settings.json                the hooks that write the audit report
.claude/mcp/board/                   the issue board connector, an MCP server: server.mjs and one adapter per board (see The issue board)
.mcp.json                            registers the board server with Claude Code
.env.example                         every connection and credential the factory reads; your values go in .env, gitignored (see Connections)
```

## Setup

Needs bash, git, Node 22.20+, npm, and the `claude` CLI. On Windows, run it from Git Bash. The GitHub CLI, `gh`, is optional: it opens the draft PRs (see [GitHub CLI](#github-cli-for-the-draft-pr)).

```sh
git clone https://github.com/solanokruger/recursive-factory
bash recursive-factory/setup/setup.sh <project dir>
```

It installs three things into the project. Rerunning it is safe.

| Step | What it does | Skip with |
| --- | --- | --- |
| pstack | Installs the official Claude Code build of [pstack](https://github.com/cursor/plugins/tree/main/pstack) from GitHub, as a project plugin (`pstack@cursor-plugins`). Allows reading its plugin folder, so the architect can follow pstack's skills | `--skip-pstack` |
| OpenSpec | Installs the [OpenSpec](https://github.com/Fission-AI/OpenSpec) CLI globally with npm (pinned version, telemetry off) and runs `openspec init` for Claude Code, which adds the `openspec-explore` and `openspec-propose` skills | `--skip-openspec` |
| factory | Copies `.claude/` and `factory/` into the project, adds the audit hooks to `.claude/settings.json`, adds `/factory/work/` to `.gitignore`, and adds a factory section to `AGENTS.md` (or `CLAUDE.md`) | `--skip-factory` |

pstack and OpenSpec are downloaded during setup and never stored in this repository.

A rerun always updates the factory's machinery: the workflows, the `task-breakdown`, `review-checklist`, and `test-standards` skills, the CLI, and the rules. It keeps what is yours: the agents, the convention and contract templates, and `factory/config.json`. To take the factory's new version of one of those, delete it and rerun. A rerun also removes what older versions left behind, such as the `/factory` skill and the `bug-reproducer` agent, and says when `.claude/work/` or `.factory/` can be deleted.

Commit `.claude/` and `factory/` with the project, so teammates and CI get the factory on clone.

Then open Claude Code in the project interactively once and accept the trust prompt. Claude Code ignores a project's permissions and hooks until then. After that:

```sh
claude                                    # then run /pstack:setup-pstack to pick pstack's models
claude --agent dispatcher_agent "setup"   # fills factory/config.json and proves every gate
```

### GitHub CLI, for the draft PR

The last step of every bug and feature pushes the branch and opens a draft PR against `develop` with `gh pr create --draft --base develop`. Without `gh`, or without a GitHub remote, the run still finishes: it says where `PR.md` and the branch are, and you open the PR yourself.

Install it once per machine and log in:

```sh
winget install --id GitHub.cli    # Windows; macOS: brew install gh; Linux: see cli.github.com
gh auth login                     # interactive; the token goes to the system's credential store
gh auth status                    # check
```

In CI or a headless run, export `GH_TOKEN` instead of logging in. `gh` does not read `.env`.

Give it the least the factory needs. Use a fine-grained token for this repository only, with:
- **Contents: write**, to push the branch;
- **Pull requests: write**, to open the draft PR.

Nothing else: no admin, settings, secrets, or workflows.

Protect `develop` and the default branch on GitHub: a PR with an approval is required to merge, and direct pushes are refused. That is what makes R13 hold, whatever an agent does.

**Why `gh` for the PR and MCP for the issues:** the PR is one command with an exit code, like the gates, so `gh` fits it. The issue board is different: the factory reads issues, comments on them, and moves their status, and the board changes from one company to the next. The board connector puts those four actions behind one set of tools, so Jira or Linear is a new adapter and no workflow changes.

### The issue board

`.claude/mcp/board/` is an MCP server, written for the factory with no dependencies. Setup registers it in `.mcp.json` as `board`, and the dispatcher is the only agent that has its tools:

| Tool | Does |
| --- | --- |
| `get_issue` | Reads one issue: title, body, type (`bug`, `feature`, or none), factory status, state, labels, and URL |
| `list_issues` | Lists open issues, filtered by type and status |
| `comment` | Adds a comment |
| `set_status` | Moves the issue to `in-progress`, `in-review`, or `blocked` |

A run started from an issue keeps it current (R17): `in-progress` with the branch and lane after the exploration, a comment at A1 and A2, `blocked` with the reason at A3, A4, or A5, and `in-review` with the PR's link. The merged PR closes the issue through its `Closes #<id>` line. When the board is down or has no token, the run says so and goes on.

On GitHub, the status is a label, `factory:in-progress`, `factory:in-review`, or `factory:blocked`, and the type is the issue's type, or a label mapped by `board.types`. The repository is `board.repo`, or the `origin` remote. Give it a fine-grained token for this repository with **Issues: read and write** and nothing else, as `GITHUB_TOKEN` in `.env` (see [Connections](#connections)). Without it, the server uses `gh auth token`.

The first `claude` in the project asks you to approve the `board` server once. Headless runs (`claude -p`) load it without asking.

**Another board.** Write `.claude/mcp/board/adapters/<name>.mjs` and set `"board": { "adapter": "<name>" }`. The adapter exports `createBoard(settings)`, which returns `getIssue`, `listIssues`, `comment`, and `setStatus`, each returning the shapes described at the top of `server.mjs`. `settings` is the `board` section plus `root`, and credentials come from the environment. `factory check` fails when the adapter file is missing. Setup replaces the server and the shipped adapters on a rerun, and keeps yours.

### Connections

Every connection and credential the factory reads is listed in `.env.example`, and its values go in `.env` at the project root:

```sh
cp .env.example .env    # then fill in GITHUB_TOKEN
```

| Variable | Read by | Value |
| --- | --- | --- |
| `GITHUB_TOKEN` | the board server | A fine-grained token for this repository, with Issues: read and write. Empty: `gh auth token` |
| `GITHUB_API_URL` | the board server | GitHub Enterprise Server's API URL. Empty: `https://api.github.com` |
| `GH_TOKEN` | `gh`, in CI | Contents: write and Pull requests: write. Locally, `gh auth login` instead |

Why `.env` and not a `credentials.json`: it is the convention every stack, CI, and editor already handles, Node reads it with no dependency, and `**/.env*` is protected by default. The board server parses `.env` in its own process on every call, so the token never passes through the model, and an edited token needs no restart. A variable already set in the environment wins, which is how CI passes its secrets. Setup adds `/.env` to `.gitignore` and denies `Read(./.env)` to every agent. An agent with `Bash` could still print the file, so give each token only the permissions in the table.

`factory/config.json` holds no secret. It names the board and the repository, and `.env` holds what connects to them.

## Usage

Every run starts with the dispatcher as the main session. It has to be the main session, because only the main session can spawn the other agents.

### Prepare a project

```sh
claude --agent dispatcher_agent "setup"
```

It reads the repository and fills `factory/config.json`: areas, gates, app, and protected paths. Then it runs every gate on the current code and lists the convention templates you still have to replace.

### Fix a bug

```sh
claude --agent dispatcher_agent "bug On the order page, cancelling a paid order shows Cancelled but the customer is never refunded. Expected: a refund is created and the status shows Refunded."
claude --agent dispatcher_agent "bug docs/bugs/2026-12-01-refund-missing.md"
claude --agent dispatcher_agent "bug #142"
```

The fix carries a regression test that fails without it. In the quick lane, the run ends with a draft PR unless something stops it. In the full lane, it also stops for your two approvals.

### Build a feature

```sh
claude --agent dispatcher_agent "feature #87"
claude --agent dispatcher_agent "feature Export the order list as CSV"
```

In the full lane, the run stops twice for your approval: after the OpenSpec proposal, and after the plan (contract, tasks, and build waves). In an interactive session it asks. In a headless run it prints the command that resumes it:

```sh
claude -p --agent dispatcher_agent "feature --approved 87-export-orders-csv"
```

### Start from an issue

```sh
claude --agent dispatcher_agent "issue 142"     # reads it from the board, then runs the bug or feature workflow by its type
claude --agent dispatcher_agent "issues"        # lists the open issues and runs nothing
```

`bug #142` and `feature #87` read the issue too. The issue's id and title name the branch, and the run keeps the issue's status current (see [The issue board](#the-issue-board)).

### Where it stops for you

| # | When | What you do |
| --- | --- | --- |
| A1 | Full lane, after the proposal | Approve or adjust it |
| A2 | Full lane, after the plan | Approve or adjust the contract, tasks, waves, and decisions |
| A3 | An agent needs a new dependency or a protected path, or a quick change outgrew its lane | Decide |
| A4 | The exploration finds no area that owns the change | Add detail or change the config |
| A5 | The rework rounds run out | Read `REPORT.md` and take over the branch |
| A6 | The draft PR is open | Review and merge. The factory never merges |

### Branches

| Run | Branch | Example |
| --- | --- | --- |
| Bug | `fix/<issue id>-<issue title>` | `fix/142-refund-missing-on-cancel` |
| Feature | `feat/<issue id>-<issue title>` | `feat/87-export-orders-csv` |

Every branch is created from `develop` (`origin/develop` after a fetch, when there is a remote), never from the branch you are on, and its draft PR targets `develop`. The factory stops if `develop` does not exist. The title is in lowercase kebab case, at most five words. Without an issue, the id is dropped. `<issue id>-<issue title>` is also the OpenSpec change name.

### Ask about it

```sh
claude --agent dispatcher_agent "why did the last bug run stop?"
claude --agent dispatcher_agent "which agents run on opus?"
```

A question runs nothing. The dispatcher answers it from the rules, the agents, the workflows, the config, and `factory/work/`.

## The run folder

Every run has a folder named after its branch, gitignored, for example `factory/work/feat/87-export-orders-csv/`:

```
report.html                  the audit report of every session on the branch
gates.json, PR.md            the evidence, and screenshots or responses from the running app
spec/                        a copy of openspec/changes/<name>/ (proposal, specs, design, tasks)
T001-<title>/                one folder per task, with task.md, the specialist's report.md, and verify.log
task-registry.html           every task's pipeline, pending -> implementation -> done
```

`factory work` writes `spec/`, the task folders, and the registry from the OpenSpec change: right after the plan in the full lane, right after the proposal in the quick lane, whose change has one task, T001. Every task is built on the run's branch, one at a time, and committed as `feat(<name>): T001 <title>` or `fix(...)`. The dispatcher runs `factory work --start <id>` when a task starts and `factory work --done <id>` once its scope and verify command pass. `--done` ticks the task in `tasks.md`, which stays the one record of what is done. The audit hooks refresh the registry too, and while tasks are open the page reloads every 30 seconds.

## The audit report

Every session writes `factory/work/<branch>/report.html`. Before the branch exists, it is written under `factory/work/session/<session id>/`. Claude Code's hooks rewrite it from the session's transcripts:
- **Stop** and **SubagentStop:** each time the dispatcher or an agent finishes. While the run is live, the page reloads every 30 seconds.
- **SessionEnd:** once more when the session ends, with the real cost Claude Code recorded.

The report shows a timeline in 30-second slots, with one lane per agent and one block per run. Click a block to see that run's details:
- the agent's config;
- its intake;
- its prompts;
- every gate it ran, with the output;
- its tokens and cost;
- its outputs, with a diff of every edit.

The page has a light and a dark theme. The PR links the report.

To write one by hand: `node factory/bin/factory.mjs report [--session <id> | --transcript <file>]`.

## Agents

Each agent declares its model and effort, preloads its skills, and gets only the tools it needs. Change a model by editing the agent's frontmatter. `factory check` fails on a typo, and on a workflow whose model no longer matches its agent's.

| Agent | Model | Effort | Workflows | Skills | Tools |
| --- | --- | --- | --- | --- | --- |
| `dispatcher_agent` | opus | medium | `setup`, `bug`, `feature`, `quick-change`, `full-change` | none | Read, Grep, Glob, Write, Edit, Bash, AskUserQuestion, TodoWrite, Agent(the five below) |
| `sdd-architect` | opus | high | `explore-change`, `propose-change`, `plan-change` | `contract-design`, `task-breakdown`; invokes `openspec-explore` and `openspec-propose`; reads pstack's `architect` | Read, Grep, Glob, Write, Edit, Bash, Skill |
| `backend-specialist` | opus | medium | `implement` | `backend-conventions`, `test-standards` | Read, Grep, Glob, Write, Edit, Bash |
| `frontend-specialist` | opus | medium | `implement` | `frontend-conventions`, `test-standards` | Read, Grep, Glob, Write, Edit, Bash |
| `sdd-test-validator` | haiku | medium | `validate-tests` | `test-standards` | Read, Grep, Glob, Bash (read-only) |
| `sdd-code-review` | sonnet | medium | `review-code` | `review-checklist`, `backend-conventions`, `frontend-conventions` | Read, Grep, Glob, Bash (read-only) |

The architect uses the two downloaded tools in different ways, because an agent can't type a slash command:
- **OpenSpec:** its skills accept model invocation, so the architect calls `openspec-explore` and `openspec-propose` through the `Skill` tool. Explore mode writes nothing: inside a subagent nobody can confirm a write, so its questions go into the report.
- **pstack:** its skills refuse model invocation, so the architect reads `skills/architect/SKILL.md` from the installed plugin and follows it in propose and plan mode.

An area other than `backend` and `frontend` needs its own agent in `.claude/agents/`, named in `factory/config.json` as `areas.<name>.agent`. Copy a specialist and swap its conventions skill, then add the agent to the `Agent(...)` list in the dispatcher's tools. `factory check` fails until you do.

## Workflows

Each file in `.claude/workflows/` is one agent's procedure for one step. Its frontmatter names the agent, model, effort, and whether it runs as a subagent, and a mermaid diagram comes before its steps.

| Workflow | Agent | What it does |
| --- | --- | --- |
| `setup` | dispatcher | Fills the config and proves the gates |
| `bug`, `feature` | dispatcher | Preflight and branch, explore, hand off to a lane, evidence, draft PR |
| `quick-change` | dispatcher | Propose with one task T001, then specialist rounds with scope, gates, a lane-size check, the validator, and the review |
| `full-change` | dispatcher | Propose, A1, plan, A2, build the tasks one by one, check loop |
| `explore-change` | architect | Maps the code, finds the cause, picks the lane |
| `propose-change` | architect | Writes the OpenSpec change from the exploration, and in the quick lane its single task T001 |
| `plan-change` | architect | Writes the contract and the task breakdown |
| `implement` | each area's specialist | A bug fix with its regression test, a small feature, or one planned task |
| `validate-tests` | test validator | Coverage, behavior over implementation, Arrange-Act-Assert, test doubles, determinism |
| `review-code` | code review | Conformance, root cause, design patterns, code smells, security, and data |

## Skills

| Skill | Kind | Used by |
| --- | --- | --- |
| `task-breakdown` | Factory procedure, checked by `factory tasks` | `sdd-architect` |
| `backend-conventions` | **Template** | `backend-specialist`, `sdd-code-review` |
| `frontend-conventions` | **Template** | `frontend-specialist`, `sdd-code-review` |
| `test-standards` | Factory procedure, any language | both specialists, `sdd-test-validator` |
| `contract-design` | **Template** (working default) | `sdd-architect` |
| `review-checklist` | Factory procedure, any language: design patterns and a code smell catalog | `sdd-code-review` |

`review-checklist` and `test-standards` hold in any language. Each stack's rules, frameworks, and naming go in the area's conventions skill or its `rules` file, which win where they disagree. To replace a template, edit `.claude/skills/<name>/SKILL.md` in your project and delete its `<!-- factory:template -->` line. `factory check` warns while any template is left.

## The factory CLI

Run it from the project root or a worktree's root. It finds `factory/config.json` upward. Every command takes `--json` and `--config <path>`. Exit codes: 0 pass, 1 fail, 2 usage or config error.

```
node factory/bin/factory.mjs check     validate the config, every factory agent, and every workflow; warn on templates
node factory/bin/factory.mjs gates [name...]
                                       run gates in order; stop at the first failure
node factory/bin/factory.mjs scope --base <ref> [--area <name>...]
                                       changed files stay inside the areas, and none is protected
node factory/bin/factory.mjs tasks <change>
                                       the change's tasks.md follows task-breakdown; prints the build waves
node factory/bin/factory.mjs work [--start <task>...] [--done <task>...]
                                       refresh the branch's run folder: spec/, T001-<title>/ folders, task-registry.html
node factory/bin/factory.mjs report [--session <id> | --transcript <file>]
                                       write the session's audit report; --hook reads a hook event on stdin
```

### Full lane tasks

In plan mode the architect splits the change by the `task-breakdown` skill. It walks the layers in order (schema, domain, data access, use cases, integrations, orchestration, UI, end to end) and slices each into atomic tasks of 1 to 3 files that pass INVEST. Tasks are numbered T001, T002, ... down the file, and each id names the task's folder in the run folder. Each task carries its tests, files, dependencies, acceptance criteria, and verify command:

```markdown
## 2. Domain

- [ ] T002 [backend] Order can be cancelled until it ships
  - Description: Add Order.Cancel(). A paid order becomes Refunded; a shipped order is refused.
  - Files: `backend/src/Orders/Order.cs`, `backend/tests/Orders/OrderCancelTests.cs`
  - Depends on: T001
  - Scenarios: Cancel a paid order; Cancel a shipped order
  - Acceptance:
    - A paid order ends Refunded with one refund recorded
    - A shipped order throws OrderAlreadyShipped and is unchanged
  - Verify: `dotnet test backend/tests --filter OrderCancelTests`
```

`factory tasks <change>` turns `Depends on` into build waves. It fails on:
- a missing field, or an unknown area;
- a file outside its area, a protected file, or more than 5 files in one task;
- a dependency cycle, or two tasks that share a file without depending on each other;
- a scenario no task names, a scenario no spec defines, or an orphan task.

It warns above 3 files per task and above 15 tasks. The architect lists a breaking migration (expand, then contract) and a phase 2 split for your approval at A2.

## factory/config.json

```json
{
  "name": "my-project",
  "maxAttempts": 3,
  "areas": {
    "backend": { "paths": ["backend/"], "stack": ".NET 10, xUnit", "rules": "docs/backend-rules.md" },
    "frontend": { "paths": ["frontend/"], "stack": "Angular 20, Jest, Playwright" }
  },
  "board": { "adapter": "github", "repo": "acme/shop", "types": { "bug": ["bug"], "feature": ["enhancement", "feature"] } },
  "protected": ["factory/", ".claude/", ".github/workflows/", "**/*.env", "**/.env*"],
  "app": { "start": "npm run dev", "url": "http://localhost:4200", "readyTimeoutSec": 120 },
  "gates": {
    "build": { "run": "dotnet build && npm --prefix frontend run build" },
    "test": { "run": "dotnet test" },
    "smoke": { "run": "npx playwright test --grep @smoke", "needsApp": true }
  }
}
```

| Field | Meaning |
| --- | --- |
| `maxAttempts` | Rework rounds per run before the factory stops and reports (default 3) |
| `areas.<name>.paths` | Folders the area owns. Its agent changes nothing else |
| `areas.<name>.agent` | The agent in `.claude/agents/` for the area (default `<name>-specialist`) |
| `board` | The issue board: `adapter` (a file in `.claude/mcp/board/adapters/`), and that adapter's settings. For `github`, `repo` (default: the `origin` remote) and `types`, the labels that make an issue a bug or a feature |
| `protected` | Path patterns no agent may change (`dir/` prefix, `*`, `**`). Shown above are the defaults |
| `app` | How to start the app and the URL that answers when it is up. Needed by gates with `needsApp` |
| `gates` | Commands run in order. Each has `run`, optional `cwd`, `timeoutSec` (default 600), `needsApp` |

## With OpenCode or another agent

The workflows are markdown and the checks are a Node script. Any agent that can read files and run shell commands can follow `.claude/workflows/bug.md` or `feature.md` and run `node factory/bin/factory.mjs`. The factory section that setup adds to `AGENTS.md` (or `CLAUDE.md`) points it there.

The agent files in `.claude/agents/` use Claude Code's frontmatter (`model`, `effort`, `tools`, `skills`). Another tool needs its own agent definitions, with the same prompts and the skills they list. The audit report reads Claude Code's transcripts, so it is Claude Code only.

## Development

```sh
npm test
```

The tests copy the shipped `.claude/` into throwaway projects and git repositories, and drive the CLI against them. They cover:
- validation of the config, the agents, and the workflows;
- gates and the app lifecycle;
- the scope gate;
- the task breakdown check;
- the audit report and its hook.
