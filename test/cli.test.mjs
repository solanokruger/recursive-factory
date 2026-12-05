import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(REPO, "factory", "bin", "factory.mjs");
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

// A throwaway project with the factory's shipped .claude/ installed, as setup.sh leaves it.
function project(config, files = {}) {
  const dir = mkdtempSync(join(tmpdir(), "factory-"));
  dirs.push(dir);
  cpSync(join(REPO, ".claude"), join(dir, ".claude"), { recursive: true });
  mkdirSync(join(dir, "factory"));
  const base = { name: "fixture", areas: { core: { paths: ["src/"], stack: "node", agent: "backend-specialist" } } };
  if (config) writeFileSync(join(dir, "factory", "config.json"), JSON.stringify({ ...base, ...config }));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
}

function writeAgent(dir, name, frontmatter) {
  writeFileSync(join(dir, ".claude", "agents", `${name}.md`), `---\n${frontmatter}\n---\n\nBody.\n`);
}

function factory(dir, ...args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: "utf8", timeout: 60_000 });
  return { code: r.status, out: r.stdout + r.stderr };
}

const json = (r) => JSON.parse(r.out);

describe("check", () => {
  test("accepts a valid config", () => {
    const dir = project({ gates: { build: { run: "node -v" } } });
    assert.equal(factory(dir, "check").code, 0);
  });

  test("a board section needs an adapter with its file in .claude/mcp/board/adapters/", () => {
    const gates = { build: { run: "node -v" } };
    assert.match(factory(project({ gates, board: { adapter: "github" } }), "check").out, /board\s+github\s+mcp server ok/);
    const missing = factory(project({ gates, board: { adapter: "jira" } }), "check");
    assert.equal(missing.code, 2);
    assert.match(missing.out, /no \.claude\/mcp\/board\/adapters\/jira\.mjs/);
    assert.match(factory(project({ gates, board: { repo: "a/b" } }), "check").out, /board\.adapter: required adapter name/);
  });

  test("lists every problem in an invalid config", () => {
    const dir = project({ name: "", gates: { smoke: { run: "x", needsApp: true } } });
    const r = factory(dir, "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /name: required string/);
    assert.match(r.out, /needsApp: true requires an app section/);
  });

  test("the shipped config and agents pass, with every agent's model and the open templates listed", () => {
    const dir = project(null);
    cpSync(join(REPO, "factory", "config.json"), join(dir, "factory", "config.json"));
    mkdirSync(join(dir, "nested", "deeper"), { recursive: true });
    const r = factory(join(dir, "nested", "deeper"), "check");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /area backend\s+backend-specialist\s+opus medium/);
    assert.match(r.out, /area frontend\s+frontend-specialist\s+opus medium/);
    assert.match(r.out, /entry\s+dispatcher_agent\s+opus medium/);
    assert.match(r.out, /flow\s+sdd-architect\s+opus high/);
    assert.match(r.out, /workflow feature\s+dispatcher_agent\s+opus medium/);
    assert.match(r.out, /workflow implement\s+area\s+each area's agent/);
    assert.match(r.out, /flow\s+sdd-test-validator\s+haiku medium/);
    assert.match(r.out, /flow\s+sdd-code-review\s+sonnet medium/);
    assert.match(r.out, /warn skill backend-conventions is still the shipped template/);
    assert.doesNotMatch(r.out, /warn skill (review-checklist|test-standards)/);
  });

  test("fails when an area's agent does not exist", () => {
    const dir = project({ areas: { mobile: { paths: ["app/"], stack: "flutter" } }, gates: { build: { run: "node -v" } } });
    const r = factory(dir, "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /no agent file \.claude\/agents\/mobile-specialist\.md/);
  });

  test("accepts an area agent the project defines, once the dispatcher may spawn it", () => {
    const dir = project({ areas: { mobile: { paths: ["app/"], stack: "flutter", agent: "mobile-dev" } }, gates: { build: { run: "node -v" } } });
    writeAgent(dir, "mobile-dev", "name: mobile-dev\ndescription: Mobile work.\nmodel: sonnet\nskills:\n  - test-standards");
    const r = factory(dir, "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /dispatcher_agent cannot spawn mobile-dev; add them to Agent\(\.\.\.\)/);

    const file = join(dir, ".claude", "agents", "dispatcher_agent.md");
    writeFileSync(file, readFileSync(file, "utf8").replace("sdd-code-review)", "sdd-code-review, mobile-dev)"));
    const fixed = factory(dir, "check");
    assert.equal(fixed.code, 0, fixed.out);
  });

  test("fails when a workflow's model drifts from its agent's", () => {
    const dir = project({ gates: { build: { run: "node -v" } } });
    const file = join(dir, ".claude", "agents", "sdd-test-validator.md");
    writeFileSync(file, readFileSync(file, "utf8").replace("model: haiku", "model: opus"));
    const r = factory(dir, "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /workflow validate-tests[\s\S]*model "haiku" differs from sdd-test-validator's "opus"/);
  });

  test("fails on a broken workflow: unknown key, no diagram, wrong subtask, missing agent", () => {
    const dir = project({ gates: { build: { run: "node -v" } } });
    const workflows = join(dir, ".claude", "workflows");
    writeFileSync(join(workflows, "extra.md"), "---\ndescription: x\nagent: sdd-code-review\nmodel: opus\neffort: high\nsubtask: false\nglobs: x\n---\n\nNo diagram.\n");
    writeFileSync(join(workflows, "ghost.md"), "---\ndescription: x\nagent: ghost\nsubtask: true\n---\n\n```mermaid\nflowchart TD\n```\n");
    const r = factory(dir, "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /unknown frontmatter key "globs"/);
    assert.match(r.out, /no mermaid diagram/);
    assert.match(r.out, /subtask must be true/);
    assert.match(r.out, /agent "ghost" has no file/);
  });

  test("fails when an agent points to a missing workflow, or an agent has no workflow", () => {
    const dir = project({ gates: { build: { run: "node -v" } } });
    rmSync(join(dir, ".claude", "workflows", "review-code.md"));
    const r = factory(dir, "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /\.claude\/agents\/sdd-code-review\.md points to \.claude\/workflows\/review-code\.md, which does not exist/);
    assert.match(r.out, /no workflow in \.claude\/workflows\/ runs sdd-code-review/);
  });

  test("fails on agent frontmatter Claude Code would silently ignore or reject", () => {
    const dir = project({ gates: { build: { run: "node -v" } } });
    writeAgent(dir, "sdd-architect", "name: sdd-architect\ndescription: Plans.\nmodle: opus\neffort: extreme\nskills:\n  - contract-desing");
    const r = factory(dir, "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /unknown frontmatter key "modle"/);
    assert.match(r.out, /no model; every factory agent names its model/);
    assert.match(r.out, /effort "extreme" is not one of/);
    assert.match(r.out, /skill "contract-desing" not found/);
  });

  test("says where to start when there is no config", () => {
    const r = factory(project(null), "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /no factory\/config\.json found/);
  });
});

describe("scope", () => {
  function repo() {
    const dir = project(
      { areas: { backend: { paths: ["api/"], stack: "x" }, frontend: { paths: ["web/"], stack: "y" } }, gates: { build: { run: "node -v" } } },
    );
    const git = (...args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    git("init", "-q");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "test");
    for (const d of ["api", "web", ".github/workflows"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, "api", "a.cs"), "1");
    writeFileSync(join(dir, "web", "b.ts"), "1");
    git("add", "-A");
    git("commit", "-qm", "base");
    return { dir, git };
  }

  test("changes inside the named area pass, including new untracked files", () => {
    const { dir } = repo();
    writeFileSync(join(dir, "api", "a.cs"), "2");
    writeFileSync(join(dir, "api", "new.cs"), "1");
    const r = factory(dir, "scope", "--base", "HEAD", "--area", "backend", "--json");
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(json(r).files.map((f) => f.file), ["api/a.cs", "api/new.cs"]);
  });

  test("a change in another area fails when one area is named", () => {
    const { dir } = repo();
    writeFileSync(join(dir, "web", "b.ts"), "2");
    const r = factory(dir, "scope", "--base", "HEAD", "--area", "backend");
    assert.equal(r.code, 1);
    assert.match(r.out, /OUTSIDE\s+web\/b\.ts/);
  });

  test("with no area named, every area and openspec/ are allowed, other paths are not", () => {
    const { dir } = repo();
    writeFileSync(join(dir, "web", "b.ts"), "2");
    mkdirSync(join(dir, "openspec", "changes", "x"), { recursive: true });
    writeFileSync(join(dir, "openspec", "changes", "x", "tasks.md"), "- [ ] t");
    assert.equal(factory(dir, "scope", "--base", "HEAD").code, 0);
    writeFileSync(join(dir, "README.md"), "drive-by");
    assert.equal(factory(dir, "scope", "--base", "HEAD").code, 1);
  });

  test("protected paths fail even inside an area, and committed changes count", () => {
    const { dir, git } = repo();
    writeFileSync(join(dir, ".github", "workflows", "ci.yml"), "on: push");
    writeFileSync(join(dir, "api", ".env.local"), "SECRET=1");
    git("add", "-A");
    git("commit", "-qm", "sneaky");
    const r = factory(dir, "scope", "--base", "HEAD~1", "--json");
    assert.equal(r.code, 1);
    assert.deepEqual(json(r).files.filter((f) => f.status === "protected").map((f) => f.file), [".github/workflows/ci.yml", "api/.env.local"]);
  });
});

describe("gates", () => {
  const files = { "ok.mjs": "", "fail.mjs": "console.log('broken build'); process.exit(3);" };

  test("all gates pass", () => {
    const dir = project({ gates: { build: { run: "node ok.mjs" }, test: { run: "node ok.mjs" } } }, files);
    const r = factory(dir, "gates", "--json");
    assert.equal(r.code, 0);
    assert.deepEqual(json(r).gates.map((g) => g.status), ["pass", "pass"]);
  });

  test("a failing gate fails the run, reports its output, and skips the rest", () => {
    const dir = project({ gates: { build: { run: "node fail.mjs" }, test: { run: "node ok.mjs" } } }, files);
    const r = factory(dir, "gates", "--json");
    assert.equal(r.code, 1);
    const [build, rest] = json(r).gates;
    assert.equal(build.status, "fail");
    assert.equal(build.code, 3);
    assert.match(build.output, /broken build/);
    assert.equal(rest.status, "skipped");
  });

  test("runs only the named gates", () => {
    const dir = project({ gates: { build: { run: "node fail.mjs" }, test: { run: "node ok.mjs" } } }, files);
    const r = factory(dir, "gates", "test", "--json");
    assert.equal(r.code, 0);
    assert.deepEqual(json(r).gates.map((g) => g.name), ["test"]);
  });

  test("a gate that runs past its timeout fails", () => {
    const dir = project({ gates: { slow: { run: "node slow.mjs", timeoutSec: 1 } } }, { "slow.mjs": "setTimeout(() => {}, 60000);" });
    const r = factory(dir, "gates", "--json");
    assert.equal(r.code, 1);
    assert.equal(json(r).gates[0].timedOut, true);
  });

  test("a needsApp gate runs against the started app, which is stopped afterwards", () => {
    const port = 40000 + Math.floor(Math.random() * 20000);
    const url = `http://127.0.0.1:${port}`;
    const dir = project(
      { app: { start: "node server.mjs", url, readyTimeoutSec: 20 }, gates: { smoke: { run: "node smoke.mjs", needsApp: true } } },
      {
        "server.mjs": `import http from "node:http"; http.createServer((q, s) => s.end("hello")).listen(${port});`,
        "smoke.mjs": `const t = await (await fetch("${url}")).text(); if (t !== "hello") process.exit(1);`,
      },
    );
    const r = factory(dir, "gates", "--json");
    assert.equal(r.code, 0, r.out);
    const probe = spawnSync(process.execPath, ["-e", `fetch("${url}").then(() => process.exit(0), () => process.exit(1))`]);
    assert.equal(probe.status, 1, "app still running after gates finished");
  });

  test("an app that never answers fails the gate", () => {
    const dir = project(
      { app: { start: "node ok.mjs", url: "http://127.0.0.1:1", readyTimeoutSec: 5 }, gates: { smoke: { run: "node ok.mjs", needsApp: true } } },
      files,
    );
    const r = factory(dir, "gates", "--json");
    assert.equal(r.code, 1);
    assert.match(json(r).gates[0].output, /app exited/);
  });
});

describe("tasks", () => {
  const spec = `## ADDED Requirements

### Requirement: Cancel an order
#### Scenario: Cancel a paid order
- **WHEN** a customer cancels a paid order
- **THEN** it is refunded

#### Scenario: Cancel a shipped order
- **WHEN** a customer cancels a shipped order
- **THEN** it is refused
`;
  const task = (id, area, title, { files, deps = "none", scenarios, verify = "`npm test`" }) =>
    [
      `- [ ] ${id} [${area}] ${title}`,
      `  - Description: ${title}.`,
      `  - Files: ${files}`,
      `  - Depends on: ${deps}`,
      ...(scenarios ? [`  - Scenarios: ${scenarios}`] : []),
      "  - Acceptance:",
      "    - it works",
      `  - Verify: ${verify}`,
    ].join("\n");
  const good = [
    "# Tasks", "", "## 1. Domain", "",
    task("T001", "backend", "Order can be cancelled", { files: "`api/Order.cs`, `api/OrderTests.cs`" }),
    "", "## 2. Orchestration", "",
    task("T002", "backend", "Cancel endpoint", { files: "`api/Cancel.cs`, `api/CancelTests.cs`", deps: "T001", scenarios: "Cancel a paid order; Cancel a shipped order" }),
    "", "## 3. UI", "",
    task("T003", "frontend", "Cancel button", { files: "`web/cancel.ts`", deps: "none", scenarios: "Cancel a paid order" }),
  ].join("\n");

  function change(tasks) {
    const dir = project({ areas: { backend: { paths: ["api/"], stack: "x" }, frontend: { paths: ["web/"], stack: "y" } }, gates: { build: { run: "node -v" } } });
    const c = join(dir, "openspec", "changes", "cancel-order");
    mkdirSync(join(c, "specs", "orders"), { recursive: true });
    writeFileSync(join(c, "specs", "orders", "spec.md"), spec);
    writeFileSync(join(c, "tasks.md"), tasks);
    return dir;
  }

  test("a well-formed breakdown passes and prints its build waves", () => {
    const r = factory(change(good), "tasks", "cancel-order", "--json");
    assert.equal(r.code, 0, r.out);
    const out = json(r);
    assert.deepEqual(out.waves, [["T001", "T003"], ["T002"]]);
    assert.deepEqual(out.tasks[1].scenarios, ["Cancel a paid order", "Cancel a shipped order"]);
    assert.deepEqual(out.tasks[0].files, ["api/Order.cs", "api/OrderTests.cs"]);
    assert.equal(out.tasks[0].verify, "npm test");
  });

  test("a proposal's plain task lines fail, so the flow knows the plan is not done", () => {
    const r = factory(change("## 1. Backend\n- [ ] T001 Add the endpoint\n"), "tasks", "cancel-order");
    assert.equal(r.code, 1);
    assert.match(r.out, /line 2: not a task line/);
  });

  test("missing fields, unknown areas, and files outside the area fail", () => {
    const tasks = [
      "- [ ] T001 [backend] No verify", "  - Description: x.", "  - Files: `api/a.cs`", "  - Depends on: none", "  - Scenarios: Cancel a paid order; Cancel a shipped order", "  - Acceptance:", "    - x",
      task("T002", "mobile", "Unknown area", { files: "`app/x.dart`", deps: "T001" }),
      task("T003", "backend", "Wrong folder", { files: "`web/x.ts`, `factory/config.json`", deps: "T001" }),
      "  - Verfiy: typo",
    ].join("\n");
    const r = factory(change(tasks), "tasks", "cancel-order");
    assert.equal(r.code, 1);
    assert.match(r.out, /task T001 is missing verify/);
    assert.match(r.out, /task T002 names unknown area \[mobile\]/);
    assert.match(r.out, /task T003 changes web\/x\.ts, outside area backend/);
    assert.match(r.out, /task T003 changes protected path factory\/config\.json/);
    assert.match(r.out, /task T003 has an unknown field "Verfiy"/);
  });

  test("more than five files fails, more than three warns", () => {
    const files = (n) => Array.from({ length: n }, (_, i) => `\`api/f${i}.cs\``).join(", ");
    const both = "Cancel a paid order; Cancel a shipped order";
    const warn = factory(change(task("T001", "backend", "Four", { files: files(4), scenarios: both })), "tasks", "cancel-order");
    assert.equal(warn.code, 0, warn.out);
    assert.match(warn.out, /warn\s+line 1: task T001 touches 4 files; aim for 3/);
    const fail = factory(change(task("T001", "backend", "Six", { files: files(6), scenarios: both })), "tasks", "cancel-order");
    assert.equal(fail.code, 1);
    assert.match(fail.out, /touches 6 files, more than 5; split/);
  });

  test("cycles, unknown dependencies, and unordered tasks sharing a file fail", () => {
    const both = "Cancel a paid order; Cancel a shipped order";
    const cyclic = [
      task("T001", "backend", "A", { files: "`api/a.cs`", deps: "T002", scenarios: both }),
      task("T002", "backend", "B", { files: "`api/b.cs`", deps: "T001, T999" }),
    ].join("\n");
    const r = factory(change(cyclic), "tasks", "cancel-order");
    assert.equal(r.code, 1);
    assert.match(r.out, /task T002 depends on unknown task T999/);
    assert.match(r.out, /dependency cycle among tasks T001, T002/);

    const shared = [
      task("T001", "backend", "A", { files: "`api/a.cs`", scenarios: both }),
      task("T002", "backend", "B", { files: "`api/a.cs`", scenarios: both }),
    ].join("\n");
    const s = factory(change(shared), "tasks", "cancel-order");
    assert.equal(s.code, 1);
    assert.match(s.out, /tasks T001 and T002 both change api\/a\.cs but neither depends on the other/);

    const ordered = [
      task("T001", "backend", "A", { files: "`api/a.cs`" }),
      task("T002", "backend", "B", { files: "`api/b.cs`", deps: "T001" }),
      task("T003", "backend", "C", { files: "`api/a.cs`", deps: "T002", scenarios: both }),
    ].join("\n");
    assert.equal(factory(change(ordered), "tasks", "cancel-order").code, 0);
  });

  test("uncovered scenarios, unknown scenarios, and orphan tasks fail", () => {
    const tasks = [
      task("T001", "backend", "Endpoint", { files: "`api/a.cs`", scenarios: "Cancel a paid order; Refund twice" }),
      task("T002", "backend", "Unused helper", { files: "`api/h.cs`" }),
    ].join("\n");
    const r = factory(change(tasks), "tasks", "cancel-order");
    assert.equal(r.code, 1);
    assert.match(r.out, /task T001 names scenario "Refund twice", which no spec defines/);
    assert.match(r.out, /scenario "Cancel a shipped order" is named by no task/);
    assert.match(r.out, /task T002 is an orphan/);
  });

  test("rejects a change name that leaves openspec/changes", () => {
    const r = factory(change(good), "tasks", "../../factory");
    assert.equal(r.code, 2);
    assert.match(r.out, /invalid change name/);
  });

  test("work writes the spec copy, one folder per task, and a registry; --start and --done move tasks along", () => {
    const dir = change(good);
    const run = join(dir, "factory", "work", "feat", "cancel-order");
    const work = (...args) => factory(dir, "work", "--type", "feat", "--id", "cancel-order", "--json", ...args);
    const status = (r) => Object.fromEntries(json(r).tasks.map((t) => [t.id, t.status]));

    const first = work();
    assert.equal(first.code, 0, first.out);
    assert.deepEqual(status(first), { T001: "pending", T002: "pending", T003: "pending" });
    assert.deepEqual(json(first).tasks.map((t) => t.folder), ["T001-order-can-be-cancelled", "T002-cancel-endpoint", "T003-cancel-button"]);
    assert.match(readFileSync(join(run, "spec", "specs", "orders", "spec.md"), "utf8"), /Scenario: Cancel a paid order/);
    const task = readFileSync(join(run, "T002-cancel-endpoint", "task.md"), "utf8");
    assert.match(task, /^# T002 Cancel endpoint/);
    assert.match(task, /- Wave: 2\n- Depends on: T001/);
    assert.match(task, /- Verify: `npm test`/);

    assert.deepEqual(status(work("--start", "T001,T003")), { T001: "implementation", T002: "pending", T003: "implementation" });
    assert.deepEqual(status(work("--done", "T001")), { T001: "done", T002: "pending", T003: "implementation" });
    assert.match(readFileSync(join(dir, "openspec", "changes", "cancel-order", "tasks.md"), "utf8"), /^- \[x\] T001 /m);
    const html = readFileSync(join(run, "task-registry.html"), "utf8");
    assert.match(html, /<tr data-status="done">[\s\S]*?T001/);
    assert.match(html, /class="step now implementation">implementation/);
    assert.match(html, /<a href="T002-cancel-endpoint\/task.md">/);

    const unknown = work("--start", "T009");
    assert.equal(unknown.code, 2);
    assert.match(unknown.out, /tasks.md has no task T009/);
  });

  test("the old 1.1 ids are not task lines", () => {
    const r = factory(change("- [ ] 1.1 [backend] Old id\n"), "tasks", "cancel-order");
    assert.equal(r.code, 1);
    assert.match(r.out, /line 1: not a task line; write "- \[ \] T<nnn> \[<area>\] <title>"/);
  });
});

describe("work", () => {
  test("reads the run from the branch, copies a fresh proposal without a registry, and stays out of scope", () => {
    const dir = project({ gates: { build: { run: "node -v" } } });
    const git = (...args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    git("init", "-q");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "test");
    git("add", "-A");
    git("commit", "-qm", "base");

    const off = factory(dir, "work");
    assert.equal(off.code, 2);
    assert.match(off.out, /is not feat\/<issue id>-<issue title> or fix\/<issue id>-<issue title>/);

    git("checkout", "-qb", "fix/42-typo");
    const r = factory(dir, "work");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /no OpenSpec change yet/);

    // Right after openspec-propose, tasks.md is OpenSpec's own checklist: the spec is copied, no registry yet.
    const c = join(dir, "openspec", "changes", "42-typo");
    mkdirSync(c, { recursive: true });
    writeFileSync(join(c, "proposal.md"), "# Fix the typo");
    writeFileSync(join(c, "tasks.md"), "## 1. Fix\n- [ ] 1.1 Fix the typo\n");
    const proposed = factory(dir, "work");
    assert.equal(proposed.code, 0, proposed.out);
    assert.match(proposed.out, /spec\/ copied; no T001 tasks yet/);
    assert.match(readFileSync(join(dir, "factory", "work", "fix", "42-typo", "spec", "proposal.md"), "utf8"), /Fix the typo/);
    assert.equal(existsSync(join(dir, "factory", "work", "fix", "42-typo", "task-registry.html")), false);

    // The run folder is the factory's output, never part of the change, though factory/ is protected.
    writeFileSync(join(dir, "factory", "work", "fix", "42-typo", "PR.md"), "evidence");
    const scope = factory(dir, "scope", "--base", "HEAD", "--json");
    assert.equal(scope.code, 0, scope.out);
    assert.deepEqual(json(scope).files.map((f) => f.file), ["openspec/changes/42-typo/proposal.md", "openspec/changes/42-typo/tasks.md"]);
  });
});

describe("report", () => {
  const at = (s) => new Date(Date.UTC(2026, 11, 3, 12, 0, s)).toISOString();
  const line = (o) => JSON.stringify(o);
  const usage = (input, output) => ({ input_tokens: input, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
  const assistant = (s, id, model, content, u) => line({ type: "assistant", timestamp: at(s), gitBranch: "fix/42-refund-missing", effort: "high", message: { id, model, content, usage: u } });
  const result = (s, toolId, text, error = false) => line({ type: "user", timestamp: at(s), toolUseResult: {}, message: { content: [{ type: "tool_result", tool_use_id: toolId, content: text, is_error: error }] } });

  function session(dir) {
    const tdir = join(dir, "transcripts");
    mkdirSync(join(tdir, "s1", "subagents"), { recursive: true });
    writeFileSync(join(tdir, "s1.jsonl"), [
      line({ type: "agent-setting", agentSetting: "dispatcher_agent", sessionId: "s1" }),
      line({ type: "user", timestamp: at(0), sessionId: "s1", gitBranch: "fix/42-refund-missing", message: { content: "bug Refund missing <script>alert(1)</script>" } }),
      assistant(2, "m1", "claude-opus-5-5", [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "node factory/bin/factory.mjs gates" } }], usage(100, 50)),
      result(3, "t1", "FAIL build", true),
      assistant(40, "m2", "claude-opus-5-5", [{ type: "tool_use", id: "t2", name: "Agent", input: { subagent_type: "backend-specialist", description: "fix refund", prompt: "Fix the refund in area backend" } }], usage(100, 50)),
      result(41, "t2", "launched"),
      assistant(95, "m3", "claude-opus-5-5", [{ type: "text", text: "Draft PR ready." }], usage(100, 50)),
      line({ type: "cost-state", sessionId: "s1", totalCostUSD: 1.2, totalLinesAdded: 3, totalLinesRemoved: 1, modelUsage: { "claude-opus-5-5": { costUSD: 1.2 } } }),
    ].join("\n"));
    writeFileSync(join(tdir, "s1", "subagents", "agent-a1.meta.json"), JSON.stringify({ agentType: "backend-specialist", toolUseId: "t2" }));
    writeFileSync(join(tdir, "s1", "subagents", "agent-a1.jsonl"), [
      line({ type: "user", timestamp: at(41), message: { content: "Fix the refund in area backend" } }),
      assistant(50, "n1", "claude-opus-5-5", [{ type: "tool_use", id: "e1", name: "Edit", input: { file_path: "api/refund.cs", old_string: "return;", new_string: "Refund(order);" } }], usage(300, 150)),
      result(51, "e1", "ok"),
      assistant(60, "n2", "claude-opus-5-5", [{ type: "tool_use", id: "g1", name: "Bash", input: { command: "node factory/bin/factory.mjs gates" } }], usage(300, 150)),
      result(70, "g1", "gates: ok"),
      assistant(72, "n3", "claude-opus-5-5", [{ type: "text", text: "status: done" }], usage(300, 150)),
    ].join("\n"));
    return join(tdir, "s1.jsonl");
  }

  test("writes the run's audit under factory/work/<type>/<id> with agents, 30-second slots, gates, costs, and edits", () => {
    const dir = project({ gates: { build: { run: "node -v" } } });
    const r = factory(dir, "report", "--transcript", session(dir), "--json");
    assert.equal(r.code, 0, r.out);
    assert.equal(json(r).file, join(dir, "factory", "work", "fix", "42-refund-missing", "report.html"));
    const html = readFileSync(json(r).file, "utf8");
    assert.match(html, /Factory audit · fix\/42-refund-missing/);
    assert.match(html, /class="n entry">dispatcher_agent</);
    assert.match(html, /class="n subagent">backend-specialist</);
    assert.match(html, /<span class="i ok">✓<\/span> fix refund/);
    assert.match(html, /<span class="st ok">✓ done<\/span>/);
    assert.match(html, /\+30s – \+1m/);
    assert.match(html, /\+1m – \+1m30s/);
    assert.match(html, /<small>gates<\/small>1\/2/);
    assert.match(html, /\$1\.20/);
    // 3 dispatcher calls of 100 in + 50 out, 3 specialist calls of 300 + 150: the specialist carries 3/4 of the cost.
    assert.match(html, /\$0\.3000/);
    assert.match(html, /\$0\.9000/);
    assert.match(html, /<tr class="diff-del">.*- return;/);
    assert.match(html, /<tr class="diff-add">.*\+ Refund\(order\);/);
    assert.match(html, /Fix the refund in area backend/);
    assert.doesNotMatch(html, /<script>alert/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  });

  test("the hook writes the report from the event on stdin, and never fails", () => {
    const dir = project({ gates: { build: { run: "node -v" } } });
    const transcript = session(dir);
    const hook = (input) => spawnSync(process.execPath, [CLI, "report", "--hook"], { cwd: dir, input, encoding: "utf8" });
    assert.equal(hook(JSON.stringify({ session_id: "s1", transcript_path: transcript, cwd: dir })).status, 0);
    assert.match(readFileSync(join(dir, "factory", "work", "fix", "42-refund-missing", "report.html"), "utf8"), /Draft PR ready\./);
    const broken = hook("not json");
    assert.equal(broken.status, 0);
    assert.match(broken.stderr, /factory report:/);
  });
});
