/**
 * Git worktrees for parallel beads, created with `git gtr`.
 *
 * Each bead gets its own worktree on `bead/<id>`, cut from the integration
 * branch named in its `## Branch` section (normally `epic/*`). The integration
 * branch has a worktree of its own, where `village_land` merges approved beads.
 *
 * @module
 */

import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execBrJson, execFileText } from "./br";

export type Worktree = { path: string; branch?: string };

/** Run git in `cwd` and return trimmed stdout. Throws on failure. */
export async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await execFileText("git", args, { cwd })).stdout.trim();
}

/** Run git in `cwd`, returning `undefined` instead of throwing. */
async function tryGit(cwd: string, ...args: string[]): Promise<string | undefined> {
  return git(cwd, ...args).catch(() => undefined);
}

/** Branch a bead is implemented on. */
export function beadBranch(id: string): string {
  return `bead/${id}`;
}

/**
 * Parse the `## Branch` section from a bead body.
 *
 * Supports both fenced (`` `epic/foo` ``) and plain (`epic/foo`) formats.
 * Returns `undefined` if no branch section is found.
 */
export function parseBranchFromBody(
  body: string | undefined | null,
): string | undefined {
  const match = body?.match(/##\s+Branch\s*\n+\s*(?:`([^`]+)`|(\S+))/i);
  return (match?.[1] ?? match?.[2])?.trim() || undefined;
}

// On globalThis because the server may load this module once per project directory.
const locks: Map<string, Promise<unknown>> = ((globalThis as any)[
  Symbol.for("opencode-village.locks")
] ??= new Map());

/** Run `fn` alone among all worktree operations of the same repository. */
export async function withRepoLock<T>(directory: string, fn: () => Promise<T>): Promise<T> {
  const key = await git(directory, "rev-parse", "--path-format=absolute", "--git-common-dir");
  const run = (locks.get(key) ?? Promise.resolve()).then(fn);
  locks.set(key, run.catch(() => {}));
  return run;
}

/** All worktrees of the repository; the main checkout comes first. */
export async function listWorktrees(directory: string): Promise<Worktree[]> {
  const out = await git(directory, "worktree", "list", "--porcelain");
  return out.split("\n\n").map((block) => ({
    path: block.match(/^worktree (.+)$/m)![1],
    branch: block.match(/^branch refs\/heads\/(.+)$/m)?.[1],
  }));
}

export async function branchExists(directory: string, branch: string): Promise<boolean> {
  return (await tryGit(directory, "rev-parse", "--verify", `refs/heads/${branch}`)) !== undefined;
}

/** Start point for new integration branches: the freshly fetched remote default branch, or the local one. */
async function defaultBase(directory: string): Promise<string> {
  const head = await tryGit(directory, "symbolic-ref", "--short", "refs/remotes/origin/HEAD");
  for (const ref of [head, "origin/main", "origin/master", "main", "master"]) {
    if (ref && (await tryGit(directory, "rev-parse", "--verify", ref)) !== undefined) return ref;
  }
  throw new Error("village: no main/master branch to start from");
}

/** Point `br` in the worktree at the beads database `directory` uses. */
async function shareBeads(directory: string, worktree: string): Promise<void> {
  const beads = await execBrJson<{ path: string }>(["where", "--json"], { cwd: directory });
  const exclude = await git(worktree, "rev-parse", "--path-format=absolute", "--git-path", "info/exclude");
  const rules = await readFile(exclude, "utf8").catch(() => "");
  if (!rules.includes(".beads/redirect")) await appendFile(exclude, "\n.beads/redirect\n");
  await mkdir(join(worktree, ".beads"), { recursive: true });
  await writeFile(join(worktree, ".beads", "redirect"), `${beads.path}\n`);
}

async function ensureWorktree(directory: string, branch: string, gtrArgs: string[]): Promise<string> {
  const find = async () =>
    (await listWorktrees(directory)).find((w) => w.branch === branch)?.path;
  const existing = await find();
  if (existing) return existing;

  try {
    await execFileText("git", ["gtr", "new", branch, "--porcelain", ...gtrArgs], { cwd: directory });
  } catch (err: any) {
    if (String(err?.stderr).includes("'gtr' is not a git command")) {
      throw new Error(
        "git gtr not found; install git-worktree-runner: https://github.com/coderabbitai/git-worktree-runner",
      );
    }
    throw err;
  }
  const created = await find();
  if (!created) throw new Error(`git gtr created no worktree for ${branch}`);
  await shareBeads(directory, created);
  return created;
}

/** Worktree of an integration branch. Only `epic/*` branches are created when missing. */
export async function ensureEpicWorktree(directory: string, branch: string): Promise<string> {
  if (!(await branchExists(directory, branch))) {
    await tryGit(directory, "fetch", "origin");
    const remote = await tryGit(directory, "rev-parse", "--verify", `refs/remotes/origin/${branch}`);
    if (remote === undefined && !branch.startsWith("epic/")) {
      throw new Error(`branch ${branch} does not exist and is not an epic/* branch`);
    }
  }
  return ensureWorktree(directory, branch, ["--no-fetch", "--from", await defaultBase(directory)]);
}

/** Worktree a bead is implemented, checked and reviewed in. */
export async function ensureBeadWorktree(directory: string, id: string, epicBranch: string): Promise<string> {
  await ensureEpicWorktree(directory, epicBranch);
  return ensureWorktree(directory, beadBranch(id), ["--no-fetch", "--from", epicBranch]);
}
