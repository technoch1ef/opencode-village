/**
 * `village_land` tool — merge an approved bead into its epic branch and close it.
 *
 * Given an epic, closes it once all its children are closed and guard passed its current commit.
 *
 * @module
 */

import { tool } from "../lib/tool";
import { execBrJson, execFileText } from "../lib/br";
import type { BrIssue } from "../lib/shared";
import {
  beadBranch,
  branchExists,
  ensureEpicWorktree,
  git,
  listWorktrees,
  parseBranchFromBody,
  withRepoLock,
} from "../lib/worktree";
import { epicChildIds } from "./board";
import { formatGuardResult } from "./claim";
import { formatHandoffComment } from "./handoff";

/** Remove a branch's worktree unless it is the main checkout. */
async function removeWorktree(directory: string, branch: string, ...flags: string[]) {
  const [main, ...linked] = await listWorktrees(directory);
  if (!linked.some((w) => w.branch === branch)) return;
  await execFileText("git", ["gtr", "rm", branch, "--yes", ...flags], { cwd: main.path });
}

/**
 * Create the `village_land` tool definition.
 */
export function createLandTool() {
  return tool({
    description:
      "Land a bead approved by inspector: merges its branch into the epic branch, closes the bead and removes its worktree. " +
      "On a merge conflict the bead goes back to worker. Given an epic id, closes the epic and removes its worktree (the branch stays); guard must have passed its current commit.",
    args: {
      bead: tool.schema.string(),
    },
    async execute(args, context) {
      const { directory, agent } = context;
      if (agent !== "mayor") throw new Error(`village_land is for mayor (session agent: ${agent})`);

      const br = { cwd: directory, actor: agent };
      const show = async (id: string) =>
        (await execBrJson<BrIssue[]>(["show", id, "--json"], br))[0];
      const openChildren = async (epic: BrIssue) => {
        const children = epicChildIds(epic) ?? new Set();
        const open = await execBrJson<BrIssue[]>(["list", "--limit", "0", "--json"], br);
        return open.filter((b) => children.has(b.id) && b.status !== "closed").map((b) => b.id);
      };

      const bead = await show(args.bead);
      const epicBranch = parseBranchFromBody(bead.description);
      if (!epicBranch) throw new Error(`${bead.id} has no ## Branch section`);

      return withRepoLock(directory, async () => {
        if (bead.issue_type === "epic") {
          const open = await openChildren(bead);
          if (open.length) throw new Error(`${bead.id} still has open beads: ${open.join(", ")}`);
          if (await branchExists(directory, epicBranch)) {
            const commit = await git(directory, "rev-parse", `refs/heads/${epicBranch}`);
            const [pass, fail] = (["PASS", "FAIL"] as const).map((result) =>
              (bead.comments ?? []).findLastIndex((c) => c.text.startsWith(formatGuardResult(result, commit))),
            );
            if (pass <= fail) {
              throw new Error(
                `guard has ${fail < 0 ? "not checked" : "failed"} ${epicBranch} at ${commit}; ` +
                  `run guard on ${bead.id} and land it after a PASS`,
              );
            }
          }
          await removeWorktree(directory, epicBranch);
          await execBrJson(["close", bead.id, "--reason", "All beads landed", "--json"], br);
          return `closed epic ${bead.id}; work is on ${epicBranch}`;
        }

        if (bead.assignee !== "mayor" || bead.status !== "open") {
          throw new Error(
            `${bead.id} is not approved (status ${bead.status}, assignee ${bead.assignee || "nobody"}); inspector must hand it to mayor first`,
          );
        }

        const branch = beadBranch(bead.id);
        const epicPath = await ensureEpicWorktree(directory, epicBranch);

        if (await branchExists(directory, branch)) {
          const beadPath = (await listWorktrees(directory)).find((w) => w.branch === branch)?.path;
          if (beadPath && (await git(beadPath, "status", "--porcelain"))) {
            throw new Error(`${bead.id} has uncommitted changes in ${beadPath}; hand it back to worker`);
          }

          try {
            await git(epicPath, "merge", "--no-edit", branch);
          } catch (err) {
            const files = await git(epicPath, "diff", "--name-only", "--diff-filter=U");
            if (!files) throw err;
            await git(epicPath, "merge", "--abort");
            const note = `Merge conflict with ${epicBranch}. Run \`git merge ${epicBranch}\`, resolve and commit. Files:\n${files}`;
            await execFileText("br", ["comments", "add", bead.id, formatHandoffComment(agent, "worker", note)], {
              cwd: directory,
              env: { ...process.env, BD_ACTOR: agent },
            });
            await execBrJson(["update", bead.id, "--assignee", "worker", "--status", "open", "--json"], br);
            return `conflict: ${bead.id} returned to worker (${files.split("\n").join(", ")})`;
          }
        }

        await execBrJson(["close", bead.id, "--reason", `Landed on ${epicBranch}`, "--json"], br);
        await removeWorktree(directory, branch, "--delete-branch");

        const landed = `landed: ${bead.id} on ${epicBranch}`;
        const epic = bead.parent ? await show(bead.parent) : undefined;
        if (!epic || (await openChildren(epic)).length) return landed;
        return `${landed}\nall beads of ${epic.id} landed; run guard on ${epic.id}`;
      });
    },
  });
}
