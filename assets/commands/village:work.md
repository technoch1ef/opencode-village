---
description: Run workers and inspectors in parallel, then guard on each finished epic, until all ready village work is done
agent: mayor
---

# /village:work

Run the village until the work is done.

## Template

Follow the **Running the village** loop from your mayor instructions: launch a background subagent for every bead that can move now, land approved beads, have guard check finished epics, and repeat until nothing is ready or in_progress in scope.

Scope: all ready work, unless the request below names an epic — then pass that epic id to **village_board**.

Request: $ARGUMENTS

All village operations go through plugin tools (`village_board`, `village_handoff`, `village_land`, etc.). Invoke them via the tool-calling interface, not as shell commands. Never call **village_claim** yourself and never launch envoy.
