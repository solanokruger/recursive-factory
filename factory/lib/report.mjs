import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildAudit, runId } from "./audit.mjs";
import { findTranscript, loadSession } from "./transcript.mjs";
import { WORK_DIR } from "./config.mjs";

// Renders an audit (see audit.mjs) as one self-contained HTML dashboard: one lane per agent, one block per run,
// and a detail panel for the selected run. Every transcript string is escaped, because it can carry text
// from a bug report or an issue.
const SLOT = 30; // seconds per timeline grid line and per event window

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const secs = (a, b) => (Date.parse(b) - Date.parse(a)) / 1000;
const span = (s) => {
  if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)}s`;
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return r ? `${m}m ${String(r).padStart(2, "0")}s` : `${m}m`;
};
const axisLabel = (s) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${s % 60 ? `${s % 60}s` : ""}`);
const wall = (t) => new Date(t).toTimeString().slice(0, 8);
const usd = (n) => (n === null || n === undefined ? "n/a" : `$${n.toFixed(n < 1 ? 4 : 2)}`);
const kilo = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
const num = (n) => (n ?? 0).toLocaleString("en-US");
const label = (a) => `${a.name}${a.n ? ` #${a.n}` : ""}`;
const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;
const okPill = (ok) => (ok === null ? pill("files", "running") : ok ? pill("add", "pass") : pill("del", "fail"));
const tokensIn = (a) => Object.values(a.usage).reduce((s, u) => s + u.input + u.cacheRead + u.cacheWrite5m + u.cacheWrite1h, 0);
const tokensOut = (a) => Object.values(a.usage).reduce((s, u) => s + u.output, 0);

// The status an agent reported on its last `status:` or `verdict:` line, else whether it finished.
const GOOD = new Set(["done", "approve", "planned", "proposed", "success"]);
const WARN = new Set(["blocked"]);
function status(a, ended) {
  const said = a.output.match(/^(?:status|verdict):\s*([\w-]+)/m)?.[1]?.toLowerCase();
  if (said) return { text: said, cls: GOOD.has(said) ? "ok" : WARN.has(said) ? "warn" : "bad" };
  const done = a.role === "subagent" ? a.finished : ended;
  return done ? { text: "success", cls: "ok" } : { text: "running", cls: "run" };
}
const ICON = { ok: "✓", warn: "!", bad: "✗", run: "●" };

// The palette, the theme script, and its toggle are shared with the task registry (work.mjs).
export const PALETTE = `
:root { --bg: #fff; --fg: #1f2328; --muted: #6e7781; --line: #e6e8eb; --soft: #f6f8fa; --accent: #2563eb; --ok: #15803d; --warn: #d97706; --bad: #dc2626; --add: #e6ffec; --del: #ffebe9; color-scheme: light; }
:root[data-theme=dark] { --bg: #161616; --fg: #d4d4d4; --muted: #7d7d7d; --line: #2a2a2a; --soft: #1f1f1f; --accent: #7aa2f7; --ok: #73b87e; --warn: #e0a458; --bad: #e06060; --add: #73b87e1c; --del: #e060601c; color-scheme: dark; }`;

