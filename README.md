# recursive-factory

A spec-driven development factory for Claude Code. It runs two flows on any project:

- **Bug**: reproduce with a failing test, lock that test, fix inside one area, pass every gate, validate the tests, review, and open a draft PR with before-and-after evidence.
- **Feature**: propose an OpenSpec change, wait for a developer's approval, plan a contract and per-area tasks, wait for a second approval, build the tasks in parallel worktrees, pass every gate, validate, review, and open a draft PR.

It installs as plain files, `.claude/` and `factory/`, with no plugin. Everything checkable is checked by a Node script, and a developer approves every stage that matters and merges every PR. [DESIGN.md](DESIGN.md) explains how it works and why. [factory/RULES.md](factory/RULES.md) lists each rule and what enforces it.

## What gets installed

```
.claude/skills/factory/SKILL.md     /factory setup | bug | feature, the orchestrator
.claude/skills/factory/flows/       one file per flow
.claude/agents/                     six agents, each with its model, effort, tools, and skills
.claude/skills/<name>/              specialist-workflow + six convention templates
factory/bin/factory.mjs             check, gates, scope, repro (Node 22+, no dependencies)
factory/config.json                 the only project-specific file
factory/RULES.md                    rules and developer approval points
```

## Setup

Needs bash, git, Node 22.20+, npm, and the `claude` CLI. On Windows, run it from Git Bash.

```sh
git clone https://github.com/solanokruger/recursive-factory
bash recursive-factory/setup/setup.sh <project dir>
```

It installs three things into the project. Rerunning it is safe.

