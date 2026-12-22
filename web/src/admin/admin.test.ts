import { describe, expect, it } from "vitest";
import { codeWarning, formatDate, joinLink, shareText, splitCodes, whatsAppShareLink, type AdminCode } from "./admin";

// Local-time dates, so the calendar-day logic is tested the way a phone sees it.
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2027, 2, 10, 9);

function code(over: Partial<AdminCode>): AdminCode {
  return { id: "c", code: "VPHS-G8-ABCDEFGH", status: "active", usedCount: 0, maxUses: 25, createdAt: NOW, expiresAt: at(2027, 3, 12), revokedAt: null, joined: [], ...over };
}

describe("codeWarning", () => {
  it("is quiet for a code with time left", () => {
    expect(codeWarning(code({ expiresAt: at(2027, 2, 14) }), NOW)).toBeNull();
  });
  it("warns in the last 3 calendar days", () => {
    expect(codeWarning(code({ expiresAt: at(2027, 2, 13) }), NOW)).toMatch(/^Expires in 3 days\./);
    expect(codeWarning(code({ expiresAt: at(2027, 2, 11, 1) }), NOW)).toMatch(/^Expires tomorrow\./);
    expect(codeWarning(code({ expiresAt: at(2027, 2, 10, 23) }), NOW)).toMatch(/^Expires today\./);
  });
  it("prompts a new code when used up or expired, not when revoked", () => {
    expect(codeWarning(code({ status: "used-up" }), NOW)).toMatch(/^Used up/);
    expect(codeWarning(code({ status: "expired", expiresAt: at(2027, 2, 1) }), NOW)).toMatch(/^Expired/);
    expect(codeWarning(code({ status: "revoked", expiresAt: at(2027, 2, 11) }), NOW)).toBeNull();
  });
});

describe("sharing", () => {
  it("builds the join link and group message", () => {
    const link = joinLink("https://liftbuddy.example", "VPHS-G8-ABCDEFGH");
    expect(link).toBe("https://liftbuddy.example/join/VPHS-G8-ABCDEFGH");
    const text = shareText({ schoolName: "Victoria Park High School", podName: "Grade 8", code: "VPHS-G8-ABCDEFGH", link, expiresAt: at(2027, 3, 12) }, NOW);
    expect(text).toBe(
      "Join the Victoria Park High School Grade 8 lift directory on Lift Buddy, to find parents nearby for lifts: https://liftbuddy.example/join/VPHS-G8-ABCDEFGH\n" +
        "Code: VPHS-G8-ABCDEFGH (works until 12 Mar)",
    );
    expect(whatsAppShareLink("a b&c")).toBe("https://wa.me/?text=a%20b%26c");
  });
  it("shows the year only when it isn't this year", () => {
    expect(formatDate(at(2027, 3, 12), NOW)).toBe("12 Mar");
    expect(formatDate(at(2028, 1, 5), NOW)).toBe("5 Jan 2028");
  });
});

describe("splitCodes", () => {
  it("puts active codes first and the rest under older", () => {
    const a = code({ id: "a" });
    const r = code({ id: "r", status: "revoked" });
    const u = code({ id: "u", status: "used-up" });
    expect(splitCodes([a, r, u])).toEqual({ current: [a], older: [r, u] });
  });
  it("keeps a newest code that ran out in view, to prompt a replacement", () => {
    const u = code({ id: "u", status: "used-up" });
    const r = code({ id: "r", status: "revoked" });
    expect(splitCodes([u, r])).toEqual({ current: [u], older: [r] });
    // A revoked newest code was the admin's choice: nothing to prompt.
    expect(splitCodes([r, u])).toEqual({ current: [], older: [r, u] });
  });
});