const CSS = `${PALETTE}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: var(--bg); color: var(--fg); font: 13px/1.5 -apple-system, "Segoe UI", Inter, sans-serif; }
.chip, .ev, .pre, .kv dd, .diff-table, table.costs, .axis span, .who .m, .blk .d { font-family: ui-monospace, "IBM Plex Mono", Consolas, monospace; }
.topbar { display: flex; justify-content: space-between; align-items: center; padding: 14px 28px 6px; font-size: 12px; color: var(--muted); }
.crumbs b, .crumbs i { color: var(--fg); font-weight: 600; font-style: normal; }
.live.on { color: var(--ok); }
.theme { margin-left: 14px; background: none; border: 1px solid var(--line); border-radius: 4px; color: var(--muted); padding: 1px 8px; font: inherit; cursor: pointer; }
.theme:hover { color: var(--fg); }
.metabar { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 20px; padding: 4px 28px 18px; border-bottom: 1px solid var(--line); }
.ask { flex-basis: 100%; font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 4px; }
.chip { font-size: 12px; }
.chip small { font: 11px -apple-system, "Segoe UI", sans-serif; color: var(--muted); margin-right: 5px; }
.st { font-size: 12px; font-weight: 600; }
.st.ok, .i.ok, .pill.add { color: var(--ok); } .st.warn, .i.warn { color: var(--warn); } .st.bad, .i.bad, .pill.del { color: var(--bad); } .st.run, .i.run, .pill.files { color: var(--accent); }
.pill { font-size: 11.5px; }
.content { padding-bottom: 48px; }
.board { margin: 20px 28px 8px; }
.axis, .lane { display: grid; grid-template-columns: 200px 1fr; }
.axis { height: 22px; }
.axis .track span { position: absolute; top: 3px; transform: translateX(-50%); font-size: 10.5px; color: var(--muted); }
.lane { border-top: 1px solid var(--line); min-height: 60px; }
.who { padding: 9px 12px 9px 0; }
.who .n { font-weight: 600; }
.who .m, .who .x { font-size: 11px; color: var(--muted); }
.track { position: relative; }
.grid { position: absolute; top: 0; bottom: 0; border-left: 1px solid var(--line); }
.blk { position: absolute; top: 9px; height: 42px; min-width: 88px; padding: 4px 8px; border-radius: 4px; background: var(--soft); border: 1px solid var(--line); border-left: 3px solid var(--muted); cursor: pointer; overflow: hidden; }
.blk.ok { border-left-color: var(--ok); } .blk.warn { border-left-color: var(--warn); } .blk.bad { border-left-color: var(--bad); } .blk.run { border-left-color: var(--accent); }
.blk:hover { background: var(--line); }
.blk.sel { outline: 1.5px solid var(--accent); outline-offset: 1px; }
.blk .h { display: flex; justify-content: space-between; gap: 6px; white-space: nowrap; }
.blk .t { font-size: 12px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
.blk .d { font-size: 10.5px; color: var(--muted); }
.tick { position: absolute; bottom: 5px; width: 2px; height: 6px; border-radius: 1px; background: var(--muted); }
.tick.edit, .legend .edit { background: var(--accent); } .tick.spawn, .legend .spawn { background: var(--warn); } .tick.gate, .legend .gate { background: var(--ok); } .tick.gate.fail, .legend .fail { background: var(--bad); }
.legend { display: flex; flex-wrap: wrap; gap: 14px; padding: 0 28px; font-size: 11px; color: var(--muted); }
.legend i { display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 5px; background: var(--muted); }
.detail { display: none; margin: 24px 28px 0; border-top: 1px solid var(--line); }
.detail.open { display: block; }
.dh { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 18px; padding: 14px 0 8px; }
.dh .name { font-size: 15px; font-weight: 600; }
.dh .sp { flex: 1; }
.cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 32px; }
.bp-section { border-bottom: 1px solid var(--line); }
.bp-body .bp-section { margin-left: 12px; }
.bp-hdr { display: flex; justify-content: space-between; padding: 7px 0; cursor: pointer; user-select: none; font-size: 12.5px; }
.bp-hdr:hover { color: var(--accent); }
.chev { color: var(--muted); font-size: 9px; transition: transform .15s; } .chev.open { transform: rotate(90deg); }
.bp-body { display: none; padding-bottom: 10px; } .bp-body.open { display: block; }
.bp-note { font-size: 11.5px; color: var(--muted); padding: 3px 0; }
.pre { font-size: 11.5px; white-space: pre-wrap; word-break: break-word; background: var(--soft); padding: 8px 10px; border-radius: 4px; max-height: 420px; overflow: auto; margin: 4px 0; }
.kv { display: grid; grid-template-columns: 80px 1fr; gap: 2px 12px; font-size: 12px; margin: 4px 0 8px; }
.kv dt { color: var(--muted); } .kv dd { font-size: 11.5px; word-break: break-word; }
table.costs { width: 100%; border-collapse: collapse; font-size: 11.5px; }
table.costs th, table.costs td { text-align: right; padding: 3px 8px; border-bottom: 1px solid var(--line); }
table.costs th:first-child, table.costs td:first-child { text-align: left; padding-left: 0; }
table.costs th { color: var(--muted); font-weight: 400; }
.diff-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11.5px; line-height: 18px; margin: 6px 0; }
.diff-table td { white-space: pre; vertical-align: top; overflow: hidden; text-overflow: ellipsis; }
.diff-ln { width: 32px; text-align: right; padding-right: 8px; color: var(--muted); user-select: none; }
.diff-code { padding: 0 8px; }
tr.diff-add td { background: var(--add); } tr.diff-del td { background: var(--del); }
tr.diff-hunk td, tr.diff-ctx td { color: var(--muted); padding-top: 4px; }
.evh { font-size: 12.5px; padding: 7px 0; }
.win { font-size: 10.5px; color: var(--muted); margin: 10px 0 2px; }
.ev { display: grid; grid-template-columns: 60px 54px minmax(0, 1fr) 34px; gap: 8px; font-size: 11.5px; padding: 1px 0; }
.ev .tm { color: var(--muted); } .ev .w { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.foot { margin: 24px 28px 0; color: var(--muted); font-size: 11px; }
@media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
`;

