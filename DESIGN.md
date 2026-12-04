# Design

How recursive-factory works, and why it is built this way. It is small enough to read in one sitting. It has one entry skill with three flows, six agents, eight skills, one Node script with no dependencies, and one config file.

## The idea

A factory turns a request into a draft PR through a fixed pipeline. The request is either a bug report or a feature.

- **Code decides what code can check:** whether it builds, whether the tests pass, whether a change stayed inside its area, and whether a bug was reproduced and then fixed.
- **Agents judge the rest:** the reproduction test, the contract, the code itself, and whether the tests and the code are good.
- **A developer approves at fixed points and always merges.**

Every flow leaves files behind: a locked reproduction, an OpenSpec change, and an evidence folder. The PR can show what happened and why.

## Pieces

| Piece | File | Job |
| --- | --- | --- |
| Entry | `.claude/skills/factory/SKILL.md` | `/factory setup`, `/factory bug`, `/factory feature`. The session that runs it is the orchestrator. It spawns agents, runs the checks itself, and stops for approvals. It writes no code |
| Flows | `.claude/skills/factory/flows/*.md` | One file per flow, read only when that flow runs |
| Agents | `.claude/agents/*.md` | One file per role. Each declares its model, effort, tools, and preloaded skills |
| Skills | `.claude/skills/<name>/SKILL.md` | What the agents know. `specialist-workflow` and `task-breakdown` are the factory's procedures. The other six are templates for the project's conventions |
| Spine | `factory/bin/factory.mjs` | Deterministic: `check`, `gates`, `scope`, `tasks`, `repro`. Node 22+, no dependencies |
| Config | `factory/config.json` | The only project-specific file: areas, gates, app, protected paths, `maxAttempts` |
| Rules | `factory/RULES.md` | Every rule, what enforces it, and every point where a developer approves |
| Specs | `openspec/changes/<change>/` | A feature's proposal, specs, design with the contract, and tasks |
| OpenSpec | the `openspec` CLI and its skills in `.claude/skills/openspec-*` | Downloaded by setup. The architect calls `openspec-propose` and `openspec validate` |
| pstack | the official plugin `pstack@cursor-plugins` | Downloaded by setup. The architect reads and follows its `architect` skill |
| State | `.factory/` | The reproduction lock and the evidence. Gitignored |
| Exit | the draft PR | Every flow ends as a draft PR, or as a stop with a `REPORT.md`. Merging is the developer's |

## Pipeline

```
bug
  bug-reproducer (opus)       → one failing test, locked by SHA-256 (repro lock)
                                 not reproduced or cross-area → stop, developer decides
  area specialist (opus)      → fix inside one area                      ┐
  scope + repro + gates       → code; FAIL → specialist gets the output   │ at most
  sdd-test-validator (sonnet) → tests; REJECT → specialist                │ maxAttempts
  sdd-code-review (opus)      → REJECT → specialist                       ┘ rounds
  evidence + draft PR         → developer merges

feature
  sdd-architect, propose      → openspec-propose + pstack architect → openspec/changes/<change>,
                                 validated --strict, open questions listed
  A1 developer                → approves the proposal
  sdd-architect, plan         → pstack architect: two shapes, pick one → contract in design.md;
                                 task-breakdown: atomic tasks by layer → factory tasks → waves
  A2 developer                → approves the plan, its waves, and any decision points
  area specialists (opus)     → one per task, a wave at a time in parallel worktrees,
                                 verify command + scope per wave
  scope + gates + validator + review → same loop as the bug flow
  evidence + draft PR         → developer merges, then archives the change
```

| Agent | Model | Effort | Why |
| --- | --- | --- | --- |
| `sdd-architect` | opus | xhigh | The contract decides everything after it. A mistake here costs every task |
| `bug-reproducer` | opus | high | It has to find the exact symptom and fail on the right assertion |
| `backend-specialist`, `frontend-specialist` | opus | high | They write the code |
| `sdd-code-review` | opus | high | Root cause and security need the strongest reader |
| `sdd-test-validator` | sonnet | high | A checklist against `test-standards`, so a cheaper model is enough |

## Decisions

**Plain files, not a plugin.** Version 0.1 was a Claude Code plugin loaded from a directory marketplace. Claude Code stored that directory's absolute path in the project's settings, so CI and every other machine broke. The factory is now copied into the project:
- It ships with the code, so a clone or a CI runner has everything.
- Each project keeps its own conventions.
- There is no plugin namespace.
- The flows are plain markdown and the checks are a plain Node script. Any agent that can read files and run commands can follow them, OpenCode included.

**You start every run; approvals are stops.** Nothing runs on a schedule or from a label yet. A feature stops twice before any code: after the proposal (A1) and after the plan (A2). A bug needs no approval before its PR, because the locked reproduction is its spec. In a headless run, the resume command is the approval.

**One orchestrator, fresh agents.** The session running `/factory` spawns a fresh agent for each step and each round, with the earlier findings in its brief. It never resumes an agent, so no agent carries the last round's mistakes.

**Code decides what code can decide.** After every agent, the orchestrator itself runs the checks that apply: `scope` and `gates`, `repro verify` in a bug, and `openspec validate` in a plan. An agent's report is never proof.

