---
agent: mayor
---

# /village:close

Close the current in-progress bead immediately, bypassing all remaining village roles.

## Template

Land the bead directly, skipping any remaining guard/inspector steps. The bead is the one named below, or else the single in-progress bead.

Request: $ARGUMENTS

All village operations go through plugin tools (`village_board`, etc.). Invoke them via the tool-calling interface, not as shell commands.

Use this workflow:

1. Invoke **village_board** to get a snapshot of the current village state.
2. If the request names a bead, use it. Otherwise identify all beads that are currently `in_progress` (across all roles).
   - If **zero** in-progress beads are found: report "No in-progress bead found. Nothing to close." and stop.
   - If **more than one** in-progress bead is found: report "Multiple in-progress beads found: <list ids>. Cannot auto-detect which to close. Please specify." and stop.
3. If a subagent is still running on the bead, tell the human and stop.
4. Mark it approved: `br comments add <id> "Closed by human via /village:close — remaining roles skipped"`, then `br update <id> --assignee mayor --status open`.
5. Invoke **village_land** with the bead id. It merges the bead's commits into the epic branch and closes it. If it reports uncommitted changes, relay that to the human; never discard them.
6. Report the outcome: "Bead `<id>` closed. Remaining village roles were skipped."

Important:
- This is the nuclear option: no guard checks, no inspector review.
- Never use `br close` for this: the bead's commits would stay behind on its own branch.
- Always include "Closed by human via /village:close" in the comment for traceability.