function axis(total) {
  const step = SLOT * Math.max(1, Math.ceil(total / SLOT / 12));
  const marks = [];
  for (let s = 0; s <= total; s += SLOT) marks.push(s);
  const pct = (s) => (s / total) * 100;
  return {
    head: `<div class="axis"><div></div><div class="track">${marks.filter((s) => s % step === 0).map((s) => `<span style="left:${Math.min(97, Math.max(2, pct(s))).toFixed(3)}%">${axisLabel(s)}</span>`).join("")}</div></div>`,
    grid: marks.map((s) => `<div class="grid" style="left:${pct(s).toFixed(3)}%"></div>`).join(""),
  };
}

function block(audit, a, total, ended) {
  const st = status(a, ended);
  const start = secs(audit.start, a.start), dur = Math.max(0, secs(a.start, a.end));
  const left = (start / total) * 100, width = Math.max(0.5, (dur / total) * 100);
  const ticks = a.events.map((e) => {
    const p = dur ? (secs(a.start, e.t) / dur) * 100 : 50;
    return `<span class="tick ${e.kind}${e.ok === false ? " fail" : ""}" style="left:calc(8px + ${p.toFixed(2)}% * 0.9)"></span>`;
  }).join("");
  const title = a.role === "subagent" ? a.description || a.name : a.name;
  return `<div class="blk ${st.cls}" data-key="${a.key}" style="left:${left.toFixed(3)}%;width:${width.toFixed(3)}%" title="${esc(`${label(a)} · ${title}`)}">
<div class="h"><span class="t"><span class="i ${st.cls}">${ICON[st.cls]}</span> ${esc(title)}</span><span class="d">${span(dur)}</span></div>${ticks}</div>`;
}

function lanes(audit, total, ended) {
  const order = [];
  for (const a of audit.agents) if (!order.includes(a.name)) order.push(a.name);
  const { head, grid } = axis(total);
  const rows = order.map((name) => {
    const runs = audit.agents.filter((a) => a.name === name && a.start);
    const first = runs[0] ?? audit.agents.find((a) => a.name === name);
    const model = [...new Set(runs.map((a) => a.model).filter(Boolean))].join(", ") || first.config?.fields?.model || "?";
    const tokens = runs.reduce((s, a) => s + tokensIn(a) + tokensOut(a), 0);
    const cost = runs.reduce((s, a) => (a.costUSD === null ? s : s + a.costUSD), 0);
    return `<div class="lane"><div class="who"><div class="n ${first.role}">${esc(name)}</div><div class="m">${esc(model)}${first.effort ? ` · ${esc(first.effort)}` : ""}</div>
<div class="x">${runs.length} run(s) · ${kilo(tokens)} tokens · ${usd(audit.cost ? cost : null)}</div></div>
<div class="track">${grid}${runs.map((a) => block(audit, a, total, ended)).join("")}</div></div>`;
  }).join("");
  return `<div class="board">${head}${rows}</div>
<div class="legend"><span><i></i>tool call</span><span><i class="edit"></i>edit</span><span><i class="spawn"></i>spawn</span><span><i class="gate"></i>gate pass</span><span><i class="fail"></i>gate fail</span><span>grid every ${SLOT}s · click a block for its details</span></div>`;
}

