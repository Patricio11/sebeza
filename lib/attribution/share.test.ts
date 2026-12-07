import { describe, expect, it } from "vitest";

import { shareSebenzaUrl, whatsappShareHref } from "./share";
import { channelOf, sourceFromVisit } from "./source";

describe("shareSebenzaUrl", () => {
  it("tags the channel and the sharer's town, and nothing personal", () => {
    const url = shareSebenzaUrl("https://sebenzasa.com/", "whatsapp", "rustenburg");
    expect(url).toBe(
      "https://sebenzasa.com/?utm_source=whatsapp&utm_medium=share&utm_campaign=seeker-invite&utm_content=rustenburg",
    );
  });

  it("leaves the town out when it is not a plain slug", () => {
    for (const bad of [null, undefined, "", "Rustenburg North!", "a b", "x".repeat(61)]) {
      const url = shareSebenzaUrl("https://sebenzasa.com", "copy", bad);
      expect(url).not.toContain("utm_content");
      expect(url).toContain("utm_source=share-link");
    }
  });

  it("round-trips through the first-touch capture as a WhatsApp share", () => {
    const url = new URL(shareSebenzaUrl("https://sebenzasa.com", "whatsapp", "mahikeng"));
    const source = sourceFromVisit({
      referrer: "",
      search: url.search,
      pathname: url.pathname,
      ownHost: "sebenzasa.com",
    });
    expect(source?.utmContent).toBe("mahikeng");
    expect(source?.utmCampaign).toBe("seeker-invite");
    expect(channelOf(source)).toBe("WhatsApp share");
  });
});

describe("whatsappShareHref", () => {
  it("encodes the whole message, link included", () => {
    const href = whatsappShareHref("Join me: https://sebenzasa.com/?a=1&b=2");
    expect(href).toBe(
      "https://wa.me/?text=Join%20me%3A%20https%3A%2F%2Fsebenzasa.com%2F%3Fa%3D1%26b%3D2",
    );
  });
});
