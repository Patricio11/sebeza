/**
 * 2026-12-07 security audit (C6): an administrator-typed endpoint may
 * not point the server at an internal address.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  isPrivateAddress,
  outboundHostBlockReason,
  outboundUrlBlockReason,
} from "@/lib/security/outbound";

afterEach(() => {
  delete process.env.SEBENZA_ALLOW_PRIVATE_OUTBOUND;
});

describe("outbound address guard", () => {
  it.each([
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254", // cloud metadata
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::ffff:127.0.0.1",
    "fd00::1",
    "fe80::1",
  ])("treats %s as private", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "172.32.0.1", "196.25.1.1", "2606:4700::1111"])(
    "treats %s as public",
    (ip) => {
      expect(isPrivateAddress(ip)).toBe(false);
    },
  );

  it.each([
    "http://127.0.0.1:5432/",
    "https://localhost/v1",
    "https://169.254.169.254/latest/meta-data/",
    "https://[::1]/",
    "https://db.internal/v1",
    "https://postgres/",
    "https://2130706433/",
    "https://user:pass@api.example.com/",
    "ftp://api.example.com/",
    "http://api.example.com/v1", // key would travel in the clear
    "not a url",
  ])("refuses %s", (url) => {
    expect(outboundUrlBlockReason(url)).toBeTruthy();
  });

  it("allows an ordinary public https endpoint", () => {
    expect(outboundUrlBlockReason("https://api.mistral.ai/v1/chat")).toBeNull();
    expect(outboundHostBlockReason("smtp.example.com")).toBeNull();
  });

  it("refuses internal mail hosts", () => {
    expect(outboundHostBlockReason("localhost")).toBeTruthy();
    expect(outboundHostBlockReason("10.1.2.3")).toBeTruthy();
    expect(outboundHostBlockReason("mailhog")).toBeTruthy();
  });

  it("lets the operator opt in to private destinations by environment", () => {
    process.env.SEBENZA_ALLOW_PRIVATE_OUTBOUND = "1";
    expect(outboundUrlBlockReason("http://127.0.0.1:11434/v1")).toBeNull();
    expect(outboundHostBlockReason("localhost")).toBeNull();
  });
});
