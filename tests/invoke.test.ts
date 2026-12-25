import { describe, expect, test } from "bun:test";

import {
  SPECIALISTS,
  SPECIALIST_MARKER_PREFIX,
  formatSpecialistComment,
} from "../src/tools/invoke";

// ---------------------------------------------------------------------------
// SPECIALISTS set
// ---------------------------------------------------------------------------
describe("SPECIALISTS", () => {
  test("contains envoy", () => {
    expect(SPECIALISTS.has("envoy")).toBe(true);
  });

  test("has exactly 1 entry", () => {
    expect(SPECIALISTS.size).toBe(1);
  });

  test("does not contain default roles", () => {
    expect(SPECIALISTS.has("worker" as any)).toBe(false);
    expect(SPECIALISTS.has("inspector" as any)).toBe(false);
    expect(SPECIALISTS.has("guard" as any)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// SPECIALIST_MARKER_PREFIX
// ---------------------------------------------------------------------------
describe("SPECIALIST_MARKER_PREFIX", () => {
  test("has expected value", () => {
    expect(SPECIALIST_MARKER_PREFIX).toBe("[village] needs ");
  });
});

// ---------------------------------------------------------------------------
// formatSpecialistComment
// ---------------------------------------------------------------------------
describe("formatSpecialistComment", () => {
  test("formats with note", () => {
    expect(formatSpecialistComment("envoy", "Please open a PR")).toBe(
      "[village] needs envoy: Please open a PR",
    );
  });

  test("formats without note", () => {
    expect(formatSpecialistComment("envoy")).toBe("[village] needs envoy");
  });

  test("formats with empty note", () => {
    expect(formatSpecialistComment("envoy", "")).toBe(
      "[village] needs envoy",
    );
  });

  test("preserves note content verbatim", () => {
    const note = "Multi\nline\nnote";
    expect(formatSpecialistComment("envoy", note)).toBe(
      `[village] needs envoy: ${note}`,
    );
  });
});
