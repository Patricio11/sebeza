/**
 * Weekly learning goal + streak for the Career compass (2026-12-06).
 *
 * Pure and DB-free. A "step" is a learning action the seeker took
 * themselves: putting a skill on the list, starting it, finishing it.
 * Weeks run Monday to Sunday in South African time (UTC+2, no DST).
 *
 * The streak is forgiving on purpose: a quiet current week does not
 * break it until the week is over, so nobody opens the page on a
 * Monday morning to find their run already gone.
 */

export const WEEKLY_STEP_GOAL = 2;

const SAST_OFFSET_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// 1970-01-05 was a Monday.
const FIRST_MONDAY_MS = 4 * DAY_MS;

export interface WeeklyProgress {
  /** Steps taken in the current week. */
  thisWeek: number;
  goal: number;
  goalReached: boolean;
  /** Consecutive weeks with at least one step. */
  streakWeeks: number;
}

export function weekIndex(d: Date): number {
  return Math.floor(
    (d.getTime() + SAST_OFFSET_MS - FIRST_MONDAY_MS) / (7 * DAY_MS),
  );
}

export function computeWeeklyProgress(
  steps: ReadonlyArray<Date>,
  now: Date,
  goal: number = WEEKLY_STEP_GOAL,
): WeeklyProgress {
  const current = weekIndex(now);
  const perWeek = new Map<number, number>();
  for (const s of steps) {
    const w = weekIndex(s);
    if (w > current) continue; // clock skew: never count the future
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
  }
  const thisWeek = perWeek.get(current) ?? 0;
  let streakWeeks = 0;
  let cursor = thisWeek > 0 ? current : current - 1;
  while (perWeek.has(cursor)) {
    streakWeeks += 1;
    cursor -= 1;
  }
  return { thisWeek, goal, goalReached: thisWeek >= goal, streakWeeks };
}

/** The timestamps on one learning item that count as steps. */
export function stepsFromLearningItem(item: {
  createdAt: string | Date;
  startedAt: string | Date | null;
  completedAt: string | Date | null;
  state: string;
}): Date[] {
  const out: Date[] = [];
  // "interested" is a bookmark, not a commitment.
  if (item.state !== "interested") out.push(new Date(item.createdAt));
  if (item.startedAt) out.push(new Date(item.startedAt));
  if (item.completedAt) out.push(new Date(item.completedAt));
  return out;
}
