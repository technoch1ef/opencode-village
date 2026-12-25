/**
 * `village_claim` tool — start (or resume) one specific bead in its own worktree.
 *
 * Mayor picks the bead and passes its id, so any number of worker, guard and
 * inspector sessions can run at once without racing for the same bead.
 *
 * @module
 */

import { tool } from "../lib/tool";
import { execBrJson, formatIssueLine } from "../lib/br";
import type { SessionHelpers } from "../lib/sessions";
import type { BrIssue } from "../lib/shared";
import {
  beadBranch,
  ensureBeadWorktree,
  ensureEpicWorktree,
  parseBranchFromBody,
  withRepoLock,
} from "../lib/worktree";

const CLAIM_ROLES = new Set(["worker", "guard", "inspector"]);

/**
 * Create the `village_claim` tool definition, bound to session helpers.
 */
export function createClaimTool(helpers: SessionHelpers) {
  return tool({
    description:
      "Start or resume the given bead as worker/guard/inspector: marks it in_progress and moves this session into the bead's own git worktree. " +
      "Guard may also pass an epic id to run the final check on the epic branch.",
    args: {
      bead: tool.schema.string(),
    },
    async execute(args, context) {
      const { directory, agent: role } = context;
      if (!CLAIM_ROLES.has(role)) {
        throw new Error(`village_claim is for worker, guard and inspector (session agent: ${role})`);
      }

      const br = { cwd: directory, actor: role };
      const [bead] = await execBrJson<BrIssue[]>(["show", args.bead, "--json"], br);
      const epicBranch = parseBranchFromBody(bead.description);
      if (!epicBranch) throw new Error(`${bead.id} has no ## Branch section`);

      if (bead.issue_type === "epic") {
        if (role !== "guard") throw new Error(`${bead.id} is an epic; only guard can check it`);
        const path = await withRepoLock(directory, () => ensureEpicWorktree(directory, epicBranch));
        await helpers.moveSession(context.sessionID, path);
        return `final check: ${formatIssueLine(bead)}\nworktree: ${path}\nbranch: ${epicBranch}`;
      }

      if (bead.assignee !== role) {
        throw new Error(`${bead.id} is assigned to ${bead.assignee || "nobody"}, not ${role}`);
      }
      const resumed = bead.status === "in_progress";
      if (!resumed) {
        const ready = await execBrJson<BrIssue[]>(
          ["ready", "--assignee", role, "--limit", "0", "--json"],
          br,
        );
        if (!ready.some((b) => b.id === bead.id)) {
          throw new Error(`${bead.id} is not ready (status ${bead.status}, or waiting on another bead)`);
        }
      }

      const path = await withRepoLock(directory, () =>
        ensureBeadWorktree(directory, bead.id, epicBranch),
      );
      await execBrJson(["update", bead.id, "--status", "in_progress", "--json"], br);
      await helpers.moveSession(context.sessionID, path);

      return (
        `${resumed ? "resumed" : "claimed"}: ${formatIssueLine({ ...bead, status: "in_progress" })}\n` +
        `worktree: ${path}\nbranch: ${beadBranch(bead.id)} (from ${epicBranch})`
      );
    },
  });
}