const section = (title, body, open = false) => `<div class="bp-section"><div class="bp-hdr"><span>${esc(title)}</span><span class="chev${open ? " open" : ""}">▶</span></div><div class="bp-body${open ? " open" : ""}">${body}</div></div>`;

function diffTable(edit) {
  const rows = [`<tr class="diff-hunk"><td class="diff-ln"></td><td>${esc(edit.tool)} ${esc(edit.file)}${edit.ok === false ? " · failed" : ""}</td></tr>`];
  for (const ch of edit.changes) {
    const del = ch.old ? ch.old.split("\n") : [], add = ch.new ? ch.new.split("\n") : [];
    del.slice(0, 200).forEach((l, i) => rows.push(`<tr class="diff-del"><td class="diff-ln">${i + 1}</td><td class="diff-code">- ${esc(l)}</td></tr>`));
    add.slice(0, 200).forEach((l, i) => rows.push(`<tr class="diff-add"><td class="diff-ln">${i + 1}</td><td class="diff-code">+ ${esc(l)}</td></tr>`));
    if (del.length > 200 || add.length > 200) rows.push(`<tr class="diff-ctx"><td class="diff-ln"></td><td class="diff-code">… truncated</td></tr>`);
  }
  return `<table class="diff-table">${rows.join("")}</table>`;
}

function events(audit, a) {
  const all = [
    ...a.prompts.map((p) => ({ t: p.t, kind: p.kind, text: p.text.split("\n")[0], ok: undefined })),
    ...a.events.map((e) => ({ t: e.t, kind: e.kind === "tool" ? e.tool : e.kind, text: e.text, ok: e.kind === "gate" ? e.ok : undefined })),
  ].filter((e) => e.t).sort((x, y) => x.t.localeCompare(y.t));
  let win = -1;
  const rows = all.map((e) => {
    const w = Math.floor(secs(audit.start, e.t) / SLOT);
    const head = w === win ? "" : `<div class="win">+${axisLabel(w * SLOT)} – +${axisLabel((w + 1) * SLOT)}</div>`;
    win = w;
    return `${head}<div class="ev"><span class="tm">${wall(e.t)}</span><span class="k">${esc(e.kind)}</span><span class="w" title="${esc(e.text)}">${esc(e.text)}</span><span>${e.ok === undefined ? "" : okPill(e.ok)}</span></div>`;
  }).join("");
  return `<div class="evh">events (${all.length}) · grouped every ${SLOT}s</div>${rows}`;
}

