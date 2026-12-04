import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { frontmatter, listAgents, lintAgent } from "./agents.mjs";

export const ENTRY = "dispatcher_agent";
// A workflow whose agent is `area` runs on each area's own agent, with that agent's model.
export const AREA = "area";
const KEYS = new Set(["description", "agent", "model", "effort", "subtask"]);
const REFERENCE = /\.claude\/workflows\/([\w-]+)\.md/g;

const workflowsDir = (root) => join(root, ".claude", "workflows");
const read = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");

function lintWorkflow(root, name) {
  const text = read(join(workflowsDir(root), `${name}.md`));
  const fields = frontmatter(text);
  if (!fields) return { name, problems: ["no frontmatter"] };

  const problems = [];
  for (const key of Object.keys(fields)) if (!KEYS.has(key)) problems.push(`unknown frontmatter key "${key}"`);
  if (!fields.description) problems.push("no description");
  if (!/```mermaid\n/.test(text)) problems.push("no mermaid diagram");
  const { agent, model, effort, subtask } = fields;
  if (!agent) problems.push("no agent");
  else if (agent === AREA) {
    if (model !== undefined || effort !== undefined) problems.push(`agent "${AREA}" runs on each area's agent, so it names no model or effort`);
  } else {
    const a = lintAgent(root, agent);
    if (!a.file) problems.push(`agent "${agent}" has no file in .claude/agents/`);
    else {
      if (model !== a.model) problems.push(`model "${model ?? "(none)"}" differs from ${agent}'s "${a.model}"`);
      if ((effort ?? null) !== a.effort) problems.push(`effort "${effort ?? "(none)"}" differs from ${agent}'s "${a.effort ?? "(none)"}"`);
    }
  }
  const want = agent === ENTRY ? "false" : "true";
  if (subtask !== want) problems.push(`subtask must be ${want}: ${agent === ENTRY ? "the dispatcher runs as the main session" : "every other agent is spawned by the dispatcher"}`);
  return { name, agent: agent ?? null, model: model ?? null, effort: effort ?? null, problems };
}

export function lintWorkflows(root, { flowAgents, areaAgents }) {
  const dir = workflowsDir(root);
  const names = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort() : [];
  const workflows = names.map((name) => lintWorkflow(root, name));
  const problems = [];

  const runners = new Set(workflows.map((w) => w.agent));
  for (const agent of flowAgents) if (!runners.has(agent)) problems.push(`no workflow in .claude/workflows/ runs ${agent}`);
  if (areaAgents.length && !runners.has(AREA)) problems.push(`no workflow with agent "${AREA}" for the area agents`);

  // Every `.claude/workflows/<name>.md` an agent or a workflow points to exists.
  const sources = [
    ...listAgents(root).map((a) => [`.claude/agents/${a}.md`, join(root, ".claude", "agents", `${a}.md`)]),
    ...names.map((w) => [`.claude/workflows/${w}.md`, join(dir, `${w}.md`)]),
  ];
  for (const [label, file] of sources) {
    for (const [, ref] of read(file).matchAll(REFERENCE)) if (!names.includes(ref)) problems.push(`${label} points to .claude/workflows/${ref}.md, which does not exist`);
  }

  // The dispatcher may spawn only the agents listed in its Agent(...) tool, so it must list every one it spawns.
  const entry = lintAgent(root, ENTRY);
  if (entry.file) {
    const allowed = entry.tools?.match(/Agent\(([^)]*)\)/)?.[1].split(",").map((s) => s.trim()) ?? [];
    const missing = [...new Set([...flowAgents.filter((a) => a !== ENTRY), ...areaAgents])].filter((a) => !allowed.includes(a));
    if (missing.length) problems.push(`${ENTRY} cannot spawn ${missing.join(", ")}; add them to Agent(...) in its tools`);
  }
  return { ok: problems.length === 0 && workflows.every((w) => w.problems.length === 0), workflows, problems };
}
