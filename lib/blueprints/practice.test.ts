import { describe, expect, test } from "vitest";
import { PRACTICE, hasSpecificPractice, practiceFor } from "./practice";
import { DEFAULT_PROVE_IT } from "./catalogue";

describe("quick-check practice questions", () => {
  test("every hand-written set belongs to a catalogue skill", () => {
    for (const slug of Object.keys(PRACTICE)) {
      expect(DEFAULT_PROVE_IT[slug], slug).toBeTruthy();
    }
  });

  test("each set is two questions a phone can show, with real guidance", () => {
    for (const [slug, set] of Object.entries(PRACTICE)) {
      expect(set.length, slug).toBe(2);
      for (const item of set) {
        expect(item.q.length, slug).toBeGreaterThan(20);
        expect(item.q.length, slug).toBeLessThanOrEqual(140);
        expect(item.good.length, slug).toBeGreaterThanOrEqual(2);
        expect(item.good.length, slug).toBeLessThanOrEqual(4);
        for (const point of item.good) {
          expect(point.length, slug).toBeLessThanOrEqual(90);
        }
      }
    }
  });

  test("never promises a job, a score or a verification", () => {
    const all = JSON.stringify(PRACTICE).toLowerCase();
    for (const banned of ["guarantee", "verified", "badge", "you will get"]) {
      expect(all).not.toContain(banned);
    }
  });

  test("a skill without a set still gets two general questions", () => {
    expect(hasSpecificPractice("no-such-skill")).toBe(false);
    const set = practiceFor("no-such-skill", "Forklift operation");
    expect(set).toHaveLength(2);
    expect(set[0]!.q).toContain("Forklift operation");
  });

  test("a covered skill returns its own set", () => {
    expect(hasSpecificPractice("cash-handling")).toBe(true);
    expect(practiceFor("cash-handling", "Cash handling")).toBe(
      PRACTICE["cash-handling"],
    );
  });
});
