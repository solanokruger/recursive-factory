import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { matches } from "./scope.mjs";

// Task format, from the task-breakdown skill:
//   - [ ] T003 [backend] Title
//     - Description: ...
//     - Files: `a.cs`, `b.cs`
//     - Depends on: none | T001, T002
//     - Scenarios: Scenario name; Other scenario      (optional)
//     - Acceptance:
//       - verifiable behavior
//     - Verify: `command`
// Ids are T001, T002, ... Each task gets the folder factory/work/<run>/<id>-<title>.
const TASK = /^- \[([ xX])\] (T\d{3}) \[([\w-]+)\] (.+)$/;
const CHECKBOX = /^\s*- \[[ xX]\]/;
const FIELD = /^ {2}- ([A-Za-z][A-Za-z ]*):(.*)$/;
const ITEM = /^ {4,}- (.+)$/;
const FIELDS = { description: "description", files: "files", "depends on": "dependsOn", scenarios: "scenarios", acceptance: "acceptance", verify: "verify" };
const REQUIRED = ["description", "files", "dependsOn", "acceptance", "verify"];
export const MAX_FILES = 5;
export const TARGET_FILES = 3;
export const MAX_TASKS = 15;

const list = (value, sep) => value.split(sep).map((s) => s.trim().replace(/^`|`$/g, "").trim()).filter(Boolean);
const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");

function parseTasks(text, errors) {
  const tasks = [];
  let task = null, field = null;
  text.split(/\r?\n/).forEach((line, i) => {
    const n = i + 1;
    const head = line.match(TASK);
    if (head) {
      const [, mark, id, area, title] = head;
      task = { id, area, title: title.trim(), done: mark !== " ", line: n, fields: {} };
      tasks.push(task);
      field = null;
      return;
    }
    if (CHECKBOX.test(line)) {
      errors.push(`line ${n}: not a task line; write "- [ ] T<nnn> [<area>] <title>" at column 0, ids T001, T002, ...`);
      task = null;
      return;
    }
    if (!task) return;
    const f = line.match(FIELD);
    if (f) {
      const key = FIELDS[norm(f[1])];
      if (!key) { errors.push(`line ${n}: task ${task.id} has an unknown field "${f[1].trim()}"`); field = null; return; }
      if (key in task.fields) errors.push(`line ${n}: task ${task.id} repeats the field "${f[1].trim()}"`);
      task.fields[key] = key === "acceptance" ? (f[2].trim() ? [f[2].trim()] : []) : f[2].trim();
      field = key;
      return;
    }
    const item = line.match(ITEM);
    if (item && field === "acceptance") { task.fields.acceptance.push(item[1].trim()); return; }
    if (line.trim() === "") return;
    if (line.startsWith("#")) { task = null; field = null; return; }
    errors.push(`line ${n}: task ${task.id} has a line that is not one of its fields`);
  });
  return tasks.map(({ fields, ...t }) => ({
    ...t,
    description: fields.description ?? "",
    files: list(fields.files ?? "", ",").map((f) => f.replace(/\\/g, "/").replace(/^\.\//, "")),
    dependsOn: /^none$/i.test(fields.dependsOn ?? "") ? [] : list(fields.dependsOn ?? "", ","),
    scenarios: list(fields.scenarios ?? "", ";"),
    acceptance: fields.acceptance ?? [],
    verify: (fields.verify ?? "").replace(/^`|`$/g, "").trim(),
    missing: REQUIRED.filter((k) => !(k in fields)),
  }));
}

function specScenarios(dir) {
  const found = [];
  const walk = (d) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".md")) {
        for (const m of readFileSync(p, "utf8").matchAll(/^#{2,6} Scenario:(.+)$/gm)) found.push(m[1].trim());
      }
    }
  };
  walk(join(dir, "specs"));
  return [...new Set(found)];
}

// Kahn's algorithm in levels: each wave holds tasks whose dependencies all sit in earlier waves.
function waves(tasks) {
  const left = new Map(tasks.map((t) => [t.id, new Set(t.dependsOn.filter((d) => tasks.some((o) => o.id === d)))]));
  const out = [];
  while (left.size) {
    const ready = [...left].filter(([, deps]) => deps.size === 0).map(([id]) => id);
    if (!ready.length) return { waves: out, cycle: [...left.keys()] };
    out.push(ready);
    for (const id of ready) left.delete(id);
    for (const deps of left.values()) ready.forEach((id) => deps.delete(id));
  }
  return { waves: out, cycle: [] };
}

const LABEL = Object.fromEntries(Object.entries(FIELDS).map(([label, key]) => [key, label]));

