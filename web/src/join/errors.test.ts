import { describe, expect, it } from "vitest";
import { joinErrorMessage } from "./errors";

describe("joinErrorMessage", () => {
  it("passes through the server's invite messages", () => {
    expect(joinErrorMessage({ code: "functions/not-found", message: "We couldn't find that code." })).toBe("We couldn't find that code.");
    expect(
      joinErrorMessage({ code: "functions/failed-precondition", message: "This code is no longer active.", details: { reason: "expired" } }),
    ).toBe("This code is no longer active.");
  });

  it("turns a lockout into minutes", () => {
    expect(joinErrorMessage({ code: "functions/resource-exhausted", details: { retryAfterSeconds: 1500 } })).toMatch(/25 minutes/);
    expect(joinErrorMessage({ code: "functions/resource-exhausted", details: { retryAfterSeconds: 30 } })).toMatch(/1 minute\./);
  });

  it("stays quiet when the parent closes the Google window", () => {
    expect(joinErrorMessage({ code: "auth/popup-closed-by-user" })).toBeNull();
  });

  it("explains a number linked to another account", () => {
    expect(joinErrorMessage({ code: "auth/credential-already-in-use" })).toMatch(/different Google account/);
  });

  it("falls back to a generic message", () => {
    expect(joinErrorMessage(new Error("boom"))).toBe("Something went wrong. Please try again.");
    expect(joinErrorMessage(undefined)).toBe("Something went wrong. Please try again.");
  });
});

describe("dead sign-in", () => {
  it("asks the parent to sign in again, and isn't confused with being offline", async () => {
    const { isDeadSignIn, DEAD_SIGN_IN_MESSAGE } = await import("../deadSignIn");
    for (const code of ["auth/invalid-refresh-token", "auth/user-token-expired", "auth/user-not-found", "auth/user-disabled"]) {
      expect(isDeadSignIn({ code })).toBe(true);
      expect(joinErrorMessage({ code })).toBe(DEAD_SIGN_IN_MESSAGE);
    }
    expect(isDeadSignIn({ code: "auth/network-request-failed" })).toBe(false);
    expect(isDeadSignIn(null)).toBe(false);
  });
});
