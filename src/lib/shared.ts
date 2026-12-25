const SHELL_SNIPPET_LANGS = new Set(["bash", "sh", "zsh", "shell"]);

export type BrIssue = {
  id: string;
  title?: string;
  status?: string;
  priority?: number;
  created_at?: string;
  updated_at?: string;
  assignee?: string;
  issue_type?: string;
  description?: string;
  notes?: string;
  parent?: string;
  dependents?: Array<{ id: string; dependency_type?: string }>;
};

export function compareBrIssuesDeterministic(a: BrIssue, b: BrIssue): number {
  const ap = typeof a.priority === "number" ? a.priority : Number.POSITIVE_INFINITY;
  const bp = typeof b.priority === "number" ? b.priority : Number.POSITIVE_INFINITY;
  if (ap !== bp) return ap - bp;

  const atRaw = typeof a.created_at === "string" ? Date.parse(a.created_at) : Number.POSITIVE_INFINITY;
  const btRaw = typeof b.created_at === "string" ? Date.parse(b.created_at) : Number.POSITIVE_INFINITY;
  const at = Number.isFinite(atRaw) ? atRaw : Number.POSITIVE_INFINITY;
  const bt = Number.isFinite(btRaw) ? btRaw : Number.POSITIVE_INFINITY;
  if (at !== bt) return at - bt;

  const aid = typeof a.id === "string" ? a.id : "";
  const bid = typeof b.id === "string" ? b.id : "";
  return aid.localeCompare(bid);
}

/** Valid non-epic assignee roles in the village. */
export type VillageAssignee = "worker" | "inspector" | "guard";

/** All valid non-epic assignee names. */
export const VALID_ASSIGNEES: ReadonlySet<string> = new Set<VillageAssignee>([
  "worker",
  "inspector",
  "guard",
]);

/**
 * Infer the appropriate assignee for an orphaned bead based on its text content.
 *
 * - keywords `review|verify|inspect|scope` → `inspector`
 * - keywords `test|lint|build|check` → `guard`
 * - default → `worker`
 */
export function inferAssigneeFromText(text: string): VillageAssignee {
  const t = text.toLowerCase();
  const inspectorKeywords = [
    "review",
    "verify",
    "inspect",
    "scope",
    "inspector",
    "judgment",
    "approve",
  ];
  const guardKeywords = [
    "test",
    "lint",
    "build",
    "check",
    "guard",
    "typecheck",
    "ci",
  ];
  if (inspectorKeywords.some((k) => t.includes(k))) return "inspector";
  if (guardKeywords.some((k) => t.includes(k))) return "guard";
  return "worker";
}

export function fixShellSnippetNewlines(text: unknown): unknown {
  if (typeof text !== "string") return text;

  // `; \nbr ...` is copy/paste-unsafe in shells (\n becomes `n`, e.g. `\nbr` => `nbr`).
  // This normalizes *shell* code fences only, turning the literal `\n` token into
  // a real newline when it is used as a command separator (e.g. `; \n`, `&& \n`).
  if (!text.includes("\\n")) return text;

  const codeFenceRegex = /```([a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)```/g;

  return text.replace(codeFenceRegex, (full, lang, body) => {
    const tag = (typeof lang === "string" ? lang : "").toLowerCase();
    if (!SHELL_SNIPPET_LANGS.has(tag)) return full;

    const fixedBody = String(body)
      .replace(/([;]|&&|\|\|)[ \t]*\\n[ \t]*/g, "$1\n")
      .replace(/^\\n[ \t]*/g, "\n");

    const opening = lang ? `\`\`\`${lang}\n` : "```\n";
    const bodyWithTrailingNewline = fixedBody.endsWith("\n") ? fixedBody : `${fixedBody}\n`;
    return `${opening}${bodyWithTrailingNewline}` + "```";
  });
}
