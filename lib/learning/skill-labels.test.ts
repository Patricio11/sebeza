import { describe, expect, test } from "vitest";
import { canonicaliseSkillLabels } from "./skill-labels";

const SKILLS = [
  { slug: "cash-handling", label: "Cash handling" },
  { slug: "pos-systems", label: "Point-of-sale systems" },
  { slug: "aws", label: "AWS" },
];

describe("canonicaliseSkillLabels", () => {
  test("matches by label or slug, any casing, and returns the taxonomy label", () => {
    const res = canonicaliseSkillLabels(
      ["cash HANDLING", "pos-systems", " aws "],
      SKILLS,
    );
    expect(res.canonical).toEqual([
      "Cash handling",
      "Point-of-sale systems",
      "AWS",
    ]);
    expect(res.unmatched).toEqual([]);
  });

  test("reports names that are not skills instead of keeping them", () => {
    const res = canonicaliseSkillLabels(
      ["Kubernetes basics", "Cash handling", "Cash handling", ""],
      SKILLS,
    );
    expect(res.canonical).toEqual(["Cash handling"]);
    expect(res.unmatched).toEqual(["Kubernetes basics"]);
  });
});