function detail(audit, a, ended) {
  const c = a.config, st = status(a, ended);
  const dur = a.start ? secs(a.start, a.end) : 0;
  const failed = a.gates.filter((g) => g.ok === false).length;
  const config = c?.file
    ? `<dl class="kv"><dt>file</dt><dd>${esc(c.file)}</dd><dt>model</dt><dd>${esc(c.fields.model ?? "")} (ran ${esc(a.model ?? "?")})</dd><dt>effort</dt><dd>${esc(c.fields.effort ?? "default")}${a.effort ? ` (ran ${esc(a.effort)})` : ""}</dd><dt>tools</dt><dd>${esc([c.fields.tools ?? "all"].flat().join(", "))}</dd><dt>skills</dt><dd>${esc([c.fields.skills ?? []].flat().join(", ") || "none")}</dd><dt>workflows</dt><dd>${esc(c.workflows.map((w) => `.claude/workflows/${w}`).join(", ") || "none")}</dd></dl><div class="pre">${esc(c.body)}</div>`
    : `<div class="bp-note">${c ? `No agent file .claude/agents/${esc(c.name)}.md in this project.` : "A plain session, not started with --agent."}</div>`;
  const prompts = a.prompts.length ? a.prompts.map((p) => `<div class="bp-note">${wall(p.t)} · ${esc(p.kind)}</div><div class="pre">${esc(p.text)}</div>`).join("") : `<div class="bp-note">No prompts besides the intake.</div>`;
  const gates = a.gates.length ? a.gates.map((g) => section(`${wall(g.t)}  ${g.name}  ·  ${g.ok === null ? "running" : g.ok ? "pass" : "FAIL"}`, `<div class="bp-note">${esc(g.command)}</div><div class="pre">${esc(g.output)}</div>`)).join("") : `<div class="bp-note">No factory or OpenSpec check in this run.</div>`;
  const costRows = Object.entries(a.usage).map(([m, u]) => `<tr><td>${esc(m)}</td><td>${num(u.messages)}</td><td>${num(u.input)}</td><td>${num(u.output)}</td><td>${num(u.cacheRead)}</td><td>${num(u.cacheWrite5m + u.cacheWrite1h)}</td><td>${usd(u.costUSD)}</td></tr>`).join("");
  const costs = `<table class="costs"><tr><th>model</th><th>calls</th><th>input</th><th>output</th><th>cache read</th><th>cache write</th><th>cost</th></tr>${costRows}</table><div class="bp-note">Token counts are exact. Each model's cost is the session's real cost from Claude Code, split between agents by their tokens.</div>`;
  const outputs = `<div class="pre">${esc(a.output || "(no text output yet)")}</div>${a.edits.map(diffTable).join("")}`;
  return `<div class="detail" id="${a.key}">
<div class="dh"><span class="name">${esc(label(a))}</span><span class="st ${st.cls}">${ICON[st.cls]} ${esc(st.text)}</span><span class="chip">⏱ ${span(dur)}</span>
<span class="sp"></span><span class="chip"><small>role</small>${esc(a.role)}</span><span class="chip"><small>model</small>${esc(a.model ?? "?")}</span><span class="chip"><small>cost</small>${usd(a.costUSD)}</span>${a.gates.length ? `<span class="chip"><small>gates</small>${a.gates.length - failed}/${a.gates.length}</span>` : ""}${a.n ? `<span class="chip"><small>run</small>${a.n}</span>` : ""}</div>
<div class="cols"><div>
${section("Agent config", config)}
${section("Task description / intake", `<div class="pre">${esc(a.intake || "(none)")}</div>`, true)}
${section(`Prompts (${a.prompts.length})`, prompts)}
${section(`Gates (${a.gates.length})`, gates, failed > 0)}
${section(`Costs · ${usd(a.costUSD)}`, costs)}
${section(`Outputs (${a.edits.length} edit${a.edits.length === 1 ? "" : "s"})`, outputs)}
</div><div>${events(audit, a)}</div></div></div>`;
}

const SCRIPT = `
const $ = (s) => [...document.querySelectorAll(s)];
$('.bp-hdr').forEach((h) => h.addEventListener('click', () => { h.nextElementSibling.classList.toggle('open'); h.querySelector('.chev').classList.toggle('open'); }));
function pick(key) {
  if (!document.getElementById(key)) return;
  $('.blk').forEach((b) => b.classList.toggle('sel', b.dataset.key === key));
  $('.detail').forEach((d) => d.classList.toggle('open', d.id === key));
  history.replaceState(null, '', '#' + key);
}
$('.blk').forEach((b) => b.addEventListener('click', () => { pick(b.dataset.key); document.getElementById(b.dataset.key).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }));
pick(location.hash.slice(1) || 'main');
`;
export const TOGGLE = `document.getElementById('theme').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('factory-theme', t); } catch {}
});`;
// Runs in <head>, before paint: the saved theme, else the system's.
export const THEME = `try { document.documentElement.dataset.theme = localStorage.getItem('factory-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch {}`;

