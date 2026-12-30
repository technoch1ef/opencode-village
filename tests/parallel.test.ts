import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createBoardTool } from "../src/tools/board";
import { createClaimTool } from "../src/tools/claim";
import { createHandoffTool } from "../src/tools/handoff";
import { createLandTool } from "../src/tools/land";
import { createOrphansTool } from "../src/tools/orphans";
import { createScaffoldTool } from "../src/tools/scaffold";

// Runs the real git, git gtr and br binaries; skipped locally without them, never in CI.
const installed = Boolean(process.env.CI) || ["br", "git-gtr"].every((bin) => Bun.which(bin));
setDefaultTimeout(60_000);

let root: string;
let repo: string;
const moves: Record<string, string> = {};

const sh = (cwd: string, file: string, ...args: string[]) =>
  execFileSync(file, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

// Session ids double as role names: "worker:1" is a worker.
const role = (sessionID: string) => sessionID.split(":")[0];
const helpers: any = {
  getSession: async (id: string) => ({ agent: role(id) }),
  resolveActor: async (id: string) => role(id),
  moveSession: async (id: string, directory: string) => void (moves[id] = directory),
};
const tools = {
  board: createBoardTool(helpers),
  claim: createClaimTool(helpers),
  handoff: createHandoffTool(),
  land: createLandTool(),
  orphans: createOrphansTool(helpers),
  scaffold: createScaffoldTool(helpers),
};
const call = (name: keyof typeof tools, sessionID: string, args: any) =>
  (tools[name] as any).execute(args, {
    sessionID,
    agent: role(sessionID),
    directory: moves[sessionID] ?? repo,
  }) as Promise<string>;

const child = (title: string, depends_on?: number[]) => ({
  title,
  type: "task",
  priority: 2,
  assignee: "worker",
  body: `## Context\n${title}\n\n## Skills\n- village-workflow\n\n## Branch\n\`epic/x\`\n\n## Acceptance Criteria\n- [ ] done\n`,
  depends_on,
});

async function scaffold(...children: any[]) {
  const out = await call("scaffold", "mayor", { epic_title: "Epic", branch: "epic/x", children });
  return {
    epic: out.match(/Created epic: (\S+)/)![1],
    ids: [...out.matchAll(/^- (\S+) \|/gm)].map((m) => m[1]),
  };
}

async function implement(session: string, bead: string, file: string, text: string) {
  await call("claim", session, { bead });
  writeFileSync(join(moves[session], file), text);
  sh(moves[session], "git", "add", "-A");
  sh(moves[session], "git", "commit", "-qm", bead);
}

async function approve(session: string, bead: string) {
  await call("handoff", session, { bead, to: "inspector", note: "done" });
  await call("claim", `inspector:${bead}`, { bead });
  await call("handoff", `inspector:${bead}`, { bead, to: "mayor", note: "approved" });
}

/** Run guard on an epic or bead and post its report the way the guard prompt says. */
async function check(id: string, result: "PASS" | "FAIL") {
  const out = await call("claim", "guard:1", { bead: id });
  const header = out.match(new RegExp(`\\[guard ${result} [0-9a-f]{40}\\]`))![0];
  sh(moves["guard:1"], "br", "comments", "add", id, `${header}\nreport`);
}

beforeEach(() => {
  if (!installed) return;
  root = realpathSync(mkdtempSync(join(tmpdir(), "village-")));
  repo = join(root, "repo");
  for (const key of Object.keys(moves)) delete moves[key];
  sh(root, "git", "init", "-qb", "main", "repo");
  sh(repo, "git", "config", "user.email", "t@example.com");
  sh(repo, "git", "config", "user.name", "t");
  writeFileSync(join(repo, "shared.txt"), "base\n");
  sh(repo, "br", "init");
  sh(repo, "git", "add", "-A");
  sh(repo, "git", "commit", "-qm", "init");
});
afterEach(() => {
  if (installed) rmSync(root, { recursive: true, force: true });
});

test.if(installed)("parallel beads land on the epic branch; dependents wait", async () => {
  const { epic, ids } = await scaffold(child("Add A"), child("Add B"), child("Use A", [0]));
  const [a, b, c] = ids;

  const board = await call("board", "mayor", { epic });
  expect(board).toMatch(new RegExp(`^waiting .*${c}`, "m"));
  expect(board).toContain(`${a}  Add A`);
  await expect(call("claim", "worker:3", { bead: c })).rejects.toThrow("not ready");
  await expect(call("claim", "inspector:1", { bead: a })).rejects.toThrow("assigned to worker");
  await expect(call("claim", "guard:1", { bead: a })).rejects.toThrow("no branch to check");

  await Promise.all([
    implement("worker:1", a, "a.txt", "a"),
    implement("worker:2", b, "b.txt", "b"),
  ]);
  expect(moves["worker:1"]).not.toBe(moves["worker:2"]);
  expect(sh(repo, "git", "branch", "--show-current")).toBe("main");
  expect(sh(moves["worker:1"], "git", "show", "--name-only", "--format=", "HEAD")).toBe("a.txt");
  await expect(call("land", "mayor", { bead: a })).rejects.toThrow("not approved");

  await Promise.all([approve("worker:1", a), approve("worker:2", b)]);
  const landed = await Promise.all([a, b].map((bead) => call("land", "mayor", { bead })));
  expect(landed).toEqual([`landed: ${a} on epic/x`, `landed: ${b} on epic/x`]);
  expect(existsSync(moves["worker:1"])).toBe(false);

  await implement("worker:3", c, "c.txt", "c");
  expect(existsSync(join(moves["worker:3"], "a.txt"))).toBe(true);
  await expect(call("land", "mayor", { bead: epic })).rejects.toThrow("open beads");
  await approve("worker:3", c);
  expect(await call("land", "mayor", { bead: c })).toContain(`run guard on ${epic}`);
  await check(epic, "PASS");

  expect(await call("land", "mayor", { bead: epic })).toContain("closed epic");
  expect(sh(repo, "git", "ls-tree", "--name-only", "epic/x")).toContain("a.txt\nb.txt\nc.txt");
  expect(sh(repo, "git", "worktree", "list").split("\n")).toHaveLength(1);
});

test.if(installed)("a merge conflict returns the bead to worker", async () => {
  const { epic, ids } = await scaffold(child("One"), child("Two"));
  await Promise.all([
    implement("worker:1", ids[0], "shared.txt", "one\n"),
    implement("worker:2", ids[1], "shared.txt", "two\n"),
  ]);
  await Promise.all([approve("worker:1", ids[0]), approve("worker:2", ids[1])]);
  await call("land", "mayor", { bead: ids[0] });
  expect(await call("land", "mayor", { bead: ids[1] })).toContain("(shared.txt)");

  await call("claim", "worker:2", { bead: ids[1] });
  expect(() => sh(moves["worker:2"], "git", "merge", "epic/x")).toThrow();
  writeFileSync(join(moves["worker:2"], "shared.txt"), "both\n");
  await expect(approve("worker:2", ids[1])).rejects.toThrow("uncommitted changes");
  sh(moves["worker:2"], "git", "commit", "-qam", "merge");
  await approve("worker:2", ids[1]);
  const stray = join(moves["worker:2"], "stray.txt");
  writeFileSync(stray, "x");
  await expect(call("land", "mayor", { bead: ids[1] })).rejects.toThrow("uncommitted changes");
  rmSync(stray);
  expect(await call("land", "mayor", { bead: ids[1] })).toContain("landed");
  expect(sh(repo, "git", "show", "epic/x:shared.txt")).toBe("both");
});

test.if(installed)("an epic closes only after guard passes its current commit", async () => {
  const { epic, ids } = await scaffold(child("One"), child("Two"));
  await Promise.all(ids.map((id, i) => implement(`worker:${i}`, id, `${i}.txt`, "x")));
  await Promise.all(ids.map((id, i) => approve(`worker:${i}`, id)));
  const land = (bead: string) => call("land", "mayor", { bead });

  await land(ids[0]);
  await check(epic, "PASS"); // Midway: does not count once another bead lands.
  await land(ids[1]);
  await expect(land(epic)).rejects.toThrow("not checked");
  await check(epic, "FAIL");
  expect(existsSync(join(moves["guard:1"], "1.txt"))).toBe(true);
  await expect(land(epic)).rejects.toThrow("failed");
  await check(epic, "PASS");
  await check(epic, "FAIL");
  await expect(land(epic)).rejects.toThrow("failed");
  await check(epic, "PASS");
  expect(await land(epic)).toContain("closed epic");
});

test.if(installed)("guard can check a single bead without touching it", async () => {
  const { ids } = await scaffold(child("One"));
  await implement("worker:1", ids[0], "a.txt", "a");
  await check(ids[0], "PASS");
  expect(moves["guard:1"]).toBe(moves["worker:1"]);
  expect(await call("claim", "worker:1", { bead: ids[0] })).toContain("resumed");
});

test.if(installed)("worker cannot hand off to inspector without committed work", async () => {
  const { ids } = await scaffold(child("One"));
  const handoff = () => call("handoff", "worker:1", { bead: ids[0], to: "inspector", note: "done" });
  await expect(handoff()).rejects.toThrow("no worktree");
  await call("claim", "worker:1", { bead: ids[0] });
  await expect(handoff()).rejects.toThrow("no commits");
  writeFileSync(join(moves["worker:1"], "new.txt"), "x");
  await expect(handoff()).rejects.toThrow("uncommitted changes");
  sh(moves["worker:1"], "git", "add", "-A");
  sh(moves["worker:1"], "git", "commit", "-qm", "work");
  expect(await handoff()).toContain("worker→inspector");
});

test.if(installed)("orphans go to worker; approved beads are not suspect", async () => {
  const { ids } = await scaffold(child("One"));
  await implement("worker:1", ids[0], "a.txt", "a");
  await approve("worker:1", ids[0]);
  sh(repo, "br", "create", "Build login page", "--type", "task");
  const out = await call("orphans", "mayor", {});
  expect(out).toContain("Orphans: 1 | Suspect: 0");
  expect(out).toMatch(/^- \S+ -> worker$/m);
});
