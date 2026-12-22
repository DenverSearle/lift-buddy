import { describe, expect, it } from "vitest";
import { badgeColours, initials, offeringLabel, roleOf, ROLE_COLOURS } from "./roles";

describe("initials", () => {
  it("uses the first and last word, like Google's placeholders", () => {
    expect(initials("Thandi Mokoena")).toBe("TM");
    expect(initials("Pieter van Wyk")).toBe("PW");
    expect(initials("  anna   both-pods ")).toBe("AB");
    expect(initials("Thandi")).toBe("T");
    expect(initials("")).toBe("?");
    expect(initials("Élise Ørsted")).toBe("ÉØ");
  });
});

describe("roles", () => {
  it("paused wins over the listing type", () => {
    expect(roleOf({ type: "offering", status: "paused" })).toBe("paused");
    expect(roleOf({ type: "both", status: "active" })).toBe("both");
  });
  it("gives 'both' a teal badge with a purple ring", () => {
    expect(badgeColours("both")).toEqual({ fill: ROLE_COLOURS.offer, ring: ROLE_COLOURS.look });
    expect(badgeColours("looking")).toEqual({ fill: ROLE_COLOURS.look, ring: null });
    expect(badgeColours("paused").ring).toBeNull();
  });
  it("words the seats", () => {
    expect(offeringLabel(1)).toBe("Offering · 1 seat");
    expect(offeringLabel(3)).toBe("Offering · 3 seats");
  });
});
