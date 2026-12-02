# Setup flow

Prepares this project for the factory. `setup/setup.sh` from the factory repository has already copied `factory/` and `.claude/` here. This flow fills the project-specific parts and proves them.

1. **Fill `factory/config.json`** with real values. Read the repository first, and ask the developer only for what it cannot tell you.
   - **areas**: one per independently built part. Each area has:
     - `paths`: the folders it owns.
     - `stack`: the language, framework, and test framework.
     - `rules`: a conventions file, if the project has one.
     - `agent`: defaults to `<area>-specialist`. The factory ships `backend-specialist` and `frontend-specialist`. Any other area needs its own agent in `.claude/agents/`. Copy a specialist and change its conventions skill.
   - **gates**: the exact commands CI or the README uses to build, test, and lint. Each must be non-interactive, must not rewrite files (no `--fix`, no snapshot updates), and must exit non-zero on failure. Add a `smoke` gate with `needsApp: true` only when a smoke test exists.
   - **app**: the start command and the URL that answers once the app is up. Leave it out if there is no runnable app.
   - **protected**: paths no agent may change. Keep the defaults (`factory/` and `.claude/` among them, so no branch edits the checks it is judged by) and add the project's own, such as auth, payments, infrastructure, and migrations that need a DBA.

2. **Check.** Run `factory check` until it passes. It validates the config and the frontmatter of every factory agent.

3. **Gates.** Run `factory gates`. Every gate must pass on the current code. A gate that fails here blocks every flow, so fix the command or report the broken baseline to the developer.

4. **Templates.** `factory check` warns for every skill in `.claude/skills/` still shipped as a template. List them and say which agent uses each one. Writing them is the developer's job.

5. **Report** the final `factory/config.json`, the gates output, and the template list.
