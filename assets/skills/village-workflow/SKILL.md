---
name: village-workflow
description: Agentic Village epic/task workflow — roles, status flow, and handoff conventions driven by village_* plugin tools. Use ONLY when acting as a village role (mayor, worker, guard, inspector, envoy) or when the user explicitly requests village/beads work. Default agents (build, plan, explore, general) must not load this skill.
---

The village workflow coordinates five roles (mayor, worker, guard, inspector, envoy) through a deterministic chain of plugin tools. Always prefer a `village_*` tool over any equivalent shell command.

## Bead body template

Every implementation bead must include these sections (validated by `village_lint` and `village_scaffold`):

```md
## Context

## Skills
- village-workflow

## Branch
`epic/<name>`

## Acceptance Criteria
- [ ] ...

## Notes
```

## Roles

- **Mayor** — research, ask clarifying questions, draft an epic + child beads (each with `## Skills`), create them via `village_scaffold`. On `/village:work`, runs workers and inspectors as parallel background subagents, lands approved beads, and has guard check each finished epic, until the work is done. Merges other branches (e.g. a finished epic into `main`) when the human asks. No code changes.

- **Worker** — implement exactly what the bead asks for, run the checks that cover the change, make local commits, hand off to inspector. No pushes.
- **Inspector** — review each bead in detail: AC coverage, behavior, looks, scope, regressions. Hand to mayor for landing on approval, or return to worker. No edits.
- **Guard** — run linters/tests/build on an epic once all its beads have landed, or whenever mayor asks. Commands only; reports PASS or FAIL. Beads are never assigned to it.
- **Envoy** — push the epic branch and open a PR. Optional terminal step, invoked via `/village:envoy`.
- **Errand** — quick jobs mayor sends out directly. Not part of the chain: no beads, no worktree, no review.

Worker, inspector and guard run as mayor's subagents: each run processes exactly one bead (guard: usually an epic) and returns one line (`<bead-id>: <outcome>`).

## Branches and worktrees

- The bead's `## Branch` (`epic/<name>`) is where finished work is merged. Nobody works on it directly.
- Each bead is implemented and reviewed on its own `bead/<id>` branch, in its own `git gtr` worktree. `village_claim` creates both and moves the session there.
- `village_land` merges an approved bead into the epic branch and removes its worktree. Beads that depend on it become ready then, and start from the updated epic branch.
- All worktrees share one beads database, so `br` works the same in each.
- Project setup for new worktrees (copying `.env`, installing dependencies) belongs in gtr config: `gtr.copy.include` and `gtr.hook.postCreate`.

## Status + assignee flow

All transitions go through plugin tools. Use `blocked` only when genuinely blocked, never as "in review".

| From → To | Tool |
|-----------|------|
| (initial) ready bead → start work | `village_claim` |
| worker → inspector (everything committed) | `village_handoff { to: "inspector" }` |
| inspector → worker (changes requested) | `village_handoff { to: "worker" }` |
| inspector → mayor (approved) | `village_handoff { to: "mayor" }` |
| inspector → mayor (out of scope) | `village_handoff { to: "mayor", status: "blocked" }` |
| mayor → worker / inspector (after the human decides) | `village_handoff` |
| mayor → close (approved bead) | `village_land` |
| mayor → close (epic, after guard passed its current commit) | `village_land` |
| mayor → worker (merge conflict) | `village_land` does this itself |

The mayor never claims; the envoy runs only via the `/village:envoy` slash command.

## Tool reference

| Tool | When to use |
|------|-------------|
| `village_claim` | Start or resume the given bead in its own worktree; guard: open an epic or bead for checking. |
| `village_handoff` | Atomically post a handoff comment + reassign + set status. |
| `village_land` | Merge an approved bead into the epic branch and close it; close a finished epic. |
| `village_scaffold` | Create an epic and child beads with linkage, dependencies (`depends_on`) and lint validation. |
| `village_lint` | Validate an existing bead body before claiming work. |
| `village_board` | Read-only ASCII board (roles × statuses) with a one-line summary per bead. |
| `village_orphans` | Report orphan/suspect-assignee beads and assign orphans to worker. |

## Commit hygiene

The `.beads/` directory may be gitignored in a project. Never explicitly stage it (`git add .beads/`) or force-add it (`git add -f .beads/`). Use `git add -A`, which respects `.gitignore` automatically. If the directory is tracked (not gitignored), `git add -A` will include it with no special handling needed.

## Beads CLI essentials

**Note:** `br` never executes git commands. The beads database lives in the main checkout; never commit `.beads/` from a bead worktree.

- Village roles use Beads for all work tracking (`br create`, `br update`, `br close`) — never markdown files or TodoWrite.
- If you were dropped into a new/compacted village session, run `br prime` to recover Beads context.
- Keep bead bodies free of secrets (no tokens/keys/seed phrases).
- Priority: P0=critical, P1=high, P2=medium, P3=low, P4=backlog (use numbers, not words).
- Types: task, bug, feature, epic, question, docs.

```bash
br ready
br list --status open
br show <id>
br update <id> --status in_progress
br close <id> --reason "..."
```

### Shell snippets (copy/paste safe)

- Avoid literal `\n` tokens between commands (e.g. `br create ...; \nbr update ...`); in zsh/bash, `\nbr` is parsed as `nbr`.
- Prefer fenced code blocks with real newlines, or `&&`/`;` separators on a single line:

```bash
br create "..." && br update <id> --status in_progress
```

## Cross-repo handoff template

When a bead's work is complete and the next agent (in this repo or another) needs context, post a structured handoff comment on the bead with **exactly** this shape:

```md
## Handoff Summary
- Goal:
- Current status:
- What changed (files + brief):

## Interface / Contract Changes
- Endpoints / schema changes:
- Sample requests/responses:
- Error cases:

## How to verify
- Commands run + results:
- Remaining tests to run:

## Next repo tasks (copy/paste)
- Task 1:
- Task 2:
- Acceptance criteria:
```

This template is also appropriate for the body of a follow-up bead created in another repository.

## Private skills

- Store private, per-project skills under `~/.config/opencode/skills-private/<name>/SKILL.md`.
- Keep skills and bead bodies free of secret values (no private keys, tokens, seed phrases).
