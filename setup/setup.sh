#!/usr/bin/env bash
# Prepare a project for the factory: pstack (official Claude Code plugin), OpenSpec, and the factory itself (plain .claude/ and factory/ files).
# Safe to rerun: every step converges to the same end state.
set -euo pipefail

OPENSPEC_VERSION="2.2.0"
NODE_MIN="22.20.0"

usage() {
  cat <<'EOF'
usage: setup/setup.sh <project dir> [--skip-pstack] [--skip-openspec] [--skip-factory]

  pstack    installs the official Claude Code build of pstack from github.com/cursor/plugins
  openspec  installs the openspec CLI globally (npm) and runs `openspec init` for Claude Code
  factory   copies .claude/ and factory/ into the project. Reruns update the factory's machinery
            and keep what is yours: agents, convention templates, and factory/config.json

Needs bash, git, node >= 22.20, npm, and the claude CLI. On Windows, run it from Git Bash.
EOF
}

abs() { (cd "$1" && (pwd -W 2>/dev/null || pwd)); }
step() { printf '\n== %s\n' "$*"; }
die() { printf 'setup: %s\n' "$*" >&2; exit 1; }

# Remove plugins an older setup installed from marketplaces whose name matches $1 (a regex).
# The uninstall fails when that marketplace is already gone, so the settings entries are removed directly too.
forget_plugins() {
  local settings="$PROJECT/.claude/settings.json" id
  [ -f "$settings" ] || return 0
  for id in $(node -e '
    const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), re = new RegExp(process.argv[2]);
    for (const k of Object.keys(s.enabledPlugins ?? {})) if (re.test(k.split("@")[1])) console.log(k);
  ' "$settings" "$1"); do
    (cd "$PROJECT" && claude plugin uninstall "$id" --scope project >/dev/null 2>&1) || true
    echo "removed $id, left by an older setup"
  done
  node -e '
    const fs = require("fs"), [file, pattern] = process.argv.slice(1), re = new RegExp(pattern);
    const s = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const k of Object.keys(s.enabledPlugins ?? {})) if (re.test(k.split("@")[1])) delete s.enabledPlugins[k];
    for (const k of Object.keys(s.extraKnownMarketplaces ?? {})) if (re.test(k)) delete s.extraKnownMarketplaces[k];
    fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n");
  ' "$settings" "$1"
}

PROJECT="" SKIP_PSTACK=0 SKIP_OPENSPEC=0 SKIP_FACTORY=0
for arg in "$@"; do
  case "$arg" in
    --skip-pstack) SKIP_PSTACK=1 ;;
    --skip-openspec) SKIP_OPENSPEC=1 ;;
    --skip-factory) SKIP_FACTORY=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) usage; die "unknown option $arg" ;;
    *) [ -z "$PROJECT" ] || die "only one project dir"; PROJECT="$arg" ;;
  esac
done
[ -n "$PROJECT" ] || { usage; exit 2; }
[ -d "$PROJECT" ] || die "not a directory: $PROJECT"

FACTORY="$(abs "$(dirname "${BASH_SOURCE[0]}")/..")"
PROJECT="$(abs "$PROJECT")"
[ "$PROJECT" != "$FACTORY" ] || die "point it at your project, not at the factory repository"

step "prerequisites"
for tool in git node npm claude; do
  command -v "$tool" >/dev/null || die "$tool not found on PATH"
done
node -e '
  const [want, have] = [process.argv[1], process.versions.node].map((v) => v.split(".").map(Number));
  const diff = want.map((w, i) => have[i] - w).find((d) => d !== 0) ?? 0;
  process.exit(diff < 0 ? 1 : 0);
' "$NODE_MIN" || die "node $(node -v) is older than $NODE_MIN"
git -C "$PROJECT" rev-parse --is-inside-work-tree >/dev/null 2>&1 \
  || printf 'warning: %s is not a git repository. The factory flows need one.\n' "$PROJECT"
echo "project: $PROJECT"
echo "factory: $FACTORY"

