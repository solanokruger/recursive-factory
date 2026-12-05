import { execFileSync } from "node:child_process";
import { WORK_DIR } from "./config.mjs";

// Factory flows may always write these, besides the areas' own paths.
const FLOW_PATHS = ["openspec/"];

export function matches(file, pattern) {
  if (!pattern.includes("*")) {
    return pattern.endsWith("/") ? file.startsWith(pattern) : file === pattern || file.startsWith(`${pattern}/`);
  }
  const source = pattern
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) => ({ "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*" })[part] ?? part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join("");
  return new RegExp(`^${source}${pattern.endsWith("/") ? "" : "(?:/.*)?"}$`).test(file);
}

function changedFiles(root, base) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const files = [...git("diff", "--name-only", "--no-renames", base), ...git("ls-files", "--others", "--exclude-standard")];
  // The run's own folder is the factory's output, not part of the change.
  return [...new Set(files)].filter((f) => !f.startsWith(`${WORK_DIR}/`)).sort();
}

export function checkScope(config, { base, areas }) {
  const unknown = areas.filter((a) => !(a in config.areas));
  if (unknown.length) throw new Error(`unknown area(s): ${unknown.join(", ")}. Known: ${Object.keys(config.areas).join(", ")}`);
  const allowed = areas.length
    ? areas.flatMap((a) => config.areas[a].paths)
    : [...Object.values(config.areas).flatMap((a) => a.paths), ...FLOW_PATHS];

  const files = changedFiles(config.root, base).map((file) => {
    if (config.protected.some((p) => matches(file, p))) return { file, status: "protected" };
    if (!allowed.some((p) => matches(file, p))) return { file, status: "outside" };
    return { file, status: "ok" };
  });
  return { ok: files.every((f) => f.status === "ok"), base, areas, files };
}
