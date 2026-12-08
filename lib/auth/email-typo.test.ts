import { describe, expect, test } from "vitest";
import { looksMistyped, suggestEmailFix } from "./email-typo";
import { verifyReminderEmail } from "@/lib/email/templates/verify-reminder";

describe("suggestEmailFix", () => {
  test("corrects the slips that lock people out", () => {
    expect(suggestEmailFix("thabo@gmail.co")).toBe("thabo@gmail.com");
    expect(suggestEmailFix("thabo@gmail.con")).toBe("thabo@gmail.com");
    expect(suggestEmailFix("thabo@gmial.com")).toBe("thabo@gmail.com");
    expect(suggestEmailFix("thabo@yahoo.co")).toBe("thabo@yahoo.com");
    expect(suggestEmailFix("thabo@hotmial.com")).toBe("thabo@hotmail.com");
    expect(suggestEmailFix("thabo@webmail.coza")).toBe("thabo@webmail.co.za");
  });

  test("ignores case and stray spaces, and keeps the name part as typed", () => {
    expect(suggestEmailFix("  Thabo.M@GMAIL.CO ")).toBe("Thabo.M@gmail.com");
  });

  test("leaves real providers alone, including ones a letter away", () => {
    for (const ok of [
      "a@gmail.com",
      "a@ymail.com",
      "a@mail.com",
      "a@gmx.com",
      "a@yahoo.co.uk",
      "a@yahoo.co.za",
      "a@outlook.co.za",
      "a@live.co.za",
      "a@webmail.co.za",
      "a@discovery.co.za",
      "a@company.co",
    ]) {
      expect(suggestEmailFix(ok), ok).toBeNull();
      expect(looksMistyped(ok), ok).toBe(false);
    }
  });

  test("returns null for something that is not an address yet", () => {
    expect(suggestEmailFix("")).toBeNull();
    expect(suggestEmailFix("thabo")).toBeNull();
    expect(suggestEmailFix("thabo@")).toBeNull();
    expect(suggestEmailFix("@gmail.co")).toBeNull();
  });
});

describe("verifyReminderEmail", () => {
  const url = "https://www.sebenzasa.com/api/auth/verify-email?token=abc";

  test("the day-after reminder carries the link and promises to be the only one", () => {
    const mail = verifyReminderEmail({ name: "Thabo", url, variant: "reminder", promiseOnce: true });
    expect(mail.subject).toMatch(/confirm your email/i);
    expect(mail.html).toContain(url);
    expect(mail.html).toContain("only reminder");
    expect(mail.html).toContain("24 hours");
  });

  test("an old account gets the waiting wording, and an admin send makes no once-only promise", () => {
    const mail = verifyReminderEmail({ name: "Thabo", url, variant: "waiting", promiseOnce: false });
    expect(mail.subject).toMatch(/waiting/i);
    expect(mail.html).toContain(url);
    expect(mail.html).not.toContain("only reminder");
  });

  test("escapes the name and uses no em-dash", () => {
    const mail = verifyReminderEmail({
      name: "<script>x</script>",
      url,
      variant: "reminder",
      promiseOnce: true,
    });
    expect(mail.html).not.toContain("<script>x</script>");
    expect(mail.html + mail.subject).not.toContain(String.fromCharCode(8212));
  });
});
