import { describe, expect, it } from "vitest";
import { buildIntro, daysAgo, firstName, whatsAppLink, type IntroInput } from "./intro";

const base: IntroInput = {
  toName: "Sarah van der Merwe",
  myName: "Nomsa Dube",
  school: "Victoria Park High School",
  myArea: "Walmer",
  theirArea: "Walmer",
  myPeriod: "am",
  theirPeriod: "both",
};
const HEAD = "Hi Sarah, I'm Nomsa Dube — found you on Lift Buddy for Victoria Park High School.";

describe("buildIntro", () => {
  it("follows the spec's template when both things are shared", () => {
    expect(buildIntro(base)).toBe(`${HEAD} We're both in Walmer and both do morning runs.`);
    expect(buildIntro({ ...base, myPeriod: "both" })).toBe(`${HEAD} We're both in Walmer and both do morning and afternoon runs.`);
  });

  it("only claims what's true", () => {
    expect(buildIntro({ ...base, theirArea: "Mill Park" })).toBe(`${HEAD} We both do morning runs.`);
    expect(buildIntro({ ...base, theirPeriod: "pm" })).toBe(`${HEAD} We're both in Walmer.`);
    expect(buildIntro({ ...base, myPeriod: null })).toBe(`${HEAD} We're both in Walmer.`);
    expect(buildIntro({ ...base, myArea: "Other area", theirArea: "Other area", theirPeriod: "pm" })).toBe(HEAD);
  });
});

describe("helpers", () => {
  it("builds a wa.me link from an E.164 number", () => {
    expect(whatsAppLink("+27825550101", "Hi Sarah — 06:50?")).toBe(
      "https://wa.me/27825550101?text=Hi%20Sarah%20%E2%80%94%2006%3A50%3F",
    );
  });

  it("uses first names and friendly days", () => {
    expect(firstName("  Sarah van der Merwe ")).toBe("Sarah");
    const now = new Date(2027, 0, 15, 9).getTime();
    expect(daysAgo(new Date(2027, 0, 15, 7).getTime(), now)).toBe("today");
    expect(daysAgo(new Date(2027, 0, 14, 23).getTime(), now)).toBe("yesterday");
    expect(daysAgo(new Date(2027, 0, 11, 12).getTime(), now)).toBe("4 days ago");
  });
});