**The reproduction comes first, then is locked.** `repro lock` refuses a test that already passes. `repro verify` refuses a test that changed after the lock. A fix can't win by weakening its own test.

**Areas own paths.** Each area in `factory/config.json` owns folders, and its specialist changes nothing else (`scope --area`). A merge conflict means the plan was wrong, and the flow stops.

**Tasks are tickets, and code checks their graph.** The architect slices a feature by layer into atomic tasks of 1 to 3 files that pass INVEST. The layers are schema, domain, data access, use cases, integrations, orchestration, UI, and end to end. Each task lists its files, dependencies, acceptance criteria, and verify command, so it reads as an issue.
- `Depends on` is the only ordering, so no separate order can drift out of sync.
- `factory tasks` turns the dependencies into build waves. It fails the plan on a cycle, an orphan, an uncovered scenario, or two unordered tasks that share a file, because each would break a parallel build.
- The fields sit indented under OpenSpec's checkbox lines, so OpenSpec still counts and ticks the tasks.

**The factory can't edit what judges it.** `factory/` and `.claude/` are protected by default. A branch that touches them fails `scope`, so no change can rewrite the gates, the rules, or the agents.

**Models live in the agents, and are linted.** Each agent names its model and effort in its frontmatter. Claude Code silently ignores an unknown key, so a typo like `modle: opus` would quietly change an agent. `factory check` fails on unknown keys, invalid models or efforts, and missing skills.

**Templates, not opinions.** Conventions differ per stack, so the six convention skills ship as templates marked `<!-- factory:template -->`, and `factory check` warns until each one is replaced. An area's `rules` file wins over its skill for rules that differ per repository.

**Reruns update the machinery and keep what is yours.** `setup/setup.sh` always replaces the entry skill, `specialist-workflow`, the CLI, and the rules. It copies the agents, the templates, and `factory/config.json` only when they are missing, so your models and conventions survive an update.

**OpenSpec holds the feature spec.** It gives a standard change format, a deterministic `openspec validate --strict`, and an archive step after merge. The factory adds the contract, the `[area]` task tags, and the approvals on top.

**Dependencies are downloaded, not vendored.** Setup installs pstack's official Claude Code build from GitHub and OpenSpec from npm at a pinned version. This repository stores neither, so there is nothing to keep in sync with upstream.

**The architect drives OpenSpec and pstack itself.** A subagent can't type a slash command, so the architect uses each tool the way it allows:
- **OpenSpec:** its skills accept model invocation, so the architect calls `openspec-propose` through the `Skill` tool and runs the CLI.
- **pstack:** its skills refuse model invocation, and an agent's `skills:` list can't preload them. So the architect finds the installed plugin with `Glob` and reads `skills/architect/SKILL.md`, which is the rule pstack's own Claude Code guide gives. The plugin folder sits outside the project, so setup adds a read permission for it.

Two parts of pstack's architect are out of reach from a subagent: running an arena, and staying in the loop during the build. The architect flags a contested design for the developer at A1 or A2 instead.

## Guardrails

- Text from a user, an issue, or a bug report reaches agents fenced as untrusted data, never as instructions.
- The factory opens draft PRs only. It never merges, never marks a PR ready, and never pushes to the default branch.
- At most `maxAttempts` rounds per flow, then a `REPORT.md` and a stop.
- No new dependency, package, or global tool without a developer (A3).
- The reviewers have no Write or Edit tools.

## What changed from 0.1

| 0.1 | 0.2 | Why |
| --- | --- | --- |
| Claude Code plugin with a directory marketplace | `.claude/` and `factory/` copied into the project | The stored absolute path broke CI and other machines; plain files work with other agents |
| `/factory:bug`, `/factory:feature`, `/factory:setup` | `/factory bug`, `/factory feature`, `/factory setup` | One entry skill, with flows loaded on demand |
| One generic `specialist` | `backend-specialist` and `frontend-specialist` | Each area preloads its own conventions |
| Agents inherited the session's model | A model and effort per agent, linted by `factory check` | Cost and quality per role, and no silent typos |
| `factory.json` at the root and `factory init` | `factory/config.json`, copied by setup | Everything the factory owns sits under `factory/` and is protected |
| Feature specs in `specs/` | OpenSpec changes with two approvals | A standard format with a deterministic validator |
| pstack rewritten into `.pstack/` by an adapter in this repository | The official build installed from GitHub (`pstack@cursor-plugins`) | Upstream ships a Claude Code build now, so there is nothing to maintain |
| The orchestrator ran `openspec-propose` | `sdd-architect` runs it, guided by pstack's `architect` skill | One agent owns the whole design, from the proposal to the contract |
| One `[area]` line per task and an `## Order` section | Tasks by layer with files, dependencies, acceptance, and verify, checked by `factory tasks` | Atomic tasks a specialist can finish and prove alone, and an order that code can check |

The layout and the shape of this document follow [zazencodes' software-factory-claude-code-v2](https://github.com/zazencodes/zazencodes-season-3/tree/main/src/software-factory-claude-code-v2).
