/**
 * 2026-12-13: "any one of" skills, the private client, and shortlist
 * links (docs/RECRUITER_TOOLS_PLAN.md).
 *
 * The properties worth locking down:
 *
 *   any one of
 *   - a group counts as ONE requirement in the match coverage;
 *   - a save cleans groups against the vacancy's own skills;
 *   - a skill an admin approved (not in the seed list) stays on the
 *     vacancy instead of being stripped and re-queued.
 *
 *   private client
 *   - an agency that hides the name must give a description;
 *   - the seeker's read never carries the hidden name.
 *
 *   shortlist links
 *   - nothing works while the flag is off;
 *   - only ACCEPTED invitations on the same vacancy can be listed;
 *   - notes cannot carry a phone number or an email address;
 *   - each listed person is told;
 *   - the public read carries the public profile and never an email;
 *   - a change of mind, a block, a revoke, an expiry and a closed
 *     vacancy each take the person or the page away at read time;
 *   - the link holder's answer is stored only for a listed person.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const EMPLOYER = {
  id: "user_naledi-k",
  email: "naledi.khumalo@discovery.co.za",
  role: "employer",
  orgId: "org_discovery-bank",
  orgName: "Discovery Bank",
  orgRole: "owner",
  orgVerified: true,
};
const SEEKER = {
  id: "user_lerato-n",
  email: "lerato-n@example.co.za",
  role: "seeker",
};

let actAs: { id: string } = EMPLOYER;

vi.mock("@/lib/auth/dal", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/dal")>();
  return {
    ...original,
    getSessionUser: vi.fn(async () => actAs),
    verifySession: vi.fn(async () => actAs),
    verifyRole: vi.fn(async () => actAs),
    verifyEmployer: vi.fn(async () => EMPLOYER),
    verifyOrgVerified: vi.fn(async () => EMPLOYER),
  };
});
vi.mock("next/cache", async (importOriginal) => {
  const original = await importOriginal<typeof import("next/cache")>();
  return {
    ...original,
    unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  };
});

import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import {
  createVacancy,
  getMyVacancy,
  matchVacancyCandidates,
} from "@/lib/employer/vacancies";
import {
  createShortlistShare,
  listShortlistShares,
  revokeShortlistShare,
} from "@/lib/employer/shortlist-share";
import { getMyInvitation } from "@/lib/seeker/invitations";
import { answerShortlist } from "@/lib/vacancy/share-respond";
import { getSharedShortlist } from "@/lib/vacancy/shares";
import { __resetRateLimiterForTests } from "@/lib/rate-limit/memory";

const db = getDb();
const ORG = EMPLOYER.orgId;
const FLAG = "feature_flag_shortlist_share";
const VAC = "vac_sharetest-open";
const INV_YES = "inv_sharetest-yes";
const INV_PENDING = "inv_sharetest-pending";
const APPROVED_SKILL = "sharetest-approved-skill";
const BLOCK_ID = "blk_sharetest";

const created: string[] = [];

async function setFlag(on: boolean) {
  await db.execute(
    sql`INSERT INTO platform_settings (key, value) VALUES (${FLAG}, ${on ? "true" : "false"}::jsonb)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  );
}

async function setOrgKind(kind: "direct_employer" | "recruitment_agency") {
  await db
    .update(schema.organizations)
    .set({ orgKind: kind })
    .where(eq(schema.organizations.id, ORG));
}

async function setInvitationState(id: string, state: "accepted" | "declined") {
  await db
    .update(schema.vacancyInvitations)
    .set({ state })
    .where(eq(schema.vacancyInvitations.id, id));
}

async function newShare(extra: Record<string, unknown> = {}) {
  return createShortlistShare({
    vacancyId: VAC,
    candidates: [{ invitationId: INV_YES, note: "Strong on reconciliations." }],
    expiryDays: 14,
    ...extra,
  } as never);
}

beforeAll(async () => {
  actAs = EMPLOYER;
  __resetRateLimiterForTests();
  await db.delete(schema.vacancies).where(eq(schema.vacancies.id, VAC));
  await db.insert(schema.vacancies).values({
    id: VAC,
    organizationId: ORG,
    createdByUserId: EMPLOYER.id,
    title: "Share test role",
    professionSlug: "software-developer",
    provinceSlug: "gauteng",
    status: "open",
    skillSlugs: ["node", "typescript", "aws"],
    skillAnyOf: [["node", "typescript", "aws"]],
    salaryBand: "R99 999 secret band",
  });
  await db.insert(schema.vacancyInvitations).values([
    {
      id: INV_YES,
      vacancyId: VAC,
      profileId: "prof_lerato-n",
      invitedByUserId: EMPLOYER.id,
      state: "accepted",
      respondedAt: new Date(),
    },
    {
      id: INV_PENDING,
      vacancyId: VAC,
      profileId: "prof_andile-z",
      invitedByUserId: EMPLOYER.id,
      state: "invited",
    },
  ]);
  await db
    .insert(schema.skills)
    .values({ slug: APPROVED_SKILL, label: "Sharetest Approved Skill" })
    .onConflictDoNothing();
});

afterAll(async () => {
  await db.delete(schema.vacancies).where(eq(schema.vacancies.id, VAC));
  if (created.length > 0) {
    await db.delete(schema.vacancies).where(inArray(schema.vacancies.id, created));
  }
  await db.delete(schema.skills).where(eq(schema.skills.slug, APPROVED_SKILL));
  await db
    .delete(schema.seekerBlockedEmployers)
    .where(eq(schema.seekerBlockedEmployers.id, BLOCK_ID));
  await db
    .delete(schema.notifications)
    .where(
      inArray(schema.notifications.kind, [
        "vacancy.share.sent",
        "vacancy.share.response",
      ]),
    );
  await db.delete(schema.platformSettings).where(eq(schema.platformSettings.key, FLAG));
  await setOrgKind("direct_employer");
});

describe("any one of", () => {
  test("a group counts as one requirement in the match", async () => {
    const match = await matchVacancyCandidates(VAC);
    expect(match).not.toBeNull();
    const all = [...match!.candidates, ...match!.closeMatches];
    expect(all.length).toBeGreaterThan(0);
    for (const row of all) expect(row.matchedSkillCount).toBeLessThanOrEqual(1);
    // The seed has developers holding at least one of the three.
    expect(all.some((row) => row.matchedSkillCount === 1)).toBe(true);
  });

  test("a save cleans groups against the vacancy's own skills", async () => {
    const res = await createVacancy({
      title: "Any-of clean test",
      professionSlug: "software-developer",
      provinceSlug: "gauteng",
      skillSlugs: ["node", "typescript", "aws"],
      skillAnyOf: [
        ["node", "typescript", "not-on-this-vacancy"],
        ["aws", "also-unknown"],
      ],
      workAvailability: [],
    } as never);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    created.push(res.vacancyId);
    const saved = await getMyVacancy(res.vacancyId);
    expect(saved?.skillAnyOf).toEqual([["node", "typescript"]]);
  });

  test("an admin-approved skill stays on the vacancy", async () => {
    const res = await createVacancy({
      title: "Approved skill test",
      professionSlug: "software-developer",
      provinceSlug: "gauteng",
      skillSlugs: ["node", APPROVED_SKILL],
      workAvailability: [],
    } as never);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    created.push(res.vacancyId);
    const saved = await getMyVacancy(res.vacancyId);
    expect(saved?.skillSlugs).toEqual(["node", APPROVED_SKILL]);
    const queued = await db
      .select({ id: schema.taxonomySuggestions.id })
      .from(schema.taxonomySuggestions)
      .where(eq(schema.taxonomySuggestions.customText, APPROVED_SKILL));
    expect(queued).toEqual([]);
  });
});

describe("private client", () => {
  const AGENCY_BASE = {
    title: "Private client test",
    professionSlug: "software-developer",
    provinceSlug: "gauteng",
    skillSlugs: [],
    workAvailability: [],
  };

  test("hiding the name needs a description", async () => {
    await setOrgKind("recruitment_agency");
    const res = await createVacancy({
      ...AGENCY_BASE,
      clientName: "Secret Holdings",
      clientConfidential: true,
    } as never);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/describe the client/i);
  });

  test("the seeker reads the description and never the name", async () => {
    await setOrgKind("recruitment_agency");
    const res = await createVacancy({
      ...AGENCY_BASE,
      clientName: "Secret Holdings",
      clientConfidential: true,
      clientDescription: "A national retail group",
    } as never);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    created.push(res.vacancyId);

    // The agency still sees its own record.
    const mine = await getMyVacancy(res.vacancyId);
    expect(mine?.clientName).toBe("Secret Holdings");
    expect(mine?.clientConfidential).toBe(true);

    const invId = "inv_sharetest-private";
    await db.insert(schema.vacancyInvitations).values({
      id: invId,
      vacancyId: res.vacancyId,
      profileId: "prof_lerato-n",
      invitedByUserId: EMPLOYER.id,
      state: "invited",
    });
    actAs = SEEKER;
    const inv = await getMyInvitation(invId);
    actAs = EMPLOYER;
    expect(inv).not.toBeNull();
    expect(inv?.clientName).toBeNull();
    expect(inv?.clientDescription).toBe("A national retail group");
    expect(JSON.stringify(inv)).not.toContain("Secret Holdings");
  });

  test("a private client may be saved with no name at all", async () => {
    await setOrgKind("recruitment_agency");
    const res = await createVacancy({
      ...AGENCY_BASE,
      clientConfidential: true,
      clientDescription: "A global sports-technology company",
    } as never);
    expect(res.ok).toBe(true);
    if (res.ok) created.push(res.vacancyId);
  });

  test("a direct employer cannot set the private-client fields", async () => {
    await setOrgKind("direct_employer");
    const res = await createVacancy({
      ...AGENCY_BASE,
      clientConfidential: true,
      clientDescription: "Smuggled",
    } as never);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    created.push(res.vacancyId);
    const saved = await getMyVacancy(res.vacancyId);
    expect(saved?.clientConfidential).toBe(false);
    expect(saved?.clientDescription).toBeNull();
  });
});

describe("shortlist links", () => {
  test("nothing works while the flag is off", async () => {
    await setFlag(false);
    const res = await newShare();
    expect(res.ok).toBe(false);

    // Even a row that somehow exists stays dark.
    await db.insert(schema.vacancyShares).values({
      id: "vsh_sharetest-dark",
      vacancyId: VAC,
      organizationId: ORG,
      createdByUserId: EMPLOYER.id,
      token: "sharetest-dark-token-0123456789",
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(await getSharedShortlist("sharetest-dark-token-0123456789")).toBeNull();
    await db
      .delete(schema.vacancyShares)
      .where(eq(schema.vacancyShares.id, "vsh_sharetest-dark"));
  });

  test("only accepted invitations can be listed", async () => {
    await setFlag(true);
    const res = await newShare({
      candidates: [{ invitationId: INV_YES }, { invitationId: INV_PENDING }],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/no longer an accepted candidate/i);
  });

  test("notes cannot carry contact details", async () => {
    await setFlag(true);
    const phone = await newShare({
      candidates: [{ invitationId: INV_YES, note: "Call her on 082 555 0199" }],
    });
    expect(phone.ok).toBe(false);
    const email = await newShare({ note: "Reach me at someone@example.com" });
    expect(email.ok).toBe(false);
  });

  test("a link shows the public profile, tells the person, and takes an answer", async () => {
    await setFlag(true);
    const res = await newShare({ note: "Two strong people for you." });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const page = await getSharedShortlist(res.token);
    expect(page).not.toBeNull();
    expect(page!.vacancyTitle).toBe("Share test role");
    expect(page!.candidates.map((c) => c.profile.handle)).toEqual(["lerato-n"]);
    expect(page!.candidates[0]?.senderNote).toBe("Strong on reconciliations.");
    // "any one of" travels as one requirement.
    expect(page!.skillRequirements).toHaveLength(1);
    // Redaction: no account email, no salary band, nothing else private.
    const payload = JSON.stringify(page);
    expect(payload).not.toContain(SEEKER.email);
    expect(payload).not.toContain("secret band");

    const told = await db
      .select({ body: schema.notifications.body })
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, SEEKER.id),
          eq(schema.notifications.kind, "vacancy.share.sent"),
        ),
      );
    expect(told.length).toBeGreaterThanOrEqual(1);

    // The reader's answer.
    const stranger = await answerShortlist({
      token: res.token,
      invitationId: INV_PENDING,
      response: "interested",
    });
    expect(stranger).toEqual({ ok: false, reason: "unavailable" });
    const bad = await answerShortlist({
      token: res.token,
      invitationId: INV_YES,
      response: "hired",
    });
    expect(bad).toEqual({ ok: false, reason: "unavailable" });
    const good = await answerShortlist({
      token: res.token,
      invitationId: INV_YES,
      response: "interested",
    });
    expect(good).toEqual({ ok: true });

    const listed = await listShortlistShares(VAC);
    const mine = listed.find((s) => s.id === res.shareId);
    expect(mine?.live).toBe(true);
    expect(mine?.candidates[0]?.response).toBe("interested");
  });

  test("a change of mind takes the person off the page", async () => {
    await setFlag(true);
    const res = await newShare();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    await setInvitationState(INV_YES, "declined");
    const page = await getSharedShortlist(res.token);
    expect(page?.candidates).toEqual([]);
    const answer = await answerShortlist({
      token: res.token,
      invitationId: INV_YES,
      response: "interested",
    });
    expect(answer).toEqual({ ok: false, reason: "unavailable" });
    await setInvitationState(INV_YES, "accepted");
  });

  test("blocking the organisation takes the person off the page", async () => {
    await setFlag(true);
    const res = await newShare();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    await db.insert(schema.seekerBlockedEmployers).values({
      id: BLOCK_ID,
      profileId: "prof_lerato-n",
      orgId: ORG,
    });
    expect((await getSharedShortlist(res.token))?.candidates).toEqual([]);
    await db
      .delete(schema.seekerBlockedEmployers)
      .where(eq(schema.seekerBlockedEmployers.id, BLOCK_ID));
    expect((await getSharedShortlist(res.token))?.candidates).toHaveLength(1);
  });

  test("revoked, expired and closed all read as not available", async () => {
    await setFlag(true);
    const revoked = await newShare();
    const expired = await newShare();
    const closed = await newShare();
    expect(revoked.ok && expired.ok && closed.ok).toBe(true);
    if (!revoked.ok || !expired.ok || !closed.ok) return;

    expect((await revokeShortlistShare({ shareId: revoked.shareId })).ok).toBe(true);
    expect(await getSharedShortlist(revoked.token)).toBeNull();

    await db
      .update(schema.vacancyShares)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.vacancyShares.id, expired.shareId));
    expect(await getSharedShortlist(expired.token)).toBeNull();

    expect(await getSharedShortlist(closed.token)).not.toBeNull();
    await db
      .update(schema.vacancies)
      .set({ status: "closed" })
      .where(eq(schema.vacancies.id, VAC));
    expect(await getSharedShortlist(closed.token)).toBeNull();
    const whileClosed = await newShare();
    expect(whileClosed.ok).toBe(false);
    await db
      .update(schema.vacancies)
      .set({ status: "open" })
      .where(eq(schema.vacancies.id, VAC));

    expect(await getSharedShortlist("not-a-real-token-000000000000")).toBeNull();
    expect(await getSharedShortlist("short")).toBeNull();
  });

  test("a read-only member cannot make or switch off a link", async () => {
    await setFlag(true);
    const live = await newShare();
    expect(live.ok).toBe(true);
    await db
      .update(schema.organizationMembers)
      .set({ role: "viewer" })
      .where(
        and(
          eq(schema.organizationMembers.organizationId, ORG),
          eq(schema.organizationMembers.userId, EMPLOYER.id),
        ),
      );
    try {
      expect((await newShare()).ok).toBe(false);
      if (live.ok) {
        expect((await revokeShortlistShare({ shareId: live.shareId })).ok).toBe(false);
      }
    } finally {
      await db
        .update(schema.organizationMembers)
        .set({ role: "owner" })
        .where(
          and(
            eq(schema.organizationMembers.organizationId, ORG),
            eq(schema.organizationMembers.userId, EMPLOYER.id),
          ),
        );
    }
  });
});
