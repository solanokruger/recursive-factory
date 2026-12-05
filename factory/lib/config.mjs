import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const CONFIG_FILE = "factory/config.json";
// Each run's folder, factory/work/<feat|fix>/<issue id>-<issue title>: audit report, evidence, spec snapshot, task folders, registry.
// Gitignored, and never counted as a change by factory scope.
export const WORK_DIR = "factory/work";
// Paths no agent may change: the factory that judges the work, agent setup, CI, and secrets.
export const DEFAULT_PROTECTED = ["factory/", ".claude/", ".github/workflows/", "**/*.env", "**/.env*"];

export class ConfigError extends Error {
  constructor(file, problems) {
    super(`${file}:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.problems = problems;
  }
}

export function findConfig(from = process.cwd()) {
  let dir = resolve(from);
  for (;;) {
    const candidate = join(dir, CONFIG_FILE);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function loadConfig(file) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new ConfigError(file, [`not valid JSON: ${err.message}`]);
  }
  return { root: dirname(dirname(resolve(file))), ...parseConfig(raw, file) };
}

export function parseConfig(raw, file = CONFIG_FILE) {
  const problems = [];
  const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const str = (v) => typeof v === "string" && v.trim() !== "";
  const posInt = (v) => Number.isInteger(v) && v > 0;

  if (!isObject(raw)) throw new ConfigError(file, ["top level must be an object"]);
  if (!str(raw.name)) problems.push("name: required string");

  const maxAttempts = raw.maxAttempts ?? 3;
  if (!posInt(maxAttempts)) problems.push("maxAttempts: must be a positive integer");

  let app = null;
  if (raw.app !== undefined) {
    if (!isObject(raw.app)) problems.push("app: must be an object");
    else {
      if (!str(raw.app.start)) problems.push("app.start: required string");
      if (!str(raw.app.url)) problems.push("app.url: required string");
      const readyTimeoutSec = raw.app.readyTimeoutSec ?? 120;
      if (!posInt(readyTimeoutSec)) problems.push("app.readyTimeoutSec: must be a positive integer");
      app = { start: raw.app.start, url: raw.app.url, cwd: raw.app.cwd ?? ".", readyTimeoutSec };
    }
  }

  const areas = {};
  if (!isObject(raw.areas) || Object.keys(raw.areas).length === 0) {
    problems.push("areas: required object with at least one area");
  } else {
    for (const [name, area] of Object.entries(raw.areas)) {
      if (!isObject(area)) { problems.push(`areas.${name}: must be an object`); continue; }
      if (!Array.isArray(area.paths) || area.paths.length === 0 || !area.paths.every(str)) {
        problems.push(`areas.${name}.paths: required non-empty array of strings`);
      }
      if (!str(area.stack)) problems.push(`areas.${name}.stack: required string`);
      if (area.rules !== undefined && !str(area.rules)) problems.push(`areas.${name}.rules: must be a string path`);
      if (area.agent !== undefined && !str(area.agent)) problems.push(`areas.${name}.agent: must be a subagent type`);
      areas[name] = { paths: area.paths, stack: area.stack, rules: area.rules ?? null, agent: area.agent ?? `${name}-specialist` };
    }
  }

  const gates = {};
  if (!isObject(raw.gates) || Object.keys(raw.gates).length === 0) {
    problems.push("gates: required object with at least one gate");
  } else {
    for (const [name, gate] of Object.entries(raw.gates)) {
      if (!isObject(gate)) { problems.push(`gates.${name}: must be an object`); continue; }
      if (!str(gate.run)) problems.push(`gates.${name}.run: required string`);
      const timeoutSec = gate.timeoutSec ?? 600;
      if (!posInt(timeoutSec)) problems.push(`gates.${name}.timeoutSec: must be a positive integer`);
      const needsApp = gate.needsApp ?? false;
      if (typeof needsApp !== "boolean") problems.push(`gates.${name}.needsApp: must be a boolean`);
      if (needsApp && raw.app === undefined) problems.push(`gates.${name}.needsApp: true requires an app section`);
      gates[name] = { run: gate.run, cwd: gate.cwd ?? ".", timeoutSec, needsApp };
    }
  }

  const protectedPaths = raw.protected ?? DEFAULT_PROTECTED;
  if (!Array.isArray(protectedPaths) || !protectedPaths.every(str)) problems.push("protected: must be an array of path patterns");

  // The issue board, read by the MCP server in .claude/mcp/board/. The rest of the section belongs to its adapter.
  let board = null;
  if (raw.board !== undefined) {
    if (!isObject(raw.board)) problems.push("board: must be an object");
    else if (!/^[a-z0-9-]+$/.test(raw.board.adapter ?? "")) problems.push("board.adapter: required adapter name, such as github");
    else board = raw.board;
  }

  if (problems.length) throw new ConfigError(file, problems);
  return { name: raw.name, maxAttempts, app, areas, gates, protected: protectedPaths, board };
}
