import { describe, expect, it } from "vitest";
import { formatPhone, toE164 } from "./phone";

describe("toE164", () => {
  it.each([
    ["082 123 4567", "+27821234567"],
    ["0821234567", "+27821234567"],
    ["82 123 4567", "+27821234567"],
    ["(082) 123-4567", "+27821234567"],
    ["27821234567", "+27821234567"],
    ["+27 82 123 4567", "+27821234567"],
    ["0027821234567", "+27821234567"],
    ["061 234 5678", "+27612345678"],
    ["071 234 5678", "+27712345678"],
  ])("SA default: %s -> %s", (typed, expected) => {
    expect(toE164("+27", typed)).toBe(expected);
  });

  it.each(["", "12345", "021 123 4567", "082 123 456", "082 123 45678", "abc"])("rejects %j for +27", (typed) => {
    expect(toE164("+27", typed)).toBeNull();
  });

  it("supports other country codes", () => {
    expect(toE164("+44", "07700 900123")).toBe("+447700900123");
    expect(toE164("44", "7700 900123")).toBe("+447700900123");
    expect(toE164("+264", "081 234 5678")).toBe("+264812345678");
  });

  it("rejects a bad country code", () => {
    expect(toE164("+0", "821234567")).toBeNull();
    expect(toE164("abc", "821234567")).toBeNull();
  });
});

describe("formatPhone", () => {
  it("groups SA numbers", () => {
    expect(formatPhone("+27821234567")).toBe("+27 82 123 4567");
  });
  it("leaves other numbers alone", () => {
    expect(formatPhone("+447700900123")).toBe("+447700900123");
  });
});
