import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { frontmatter } from "./agents.mjs";

const GATE = /(?:factory\.mjs|\bfactory)\s+(check|gates|scope|tasks|repro(?:\s+(?:lock|verify))?)\b|openspec(?:\.js)?\s+(validate)\b/;
// Relative prices of the token types, used only to split a model's real cost between agents.
const WEIGHT = { input: 1, output: 5, cacheRead: 0.1, cacheWrite5m: 1.25, cacheWrite1h: 2 };
const MAX_TEXT = 20_000;

const clip = (s, max = MAX_TEXT) => (s.length > max ? `${s.slice(0, max)}\n… (${s.length - max} more characters)` : s);
const stripReminders = (s) => s.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
const textOf = (content) => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((c) => (c.type === "text" ? c.text : typeof c.content === "string" ? c.content : textOf(c.content))).filter(Boolean).join("\n");
};

// Absolute paths under the project read better relative to it.
function relativizer(root) {
  const forms = [...new Set([root, root.replaceAll("\\", "/")])].map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(?:${forms.join("|")})[\\\\/]?`, "gi");
  return (text) => text.replace(re, "");
}

function toolSummary(name, input = {}) {
  if (name === "Bash") return input.command ?? "";
  if (name === "Agent" || name === "Task") return `${input.subagent_type ?? "agent"}: ${input.description ?? ""}`;
  if (name === "Skill") return input.skill ?? "";
  if (input.file_path) return input.file_path;
  if (input.pattern) return input.pattern;
  return JSON.stringify(input).slice(0, 160);
}

// One agent's view of its own transcript: prompts, tool calls with results, gates, edits, tokens, and its last words.
function readAgent(records, rel = (t) => t) {
  const results = new Map();
  for (const r of records) {
    if (r.type !== "user" || !Array.isArray(r.message?.content)) continue;
    for (const c of r.message.content) if (c.type === "tool_result") results.set(c.tool_use_id, { text: textOf(c.content), error: c.is_error === true, t: r.timestamp });
  }

  const prompts = [], events = [], gates = [], edits = [], spawns = [], usage = {}, seen = new Set();
  let model = null, effort = null, output = "";
  for (const r of records) {
    const t = r.timestamp;
    if (r.type === "user" && !r.toolUseResult) {
      const text = stripReminders(textOf(r.message?.content));
      if (text && !(Array.isArray(r.message?.content) && r.message.content.some((c) => c.type === "tool_result"))) {
        prompts.push({ t, kind: text.startsWith("<task-notification>") ? "notification" : "prompt", text: clip(text) });
      }
    }
    if (r.type !== "assistant") continue;
    const m = r.message ?? {};
    model = m.model ?? model;
    effort = r.effort ?? effort;
    if (m.id && m.usage && !seen.has(m.id)) {
      seen.add(m.id);
      const u = m.usage, k = (usage[m.model] ??= { messages: 0, input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 });
      k.messages += 1;
      k.input += u.input_tokens ?? 0;
      k.output += u.output_tokens ?? 0;
      k.cacheRead += u.cache_read_input_tokens ?? 0;
      const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
      k.cacheWrite1h += w1h;
      k.cacheWrite5m += (u.cache_creation_input_tokens ?? 0) - w1h;
    }
    for (const c of m.content ?? []) {
      if (c.type === "text" && c.text.trim()) output = c.text;
      if (c.type !== "tool_use") continue;
      const res = results.get(c.id);
      const event = { t, kind: "tool", tool: c.name, text: rel(toolSummary(c.name, c.input)), ok: res ? !res.error : null };
      if (c.name === "Agent" || c.name === "Task") { event.kind = "spawn"; spawns.push({ id: c.id, t, input: c.input ?? {} }); }
      if (c.name === "Write" || c.name === "Edit" || c.name === "MultiEdit") {
        event.kind = "edit";
        const changes = c.name === "Write" ? [{ old: "", new: c.input.content ?? "" }]
          : c.name === "Edit" ? [{ old: c.input.old_string ?? "", new: c.input.new_string ?? "" }]
          : (c.input.edits ?? []).map((e) => ({ old: e.old_string ?? "", new: e.new_string ?? "" }));
        edits.push({ t, tool: c.name, file: rel(c.input.file_path ?? "?"), changes, ok: res ? !res.error : null });
      }
      const gate = c.name === "Bash" && (c.input?.command ?? "").match(GATE);
      if (gate) {
        event.kind = "gate";
        gates.push({ t, name: gate[1] ? `factory ${gate[1].replace(/\s+/g, " ")}` : `openspec ${gate[2]}`, command: rel(c.input.command), ok: res ? !res.error : null, output: clip(res?.text ?? "(no result)", 6000) });
      }
      events.push(event);
    }
  }
  const times = records.map((r) => r.timestamp).filter(Boolean).sort();
  return { prompts, events, gates, edits, spawns, usage, model, effort, output: clip(output), start: times[0] ?? null, end: times.at(-1) ?? null };
}

function agentConfig(root, name) {
  if (!name) return null;
  const file = join(root, ".claude", "agents", `${name}.md`);
  if (!existsSync(file)) return { name, file: null };
  const text = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  const dir = join(root, ".claude", "workflows");
  const workflows = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".md")).filter((f) => {
    const a = frontmatter(readFileSync(join(dir, f), "utf8"))?.agent;
    return a === name || (a === "area" && /-specialist$/.test(name));
  }) : [];
  return { name, file: `.claude/agents/${name}.md`, fields: frontmatter(text) ?? {}, body: text.replace(/^---\n[\s\S]*?\n---\n?/, "").trim(), workflows };
}

// Split each model's real session cost between agents in proportion to their weighted tokens.
function priceAgents(agents, cost) {
  const models = cost?.modelUsage ?? {};
  const weight = (u) => Object.entries(WEIGHT).reduce((s, [k, w]) => s + (u[k] ?? 0) * w, 0);
  const totals = {};
  for (const a of agents) for (const [m, u] of Object.entries(a.usage)) totals[m] = (totals[m] ?? 0) + weight(u);
  for (const a of agents) {
    let sum = 0, known = Boolean(cost);
    for (const [m, u] of Object.entries(a.usage)) {
      const usd = models[m]?.costUSD;
      if (usd === undefined || !totals[m]) { known = false; continue; }
      u.costUSD = (usd * weight(u)) / totals[m];
      sum += u.costUSD;
    }
    a.costUSD = known ? sum : null;
  }
}

export function buildAudit(root, session) {
  const entryName = session.agentSetting;
  const rel = relativizer(root);
  const main = readAgent(session.main, rel);
  const agents = [{ key: "main", name: entryName ?? "main session", role: entryName ? "entry" : "session", description: entryName ? "main session" : "plain session", intake: main.prompts.find((p) => p.kind === "prompt")?.text ?? "", config: agentConfig(root, entryName), ...main }];

  const bySpawn = new Map(main.spawns.map((s) => [s.id, s]));
  const subs = session.subagents.map((s) => ({ s, view: readAgent(s.records, rel) })).sort((a, b) => (a.view.start ?? "").localeCompare(b.view.start ?? ""));
  const count = {};
  for (const { s, view } of subs) {
    const spawn = bySpawn.get(s.meta.toolUseId);
    const name = s.meta.agentType ?? spawn?.input.subagent_type ?? "subagent";
    count[name] = (count[name] ?? 0) + 1;
    agents.push({
      key: `agent-${s.id}`, name, role: "subagent", n: count[name],
      description: spawn?.input.description ?? s.meta.description ?? "",
      intake: clip(spawn?.input.prompt ?? view.prompts[0]?.text ?? ""),
      config: agentConfig(root, name), ...view, finished: s.meta.finished === true,
      model: view.model ?? s.meta.pickedEffortModel ?? null,
    });
  }
  for (const a of agents.filter((x) => x.role === "subagent")) if (count[a.name] === 1) delete a.n;
  priceAgents(agents, session.cost);

  const times = agents.flatMap((a) => [a.start, a.end]).filter(Boolean).sort();
  return {
    sessionId: session.sessionId,
    transcript: session.file,
    branch: session.branch,
    entry: entryName,
    start: times[0] ?? null,
    end: times.at(-1) ?? null,
    cost: session.cost ? { usd: session.cost.totalCostUSD, linesAdded: session.cost.totalLinesAdded ?? 0, linesRemoved: session.cost.totalLinesRemoved ?? 0, unknown: session.cost.hasUnknownModelCost === true } : null,
    agents,
  };
}

// Where a run's report goes: .claude/work/<type>/<id>, from the factory branch it ran on.
export function runId(branch, sessionId) {
  const bug = branch?.match(/^factory\/bug-(.+)$/);
  if (bug) return { type: "bug", id: bug[1] };
  const feat = branch?.match(/^factory\/feat-(.+)$/);
  if (feat) return { type: "feature", id: feat[1] };
  return { type: "session", id: sessionId.slice(0, 8) };
}
