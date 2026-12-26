Agentic Village

This plugin defines a 5-role village workflow for OpenCode:
- `mayor` — research, plan, create epics and child beads
- `worker` — implement bead tasks, run the checks that cover the change, make local commits, hand off to guard
- `guard` — run tests/linters/build, hand off to inspector on green or return to worker
- `inspector` — read-only judgment: AC coverage, scope check, regression sniff
- `envoy` — push branches, create PRs, handle releases (optional terminal step)

Plus `errand`, which does small jobs for mayor outside the workflow: no beads, no review.

Key pieces

- Agents: `agents/{mayor,worker,inspector,guard,envoy,errand}.md`
- Tools: `village_claim`, `village_handoff`, `village_scaffold`, `village_lint`, `village_board`, `village_land`, `village_orphans`
- Public skills: `skills/*/SKILL.md` (always include `village-workflow`)
- Private skills (local-only): `skills-private/*/SKILL.md` (gitignored)

Commands

All slash commands are namespaced under `/village:`:

| Command | Description |
|---------|-------------|
| `/village:work [epic]` | Mayor runs workers/guards/inspectors in parallel until the work is done |
| `/village:board` | Show a read-only at-a-glance view of village state |
| `/village:envoy` | Dispatch envoy to push a branch and open a PR |
| `/village:orphans` | Report and fix unassigned beads |

Commands are installed under `commands/village/` (subdirectory → `/village:` namespace in OpenCode).

Private skills

1. Create a private skill folder:
   - `~/.config/opencode/skills-private/project-myrepo/SKILL.md`
2. Keep private skills free of secret values (no private keys, tokens, seed phrases).

Running the workflow

1. Start OpenCode in your project repo and use `mayor`.
2. Mayor clarifies scope, drafts an epic + child beads, and creates them via `village_scaffold`.
3. In the same mayor session, run `/village:work` (optionally naming an epic). Mayor launches background subagents for the beads that can move (at most 3 at a time), each in its own `git gtr` worktree, until no work is left. Inspect a subagent's session with `ctrl+x right/left` (cycle children) and `ctrl+x up` (back to parent).
4. Worker implements, commits locally, then hands off to guard via `village_handoff`.
5. Guard runs checks (tests/linters/build) and hands off to inspector (green) or returns to worker (red).
6. Inspector reviews read-only — verifies AC coverage, scope, regressions — then hands it to mayor or returns it to worker.
   Mayor merges approved beads into the epic branch with `village_land`, which closes them.
   When a bead is returned to mayor as blocked, mayor asks you how to proceed.
7. Optionally, envoy pushes branches and opens PRs via `/village:envoy`.

Notes

- Mayor never makes code/config/doc changes; it creates beads and delegates the work to subagents.
- Always claim work via `village_claim`: it moves the session into the bead's own worktree, so parallel agents never share a working directory.
