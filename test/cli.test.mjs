import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    assert.match(r.out, /area backend\s+backend-specialist\s+opus high/);
    assert.match(r.out, /area frontend\s+frontend-specialist\s+opus high/);
    assert.match(r.out, /flow\s+sdd-architect\s+opus xhigh/);
    assert.match(r.out, /flow\s+sdd-test-validator\s+sonnet high/);
    assert.match(r.out, /warn skill backend-conventions is still the shipped template/);
  });

  test("fails when an area's agent does not exist", () => {
    const dir = project({ areas: { mobile: { paths: ["app/"], stack: "flutter" } }, gates: { build: { run: "node -v" } } });
    const r = factory(dir, "check");
    assert.equal(r.code, 2);
    assert.match(r.out, /no agent file \.claude\/agents\/mobile-specialist\.md/);
  });

  test("accepts an area agent the project defines", () => {
    const dir = project({ areas: { mobile: { paths: ["app/"], stack: "flutter", agent: "mobile-dev" } }, gates: { build: { run: "node -v" } } });
    writeAgent(dir, "mobile-dev", "name: mobile-dev\ndescription: Mobile work.\nmodel: sonnet\nskills:\n  - test-standards");
    assert.equal(factory(dir, "check").code, 0);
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

describe("repro", () => {
  const buggy = {
    "src.txt": "bug",
    "repro.test.mjs": `import { readFileSync } from "node:fs"; if (readFileSync("src.txt", "utf8") === "bug") { console.log("expected fixed, got bug"); process.exit(1); }`,
  };
  const config = { gates: { test: { run: "node -v" } } };
  const lockArgs = ["repro", "lock", "--test", "repro.test.mjs", "--run", "node repro.test.mjs"];

  test("lock refuses a test that already passes", () => {
    const dir = project(config, { ...buggy, "src.txt": "fixed" });
    const r = factory(dir, ...lockArgs);
    assert.equal(r.code, 1);
    assert.match(r.out, /passes before the fix/);
  });

  test("fails before the fix, then passes after it", () => {
    const dir = project(config, buggy);
    const locked = factory(dir, ...lockArgs);
    assert.equal(locked.code, 0, locked.out);
    assert.match(locked.out, /expected fixed, got bug/);

    const unfixed = factory(dir, "repro", "verify");
    assert.equal(unfixed.code, 1);
    assert.match(unfixed.out, /still fails/);

    writeFileSync(join(dir, "src.txt"), "fixed");
    assert.equal(factory(dir, "repro", "verify").code, 0);
  });

  test("the reproduction sees the evidence folder before and after the fix", () => {
    const dir = project(config, {
      "src.txt": "bug",
      "shot.test.mjs": `import { readFileSync, writeFileSync } from "node:fs";
        const state = readFileSync("src.txt", "utf8");
        writeFileSync(process.env.FACTORY_EVIDENCE + "/" + (state === "bug" ? "before" : "after") + ".txt", state);
        if (state === "bug") process.exit(1);`,
    });
    const evidence = ".factory/evidence/cancel-order";
    assert.equal(factory(dir, "repro", "lock", "--test", "shot.test.mjs", "--run", "node shot.test.mjs", "--evidence", evidence).code, 0);
    writeFileSync(join(dir, "src.txt"), "fixed");
    assert.equal(factory(dir, "repro", "verify").code, 0);
    assert.equal(readFileSync(join(dir, evidence, "before.txt"), "utf8"), "bug");
    assert.equal(readFileSync(join(dir, evidence, "after.txt"), "utf8"), "fixed");
  });

  test("verify rejects a locked test that was edited", () => {
    const dir = project(config, buggy);
    assert.equal(factory(dir, ...lockArgs).code, 0);
    writeFileSync(join(dir, "repro.test.mjs"), "process.exit(0);");
    const r = factory(dir, "repro", "verify");
    assert.equal(r.code, 1);
    assert.match(r.out, /changed after lock/);
    assert.equal(JSON.parse(readFileSync(join(dir, ".factory/repro.lock.json"), "utf8")).test, "repro.test.mjs");
  });
});
