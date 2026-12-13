import { describe, expect, it } from "vitest";
import {
  MAX_ANY_OF_GROUPS,
  joinAlternatives,
  requirementCount,
  sanitizeAnyOf,
  skillRequirements,
  splitOrPhrase,
  unmetRequirements,
} from "./skill-requirements";

const SKILLS = ["html", "react", "angular", "vue", "node", "python"];

describe("sanitizeAnyOf", () => {
  it("keeps a clean group", () => {
    expect(sanitizeAnyOf(SKILLS, [["react", "angular", "vue"]])).toEqual([
      ["react", "angular", "vue"],
    ]);
  });

  it("drops members that are not on the vacancy", () => {
    expect(sanitizeAnyOf(SKILLS, [["react", "cobol", "vue"]])).toEqual([
      ["react", "vue"],
    ]);
  });

  it("drops a group left with one member", () => {
    expect(sanitizeAnyOf(SKILLS, [["react", "cobol"]])).toEqual([]);
  });

  it("gives a skill to the first group that claims it", () => {
    expect(
      sanitizeAnyOf(SKILLS, [
        ["react", "angular"],
        ["react", "node", "python"],
      ]),
    ).toEqual([
      ["react", "angular"],
      ["node", "python"],
    ]);
  });

  it("ignores anything that is not a list of lists of strings", () => {
    expect(sanitizeAnyOf(SKILLS, null)).toEqual([]);
    expect(sanitizeAnyOf(SKILLS, "react")).toEqual([]);
    expect(sanitizeAnyOf(SKILLS, [["react", 7, "vue"], "x", { a: 1 }])).toEqual([
      ["react", "vue"],
    ]);
  });

  it("caps the number of groups", () => {
    const many = Array.from({ length: 20 }, (_, i) => [`a${i}`, `b${i}`]);
    const slugs = many.flat();
    expect(sanitizeAnyOf(slugs, many)).toHaveLength(MAX_ANY_OF_GROUPS);
  });
});

describe("skillRequirements", () => {
  it("is one requirement per skill when there are no groups", () => {
    expect(skillRequirements(["html", "react"], [])).toEqual([["html"], ["react"]]);
  });

  it("counts a group once, where its first member sits", () => {
    const anyOf = [
      ["react", "angular", "vue"],
      ["node", "python"],
    ];
    expect(skillRequirements(SKILLS, anyOf)).toEqual([
      ["html"],
      ["react", "angular", "vue"],
      ["node", "python"],
    ]);
    expect(requirementCount(SKILLS, anyOf)).toBe(3);
  });

  it("does not repeat a duplicated skill", () => {
    expect(skillRequirements(["html", "html"], [])).toEqual([["html"]]);
  });
});

describe("unmetRequirements", () => {
  const anyOf = [["react", "angular", "vue"]];

  it("treats a group as met by any one member", () => {
    expect(unmetRequirements(SKILLS, anyOf, new Set(["vue", "html"]))).toEqual([
      ["node"],
      ["python"],
    ]);
  });

  it("reports the whole group when none is held", () => {
    expect(
      unmetRequirements(["html", "react", "angular", "vue"], anyOf, new Set(["html"])),
    ).toEqual([["react", "angular", "vue"]]);
  });
});

describe("splitOrPhrase", () => {
  it("splits on the word or", () => {
    expect(splitOrPhrase("React or Angular or Vue")).toEqual([
      "React",
      "Angular",
      "Vue",
    ]);
    expect(splitOrPhrase("react OR vue")).toEqual(["react", "vue"]);
  });

  it("leaves ordinary skills alone", () => {
    expect(splitOrPhrase("CI/CD")).toBeNull();
    expect(splitOrPhrase("Forklift operator")).toBeNull();
    expect(splitOrPhrase("Order picking")).toBeNull();
    expect(splitOrPhrase("or")).toBeNull();
  });

  it("drops a repeated part", () => {
    expect(splitOrPhrase("React or react")).toBeNull();
  });
});

describe("joinAlternatives", () => {
  it("reads like a sentence", () => {
    expect(joinAlternatives(["React", "Angular", "Vue"], "or")).toBe(
      "React, Angular or Vue",
    );
    expect(joinAlternatives(["Node.js", "Python"], "or")).toBe("Node.js or Python");
    expect(joinAlternatives(["PHP"], "or")).toBe("PHP");
  });
});
