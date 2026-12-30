# @technoch1ef/opencode-village

Role-driven "Agentic Village" workflow for [OpenCode](https://opencode.ai) — agents claim, implement, review, and verify work through a structured handoff chain backed by [Beads](https://github.com/Dicklesworthstone/beads_rust) for AI-native issue tracking.

## Requirements

- OpenCode v2 (plugin API `@opencode-ai/plugin` 2.x / current beta). For OpenCode 1.x, use `@technoch1ef/opencode-village@0.7`.
- [`beads_rust`](https://github.com/Dicklesworthstone/beads_rust) installed (the plugin uses it as its backing store)
- [`git gtr`](https://github.com/coderabbitai/git-worktree-runner) installed (each bead gets its own worktree)
- [`@technoch1ef/opencode-beads-rust`](https://www.npmjs.com/package/@technoch1ef/opencode-beads-rust) plugin installed in OpenCode
- Node >= 20

## Install

```bash
npm i -D @technoch1ef/opencode-village @technoch1ef/opencode-beads-rust
npx @technoch1ef/opencode-village init --all
# Restart OpenCode
```

## Roles

| Role | Responsibility |
|------|---------------|
| **mayor** | Research, plan, create epics and child beads with `village_scaffold`; runs workers and inspectors in parallel via `/village:work`, has guard check finished epics, lands approved beads and merges branches when you ask |
| **worker** | Implement bead tasks, run the checks that cover the change, make local commits, hand off to inspector |
| **inspector** | Review each bead in detail: AC coverage, behavior, looks, scope, regressions; hand approved beads to mayor for landing or return to worker |
| **guard** | Run tests/linters/build once per epic, when all its beads have landed, or whenever mayor asks. Commands only, no judgment |
| **envoy** | Push, create PRs, handle releases (optional terminal step) |
| **errand** | One small job, fast: no beads, no worktree, no review. Mayor sends it out directly |

**Handoff chain:** mayor → worker → inspector → mayor (lands the bead), then guard once per epic → envoy (optional)

You only talk to the **mayor**: plan the epic with it, then run `/village:work` in the same session. Mayor runs up to 3 ready beads at the same time, until the work is done. It stops to ask you only when a bead is returned to it. Envoy never runs automatically — use `/village:envoy`.

## Parallel work

- Each bead gets its own `git gtr` worktree on a `bead/<id>` branch, cut from the epic branch. Your own checkout is not touched.
- Beads run in parallel unless one is marked as depending on another (`depends_on` in `village_scaffold`). Mayor plans for as few dependencies as possible.
- `village_land` merges each approved bead into the epic branch. A merge conflict sends the bead back to worker. When all beads have landed, guard runs the full checks on the epic branch; the epic closes only if they pass. Failures become new beads. You can ask mayor for a guard check at any other time.
- At most 3 agents run at a time. To change that, say so: `/village:work at most 5 at a time`.

New worktrees start without ignored files such as `.env` and `node_modules`. Configure this once per project, otherwise every agent has to install dependencies itself:

```bash
git gtr config add gtr.copy.include "**/.env*"
git gtr config add gtr.hook.postCreate "npm install"
```

## Commands

| Command | Description |
|---------|-------------|
| `/village:work [epic]` | Mayor runs workers and inspectors in parallel, then guard on each finished epic (3 at a time) until all ready work (or the named epic) is done |
| `/village:board` | Show a read-only at-a-glance view of village state, with a one-line summary per bead |
| `/village:skip [bead]` | Move a bead one step forward without doing that step, or close a finished epic without a guard pass |
| `/village:close [bead]` | Land a bead now, skipping the remaining checks |
| `/village:envoy <epic>` | Dispatch envoy to push an epic's branch and open a PR |
| `/village:orphans` | Report and fix unassigned beads |

## Tools

The plugin exposes all village operations as `village_*` tools. Agents and skills should always invoke these tools directly rather than shelling out to underlying CLIs.

| Tool | Description |
|------|-------------|
| `village_claim` | Start or resume a given bead in its own worktree |
| `village_handoff` | Atomically hand off a bead to another role with a standardized comment |
| `village_land` | Merge an approved bead into the epic branch and close it; close an epic that guard passed |
| `village_scaffold` | Create an epic + child beads, with dependencies and body validation |
| `village_lint` | Validate an existing bead body for required sections and content |
| `village_board` | Read-only ASCII board showing village state (roles × statuses) and a summary line per bead |
| `village_orphans` | Report orphan/suspect-assignee beads and assign orphans to worker |

## Skills

| Skill | Purpose |
|-------|---------|
| `village-workflow` | Roles, status flow, handoff conventions; loaded on every implementation bead |

## Customization

### Private skills

Store per-project skills in `~/.config/opencode/skills-private/<name>/SKILL.md`. These are gitignored and loaded alongside public skills.

### Agent overrides

Agents are installed to `~/.config/opencode/agents/`. Edit any agent's markdown file to customize tools, permissions, or workflow instructions. Re-running `init` will prompt before overwriting.

Guard runs on `anthropic/claude-sonnet-5-6#low` (low reasoning); the other roles inherit mayor's model. If you use another provider, change or remove the `model` line in `agents/guard.md`.

## Upgrade

```bash
npm i -D @technoch1ef/opencode-village@latest
npx @technoch1ef/opencode-village init --all --force
# Restart OpenCode
```

The `--force` flag overwrites existing agent prompts, commands, and skills with the latest versions. Your private skills in `skills-private/` are never touched.

## Smoke test

1. Install and initialize:
   ```bash
   npm i -D @technoch1ef/opencode-village @technoch1ef/opencode-beads-rust
   npx @technoch1ef/opencode-village init --all
   ```
2. Start OpenCode and verify the mayor agent loads as the default agent.
3. In the mayor session, run `/village:work` to confirm mayor launches the worker subagent.
4. Run `/village:board` to verify the village state renders.

## License

MIT — see [LICENSE](./LICENSE)
