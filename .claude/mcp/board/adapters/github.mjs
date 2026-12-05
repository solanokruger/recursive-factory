// GitHub Issues through the REST API. The factory status is a label, factory:<status>, and the type is the
// issue's type (Bug, Feature) or one of its labels, as board.types in factory/config.json maps them.
// Token: GITHUB_TOKEN or GH_TOKEN, else `gh auth token`. A fine-grained token needs Issues: read and write, nothing more.
// GITHUB_API_URL points it at GitHub Enterprise Server. Both come from the project's .env or the environment (.env.example).
import { execFileSync } from "node:child_process";

const PREFIX = "factory:";
const DEFAULT_TYPES = { bug: ["bug"], feature: ["enhancement", "feature"] };

export function createBoard({ root, repo, types = {}, env = process.env }) {
  const api = (env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");
  const typeLabels = Object.fromEntries(
    Object.entries({ ...DEFAULT_TYPES, ...types }).map(([type, labels]) => [type, [labels].flat().map((l) => l.toLowerCase())]),
  );
  repo ||= originRepo(root);
  const base = `/repos/${repo}/issues`;
  let auth;

  async function request(method, path, body) {
    const res = await fetch(api + path, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${(auth ??= token(env))}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": "recursive-factory-board",
        ...(body && { "content-type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.json().then((j) => j.message, () => res.statusText);
      throw Object.assign(new Error(`GitHub ${method} ${path}: ${res.status} ${detail}`), { status: res.status });
    }
    return res.status === 204 ? null : res.json();
  }

  function toIssue(raw, withBody = true) {
    if (raw.pull_request) throw new Error(`#${raw.number} is a pull request, not an issue`);
    const labels = raw.labels.map((l) => (typeof l === "string" ? l : l.name));
    const lower = labels.map((l) => l.toLowerCase());
    const native = raw.type?.name?.toLowerCase();
    const type = typeLabels[native] ? native : (Object.keys(typeLabels).find((t) => typeLabels[t].some((l) => lower.includes(l))) ?? null);
    const status = labels.find((l) => l.startsWith(PREFIX))?.slice(PREFIX.length) ?? null;
    return {
      id: String(raw.number),
      title: raw.title,
      ...(withBody && { body: raw.body ?? "" }),
      type,
      status,
      state: raw.state,
      labels,
      url: raw.html_url,
    };
  }

  return {
    async getIssue(id) {
      return toIssue(await request("GET", `${base}/${number(id)}`));
    },

    async listIssues({ type, status, limit = 20 }) {
      const query = new URLSearchParams({ state: "open", per_page: "100", ...(status && { labels: PREFIX + status }) });
      const issues = (await request("GET", `${base}?${query}`)).filter((raw) => !raw.pull_request).map((raw) => toIssue(raw, false));
      return issues.filter((i) => !type || i.type === type).slice(0, limit);
    },

    async comment(id, body) {
      const created = await request("POST", `${base}/${number(id)}/comments`, { body });
      return { url: created.html_url };
    },

    async setStatus(id, status) {
      const n = number(id);
      const want = PREFIX + status;
      const { labels } = toIssue(await request("GET", `${base}/${n}`));
      for (const old of labels.filter((l) => l.startsWith(PREFIX) && l !== want)) {
        await request("DELETE", `${base}/${n}/labels/${encodeURIComponent(old)}`).catch((err) => { if (err.status !== 404) throw err; });
      }
      if (!labels.includes(want)) await request("POST", `${base}/${n}/labels`, { labels: [want] });
      return { id: n, status };
    },
  };
}

function number(id) {
  const n = String(id).trim().replace(/^#/, "");
  if (!/^\d+$/.test(n)) throw new Error(`"${id}" is not a GitHub issue number`);
  return n;
}

function token(env) {
  const t = env.GITHUB_TOKEN || env.GH_TOKEN || ghToken();
  if (!t) throw new Error("no GitHub token: set GITHUB_TOKEN (a fine-grained token with Issues: read and write), or run gh auth login");
  return t;
}

function ghToken() {
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

// owner/name from the origin remote, for https and ssh urls.
function originRepo(root) {
  let url = "";
  try {
    url = execFileSync("git", ["-C", root, "remote", "get-url", "origin"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {}
  const repo = url.match(/[/:]([^/:]+\/[^/]+?)(?:\.git)?$/)?.[1];
  if (!repo) throw new Error('no board.repo in factory/config.json and no GitHub origin remote; set "board": { "adapter": "github", "repo": "owner/name" }');
  return repo;
}
