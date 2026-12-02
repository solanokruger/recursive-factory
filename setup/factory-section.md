## Software factory

`/factory bug <report>` and `/factory feature <request>` run this project's spec-driven factory, `/factory setup` prepares it. The orchestrator is `.claude/skills/factory/SKILL.md`, the agents are in `.claude/agents/`, and the deterministic checks are `node factory/bin/factory.mjs` (`check`, `gates`, `scope`, `repro`), configured by `factory/config.json`. `factory/RULES.md` lists every rule and where a developer approves. Runtime state is in `.factory/` (gitignored). The factory opens draft PRs only and never merges.
