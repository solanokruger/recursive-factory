import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";

const TAIL_CHARS = 4000;

function killTree(child) {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
  }
}

function spawnShell(command, cwd, env = {}) {
  return spawn(command, {
    cwd,
    env: { ...process.env, ...env },
    shell: true,
    detached: process.platform !== "win32",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function runCommand(command, { cwd, timeoutSec, env }) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawnShell(command, cwd, env);
    let output = "";
    const collect = (chunk) => { output = (output + chunk).slice(-TAIL_CHARS); };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutSec * 1000);
    child.on("error", (err) => collect(`\n${err.message}`));
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ code: timedOut ? null : code, timedOut, ms: Date.now() - started, output });
    });
  });
}

export async function startApp(app, root) {
  const child = spawnShell(app.start, resolve(root, app.cwd));
  let output = "";
  const collect = (chunk) => { output = (output + chunk).slice(-TAIL_CHARS); };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  const stop = () => killTree(child);
  const deadline = Date.now() + app.readyTimeoutSec * 1000;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`app exited with code ${child.exitCode} before ${app.url} answered\n${output}`);
    }
    try {
      await fetch(app.url, { signal: AbortSignal.timeout(2000) });
      return { stop };
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  stop();
  throw new Error(`app did not answer at ${app.url} within ${app.readyTimeoutSec}s\n${output}`);
}
