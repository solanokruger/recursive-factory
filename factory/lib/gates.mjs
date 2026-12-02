import { resolve } from "node:path";
import { runCommand, startApp } from "./exec.mjs";

export async function runGates(config, names = Object.keys(config.gates)) {
  const unknown = names.filter((n) => !(n in config.gates));
  if (unknown.length) throw new Error(`unknown gate(s): ${unknown.join(", ")}. Known: ${Object.keys(config.gates).join(", ")}`);

  const results = [];
  let app = null;
  let failed = false;
  try {
    for (const name of names) {
      const gate = config.gates[name];
      if (failed) { results.push({ name, status: "skipped" }); continue; }
      if (gate.needsApp && !app) {
        try {
          app = await startApp(config.app, config.root);
        } catch (err) {
          results.push({ name, status: "fail", code: null, ms: 0, output: err.message });
          failed = true;
          continue;
        }
      }
      const run = await runCommand(gate.run, { cwd: resolve(config.root, gate.cwd), timeoutSec: gate.timeoutSec });
      const status = run.code === 0 ? "pass" : "fail";
      results.push({ name, status, ...run });
      failed = status === "fail";
    }
  } finally {
    app?.stop();
  }
  return { ok: !failed, gates: results };
}
