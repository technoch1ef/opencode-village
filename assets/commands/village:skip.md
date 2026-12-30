---
agent: mayor
---

# /village:skip

Skip the current in-progress bead one step forward in the village chain, or close a finished epic without a guard pass.

## Template

Advance the bead to the next role without performing its work. The bead is the one named below, or else the single in-progress bead.

Request: $ARGUMENTS

All village operations go through plugin tools (`village_board`, `village_handoff`, etc.). Invoke them via the tool-calling interface, not as shell commands.

Use this workflow:

1. Invoke **village_board** to get a snapshot of the current village state.
2. If the request names a bead, use it. Otherwise identify all beads that are currently `in_progress` (across all roles).
   - If **zero** in-progress beads are found: report "No in-progress bead found. Nothing to skip." and stop.
   - If **more than one** in-progress bead is found: report "Multiple in-progress beads found: <list ids>. Cannot auto-detect which to skip. Please specify." and stop.
3. From that bead, determine the **current assignee role** (worker, inspector, or envoy).
4. Advance the bead based on the current role:

   | Current Role | Action |
   |--------------|--------|
   | **worker** | Invoke `village_handoff { bead: "<id>", to: "inspector", note: "Skipped by human via /village:skip" }` |
   | **inspector** | Comment "Approved (skipped by human via /village:skip)", run `br update <id> --assignee mayor --status open`, then invoke `village_land` |
   | **envoy** | Close the bead with reason: "Completed (skipped by human via /village:skip)" |

   If the request names an **epic** whose beads have all landed, waive its guard check: `br comments add <id> "[guard PASS <commit>] Waived by human via /village:skip"`, with the full hash from `git rev-parse <epic-branch>`, then invoke `village_land` with the epic id.

5. Report the outcome: "Bead `<id>` skipped from <role> to <next step>."

Important:
- If a subagent is still running on the bead, tell the human and stop.
- Use `village_handoff` for role transitions (worker→inspector).
- Only close an envoy bead directly. Inspector beads must go through `village_land`, or their commits never reach the epic branch.
- Always include "Skipped by human via /village:skip" in handoff notes and close reasons for traceability.
