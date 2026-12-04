import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

// Claude Code keeps a project's transcripts in ~/.claude/projects/<slug>/, where the slug is the
// project's absolute path with every character other than a letter, digit, or `-` turned into `-`.
export const projectSlug = (root) => root.replace(/[^A-Za-z0-9-]/g, "-");
export const projectDir = (root, home = homedir()) => join(home, ".claude", "projects", projectSlug(root));

export function readJsonl(file) {
  return readFileSync(file, "utf8").split("\n").flatMap((line) => {
    if (!line.trim()) return [];
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

// The session's main transcript: the named one, or the newest in the project's folder.
export function findTranscript(root, sessionId, home) {
  const dir = projectDir(root, home);
  if (!existsSync(dir)) return null;
  if (sessionId) {
    const file = join(dir, `${sessionId}.jsonl`);
    return existsSync(file) ? file : null;
  }
  const files = readdirSync(dir).filter((f) => f.endsWith(".jsonl")).map((f) => join(dir, f));
  return files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] ?? null;
}

// Main records, plus one entry per subagent from <session>/subagents/agent-<id>.jsonl and its .meta.json.
export function loadSession(file) {
  const main = readJsonl(file);
  const dir = join(file.replace(/\.jsonl$/, ""), "subagents");
  const subagents = existsSync(dir)
    ? readdirSync(dir).filter((f) => /^agent-.+\.jsonl$/.test(f)).map((f) => {
      const id = f.slice("agent-".length, -".jsonl".length);
      const metaFile = join(dir, `agent-${id}.meta.json`);
      const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, "utf8")) : {};
      return { id, meta, records: readJsonl(join(dir, f)) };
    })
    : [];
  const last = (type) => main.filter((r) => r.type === type).pop();
  return {
    file,
    sessionId: main.find((r) => r.sessionId)?.sessionId ?? basename(file, ".jsonl"),
    agentSetting: last("agent-setting")?.agentSetting ?? null,
    branch: main.filter((r) => r.gitBranch).pop()?.gitBranch ?? null,
    cost: last("cost-state") ?? null,
    main,
    subagents,
  };
}
