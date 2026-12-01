import { describe, expect, it } from "vitest";
import { formatStreakDays, pluralize } from "@/lib/utils";
import { processUploadedBackgroundFile } from "@/lib/custom-background-db";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Production-hardening regressions, from the Dec 2026 screenshot review:
 * - "1 apps" grammar in Deep Focus labels (Settings / Home / Deep Focus)
 * - "0d streak" shorthand on the home screen
 * - SVG custom backgrounds passed through un-rasterised as data: URLs
 * - double/triple-tap text selection (covered by styles.css + the
 *   selectstart guard in __root.tsx; asserted here as a file-level guard
 *   so a future refactor cannot silently drop the rule)
 */
describe("pluralize", () => {
  it("uses the singular for exactly 1", () => {
    expect(pluralize(1, "app")).toBe("1 app");
  });

  it("uses the plural for 0 and 2+", () => {
    expect(pluralize(0, "app")).toBe("0 apps");
    expect(pluralize(2, "app")).toBe("2 apps");
    expect(pluralize(12, "app")).toBe("12 apps");
  });
});

describe("formatStreakDays", () => {
  it("formats 0 and 1 without the ambiguous 'd' shorthand", () => {
    expect(formatStreakDays(0)).toBe("0-day streak");
    expect(formatStreakDays(1)).toBe("1-day streak");
    expect(formatStreakDays(7)).toBe("7-day streak");
  });
});

describe("custom background uploads", () => {
  it("rejects SVG files by mime type", async () => {
    const svg = new File(
      ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
      "evil.svg",
      {
        type: "image/svg+xml",
      },
    );
    await expect(processUploadedBackgroundFile(svg)).rejects.toThrow(/SVG/i);
  });

  it("rejects SVG files by extension even with a generic mime type", async () => {
    const svg = new File(["<svg></svg>"], "evil.svg", { type: "image/svg" });
    await expect(processUploadedBackgroundFile(svg)).rejects.toThrow(/SVG/i);
  });
});

describe("no-select hardening is present in styles.css", () => {
  it("disables user selection on body, re-enables it for inputs, and disables double-tap zoom", () => {
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf-8");
    expect(css).toContain("user-select: none");
    expect(css).toContain("-webkit-touch-callout: none");
    expect(css).toContain("touch-action: manipulation");
    // Inputs / textareas must opt back in, or typing and copy-paste break.
    expect(css).toContain("user-select: text");
  });
});
