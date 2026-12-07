/**
 * 2026-12-07 security audit, section C: the fixes that need the real
 * database to prove.
 *
 *   C1  opening the employment verification link records nothing; the
 *       answer is recorded only by the explicit response, and a seeker
 *       cannot name their own address
 *   C4  a read-only Viewer cannot reveal contacts, edit pools or save
 *       searches
 *   C10 the database-backed rate limiter shares one budget and `peek`
 *       spends none of it
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { and, eq, like } from "drizzle-orm";

const EMPLOYER = {
  id: "user_naledi-k", // Discovery Bank owner (seed fixture)
  role: "employer" as const,
  email: "naledi.khumalo@discovery.co.za",
  orgId: "org_discovery-bank",
  verification: "verified" as const,
};
const SEEKER = {
  id: "user_andile-z",
  role: "seeker" as const,
  email: "andile-z@example.co.za",
};

vi.mock("@/lib/auth/dal", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/dal")>();
  return {
    ...original,
    getSessionUser: vi.fn(async () => EMPLOYER),
    verifySession: vi.fn(async () => EMPLOYER),
    verifyEmployer: vi.fn(async () => EMPLOYER),
    verifyOrgVerified: vi.fn(async () => EMPLOYER),
    verifyRole: vi.fn(async (role: string) =>
      role === "seeker" ? SEEKER : EMPLOYER,
    ),
  };
});

vi.mock("next/cache", async (importOriginal) => {
  const original = await importOriginal<typeof import("next/cache")>();
  return { ...original, revalidatePath: vi.fn(), revalidateTag: vi.fn() };
});

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { revealContact } from "@/lib/employer/reveal";
import { createPool, loadPools } from "@/lib/employer/shortlists";
import { saveSearch } from "@/lib/employer/saved-searches";
import { READ_ONLY_ROLE_MESSAGE } from "@/lib/employer/org-role";
import {
  requestEmploymentVerification,
  respondToVerification,
} from "@/lib/profile/employment-verification";
import { previewVerificationByToken } from "@/lib/profile/employment-verification-internal";
import { postgresRateLimiter } from "@/lib/rate-limit/postgres";
import { BUCKETS } from "@/lib/rate-limit/types";

const db = getDb();

async function setRole(role: "owner" | "recruiter" | "viewer") {
  await db
    .update(schema.organizationMembers)
    .set({ role })
    .where(
      and(
        eq(schema.organizationMembers.userId, EMPLOYER.id),
        eq(schema.organizationMembers.organizationId, EMPLOYER.orgId),
      ),
    );
}

describe("C4: the Viewer role is read-only", () => {
  let originalRole: "owner" | "recruiter" | "viewer" = "owner";

  beforeAll(async () => {
    const rows = await db
      .select({ role: schema.organizationMembers.role })
      .from(schema.organizationMembers)
      .where(eq(schema.organizationMembers.userId, EMPLOYER.id))
      .limit(1);
    originalRole = (rows[0]?.role ?? "owner") as typeof originalRole;
    await setRole("viewer");
  });

  afterAll(async () => {
    await setRole(originalRole);
    await db
      .delete(schema.shortlistPools)
      .where(like(schema.shortlistPools.name, "audit-c4-%"));
    await db
      .delete(schema.savedSearches)
      .where(like(schema.savedSearches.name, "audit-c4-%"));
  });

  test("cannot reveal a contact", async () => {
    const r = await revealContact({ handle: "andile-z" });
    expect(r).toEqual({ ok: false, message: READ_ONLY_ROLE_MESSAGE });
  });

  test("cannot create a pool", async () => {
    const r = await createPool({ name: "audit-c4-pool" });
    expect(r).toEqual({ ok: false, message: READ_ONLY_ROLE_MESSAGE });
  });

  test("cannot save a search", async () => {
    const r = await saveSearch({ name: "audit-c4-search", filters: {} });
    expect(r).toEqual({ ok: false, message: READ_ONLY_ROLE_MESSAGE });
  });

  test("can still read the pools", async () => {
    await expect(loadPools()).resolves.toBeInstanceOf(Array);
  });

  test("an Owner is not blocked by the role check", async () => {
    await setRole("owner");
    const r = await createPool({ name: "audit-c4-owner-pool" });
    expect(r.ok).toBe(true);
    await setRole("viewer");
  });
});

describe("C1: employment verification", () => {
  const id = `evr_audit_${randomUUID()}`;
  const token = `audit-token-${randomUUID()}`;

  beforeAll(async () => {
    await db.insert(schema.employmentVerifications).values({
      id,
      profileId: "prof_andile-z",
      employerOrgId: EMPLOYER.orgId,
      contactName: "Audit Contact",
      contactEmailEnc: null,
      contactEmailHash: "audit-hash",
      state: "pending",
      requestedAt: new Date(),
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      verificationToken: token,
    });
  });

  afterAll(async () => {
    await db
      .delete(schema.employmentVerifications)
      .where(eq(schema.employmentVerifications.id, id));
  });

  async function state() {
    const rows = await db
      .select({ state: schema.employmentVerifications.state })
      .from(schema.employmentVerifications)
      .where(eq(schema.employmentVerifications.id, id));
    return rows[0]?.state;
  }

  test("looking the request up (what opening the link does) records nothing", async () => {
    const preview = await previewVerificationByToken(token);
    expect(preview?.state).toBe("pending");
    expect(preview?.contactName).toBe("Audit Contact");
    // A scanner may open the link many times.
    await previewVerificationByToken(token);
    await previewVerificationByToken(token);
    expect(await state()).toBe("pending");
  });

  test("an unknown token finds nothing", async () => {
    expect(await previewVerificationByToken("no-such-token-123")).toBeNull();
    expect(await previewVerificationByToken("")).toBeNull();
  });

  test("the explicit response records the answer once and retires the token", async () => {
    const r = await respondToVerification({ token, outcome: "verified" });
    expect(r.ok && r.outcome).toBe("verified");
    expect(await state()).toBe("verified");
    expect(await previewVerificationByToken(token)).toBeNull();
    const again = await respondToVerification({ token, outcome: "disputed" });
    expect(again.ok).toBe(false);
    expect(await state()).toBe("verified");
  });

  test("a seeker cannot name their own address as the contact", async () => {
    const r = await requestEmploymentVerification({
      employerOrgId: EMPLOYER.orgId,
      contactName: "Myself",
      contactEmail: SEEKER.email.toUpperCase(),
      consentAccepted: true,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/cannot confirm your own/i);
  });
});

describe("C10: database-backed rate limiter", () => {
  const key = `audit-${randomUUID()}`;

  afterAll(async () => {
    await db
      .delete(schema.rateLimitHits)
      .where(like(schema.rateLimitHits.key, `%${key}%`));
  });

  test("peek spends nothing; check spends one; the budget is enforced", async () => {
    const limit = BUCKETS["phone-send"].limit;

    const before = await postgresRateLimiter.peek("phone-send", key);
    expect(before).toMatchObject({ ok: true, remaining: limit, limit });
    await postgresRateLimiter.peek("phone-send", key);

    for (let i = 0; i < limit; i++) {
      const r = await postgresRateLimiter.check("phone-send", key);
      expect(r.ok).toBe(true);
      expect(r.remaining).toBe(limit - i - 1);
    }

    const over = await postgresRateLimiter.check("phone-send", key);
    expect(over.ok).toBe(false);
    expect(over.remaining).toBe(0);
    expect(over.resetAt).toBeGreaterThan(Date.now());

    // A refused attempt is not stored, so the row count equals the budget.
    const rows = await db
      .select({ key: schema.rateLimitHits.key })
      .from(schema.rateLimitHits)
      .where(eq(schema.rateLimitHits.key, `phone-send:${key}`));
    expect(rows).toHaveLength(limit);
  });

  test("budgets are separate per key and per bucket", async () => {
    const other = await postgresRateLimiter.peek("phone-send", `${key}-other`);
    expect(other.ok).toBe(true);
    const otherBucket = await postgresRateLimiter.peek("phone-verify", key);
    expect(otherBucket.ok).toBe(true);
  });
});
