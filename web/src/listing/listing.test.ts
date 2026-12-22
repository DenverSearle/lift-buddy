import { describe, expect, it } from "vitest";
import { describeListing, EMPTY_FORM, formFromListing, toListingFields, validateListing, withStatus, type ListingDoc, type ListingForm } from "./listing";

const full: ListingForm = { type: "offering", period: "am", days: ["fri", "mon", "wed"], seats: 2, note: "  Leaving Walmer around 06:50  " };

describe("validateListing", () => {
  it("asks for type, period and days on an empty form", () => {
    const e = validateListing(EMPTY_FORM);
    expect(e).toHaveLength(3);
    expect(e.join(" ")).toMatch(/offering lifts, looking, or both/);
    expect(e.join(" ")).toMatch(/mornings, afternoons or both/);
    expect(e.join(" ")).toMatch(/at least one day/);
  });

  it("accepts a complete form", () => {
    expect(validateListing(full)).toEqual([]);
  });

  it("checks seats only when offering", () => {
    expect(validateListing({ ...full, seats: 0 })).toHaveLength(1);
    expect(validateListing({ ...full, seats: 9 })).toHaveLength(1);
    expect(validateListing({ ...full, type: "looking", seats: 0 })).toEqual([]);
  });

  it("limits the note to 140 characters", () => {
    expect(validateListing({ ...full, note: "x".repeat(140) })).toEqual([]);
    expect(validateListing({ ...full, note: "x".repeat(141) })).toHaveLength(1);
  });
});

describe("toListingFields", () => {
  it("orders days Monday to Friday and trims the note", () => {
    expect(toListingFields(full, "u1", "active")).toEqual({
      uid: "u1",
      type: "offering",
      period: "am",
      days: ["mon", "wed", "fri"],
      seats: 2,
      note: "Leaving Walmer around 06:50",
      status: "active",
    });
  });

  it("drops seats unless offering", () => {
    expect(toListingFields({ ...full, type: "looking" }, "u1", "active").seats).toBeNull();
    expect(toListingFields({ ...full, type: "both" }, "u1", "paused")).toMatchObject({ seats: 2, status: "paused" });
  });

  it("round-trips through formFromListing", () => {
    const saved = toListingFields({ ...full, type: "looking" }, "u1", "active");
    expect(formFromListing({ ...saved, updatedAt: null as never })).toEqual({ ...full, type: "looking", days: ["mon", "wed", "fri"], seats: 1, note: "Leaving Walmer around 06:50" });
  });
});

describe("describeListing", () => {
  it("describes an offer", () => {
    expect(describeListing({ type: "offering", period: "am", days: ["mon", "wed", "fri"], seats: 2 })).toEqual({
      badge: "Offering a lift",
      when: "Mornings · Mon, Wed, Fri",
      seats: "2 seats free",
    });
  });

  it("says Weekdays for all five days and singular seat", () => {
    expect(describeListing({ type: "both", period: "both", days: ["mon", "tue", "wed", "thu", "fri"], seats: 1 })).toEqual({
      badge: "Offering and looking",
      when: "Mornings and afternoons · Weekdays",
      seats: "1 seat free",
    });
  });

  it("leaves seats out for parents looking", () => {
    expect(describeListing({ type: "looking", period: "pm", days: ["thu"], seats: null })).toEqual({
      badge: "Looking for a lift",
      when: "Afternoons · Thu",
      seats: null,
    });
  });
});

describe("withStatus", () => {
  it("changes only the status and drops the old timestamp", () => {
    const saved = { ...toListingFields(full, "u1", "active"), updatedAt: { toMillis: () => 1 } } as unknown as ListingDoc;
    const paused = withStatus(saved, "paused");
    expect(paused).toEqual({ ...toListingFields(full, "u1", "paused") });
    expect(paused).not.toHaveProperty("updatedAt");
    expect(withStatus({ ...saved, status: "paused" }, "active")).toEqual(toListingFields(full, "u1", "active"));
  });
});