function checkTask(t, config, ids, errors, warnings) {
  const at = `line ${t.line}: task ${t.id}`;
  if (t.missing.length) errors.push(`${at} is missing ${t.missing.map((k) => LABEL[k]).join(", ")}`);
  const area = config.areas[t.area];
  if (!area) errors.push(`${at} names unknown area [${t.area}]. Known: ${Object.keys(config.areas).join(", ")}`);
  if (!t.files.length && !t.missing.includes("files")) errors.push(`${at} lists no files`);
  if (t.files.length > MAX_FILES) errors.push(`${at} touches ${t.files.length} files, more than ${MAX_FILES}; split domain logic from interface wiring`);
  else if (t.files.length > TARGET_FILES) warnings.push(`${at} touches ${t.files.length} files; aim for ${TARGET_FILES} or fewer`);
  for (const f of t.files) {
    if (config.protected.some((p) => matches(f, p))) errors.push(`${at} changes protected path ${f}`);
    else if (area && !area.paths.some((p) => matches(f, p))) errors.push(`${at} changes ${f}, outside area ${t.area}`);
  }
  if (!t.missing.includes("verify") && !t.verify) errors.push(`${at} has an empty verify command`);
  if (!t.missing.includes("acceptance") && !t.acceptance.length) errors.push(`${at} has no acceptance criteria`);
  for (const d of t.dependsOn) {
    if (d === t.id) errors.push(`${at} depends on itself`);
    else if (!ids.has(d)) errors.push(`${at} depends on unknown task ${d}`);
  }
}

// Two tasks that share a file must be ordered, or their parallel worktrees would conflict. Needs an acyclic graph.
function checkSharedFiles(tasks, ids, errors) {
  const ancestors = new Map();
  const above = (id) => {
    if (!ancestors.has(id)) {
      const deps = ids.get(id).dependsOn.filter((d) => ids.has(d) && d !== id);
      ancestors.set(id, new Set(deps.flatMap((d) => [d, ...above(d)])));
    }
    return ancestors.get(id);
  };
  for (const [i, a] of tasks.entries()) {
    for (const b of tasks.slice(i + 1)) {
      const shared = a.files.filter((f) => b.files.includes(f));
      if (shared.length && !above(a.id).has(b.id) && !above(b.id).has(a.id)) {
        errors.push(`tasks ${a.id} and ${b.id} both change ${shared.join(", ")} but neither depends on the other`);
      }
    }
  }
}

// Every scenario is named by a task, every named scenario exists, and every task feeds a scenario or another task.
function checkScenarios(tasks, scenarios, errors) {
  const known = new Set(scenarios.map(norm));
  const named = new Set(tasks.flatMap((t) => t.scenarios.map(norm)));
  for (const t of tasks) {
    for (const s of t.scenarios) if (!known.has(norm(s))) errors.push(`line ${t.line}: task ${t.id} names scenario "${s}", which no spec defines`);
    if (!t.scenarios.length && !tasks.some((o) => o.dependsOn.includes(t.id))) {
      errors.push(`line ${t.line}: task ${t.id} is an orphan: it names no scenario and no task depends on it`);
    }
  }
  const uncovered = scenarios.filter((s) => !named.has(norm(s)));
  for (const s of uncovered) errors.push(`scenario "${s}" is named by no task`);
  return uncovered;
}

export function checkTasks(config, change) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(change ?? "")) throw new Error(`invalid change name: ${change ?? "(none)"}`);
  const dir = join(config.root, "openspec", "changes", change);
  const file = join(dir, "tasks.md");
  if (!existsSync(file)) throw new Error(`no openspec/changes/${change}/tasks.md`);

  const errors = [], warnings = [];
  const tasks = parseTasks(readFileSync(file, "utf8"), errors);
  if (!tasks.length) errors.push("tasks.md has no task lines");
  const ids = new Map();
  for (const t of tasks) {
    if (ids.has(t.id)) errors.push(`line ${t.line}: task ${t.id} reuses the id of line ${ids.get(t.id).line}`);
    else ids.set(t.id, t);
  }
  for (const t of tasks) checkTask(t, config, ids, errors, warnings);
  if (tasks.length > MAX_TASKS) warnings.push(`${tasks.length} tasks, more than ${MAX_TASKS}; group them into phases, or split the change`);

  const order = waves(tasks);
  if (order.cycle.length) errors.push(`dependency cycle among tasks ${order.cycle.join(", ")}`);
  else checkSharedFiles(tasks, ids, errors);

  const scenarios = specScenarios(dir);
  const uncovered = checkScenarios(tasks, scenarios, errors);

  return {
    ok: errors.length === 0,
    change,
    file: `openspec/changes/${change}/tasks.md`,
    tasks: tasks.map(({ missing, ...t }) => t),
    waves: order.waves,
    scenarios: { total: scenarios.length, uncovered },
    errors,
    warnings,
  };
}
