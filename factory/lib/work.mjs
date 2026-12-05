import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { WORK_DIR } from "./config.mjs";
import { PALETTE, THEME, TOGGLE } from "./report.mjs";
import { checkTasks } from "./tasks.mjs";

// A run's folder, factory/work/<feat|fix>/<issue id>-<issue title>/:
//   report.html          the audit, rewritten by Claude Code's hooks
//   spec/                a copy of the OpenSpec change
//   T001-<title>/        one folder per task: task.md, and the evidence the dispatcher saves for it
//   task-registry.html   every task's pipeline: pending, implementation, done
// A task is done when tasks.md ticks it, in implementation once the dispatcher starts it, and pending before that.
export const STATUSES = ["pending", "implementation", "done"];
const STARTED = "started";
const REFRESH = 30;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Lowercase kebab case, accents dropped, at most five words: "Cancelar pedido pago" -> "cancelar-pedido-pago".
export function slug(title, words = 5) {
  return title.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, words).join("-") || "task";
}

// The run the current branch belongs to: feat/<id> or fix/<id>.
export function currentRun(root) {
  const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const m = branch.match(/^(feat|fix)\/([a-z0-9][a-z0-9-]*)$/);
  if (!m) throw new Error(`branch ${branch} is not feat/<issue id>-<issue title> or fix/<issue id>-<issue title>; pass --type and --id`);
  return { type: m[1], id: m[2] };
}

function tick(file, ids) {
  let text = readFileSync(file, "utf8");
  for (const id of ids) {
    const open = new RegExp(`^- \\[ \\] ${id} `, "m");
    if (open.test(text)) text = text.replace(open, `- [x] ${id} `);
    else if (!new RegExp(`^- \\[[xX]\\] ${id} `, "m").test(text)) throw new Error(`tasks.md has no task ${id}`);
  }
  writeFileSync(file, text);
}

function taskMarkdown(t, change) {
  const list = (xs) => (xs.length ? xs.join(", ") : "none");
  return [
    `# ${t.id} ${t.title}`,
    "",
    `- Area: ${t.area}`,
    `- Change: openspec/changes/${change}/ (copied to ../spec/)`,
    `- Wave: ${t.wave}`,
    `- Depends on: ${list(t.dependsOn)}`,
    `- Files: ${list(t.files.map((f) => `\`${f}\``))}`,
    `- Scenarios: ${t.scenarios.length ? t.scenarios.join("; ") : "none"}`,
    `- Verify: \`${t.verify}\``,
    "",
    "## Description",
    "",
    t.description,
    "",
    "## Acceptance",
    "",
    ...t.acceptance.map((a) => `- ${a}`),
    "",
  ].join("\n");
}

// Refresh the run's folder from openspec/changes/<id>/. --start marks tasks in implementation; --done ticks them in tasks.md.
export function syncWork(config, { type, id, start = [], done = [] }) {
  const dir = join(config.root, WORK_DIR, type, id);
  const changeDir = join(config.root, "openspec", "changes", id);
  const tasksFile = join(changeDir, "tasks.md");
  mkdirSync(dir, { recursive: true });
  if (!existsSync(tasksFile)) {
    if (start.length || done.length) throw new Error(`no openspec/changes/${id}/tasks.md; propose the change first`);
    return { ok: true, dir, change: null, registry: null, tasks: [], waves: [], errors: [] };
  }
  if (done.length) tick(tasksFile, done);
  const result = checkTasks(config, id);
  const unknown = start.filter((s) => !result.tasks.some((t) => t.id === s));
  if (unknown.length) throw new Error(`tasks.md has no task ${unknown.join(", ")}`);

  rmSync(join(dir, "spec"), { recursive: true, force: true });
  cpSync(changeDir, join(dir, "spec"), { recursive: true });
  // Right after openspec-propose, tasks.md holds OpenSpec's own checklist, not T001 tasks yet: copy the spec, no registry.
  if (!result.tasks.length) return { ok: true, dir, change: id, registry: null, tasks: [], waves: [], errors: [] };

  const wave = new Map(result.waves.flatMap((ids, i) => ids.map((t) => [t, i + 1])));
  const existing = readdirSync(dir);
  const tasks = result.tasks.map((t) => {
    const folder = `${t.id}-${slug(t.title)}`;
    const renamed = existing.find((n) => n.startsWith(`${t.id}-`) && n !== folder);
    if (renamed && !existsSync(join(dir, folder))) renameSync(join(dir, renamed), join(dir, folder));
    mkdirSync(join(dir, folder), { recursive: true });
    const task = { ...t, wave: wave.get(t.id) ?? null };
    writeFileSync(join(dir, folder, "task.md"), taskMarkdown(task, id));
    const marker = join(dir, folder, STARTED);
    if (start.includes(t.id) && !existsSync(marker)) writeFileSync(marker, `${new Date().toISOString()}\n`);
    const started = existsSync(marker) ? readFileSync(marker, "utf8").trim() : null;
    const status = t.done ? "done" : started ? "implementation" : "pending";
    return { id: t.id, folder, title: t.title, area: t.area, wave: task.wave, dependsOn: t.dependsOn, files: t.files, verify: t.verify, started, status };
  });

  const registry = join(dir, "task-registry.html");
  writeFileSync(registry, renderRegistry({ type, id, tasks, waves: result.waves, errors: result.errors }));
  return { ok: result.ok, dir, change: id, registry, tasks, waves: result.waves, errors: result.errors };
}

