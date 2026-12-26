/**
 * `village_handoff` tool — atomic bead handoff between village roles.
 *
 * Replaces the manual two-step:
 *   `br comments add <id> "..." && br update <id> --assignee X --status open`
 * with a single atomic tool call.
 *
 * **Handoff chain:** mayor -> worker -> guard -> inspector -> mayor (lands the bead).
 *
 * **Allowed handoff matrix:**
 * - worker -> guard (default after implementation; all work must be committed) | mayor (return when blocked:
 *   out-of-scope or needs rescope; always forced to status=blocked)
 * - guard -> inspector (checks passed) | worker (checks failed)
 *   - guard does NOT close beads; it always hands off to inspector on green
 * - inspector -> worker (changes requested) | mayor (status=open: approved, ready
 *   to land; status=blocked: out of scope)
 * - mayor -> worker (rescope)
 * - envoy -> (none; envoy closes or returns to inspector with comment)
 *
 * Mayor closes approved beads with `village_land`, which merges them first.
 *
 * @module
 */

import { tool } from "../lib/tool";
import { execBrJson, execFileText, formatIssueLine } from "../lib/br";
import type { BrIssue } from "../lib/shared";
import { beadBranch, git, listWorktrees, parseBranchFromBody } from "../lib/worktree";

/** Village roles that participate in the handoff chain. */
export type VillageRole = "mayor" | "worker" | "inspector" | "guard" | "envoy";

/** All valid village roles. */
export const VILLAGE_ROLES: ReadonlySet<string> = new Set<VillageRole>([
  "mayor",
  "worker",
  "inspector",
  "guard",
  "envoy",
]);

/**
 * Allowed handoff matrix.
 *
 * Key: source role. Value: set of target roles the source may hand off to.
 *
 * | From       | To                          |
 * |------------|-----------------------------|
 * | worker     | guard, mayor                |
 * | guard      | inspector, worker           |
 * | inspector  | worker, mayor               |
 * | mayor      | worker, guard, inspector    |
 * | envoy      | (none)                      |
 *
 * Mayor orchestrates the chain, so it may route a bead to any step
 * (e.g. `/village:skip`, or resuming a bead after the human decides).
 */
export const HANDOFF_MATRIX: Readonly<
  Record<VillageRole, ReadonlySet<VillageRole>>
> = {
  worker: new Set(["guard", "mayor"]),
  guard: new Set(["inspector", "worker"]),
  inspector: new Set(["worker", "mayor"]),
  mayor: new Set(["worker", "guard", "inspector"]),
  envoy: new Set(),
};

/**
 * Check whether a handoff from `from` to `to` is permitted by the matrix.
 */
export function isHandoffAllowed(from: string, to: string): boolean {
  const allowed = HANDOFF_MATRIX[from as VillageRole];
  if (!allowed) return false;
  return allowed.has(to as VillageRole);
}

/**
 * Build the standardized comment header for a handoff.
 *
 * Format: `[handoff <from>-><to>] <note>`
 */
export function formatHandoffComment(
  from: string,
  to: string,
  note: string,
): string {
  return `[handoff ${from}\u2192${to}] ${note}`;
}

/**
 * Reject a bead whose work is not committed: guard would check the files on
 * disk, but inspector and `village_land` only see commits.
 */
async function assertCommitted(directory: string, id: string): Promise<void> {
  const [bead] = await execBrJson<BrIssue[]>(["show", id, "--json"], { cwd: directory });
  const branch = beadBranch(bead.id);
  const path = (await listWorktrees(directory)).find((w) => w.branch === branch)?.path;
  if (!path) throw new Error(`${bead.id} has no worktree; start it with village_claim`);

  const dirty = await git(path, "status", "--porcelain");
  if (dirty) throw new Error(`${bead.id} has uncommitted changes in ${path}; commit them first:\n${dirty}`);

  const epicBranch = parseBranchFromBody(bead.description);
  if ((await git(path, "rev-list", "--count", `${epicBranch}..HEAD`)) === "0") {
    throw new Error(
      `${bead.id} has no commits on ${branch}; if there is nothing to change, hand it to mayor with status=blocked`,
    );
  }
}

/**
 * Create the `village_handoff` tool definition.
 */
export function createHandoffTool() {
  return tool({
    description:
      "Atomically hand off a bead to another village role: posts a standardized comment and updates assignee + status in one step. " +
      "Worker must commit everything before handing off to guard.",
    args: {
      bead: tool.schema.string(),
      to: tool.schema.enum([
        "worker",
        "inspector",
        "guard",
        "mayor",
        "envoy",
      ] as const),
      note: tool.schema.string(),
      status: tool.schema.enum(["open", "blocked"] as const).optional(),
    },
    async execute(args, context) {
      const { directory, agent: from } = context;
      if (!VILLAGE_ROLES.has(from)) {
        throw new Error(`village_handoff is for village roles (session agent: ${from})`);
      }

      // Enforce handoff matrix.
      if (!isHandoffAllowed(from, args.to)) {
        const allowed =
          [...(HANDOFF_MATRIX[from as VillageRole] ?? [])].join(", ") ||
          "(none)";
        throw new Error(
          `village_handoff: ${from} cannot hand off to ${args.to}. Allowed targets: ${allowed}`,
        );
      }

      // A worker returning a bead to the mayor signals it cannot proceed as
      // written (out-of-scope / needs rescope), so it is always blocked.
      let status = args.status ?? "open";
      if (from === "worker" && args.to === "mayor") {
        if (args.status && args.status !== "blocked") {
          throw new Error(
            "village_handoff: worker\u2192mayor returns must set status=blocked (bead cannot proceed as written).",
          );
        }
        status = "blocked";
      }

      if (from === "worker" && args.to === "guard") await assertCommitted(directory, args.bead);

      const comment = formatHandoffComment(from, args.to, args.note);
      await execFileText("br", ["comments", "add", args.bead, comment], {
        cwd: directory,
        env: { ...process.env, BD_ACTOR: from },
      });

      // Atomically update assignee + status.
      const out = await execBrJson<BrIssue[]>(
        [
          "update",
          args.bead,
          "--assignee",
          args.to,
          "--status",
          status,
          "--json",
        ],
        { cwd: directory, actor: from },
      );

      const updated = Array.isArray(out) ? out[0] : undefined;
      if (!updated) {
        throw new Error(
          `village_handoff: br update returned no result for ${args.bead}`,
        );
      }

      return `handoff ${from}\u2192${args.to}: ${formatIssueLine(updated)}`;
    },
  });
}