if [ "$SKIP_PSTACK" = 0 ]; then
  step "pstack"
  # The official Claude Code build, straight from GitHub. Both commands are idempotent.
  cd "$PROJECT"
  claude plugin marketplace add cursor/plugins --scope project
  claude plugin install pstack@cursor-plugins --scope project
  # pstack skills can't be invoked by an agent, so the factory's agents read them from the plugin folder.
  # It sits outside the project, so headless runs need a read permission for it.
  node -e '
    const fs = require("fs"), file = process.argv[1], rule = process.argv[2];
    const s = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    s.permissions ??= {}; s.permissions.allow ??= [];
    if (!s.permissions.allow.includes(rule)) { s.permissions.allow.push(rule); fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n"); console.log(`allowed ${rule}`); }
  ' "$PROJECT/.claude/settings.json" "Read(~/.claude/plugins/cache/cursor-plugins/pstack/**)"
  # An older setup rewrote pstack into a local .pstack/ marketplace; with both, pstack would load twice.
  forget_plugins '^pstack-'
  [ ! -d "$PROJECT/.pstack" ] || echo "note: $PROJECT/.pstack/ is no longer used and can be deleted"
  ! grep -qF "@.pstack/pstack-models.md" "$PROJECT/CLAUDE.md" 2>/dev/null \
    || echo "note: CLAUDE.md still has the old '## pstack' block that imports .pstack/; delete that block"
fi

if [ "$SKIP_OPENSPEC" = 0 ]; then
  step "openspec"
  export OPENSPEC_TELEMETRY=0
  if [ "$(openspec --version 2>/dev/null || true)" != "$OPENSPEC_VERSION" ]; then
    npm install --global "@fission-ai/openspec@$OPENSPEC_VERSION"
  fi
  (cd "$PROJECT" && openspec init --tools claude --scope project --no-animation . </dev/null)
fi

if [ "$SKIP_FACTORY" = 0 ]; then
  step "factory"
  # Replaced by dispatcher_agent and .claude/workflows/; left behind by an older setup.
  for p in .claude/skills/factory .claude/skills/specialist-workflow; do
    [ ! -e "$PROJECT/$p" ] || { rm -rf "${PROJECT:?}/$p"; echo "removed $p (replaced by dispatcher_agent and .claude/workflows/)"; }
  done
  # The bug workflow no longer reproduces before the fix; the fix brings its own regression test.
  for p in .claude/agents/bug-reproducer.md .claude/skills/bug-reproduction; do
    [ ! -e "$PROJECT/$p" ] || { rm -rf "${PROJECT:?}/$p"; echo "removed $p (the bug workflow no longer has a reproduction step)"; }
  done
  [ ! -f "$PROJECT/factory/report.css" ] || echo "note: factory/report.css is no longer used (the report carries its own styles) and can be deleted"
  # Each run's folder moved to factory/work/<branch>/; the evidence moved there too.
  for p in .claude/work .factory; do
    [ ! -d "$PROJECT/$p" ] || echo "note: $p/ is no longer used (runs live in factory/work/<branch>/) and can be deleted"
  done
  # The factory's own machinery: always replaced, so a rerun updates it.
  # review-checklist and test-standards hold in any language; each stack's rules go in the conventions skills.
  for p in .claude/workflows .claude/skills/task-breakdown .claude/skills/review-checklist .claude/skills/test-standards factory/bin factory/lib factory/RULES.md; do
    rm -rf "${PROJECT:?}/$p"
    mkdir -p "$(dirname "$PROJECT/$p")"
    cp -R "$FACTORY/$p" "$PROJECT/$p"
    echo "updated $p"
  done
  # The board connector, an MCP server for the issue board. The server and the shipped adapters are replaced;
  # an adapter you wrote for another board stays.
  mkdir -p "$PROJECT/.claude/mcp"
  cp -R "$FACTORY/.claude/mcp/." "$PROJECT/.claude/mcp/"
  echo "updated .claude/mcp (adapters you wrote are kept)"
  node -e '
    const fs = require("fs"), [mcpFile] = process.argv.slice(1);
    const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {});
    const write = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2) + "\n");
    const server = { type: "stdio", command: "node", args: ["${CLAUDE_PROJECT_DIR:-.}/.claude/mcp/board/server.mjs"] };
    const mcp = read(mcpFile);
    mcp.mcpServers ??= {};
    if (JSON.stringify(mcp.mcpServers.board) !== JSON.stringify(server)) { mcp.mcpServers.board = server; write(mcpFile, mcp); console.log("registered the board MCP server in .mcp.json"); }
  ' "$PROJECT/.mcp.json"
  # Yours once copied: agent models, convention and contract templates, and config. A rerun never overwrites them.
  cd "$FACTORY"
  for p in factory/config.json .claude/agents/*.md .claude/skills/*/; do
    p="${p%/}"
    case "$p" in .claude/skills/task-breakdown|.claude/skills/review-checklist|.claude/skills/test-standards) continue ;; esac
    if [ -e "$PROJECT/$p" ]; then
      echo "kept    $p (yours; delete it and rerun to get the factory's version)"
    else
      mkdir -p "$(dirname "$PROJECT/$p")"
      cp -R "$FACTORY/$p" "$PROJECT/$p"
      echo "added   $p"
    fi
  done
  # A workflow repeats its agent's model and effort. The agents are yours, so copy their values into the fresh workflows.
  node -e '
    const fs = require("fs"), path = require("path"), root = process.argv[1];
    const field = (text, key) => text.match(new RegExp("^" + key + ":[ \\t]*(.+)$", "m"))?.[1].trim();
    const dir = path.join(root, ".claude", "workflows");
    for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".md"))) {
      const file = path.join(dir, f), text = fs.readFileSync(file, "utf8"), agent = field(text, "agent");
      const agentFile = path.join(root, ".claude", "agents", agent + ".md");
      if (!agent || agent === "area" || !fs.existsSync(agentFile)) continue;
      const a = fs.readFileSync(agentFile, "utf8");
      const lines = ["model", "effort"].filter((k) => field(a, k)).map((k) => k + ": " + field(a, k) + "\n").join("");
      const out = text.replace(/^model:.*\r?\n/m, "").replace(/^effort:.*\r?\n/m, "").replace(/^(agent:.*\r?\n)/m, (m) => m + lines);
      if (out !== text) { fs.writeFileSync(file, out); console.log("synced  .claude/workflows/" + f + " with " + agent); }
    }
  ' "$PROJECT"
  # The audit report: rewritten whenever the session or a subagent stops (live), and at SessionEnd, once Claude Code has written the real cost. It never fails the session.
  node -e '
    const fs = require("fs"), [file, command] = process.argv.slice(1);
    const s = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    s.hooks ??= {};
    let changed = false;
    for (const event of ["Stop", "SubagentStop", "SessionEnd"]) {
      s.hooks[event] ??= [];
      if (!s.hooks[event].some((m) => (m.hooks ?? []).some((h) => h.command === command))) {
        s.hooks[event].push({ hooks: [{ type: "command", command }] });
        changed = true;
      }
    }
    if (changed) { fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n"); console.log("added the audit report hooks (Stop, SubagentStop, SessionEnd)"); }
  ' "$PROJECT/.claude/settings.json" 'node "$CLAUDE_PROJECT_DIR/factory/bin/factory.mjs" report --hook'
  for ignore in /factory/work/; do
    grep -qxF "$ignore" "$PROJECT/.gitignore" 2>/dev/null || { printf '%s\n' "$ignore" >> "$PROJECT/.gitignore"; echo "added $ignore to .gitignore"; }
  done
  # Connections and credentials live in the project's .env, described by .env.example. The board server reads .env
  # in its own process, so agents never need to: Read on it is denied, and git ignores it.
  if [ ! -f "$PROJECT/.env.example" ]; then
    cp "$FACTORY/.env.example" "$PROJECT/.env.example"; echo "added   .env.example"
  elif ! grep -q "^GITHUB_TOKEN=" "$PROJECT/.env.example"; then
    { printf '\n'; cat "$FACTORY/.env.example"; } >> "$PROJECT/.env.example"; echo "added the factory's variables to .env.example"
  fi
  git -C "$PROJECT" check-ignore -q .env 2>/dev/null || { printf '/.env\n' >> "$PROJECT/.gitignore"; echo "added /.env to .gitignore"; }
  node -e '
    const fs = require("fs"), [file, rule] = process.argv.slice(1);
    const s = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    s.permissions ??= {}; s.permissions.deny ??= [];
    if (!s.permissions.deny.includes(rule)) { s.permissions.deny.push(rule); fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n"); console.log(`denied ${rule} to every agent`); }
  ' "$PROJECT/.claude/settings.json" "Read(./.env)"
  # Agents other than Claude Code read AGENTS.md; Claude Code reads CLAUDE.md.
  notes="$PROJECT/CLAUDE.md"; [ -f "$PROJECT/AGENTS.md" ] && notes="$PROJECT/AGENTS.md"
  if ! grep -qxF "## Software factory" "$notes" 2>/dev/null; then
    { [ -s "$notes" ] && printf '\n'; cat "$FACTORY/setup/factory-section.md"; } >> "$notes"
    echo "added the factory section to $(basename "$notes")"
  fi
  # The factory was a plugin before 0.2; with both, the flows would load twice.
  forget_plugins '^recursive-factory$'
  node "$PROJECT/factory/bin/factory.mjs" check --config "$PROJECT/factory/config.json" | sed -n '1,3p' || true
fi

step "done"
cat <<EOF
In $PROJECT:
  claude                                    accept the trust prompt once, then run /pstack:setup-pstack
  claude --agent dispatcher_agent "setup"   fill factory/config.json and prove every gate
Every factory run starts the same way: claude --agent dispatcher_agent "bug <report>", "feature <request>", or "issue <id>".
"issue <id>" reads the issue through the board MCP server: copy .env.example to .env and set GITHUB_TOKEN, or run gh auth login.
Work runs on feat/<issue>-<title> or fix/<issue>-<title>, in the folder factory/work/<branch>/: report.html, the evidence,
spec/, one T001-<title>/ folder per task, and task-registry.html.
EOF
