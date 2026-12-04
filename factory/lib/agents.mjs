import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const TEMPLATE_MARKER = "<!-- factory:template -->";

// Claude Code ignores unknown frontmatter keys without a warning, so a typo silently changes an agent.
const KEYS = new Set(["name", "description", "tools", "model", "effort", "skills"]);
const MODELS = new Set(["opus", "sonnet", "haiku", "fable", "inherit"]);
const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);

const agentsDir = (root) => join(root, ".claude", "agents");
const skillsDir = (root) => join(root, ".claude", "skills");

// The subset of YAML the factory's agent and workflow files use: `key: value` and `key:` followed by `  - item` lines.
export function frontmatter(text) {
  const block = text.replaceAll("\r\n", "\n").match(/^---\n([\s\S]*?)\n---/)?.[1];
  if (block === undefined) return null;
  const fields = {};
  let list = null;
  for (const line of block.split("\n")) {
    const item = line.match(/^\s+-\s+(.+)$/);
    if (item && list) { list.push(item[1].trim()); continue; }
    const pair = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!pair) continue;
    list = null;
    if (pair[2] === "") fields[pair[1]] = list = [];
    else fields[pair[1]] = pair[2].trim();
  }
  return fields;
}

export function lintAgent(root, name) {
  const file = join(agentsDir(root), `${name}.md`);
  if (!existsSync(file)) return { name, file: null, problems: [`no agent file .claude/agents/${name}.md`] };
  const fields = frontmatter(readFileSync(file, "utf8"));
  if (!fields) return { name, file, problems: ["no frontmatter"] };

  const problems = [];
  for (const key of Object.keys(fields)) if (!KEYS.has(key)) problems.push(`unknown frontmatter key "${key}"`);
  if (fields.name !== name) problems.push(`name "${fields.name}" does not match the file name`);
  if (!fields.description) problems.push("no description");
  if (!fields.model) problems.push("no model; every factory agent names its model");
  else if (!MODELS.has(fields.model) && !/^claude-[a-z0-9-]+$/.test(fields.model)) problems.push(`model "${fields.model}" is not opus, sonnet, haiku, fable, inherit, or a claude-* id`);
  if (fields.effort !== undefined && !EFFORTS.has(fields.effort)) problems.push(`effort "${fields.effort}" is not one of ${[...EFFORTS].join(", ")}`);
  for (const skill of [fields.skills ?? []].flat()) {
    if (!existsSync(join(skillsDir(root), skill, "SKILL.md"))) problems.push(`skill "${skill}" not found in .claude/skills/`);
  }
  return { name, file, model: fields.model, effort: fields.effort ?? null, tools: fields.tools ?? null, skills: [fields.skills ?? []].flat(), problems };
}

export function listAgents(root) {
  return existsSync(agentsDir(root)) ? readdirSync(agentsDir(root)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)) : [];
}

// Skills still holding the shipped placeholder text.
export function templateSkills(root) {
  if (!existsSync(skillsDir(root))) return [];
  return readdirSync(skillsDir(root)).filter((name) => {
    const file = join(skillsDir(root), name, "SKILL.md");
    return existsSync(file) && readFileSync(file, "utf8").includes(TEMPLATE_MARKER);
  });
}
