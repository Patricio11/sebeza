import { describe, expect, it } from "vitest";
import { APIError } from "better-auth/api";
import {
  classifySecondFactorError,
  secondFactorFailureMessage,
} from "./two-factor-errors";

const apiError = (status: "BAD_REQUEST" | "UNAUTHORIZED" | "TOO_MANY_REQUESTS" | "INTERNAL_SERVER_ERROR", code: string) =>
  new APIError(status, { message: code, code });

describe("classifySecondFactorError", () => {
  it("a wrong code is the person's attempt", () => {
    expect(classifySecondFactorError(apiError("UNAUTHORIZED", "INVALID_CODE"))).toEqual({
      kind: "wrong-code",
      code: "INVALID_CODE",
    });
    expect(
      classifySecondFactorError(apiError("UNAUTHORIZED", "INVALID_BACKUP_CODE")).kind,
    ).toBe("wrong-code");
  });

  it("a gone or used-up sign-in step is expired, not wrong", () => {
    expect(
      classifySecondFactorError(apiError("UNAUTHORIZED", "INVALID_TWO_FACTOR_COOKIE")).kind,
    ).toBe("expired");
    expect(
      classifySecondFactorError(apiError("BAD_REQUEST", "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE")).kind,
    ).toBe("expired");
  });

  it("Better Auth's account lock is reported as locked", () => {
    expect(
      classifySecondFactorError(apiError("TOO_MANY_REQUESTS", "ACCOUNT_TEMPORARILY_LOCKED")).kind,
    ).toBe("locked");
  });

  it("a decryption failure is a server fault with a reason for admins", () => {
    const f = classifySecondFactorError(new Error("invalid tag"));
    expect(f).toEqual({ kind: "server", reason: "Error: invalid tag" });
  });

  it("an unexpected API error is a server fault naming its status and code", () => {
    const f = classifySecondFactorError(apiError("INTERNAL_SERVER_ERROR", "SOMETHING_ELSE"));
    expect(f.kind).toBe("server");
    if (f.kind === "server") expect(f.reason).toContain("SOMETHING_ELSE");
  });

  it("keeps the reason short and on one line", () => {
    const f = classifySecondFactorError(new Error("a\n".repeat(200)));
    if (f.kind !== "server") throw new Error("expected server");
    expect(f.reason.length).toBeLessThanOrEqual(160);
    expect(f.reason).not.toContain("\n");
  });
});

describe("secondFactorFailureMessage", () => {
  it("never shows the server reason to the person signing in", () => {
    const failure = classifySecondFactorError(new Error("Cannot decrypt legacy bare-hex payload"));
    for (const factor of ["totp", "backup"] as const) {
      const msg = secondFactorFailureMessage(failure, factor);
      expect(msg).not.toContain("decrypt");
      expect(msg).toContain("not your code");
    }
  });

  it("keeps the existing wording for a wrong code", () => {
    expect(
      secondFactorFailureMessage({ kind: "wrong-code", code: "INVALID_CODE" }, "totp"),
    ).toBe("That code didn't match. Try the next one your app shows.");
  });
});
