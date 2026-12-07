import { describe, expect, test } from "vitest";
import { looksLikeJobHunt, shouldShowJobSeekerHint } from "./job-hunt";

describe("job-hunt hint", () => {
  test("real searches from the log read as job hunts", () => {
    for (const q of [
      "sun city hotel receptionist learnership",
      "cashier jobs rustenburg",
      "pep vacancies",
      "internship",
      "general worker posts",
      "imisebenzi",
    ]) {
      expect(looksLikeJobHunt(q), q).toBe(true);
    }
  });

  test("an employer looking for a person does not", () => {
    for (const q of ["chef", "electrician", "store manager", "nurse", "", "it"]) {
      expect(looksLikeJobHunt(q), q).toBe(false);
    }
  });

  test("a typed search that finds nobody shows the hint to visitors and seekers", () => {
    expect(
      shouldShowJobSeekerHint({ query: "pep mabeskraal", total: 0, viewerRole: null }),
    ).toBe(true);
    expect(
      shouldShowJobSeekerHint({ query: "pep mabeskraal", total: 0, viewerRole: "seeker" }),
    ).toBe(true);
    // Found people, and the wording is not a job hunt: leave them be.
    expect(
      shouldShowJobSeekerHint({ query: "cashier", total: 12, viewerRole: null }),
    ).toBe(false);
    // No text typed (just filters): an empty result is not a job hunt.
    expect(shouldShowJobSeekerHint({ query: "", total: 0, viewerRole: null })).toBe(false);
  });

  test("never shown to the people the search is for", () => {
    for (const role of ["employer", "admin", "gov"]) {
      expect(
        shouldShowJobSeekerHint({ query: "cashier jobs", total: 0, viewerRole: role }),
      ).toBe(false);
    }
  });
});
