import { describe, expect, test } from "bun:test";

import {
  fixShellSnippetNewlines,
  inferAssigneeFromText,
} from "../src/lib/shared";

describe("fixShellSnippetNewlines", () => {
  test("replaces literal \\n separator tokens in shell code fences", () => {
    const input = [
      "```bash",
      "br create foo; \\nbr update bar --status in_progress",
      "```",
      "",
    ].join("\n");

    const out = fixShellSnippetNewlines(input);
    expect(typeof out).toBe("string");
    if (typeof out !== "string") throw new Error("Expected string output");

    expect(out).not.toContain("\\n");
    expect(out).toContain("br create foo;\n");
    expect(out).toContain("br update bar --status in_progress");
  });

  test("is a no-op for non-string inputs", () => {
    expect(fixShellSnippetNewlines(123 as any)).toBe(123);
  });

  test("does not touch non-shell code fences", () => {
    const input = [
      "```json",
      '{"newline": "\\\\n"}',
      "```",
      "",
    ].join("\n");

    const out = fixShellSnippetNewlines(input);
    expect(out).toBe(input);
  });
});

describe("inferAssigneeFromText", () => {
  test("routes review/inspect/scope-like text to inspector", () => {
    expect(inferAssigneeFromText("Please review this")).toBe("inspector");
    expect(inferAssigneeFromText("Inspect the diff for scope issues")).toBe(
      "inspector",
    );
    expect(inferAssigneeFromText("Verify the acceptance criteria")).toBe(
      "inspector",
    );
  });

  test("routes test/lint/build/check-like text to guard", () => {
    expect(inferAssigneeFromText("Run the test suite")).toBe("guard");
    expect(inferAssigneeFromText("Lint and build the project")).toBe("guard");
    expect(inferAssigneeFromText("Run typecheck")).toBe("guard");
  });

  test("defaults to worker", () => {
    expect(inferAssigneeFromText("Implement the feature")).toBe("worker");
  });

  test("inspector keywords take priority over guard keywords", () => {
    // "review" (inspector) appears before "check" (guard)
    expect(inferAssigneeFromText("Review and check the code")).toBe(
      "inspector",
    );
  });
});
