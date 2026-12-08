/**
 * 2026-12-08: the confirm-your-email follow-ups (migration 0087).
 *
 *   - cron verify-email-reminder: ONE reminder with a fresh link, only
 *     for accounts one to seven days old, never to a mistyped address
 *   - adminSendVerificationLink: the manual route on /admin/users
 *   - the "finish your profile" nudge waits for a confirmed address
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { eq, inArray, like } from "drizzle-orm";

const sent: Array<{ to: string; subject: string; html: string }> = [];
let failSend = false;

vi.mock("@/lib/email/send", () => ({
  sendEmail: vi.fn(async (input: { to: string; subject: string; html: string }) => {
    if (failSend) throw new Error("transport down");
    sent.push(input);
    return { transport: "console" as const, id: "test" };
  }),
}));
vi.mock("next/cache", async (importOriginal) => {
  const original = await importOriginal<typeof import("next/cache")>();
  return { ...original, revalidatePath: vi.fn(), revalidateTag: vi.fn() };
});
const ADMIN = { id: "user_vr_admin", role: "admin" as const, email: "vr-admin@example.co.za" };
vi.mock("@/lib/auth/dal", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/dal")>();
  return { ...original, verifyAdmin: vi.fn(async () => ADMIN) };
});

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { GET } from "@/app/api/cron/verify-email-reminder/route";
import { GET as NUDGE } from "@/app/api/cron/profile-completeness-nudge/route";
import { adminEditUser, adminSendVerificationLink } from "@/lib/admin/user-accounts";

const db = getDb();
const CRON_SECRET = process.env.CRON_SECRET ?? "";
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

const U = {
  fresh: { id: "user_vr_fresh", email: "vr-fresh@example.co.za", age: 0.25 },
  due: { id: "user_vr_due", email: "vr-due@example.co.za", age: 2 },
  old: { id: "user_vr_old", email: "vr-old@example.co.za", age: 30 },
  typo: { id: "user_vr_typo", email: "vr-typo@gmail.co", age: 2 },
  done: { id: "user_vr_done", email: "vr-done@example.co.za", age: 2 },
} as const;
const IDS = Object.values(U).map((u) => u.id);

function run() {
  return GET(
    new Request("http://localhost/api/cron/verify-email-reminder", {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    }),
  );
}

async function row(id: string) {
  const [r] = await db
    .select({
      email: schema.appUser.email,
      emailVerified: schema.appUser.emailVerified,
      reminded: schema.appUser.verificationRemindedAt,
      adminSent: schema.appUser.verificationAdminSentAt,
    })
    .from(schema.appUser)
    .where(eq(schema.appUser.id, id));
  return r!;
}

async function wipe() {
  await db.delete(schema.appUser).where(inArray(schema.appUser.id, IDS));
  await db.delete(schema.appUser).where(like(schema.appUser.email, "vr-%"));
}

async function seedUsers() {
  await wipe();
  await db.insert(schema.appUser).values(
    Object.values(U).map((u) => ({
      id: u.id,
      name: "Test Person",
      email: u.email,
      role: "seeker" as const,
      emailVerified: u.id === U.done.id,
      createdAt: ago(u.age),
    })),
  );
}

const mailTo = (email: string) => sent.filter((m) => m.to === email);

beforeAll(seedUsers);
afterAll(wipe);
beforeEach(() => {
  sent.length = 0;
  failSend = false;
});

describe("verify-email-reminder cron", () => {
  test("refuses without the cron secret", async () => {
    const res = await GET(new Request("http://localhost/api/cron/verify-email-reminder"));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(sent).toHaveLength(0);
  });

  test("a mail outage does not use up the one reminder", async () => {
    failSend = true;
    const res = await run();
    expect(res.status).toBe(200);
    expect((await row(U.due.id)).reminded).toBeNull();
  });

  test("reminds only the unconfirmed account that is one to seven days old", async () => {
    const res = await run();
    const body = (await res.json()) as { sent: number; mistyped: number };
    expect(mailTo(U.due.email)).toHaveLength(1);
    expect(mailTo(U.fresh.email)).toHaveLength(0);
    expect(mailTo(U.old.email)).toHaveLength(0);
    expect(mailTo(U.typo.email)).toHaveLength(0);
    expect(mailTo(U.done.email)).toHaveLength(0);
    expect(body.mistyped).toBeGreaterThanOrEqual(1);

    const mail = mailTo(U.due.email)[0]!;
    expect(mail.subject).toMatch(/confirm your email/i);
    expect(mail.html).toMatch(/verify-email\?token=/);
    expect(mail.html).toContain("only reminder");
    expect((await row(U.due.id)).reminded).not.toBeNull();
    expect((await row(U.typo.id)).reminded).toBeNull();
  });

  test("never sends a second reminder", async () => {
    await run();
    expect(mailTo(U.due.email)).toHaveLength(0);
  });
});

describe("adminSendVerificationLink", () => {
  test("sends the waiting wording to an old account and records it", async () => {
    const res = await adminSendVerificationLink({ userId: U.old.id });
    expect(res.ok).toBe(true);
    const mail = mailTo(U.old.email)[0]!;
    expect(mail.subject).toMatch(/waiting/i);
    expect(mail.html).toMatch(/verify-email\?token=/);
    expect(mail.html).not.toContain("only reminder");
    expect((await row(U.old.id)).adminSent).not.toBeNull();
  });

  test("refuses an immediate second send", async () => {
    const res = await adminSendVerificationLink({ userId: U.old.id });
    expect(res.ok).toBe(false);
    expect(mailTo(U.old.email)).toHaveLength(0);
  });

  test("refuses a confirmed account and an unknown one", async () => {
    expect((await adminSendVerificationLink({ userId: U.done.id })).ok).toBe(false);
    expect((await adminSendVerificationLink({ userId: "user_vr_nobody" })).ok).toBe(false);
    expect(sent).toHaveLength(0);
  });

  test("refuses a mistyped address and names the fix", async () => {
    const res = await adminSendVerificationLink({ userId: U.typo.id });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain("vr-typo@gmail.com");
    expect(sent).toHaveLength(0);
  });

  test("says so when the email could not be sent, and records nothing", async () => {
    failSend = true;
    const res = await adminSendVerificationLink({ userId: U.fresh.id });
    expect(res.ok).toBe(false);
    expect((await row(U.fresh.id)).adminSent).toBeNull();
  });

  test("correcting the address clears the old markers and mails the new one", async () => {
    await db
      .update(schema.appUser)
      .set({ verificationRemindedAt: ago(1) })
      .where(eq(schema.appUser.id, U.typo.id));
    const res = await adminEditUser({
      userId: U.typo.id,
      fullName: "Test Person",
      email: "vr-typo-fixed@example.co.za",
    });
    expect(res.ok).toBe(true);
    const after = await row(U.typo.id);
    expect(after.email).toBe("vr-typo-fixed@example.co.za");
    expect(after.reminded).toBeNull();
    expect(mailTo("vr-typo-fixed@example.co.za")).toHaveLength(1);
  });
});

describe("profile-completeness-nudge waits for a confirmed address", () => {
  const PROFILE = "prof_lerato-n";
  const USER = "user_lerato-n";

  test("an unconfirmed account is not told to finish a profile it cannot open", async () => {
    const [before] = await db
      .select({
        completeness: schema.profiles.completeness,
        memberSince: schema.profiles.memberSince,
        notified: schema.profiles.profileCompleteNotifiedAt,
      })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, PROFILE));
    try {
      await db
        .update(schema.profiles)
        .set({ completeness: 20, memberSince: ago(2), profileCompleteNotifiedAt: null })
        .where(eq(schema.profiles.id, PROFILE));
      await db
        .update(schema.appUser)
        .set({ emailVerified: false })
        .where(eq(schema.appUser.id, USER));

      const res = await NUDGE(
        new Request("http://localhost/api/cron/profile-completeness-nudge", {
          headers: { authorization: `Bearer ${CRON_SECRET}` },
        }),
      );
      expect(res.status).toBe(200);
      const [after] = await db
        .select({ notified: schema.profiles.profileCompleteNotifiedAt })
        .from(schema.profiles)
        .where(eq(schema.profiles.id, PROFILE));
      expect(after?.notified).toBeNull();
    } finally {
      await db
        .update(schema.appUser)
        .set({ emailVerified: true })
        .where(eq(schema.appUser.id, USER));
      await db
        .update(schema.profiles)
        .set({
          completeness: before!.completeness,
          memberSince: before!.memberSince,
          profileCompleteNotifiedAt: before!.notified,
        })
        .where(eq(schema.profiles.id, PROFILE));
      await db
        .delete(schema.notifications)
        .where(eq(schema.notifications.userId, USER));
    }
  });
});