export function renderReport(audit, { type, id }) {
  const ended = Boolean(audit.cost);
  const total = Math.max(SLOT, audit.start ? secs(audit.start, audit.end) : SLOT);
  const entry = audit.agents[0];
  const st = status(entry, ended);
  const gates = audit.agents.flatMap((a) => a.gates);
  const failed = gates.filter((g) => g.ok === false).length;
  const inTok = audit.agents.reduce((s, a) => s + tokensIn(a), 0), outTok = audit.agents.reduce((s, a) => s + tokensOut(a), 0);
  const edits = audit.agents.reduce((s, a) => s + a.edits.length, 0);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">${ended ? "" : `<meta http-equiv="refresh" content="${SLOT}">`}<title>Factory audit · ${esc(type)}/${esc(id)}</title>
<script>${THEME}</script><style>${CSS}</style></head><body>
<div class="topbar"><span class="crumbs"><b>recursive-factory</b> › sessions › ${esc(audit.sessionId.slice(0, 8))} › <i>${esc(type)}/${esc(id)}</i></span>
<span><span class="live ${ended ? "off" : "on"}">● ${ended ? "session ended" : `live · refreshes every ${SLOT}s`}</span><button class="theme" id="theme" title="Switch between light and dark">◐ theme</button></span></div>
<div class="metabar"><span class="ask" title="${esc(entry.intake)}">${esc((entry.intake || "(no request)").split("\n")[0])}</span>
<span class="st ${st.cls}">${ICON[st.cls]} ${esc(st.text)}</span>
<span class="chip"><small>started</small>${audit.start ? esc(new Date(audit.start).toLocaleString("en-GB")) : "?"}</span>
<span class="chip"><small>cost</small>${usd(audit.cost?.usd ?? null)}</span>
<span class="chip">⏱ ${span(total)}</span>
<span class="chip"><small>in</small>${kilo(inTok)}</span><span class="chip"><small>out</small>${kilo(outTok)}</span>
<span class="chip"><small>agents</small>${audit.agents.length}</span>
${gates.length ? `<span class="chip"><small>gates</small>${gates.length - failed}/${gates.length}</span>` : ""}
<span class="chip"><small>edits</small>${edits}</span>
${audit.cost ? `${pill("add", `+${audit.cost.linesAdded}`)} ${pill("del", `-${audit.cost.linesRemoved}`)}` : ""}
<span class="chip"><small>branch</small>${esc(audit.branch ?? "?")}</span></div>
<div class="content">
${lanes(audit, total, ended)}
${audit.agents.map((a) => detail(audit, a, ended)).join("\n")}
<p class="foot">${ended ? "" : "Claude Code writes the session's cost when the session ends; until then costs show n/a and token counts are exact. "}Source: ${esc(audit.transcript)}</p>
</div>
<script>${SCRIPT}${TOGGLE}</script>
</body></html>
`;
}

// Find the session's transcript, build the audit, and write factory/work/<type>/<id>/report.html.
export function writeReport(root, { transcript, session, type, id, home } = {}) {
  const file = transcript ?? findTranscript(root, session, home);
  if (!file || !existsSync(file)) throw new Error(`no Claude Code transcript found for ${session ? `session ${session}` : "this project"}`);
  const audit = buildAudit(root, loadSession(file));
  const where = runId(audit.branch, audit.sessionId);
  const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]/g, "-");
  const run = { type: safe(type ?? where.type), id: safe(id ?? where.id) };
  const out = join(root, WORK_DIR, run.type, run.id, "report.html");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, renderReport(audit, { type: type ?? where.type, id: id ?? where.id }));
  return { ok: true, file: out, ...run, sessionId: audit.sessionId, agents: audit.agents.length, costUSD: audit.cost?.usd ?? null };
}
