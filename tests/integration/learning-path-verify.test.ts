/**
 * The review dialog's "Save and mark verified": one write saves the edits
 * and stamps the path as checked (2026-12-07). Saving alone must NOT
 * touch the verification date, or an edit would quietly clear a stale
 * path off the re-verification list.
 */
import { afterAll, describe, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";

const ADMIN = {
  id: "user_sebenza-admin",
  role: "admin" as const,
  email: "admin@sebenzasa.com",
};

vi.mock("@/lib/auth/dal", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/dal")>();
  return { ...original, verifyAdmin: vi.fn(async () => ADMIN) };
});
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { updateLearningPath } from "@/lib/admin/learning-paths";

const db = getDb();
const ID = "lp_verify_test";
const OLD = new Date(Date.now() - 200 * 86_400_000);
const INPUT = {
  title: "Verify Test Course",
  provider: "Test College",
  providerKind: "tvet",
  cost: "free" as const,
  costNote: "",
  outcome: "A certificate",
  durationWeeks: 10,
  unlocksSkills: ["TypeScript"],
  national: true,
  url: "",
  sebenzaReviewed: false,
};

afterAll(async () => {
  await db.delete(schema.learningPaths).where(eq(schema.learningPaths.id, ID));
});

async function read() {
  const [row] = await db
    .select()
    .from(schema.learningPaths)
    .where(eq(schema.learningPaths.id, ID));
  return row!;
}

describe("learning path review", () => {
  test("saving edits leaves the verification date alone", async () => {
    await db.insert(schema.learningPaths).values({
      id: ID,
      title: INPUT.title,
      provider: INPUT.provider,
      providerKind: INPUT.providerKind,
      cost: "free",
      outcome: INPUT.outcome,
      durationWeeks: 10,
      unlocksSkills: ["TypeScript"],
      national: true,
      sebenzaReviewed: false,
      lastVerifiedAt: OLD,
    });
    const res = await updateLearningPath(ID, { ...INPUT, costNote: "Edited" });
    expect(res.ok).toBe(true);
    const row = await read();
    expect(row.costNote).toBe("Edited");
    expect(row.lastVerifiedAt?.getTime()).toBe(OLD.getTime());
    expect(row.sebenzaReviewed).toBe(false);
  });

  test("save and verify stamps today and marks it reviewed", async () => {
    const res = await updateLearningPath(
      ID,
      { ...INPUT, durationWeeks: 12 },
      { verify: true },
    );
    expect(res.ok).toBe(true);
    const row = await read();
    expect(row.durationWeeks).toBe(12);
    expect(row.sebenzaReviewed).toBe(true);
    expect(Date.now() - row.lastVerifiedAt!.getTime()).toBeLessThan(60_000);
  });

  test("a bad link is refused with the field named", async () => {
    const res = await updateLearningPath(ID, { ...INPUT, url: "not a link" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/Course link/);
  });
});
