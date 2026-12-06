import { describe, expect, test } from "vitest";
import {
  computeWeeklyProgress,
  stepsFromLearningItem,
  weekIndex,
} from "./weekly-progress";

// Wednesday 2026-12-09, midday in South Africa.
const NOW = new Date("2026-12-09T10:00:00Z");
const d = (iso: string) => new Date(iso);

describe("weekIndex", () => {
  test("the week turns over at Monday 00:00 South African time", () => {
    // Sunday 23:59 SAST and Monday 00:01 SAST.
    const sunday = d("2026-12-06T21:59:00Z");
    const monday = d("2026-12-06T22:01:00Z");
    expect(weekIndex(monday) - weekIndex(sunday)).toBe(1);
    expect(weekIndex(monday)).toBe(weekIndex(NOW));
  });
});

describe("computeWeeklyProgress", () => {
  test("no steps: nothing this week, no streak", () => {
    expect(computeWeeklyProgress([], NOW)).toEqual({
      thisWeek: 0,
      goal: 2,
      goalReached: false,
      streakWeeks: 0,
    });
  });

  test("counts this week's steps and reaches the goal at two", () => {
    const res = computeWeeklyProgress(
      [d("2026-12-07T08:00:00Z"), d("2026-12-08T08:00:00Z")],
      NOW,
    );
    expect(res.thisWeek).toBe(2);
    expect(res.goalReached).toBe(true);
    expect(res.streakWeeks).toBe(1);
  });

  test("a quiet current week does not break the streak yet", () => {
    const res = computeWeeklyProgress(
      [d("2026-12-02T08:00:00Z"), d("2026-11-25T08:00:00Z")],
      NOW,
    );
    expect(res.thisWeek).toBe(0);
    expect(res.streakWeeks).toBe(2);
  });

  test("a missed week ends the streak", () => {
    const res = computeWeeklyProgress(
      [d("2026-12-08T08:00:00Z"), d("2026-11-25T08:00:00Z")],
      NOW,
    );
    expect(res.streakWeeks).toBe(1);
  });

  test("future timestamps are ignored", () => {
    const res = computeWeeklyProgress([d("2027-01-10T08:00:00Z")], NOW);
    expect(res.thisWeek).toBe(0);
    expect(res.streakWeeks).toBe(0);
  });
});

describe("stepsFromLearningItem", () => {
  test("a bookmark is not a step; accepting, starting and finishing are", () => {
    expect(
      stepsFromLearningItem({
        createdAt: "2026-12-01T08:00:00Z",
        startedAt: null,
        completedAt: null,
        state: "interested",
      }),
    ).toHaveLength(0);
    expect(
      stepsFromLearningItem({
        createdAt: "2026-12-01T08:00:00Z",
        startedAt: "2026-12-02T08:00:00Z",
        completedAt: "2026-12-08T08:00:00Z",
        state: "completed",
      }),
    ).toHaveLength(3);
  });
});
