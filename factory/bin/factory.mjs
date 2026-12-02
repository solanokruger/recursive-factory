#!/usr/bin/env node
import { parseArgs } from "node:util";
import { lintAgent, templateSkills } from "../lib/agents.mjs";
import { CONFIG_FILE, ConfigError, findConfig, loadConfig } from "../lib/config.mjs";
import { runGates } from "../lib/gates.mjs";
import { lockRepro, verifyRepro } from "../lib/repro.mjs";
import { checkScope } from "../lib/scope.mjs";

// Agents every flow spawns, besides each area's specialist.
const FLOW_AGENTS = ["bug-reproducer", "sdd-architect", "sdd-test-validator", "sdd-code-review"];

const USAGE = `node factory/bin/factory.mjs <command>

  check                             validate factory/config.json and every factory agent in .claude/agents/
  gates [name...]                   run gates in order, all when none named; stops at the first failure
  scope --base <ref> [--area <name>...]
                                    every file changed since <ref> is inside the named areas
                                    (all areas and openspec/ when none named) and none is protected
  repro lock --test <file> --run <command> [--evidence <dir>]
                                    run the reproduction; it must fail, then lock the test file by hash.
                                    The test sees the evidence dir in FACTORY_EVIDENCE
  repro verify                      the locked test is unchanged and now passes

  --config <path>                   <project>/factory/config.json to use (default: nearest one upward)
  --json                            print the result as JSON`;

function print(json, result, human) {
  console.log(json ? JSON.stringify(result, null, 2) : human(result));
}

const tail = (text, lines = 30) => text.trimEnd().split("\n").slice(-lines).map((l) => `    ${l}`).join("\n");

function gatesReport({ ok, gates }) {
  const rows = gates.map((g) => {
    const head = `${g.status.toUpperCase().padEnd(7)} ${g.name}${g.ms !== undefined ? ` (${(g.ms / 1000).toFixed(1)}s)` : ""}`;
    return g.status === "fail" ? `${head}${g.timedOut ? " timed out" : ""}\n${tail(g.output)}` : head;
  });
  return [...rows, ok ? "gates: ok" : "gates: FAILED"].join("\n");
}

function scopeReport({ ok, base, areas, files }) {
  const bad = files.filter((f) => f.status !== "ok");
  const where = areas.length ? `area ${areas.join(", ")}` : "all areas";
  return [
    `scope since ${base} (${where}): ${files.length} file(s) changed`,
    ...bad.map((f) => `  ${f.status === "protected" ? "PROTECTED" : "OUTSIDE  "} ${f.file}`),
    ok ? "scope: ok" : "scope: FAILED",
  ].join("\n");
}

function checkReport({ ok, file, config, agents, templates }) {
  const counts = `${Object.keys(config.areas).length} areas, ${Object.keys(config.gates).length} gates`;
  return [
    `${file}: ${ok ? "ok" : "FAILED"} (${counts})`,
    ...agents.flatMap((a) => [
      `  ${a.role.padEnd(18)} ${a.name.padEnd(20)} ${a.problems.length ? "FAILED" : `${a.model}${a.effort ? ` ${a.effort}` : ""}`}`,
      ...a.problems.map((p) => `    - ${p}`),
    ]),
    ...templates.map((t) => `warn skill ${t} is still the shipped template; replace it with your own rules`),
  ].join("\n");
}

function reproReport(action) {
  return (r) => {
    const lines = [`repro ${action}: ${r.ok ? "ok" : "FAILED"}`];
    if (r.reason) lines.push(`  ${r.reason}`);
    if (r.lock) lines.push(`  test: ${r.lock.test}`, `  run:  ${r.lock.run}`);
    if (r.run) lines.push(`  exit code: ${r.run.code}`, tail(r.run.output));
    return lines.join("\n");
  };
}

async function main(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      config: { type: "string" },
      json: { type: "boolean", default: false },
      base: { type: "string" },
      evidence: { type: "string" },
      area: { type: "string", multiple: true, default: [] },
      test: { type: "string" },
      run: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) { console.log(USAGE); return 0; }

  const file = values.config ?? findConfig();
  if (!file) { console.error(`no ${CONFIG_FILE} found here or above; run the factory's setup/setup.sh`); return 2; }
  const config = loadConfig(file);

  switch (command) {
    case "check": {
      const roles = [
        ...Object.entries(config.areas).map(([area, a]) => [`area ${area}`, a.agent]),
        ...FLOW_AGENTS.map((name) => ["flow", name]),
      ];
      const agents = roles.map(([role, name]) => ({ role, ...lintAgent(config.root, name) }));
      const ok = agents.every((a) => a.problems.length === 0);
      print(values.json, { ok, file, config, agents, templates: templateSkills(config.root) }, checkReport);
      return ok ? 0 : 2;
    }
    case "scope": {
      if (!values.base) { console.error("scope needs --base <ref>"); return 2; }
      const result = checkScope(config, { base: values.base, areas: values.area });
      print(values.json, result, scopeReport);
      return result.ok ? 0 : 1;
    }
    case "gates": {
      const result = await runGates(config, rest.length ? rest : undefined);
      print(values.json, result, gatesReport);
      return result.ok ? 0 : 1;
    }
    case "repro": {
      const [action] = rest;
      let result;
      if (action === "lock") {
        if (!values.test || !values.run) { console.error("repro lock needs --test <file> and --run <command>"); return 2; }
        result = await lockRepro(config.root, { test: values.test, run: values.run, evidence: values.evidence });
      } else if (action === "verify") {
        result = await verifyRepro(config.root);
      } else {
        console.error(`unknown repro action: ${action ?? "(none)"}\n\n${USAGE}`);
        return 2;
      }
      print(values.json, result, reproReport(action));
      return result.ok ? 0 : 1;
    }
    default:
      console.error(`unknown command: ${command}\n\n${USAGE}`);
      return 2;
  }
}

main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  (err) => {
    console.error(err instanceof ConfigError ? `invalid ${err.message}` : err.message);
    process.exitCode = 2;
  },
);
