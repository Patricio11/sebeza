import { describe, expect, test } from "vitest";
import {
  buildProfessionResolver,
  guessProfessionParts,
  isPlaceholderProfession,
  parseAliasInput,
} from "./profession-normalize";
import { buildSkillMatcher } from "@/lib/skills/normalize";
import { splitProfessionText } from "./profession-split";

describe("placeholder professions", () => {
  test.each(["N/A", "n.a.", "NA", "None", "none ", "Nil", "-", "...", "Unemployed", "not applicable"])(
    "%s is not a profession",
    (text) => {
      expect(isPlaceholderProfession(text)).toBe(true);
    },
  );

  test.each(["Nanny", "Cashier", "HR", "IT", "Nurse", "No-code Developer", "Re"])(
    "%s is kept",
    (text) => {
      expect(isPlaceholderProfession(text)).toBe(false);
    },
  );
});

describe("profession resolver", () => {
  const resolver = buildProfessionResolver([
    { label: "Administrative Clerk", aliases: ["Admin clerk", "Administrator"] },
    { label: "Human Resources Officer", aliases: ["HR", "H.R. Officer"] },
    { label: "UX/UI Designer", aliases: [] },
    // An alias that collides with another profession's own label must lose.
    { label: "Cashier", aliases: ["UX/UI Designer"] },
  ]);

  test("case, spacing and symbols are ignored", () => {
    expect(resolver.resolve("administrative  clerk")).toBe("Administrative Clerk");
    expect(resolver.resolve("ADMINISTRATIVE-CLERK.")).toBe("Administrative Clerk");
    expect(resolver.resolve("ux ui designer")).toBe("UX/UI Designer");
  });

  test("aliases resolve to the canonical label", () => {
    expect(resolver.resolve("admin clerk")).toBe("Administrative Clerk");
    expect(resolver.resolve("hr")).toBe("Human Resources Officer");
    expect(resolver.resolve("H R Officer")).toBe("Human Resources Officer");
  });

  test("a label always beats a colliding alias", () => {
    expect(resolver.resolve("UX/UI Designer")).toBe("UX/UI Designer");
  });

  test("unknown text stays unknown", () => {
    expect(resolver.resolve("Petrol Attendant")).toBeNull();
    expect(resolver.resolve("a")).toBeNull();
  });

  test("the splitter uses it for parts and for a whole-line alias", () => {
    const labels = ["Administrative Clerk", "Human Resources Officer"];
    const split = splitProfessionText("admin clerk | hr", labels, (s) => resolver.resolve(s));
    expect(split.primary).toBe("Administrative Clerk");
    expect(split.secondaries).toEqual(["Human Resources Officer"]);
    expect(split.customParts).toEqual([]);
  });
});

describe("alias input", () => {
  test("splits, trims, de-duplicates ignoring case and symbols", () => {
    expect(
      parseAliasInput(" Fast-moving consumer goods, fast moving consumer goods ; FMCG sales,, x"),
    ).toEqual(["Fast-moving consumer goods", "FMCG sales"]);
  });
});

describe("split guess (admin edits it before confirming)", () => {
  test("and / comma / ampersand suggest separate roles", () => {
    expect(guessProfessionParts("Cashier and petrol attendant")).toEqual([
      "Cashier",
      "Petrol attendant",
    ]);
    expect(guessProfessionParts("Cooking,cleaning")).toEqual(["Cooking", "Cleaning"]);
  });

  test("a single role comes back whole", () => {
    expect(guessProfessionParts("Plumber")).toEqual(["Plumber"]);
  });
});

describe("skill aliases from the taxonomy", () => {
  const matcher = buildSkillMatcher([
    { slug: "fmcg", label: "FMCG", aliases: ["Fast-moving consumer goods"] },
    { slug: "excel", label: "Excel", aliases: [] },
  ]);

  test("the full name lands on the abbreviation, any casing", () => {
    expect(matcher.matchText("fast moving consumer goods")).toEqual(["fmcg"]);
    expect(matcher.matchText("Fmcg")).toEqual(["fmcg"]);
    expect(matcher.matchText("F.M.C.G.")).toEqual(["fmcg"]);
  });

  test("an employer's search text is widened with the canonical label", () => {
    expect(matcher.expandQueryText("fast-moving consumer goods")).not.toBe(
      "fast-moving consumer goods",
    );
  });
});
