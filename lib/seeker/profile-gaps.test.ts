import { describe, expect, test } from "vitest";
import { gapSentence, profileGaps } from "./profile-gaps";
import { channelOf } from "@/lib/attribution/source";

const full = {
  hasPhoto: true,
  bio: "Cashier with three years at a busy supermarket till.",
  skillCount: 3,
  city: "Rustenburg",
};

describe("profileGaps", () => {
  test("a profile with photo, summary, three skills and a town has no gaps", () => {
    expect(profileGaps(full)).toEqual([]);
  });

  test("names each missing piece, in display order", () => {
    expect(
      profileGaps({ hasPhoto: false, bio: "", skillCount: 0, city: "Pending" }),
    ).toEqual(["photo", "summary", "skills", "city"]);
  });

  test("a one-line summary and two skills are still gaps", () => {
    expect(profileGaps({ ...full, bio: "Hard worker", skillCount: 2 })).toEqual([
      "summary",
      "skills",
    ]);
  });

  test("blank and null towns count as missing", () => {
    expect(profileGaps({ ...full, city: "  " })).toEqual(["city"]);
    expect(profileGaps({ ...full, city: null })).toEqual(["city"]);
  });
});

describe("gapSentence", () => {
  test("reads as a sentence for one, two and three gaps", () => {
    expect(gapSentence(["photo"])).toBe("a profile photo");
    expect(gapSentence(["photo", "skills"])).toBe(
      "a profile photo and at least three skills",
    );
    expect(gapSentence(["photo", "summary", "skills"])).toBe(
      "a profile photo, a short summary about you and at least three skills",
    );
  });
});

describe("leaflet sign-ups", () => {
  test("the QR code's tag shows as its own channel on the admin overview", () => {
    expect(channelOf({ utmSource: "visit" })).toBe("In-person visit (leaflet)");
  });
});
