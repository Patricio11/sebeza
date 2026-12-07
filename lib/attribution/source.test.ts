import { describe, expect, test } from "vitest";
import {
  channelOf,
  referrerHostOf,
  sanitizeSource,
  sourceFromVisit,
} from "./source";

describe("sign-up source", () => {
  test("keeps the referring host only, never the address", () => {
    const s = sourceFromVisit({
      referrer: "https://www.google.com/search?q=someone+private",
      search: "",
      pathname: "/",
      ownHost: "sebenzasa.com",
    });
    expect(s?.referrerHost).toBe("google.com");
    expect(JSON.stringify(s)).not.toContain("private");
  });

  test("our own pages are not a source", () => {
    expect(referrerHostOf("https://www.sebenzasa.com/search", "sebenzasa.com")).toBeNull();
    expect(
      sourceFromVisit({
        referrer: "https://sebenzasa.com/",
        search: "",
        pathname: "/sign-up",
        ownHost: "sebenzasa.com",
      })?.referrerHost ?? null,
    ).toBeNull();
  });

  test("reads campaign tags and drops the rest of the query", () => {
    const s = sourceFromVisit({
      referrer: null,
      search: "?utm_source=WhatsApp&utm_medium=share&utm_campaign=seeker_invite&utm_content=Rustenburg&email=a@b.c",
      pathname: "/",
      ownHost: "sebenzasa.com",
    });
    expect(s).toMatchObject({
      utmSource: "whatsapp",
      utmMedium: "share",
      utmCampaign: "seeker_invite",
      utmContent: "rustenburg",
      landingPath: "/",
    });
    expect(JSON.stringify(s)).not.toContain("a@b.c");
  });

  test("android app referrers resolve to the app id", () => {
    expect(referrerHostOf("android-app://com.google.android.gm/")).toBe(
      "com.google.android.gm",
    );
  });

  test("tampered input is cleaned, not trusted", () => {
    const s = sanitizeSource({
      referrerHost: "evil.com/<script>",
      utmSource: "x".repeat(500),
      utmCampaign: "'; DROP TABLE users;--",
      landingPath: "/p/someone?token=secret",
    });
    expect(s?.referrerHost).toBeNull();
    expect(s?.utmSource?.length).toBe(60);
    expect(s?.utmCampaign).toBe("drop-table-users");
    expect(s?.landingPath).toBe("/p/someone");
    expect(sanitizeSource(null)).toBeNull();
    expect(sanitizeSource({})).toBeNull();
  });

  test("channels read the way a founder thinks", () => {
    expect(channelOf(null)).toBe("Not recorded");
    expect(channelOf({ utmSource: "whatsapp" })).toBe("WhatsApp share");
    expect(channelOf({ referrerHost: "google.co.za" })).toBe("Google search");
    expect(channelOf({ referrerHost: "m.facebook.com" })).toBe("Facebook");
    expect(channelOf({ referrerHost: "com.google.android.gm" })).toBe("Email");
    expect(channelOf({ referrerHost: null })).toBe("Direct or app (no referrer)");
    expect(channelOf({ referrerHost: "jobsite.example" })).toBe("jobsite.example");
  });
});