| Step | What it does | Skip with |
| --- | --- | --- |
| pstack | Installs the official Claude Code build of [pstack](https://github.com/cursor/plugins/tree/main/pstack) from GitHub, as a project plugin (`pstack@cursor-plugins`). Allows reading its plugin folder, so the architect can follow pstack's skills | `--skip-pstack` |
| OpenSpec | Installs the [OpenSpec](https://github.com/Fission-AI/OpenSpec) CLI globally with npm (pinned version, telemetry off) and runs `openspec init` for Claude Code | `--skip-openspec` |
| factory | Copies `.claude/` and `factory/` into the project, adds `/.factory/` to `.gitignore`, and a factory section to `AGENTS.md` (or `CLAUDE.md`) | `--skip-factory` |

pstack and OpenSpec are downloaded during setup and never stored in this repository. The project's settings record pstack's marketplace as `github: cursor/plugins`, so a clone or a CI runner installs the same plugin.

A rerun always updates the factory's machinery: the `factory` skill, `specialist-workflow`, the CLI, and the rules. It keeps what is yours: the agents, the convention skills, and `factory/config.json`. To take the factory's new version of one of those, delete it and rerun. A project set up by an older version is migrated: its local `.pstack/` plugin and the old factory plugin are removed from its settings.

Commit `.claude/` and `factory/` with the project, so teammates and CI get the factory on clone.

Then open Claude Code in the project interactively once and accept the trust prompt. Claude Code ignores a project's permissions until then, and the architect needs the read permission setup added. After that:
- run `/pstack:setup-pstack` to pick pstack's models (it writes `~/.claude/rules/pstack-models.md`);
- run `/factory setup` to fill `factory/config.json`.

## Usage

### Prepare a project

```
/factory setup
```

It reads the repository and fills `factory/config.json`: areas, gates, app, and protected paths. Then it runs every gate on the current code and lists the convention templates you still have to replace.

### Fix a bug

```
/factory bug On the order page, cancelling a paid order shows "Cancelled" but the
customer is never refunded. Expected: a refund is created and the status shows "Refunded".
Steps: log in as a customer, open a paid order, click Cancel.
```

```
/factory bug docs/bugs/2026-12-01-refund-missing.md
```

```
/factory bug Issue #42: <paste the issue body here>
```

The flow stops for you in four cases:
- the bug does not reproduce, or its cause spans areas;
- an agent needs a new dependency or a protected path;
- the rework rounds run out.

Otherwise it ends with a draft PR.

### Build a feature

```
/factory feature Customers can cancel an order until it ships. A paid order is refunded
in full; a shipped order cannot be cancelled and the button is hidden.
```

The flow stops twice for your approval: after the OpenSpec proposal, and after the plan (contract and tasks). In a headless run it prints the resume command:

```
/factory feature --approved cancel-order
```

### Run headless

```sh
claude -p "/factory bug $(cat docs/bugs/refund-missing.md)"
claude -p "/factory feature --approved cancel-order"
```

### Ask about it

```
/factory why did the last bug run stop?
/factory which agents run on opus?
```

## Agents

Each agent declares its model and effort, preloads its skills, and gets only the tools it needs. Change a model by editing the agent's frontmatter. `factory check` fails on a typo.

| Agent | Model | Effort | Skills | Tools |
| --- | --- | --- | --- | --- |
| `bug-reproducer` | opus | high | `bug-reproduction`, `test-standards` | Read, Grep, Glob, Write, Edit, Bash |
| `backend-specialist` | opus | high | `specialist-workflow`, `backend-conventions`, `test-standards` | Read, Grep, Glob, Write, Edit, Bash |
| `frontend-specialist` | opus | high | `specialist-workflow`, `frontend-conventions`, `test-standards` | Read, Grep, Glob, Write, Edit, Bash |
| `sdd-architect` | opus | xhigh | `contract-design`; invokes `openspec-propose`; reads pstack's `architect` | Read, Grep, Glob, Write, Edit, Bash, Skill |
| `sdd-test-validator` | sonnet | high | `test-standards` | Read, Grep, Glob, Bash (read-only) |
| `sdd-code-review` | opus | high | `review-checklist`, `backend-conventions`, `frontend-conventions` | Read, Grep, Glob, Bash (read-only) |

The architect uses the two downloaded tools in different ways, because an agent can't type a slash command:
- **OpenSpec:** its skills accept model invocation, so in `propose` mode the architect calls `openspec-propose` through the `Skill` tool. It runs the `openspec` CLI directly.
- **pstack:** its skills refuse model invocation, so the architect reads `skills/architect/SKILL.md` from the installed plugin and follows it. That is the same rule pstack's own Claude Code guide gives.

An area other than `backend` and `frontend` needs its own agent in `.claude/agents/`, named in `factory/config.json` as `areas.<name>.agent`. Copy a specialist and swap its conventions skill.

## Skills

| Skill | Kind | Used by |
| --- | --- | --- |
| `factory` | Orchestrator, invoked by you | You |
| `specialist-workflow` | Factory procedure | Both specialists |
| `backend-conventions` | **Template** | `backend-specialist`, `sdd-code-review` |
| `frontend-conventions` | **Template** | `frontend-specialist`, `sdd-code-review` |
| `test-standards` | **Template** (working default) | `bug-reproducer`, both specialists, `sdd-test-validator` |
| `bug-reproduction` | **Template** | `bug-reproducer` |
| `contract-design` | **Template** (working default) | `sdd-architect` |
| `review-checklist` | **Template** (working default) | `sdd-code-review` |

To replace a template, edit `.claude/skills/<name>/SKILL.md` in your project and delete its `<!-- factory:template -->` line. `factory check` warns while any template is left.

## The factory CLI

Run it from the project root or a worktree's root. It finds `factory/config.json` upward. Every command takes `--json` and `--config <path>`. Exit codes: 0 pass, 1 fail, 2 usage or config error.

```
node factory/bin/factory.mjs check     validate the config and the frontmatter of every factory agent; warn on templates
node factory/bin/factory.mjs gates [name...]
                                       run gates in order; stop at the first failure
node factory/bin/factory.mjs scope --base <ref> [--area <name>...]
                                       changed files stay inside the areas, and none is protected
node factory/bin/factory.mjs repro lock --test <file> --run <cmd> [--evidence <dir>]
                                       the test must fail now; lock it by SHA-256
node factory/bin/factory.mjs repro verify
                                       the locked test is unchanged and now passes
```

The reproduction test sees the evidence folder in `FACTORY_EVIDENCE`, so it can save `before.png` and `after.png`.

## factory/config.json

```json
{
  "name": "my-project",
  "maxAttempts": 3,
  "evidence": ".factory/evidence",
  "areas": {
    "backend": { "paths": ["backend/"], "stack": ".NET 10, xUnit", "rules": "docs/backend-rules.md" },
    "frontend": { "paths": ["frontend/"], "stack": "Angular 20, Jest, Playwright" }
  },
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
| `maxAttempts` | Rework rounds per flow before the factory stops and reports (default 3) |
| `areas.<name>.paths` | Folders the area owns. Its agent changes nothing else |
| `areas.<name>.agent` | The agent in `.claude/agents/` for the area (default `<name>-specialist`) |
| `protected` | Path patterns no agent may change (`dir/` prefix, `*`, `**`). Shown above are the defaults |
| `app` | How to start the app and the URL that answers when it is up. Needed by gates with `needsApp` |
| `gates` | Commands run in order. Each has `run`, optional `cwd`, `timeoutSec` (default 600), `needsApp` |

## With OpenCode or another agent

The flows are markdown and the checks are a Node script. Any agent that can read files and run shell commands can follow `.claude/skills/factory/flows/<flow>.md` and run `node factory/bin/factory.mjs`. The factory section that setup adds to `AGENTS.md` (or `CLAUDE.md`) points it there.

The agent files in `.claude/agents/` use Claude Code's frontmatter (`model`, `effort`, `tools`, `skills`). Another tool needs its own agent definitions, with the same prompts and the skills they list.

## Development

```sh
npm test
```

The tests copy the shipped `.claude/` into throwaway projects and git repositories, and drive the CLI against them. They cover config and agent validation, gates, the app lifecycle, the scope gate, and the reproduction lock.
