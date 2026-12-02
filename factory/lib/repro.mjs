import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { runCommand } from "./exec.mjs";

const LOCK_FILE = ".factory/repro.lock.json";
const TIMEOUT_SEC = 600;

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

export function lockPath(root) {
  return join(root, LOCK_FILE);
}

// The reproduction test finds the evidence folder in FACTORY_EVIDENCE, e.g. for screenshots.
function evidenceEnv(root, evidence) {
  if (!evidence) return {};
  const dir = resolve(root, evidence);
  mkdirSync(dir, { recursive: true });
  return { FACTORY_EVIDENCE: dir };
}

export async function lockRepro(root, { test, run, evidence }) {
  const testFile = resolve(root, test);
  if (!existsSync(testFile)) throw new Error(`test file not found: ${test}`);
  const result = await runCommand(run, { cwd: root, timeoutSec: TIMEOUT_SEC, env: evidenceEnv(root, evidence) });
  if (result.code === 0) {
    return { ok: false, reason: "the test passes before the fix, so it does not reproduce the bug", run: result };
  }
  const lock = {
    test: relative(root, testFile).replaceAll("\\", "/"),
    sha256: sha256(testFile),
    run,
    evidence: evidence ?? null,
    lockedAt: new Date().toISOString(),
    before: { code: result.code, timedOut: result.timedOut, output: result.output },
  };
  mkdirSync(dirname(lockPath(root)), { recursive: true });
  writeFileSync(lockPath(root), JSON.stringify(lock, null, 2) + "\n");
  return { ok: true, lock, run: result };
}

export async function verifyRepro(root) {
  if (!existsSync(lockPath(root))) throw new Error(`no ${LOCK_FILE}; run "repro lock" first`);
  const lock = JSON.parse(readFileSync(lockPath(root), "utf8"));
  const testFile = resolve(root, lock.test);
  if (!existsSync(testFile)) return { ok: false, reason: `locked test file was deleted: ${lock.test}`, lock };
  if (sha256(testFile) !== lock.sha256) {
    return { ok: false, reason: `locked test file changed after lock: ${lock.test}`, lock };
  }
  const result = await runCommand(lock.run, { cwd: root, timeoutSec: TIMEOUT_SEC, env: evidenceEnv(root, lock.evidence) });
  if (result.code !== 0) return { ok: false, reason: "the reproduction test still fails", lock, run: result };
  return { ok: true, lock, run: result };
}