const CSS = `${PALETTE}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: var(--bg); color: var(--fg); font: 13px/1.5 -apple-system, "Segoe UI", Inter, sans-serif; padding-bottom: 48px; }
code, .mono { font-family: ui-monospace, "IBM Plex Mono", Consolas, monospace; font-size: 12px; }
a { color: var(--accent); text-decoration: none; } a:hover { text-decoration: underline; }
.topbar { display: flex; justify-content: space-between; align-items: center; padding: 14px 28px 6px; font-size: 12px; color: var(--muted); }
.topbar b, .topbar i { color: var(--fg); font-weight: 600; font-style: normal; }
.theme { margin-left: 14px; background: none; border: 1px solid var(--line); border-radius: 4px; color: var(--muted); padding: 1px 8px; font: inherit; cursor: pointer; }
.theme:hover { color: var(--fg); }
.head { padding: 4px 28px 18px; border-bottom: 1px solid var(--line); }
.head h1 { font-size: 15px; font-weight: 600; margin-bottom: 8px; }
.counts { display: flex; flex-wrap: wrap; gap: 4px 20px; font-size: 12px; color: var(--muted); }
.counts b { color: var(--fg); font-weight: 600; margin-right: 4px; }
.bar { display: flex; height: 4px; border-radius: 2px; overflow: hidden; background: var(--line); margin-top: 10px; max-width: 520px; }
.bar .done { background: var(--ok); } .bar .implementation { background: var(--accent); }
.wave { margin: 22px 28px 0; }
.wave h2 { font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; margin-bottom: 6px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
td { padding: 8px 12px 8px 0; border-top: 1px solid var(--line); vertical-align: top; }
td.task { width: 34%; } td.task .t { font-weight: 500; } td.task small { display: block; color: var(--muted); }
td.area { width: 9%; color: var(--muted); } td.flow { width: 31%; }
.pipe { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
.pipe i { color: var(--line); font-style: normal; }
.step { font-size: 11.5px; padding: 0 8px; border: 1px solid var(--line); border-radius: 10px; color: var(--muted); }
.step.past { color: var(--ok); border-color: transparent; }
.step.now { font-weight: 600; color: var(--fg); border-color: var(--muted); }
.step.now.implementation { color: var(--accent); border-color: var(--accent); }
.step.now.done { color: var(--ok); border-color: var(--ok); }
.meta { color: var(--muted); font-size: 12px; }
.errors { margin: 18px 28px 0; color: var(--bad); font-size: 12px; }
.foot { margin: 24px 28px 0; color: var(--muted); font-size: 11px; }
`;

function pipeline(status) {
  const at = STATUSES.indexOf(status);
  return `<span class="pipe">${STATUSES.map((s, i) => `<span class="step ${i < at ? "past" : i === at ? `now ${s}` : ""}">${i < at ? "✓ " : ""}${s}</span>`).join("<i>›</i>")}</span>`;
}

export function renderRegistry({ type, id, tasks, waves, errors }) {
  const count = Object.fromEntries(STATUSES.map((s) => [s, tasks.filter((t) => t.status === s).length]));
  const live = count.done < tasks.length;
  const pct = (n) => (tasks.length ? (n / tasks.length) * 100 : 0).toFixed(2);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const row = (t) => `<tr data-status="${t.status}">
<td class="task"><span class="mono">${esc(t.id)}</span> <span class="t">${esc(t.title)}</span><small><a href="${esc(t.folder)}/task.md">${esc(t.folder)}/</a>${t.started ? ` · started ${esc(new Date(t.started).toLocaleString("en-GB"))}` : ""}</small></td>
<td class="area">${esc(t.area)}</td>
<td class="flow">${pipeline(t.status)}</td>
<td class="meta">depends on ${t.dependsOn.length ? t.dependsOn.map(esc).join(", ") : "none"}<br><code>${esc(t.verify)}</code></td>
</tr>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">${live ? `<meta http-equiv="refresh" content="${REFRESH}">` : ""}<title>Task registry · ${esc(type)}/${esc(id)}</title>
<script>${THEME}</script><style>${CSS}</style></head><body>
<div class="topbar"><span><b>recursive-factory</b> › task registry › <i>${esc(type)}/${esc(id)}</i></span>
<span>${live ? `refreshes every ${REFRESH}s` : "all done"}<button class="theme" id="theme" title="Switch between light and dark">◐ theme</button></span></div>
<div class="head"><h1>${esc(type)}/${esc(id)}</h1>
<div class="counts"><span><b>${tasks.length}</b>tasks</span><span><b>${waves.length}</b>waves</span>${STATUSES.slice().reverse().map((s) => `<span><b>${count[s]}</b>${s}</span>`).join("")}<span><a href="report.html">audit report</a> · <a href="spec/proposal.md">spec</a></span></div>
<div class="bar"><span class="done" style="width:${pct(count.done)}%"></span><span class="implementation" style="width:${pct(count.implementation)}%"></span></div></div>
${waves.map((ids, i) => `<div class="wave"><h2>Wave ${i + 1}</h2><table>${ids.map((t) => row(byId.get(t))).join("")}</table></div>`).join("\n")}
${errors.length ? `<div class="errors">factory tasks found problems:<br>${errors.map(esc).join("<br>")}</div>` : ""}
<p class="foot">Written by factory work from openspec/changes/${esc(id)}/tasks.md. A task is done when tasks.md ticks it, in implementation once the dispatcher starts it.</p>
<script>${TOGGLE}</script>
</body></html>
`;
}
