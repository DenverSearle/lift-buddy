import { describe, expect, it } from "vitest";
import type { ListingDoc } from "../listing/listing";
import { offset, type LatLng } from "../profile/geo";
import type { MemberDoc } from "../profile/member";
import {
  buildDirectory,
  filtersFromParams,
  filtersToParams,
  formatDistance,
  formatGrades,
  joinNames,
  matchesFilters,
  NO_FILTERS,
  NUDGE_AFTER_MS,
  shouldNudgeToPost,
  type PodData,
} from "./directory";

const ts = (ms: number) => ({ toMillis: () => ms }) as MemberDoc["joinedAt"];
const ME: LatLng = { lat: -33.97, lng: 25.59 };

function member(uid: string, km: number | null, extra: Partial<MemberDoc> = {}): MemberDoc {
  return {
    uid,
    displayName: uid,
    areaLabel: "Walmer",
    location: km == null ? null : offset(ME, 90, km * 1000),
    car: null,
    children: [{ grade: "8" }],
    invitedBy: "x",
    viaCode: "x",
    joinedAt: ts(0),
    lastConfirmedAt: ts(0),
    consentAt: ts(0),
    consentVersion: "v",
    ...extra,
  };
}

function listing(uid: string, extra: Partial<ListingDoc> = {}): ListingDoc {
  return {
    uid,
    type: "offering",
    period: "am",
    days: ["mon"],
    seats: 2,
    note: "",
    status: "active",
    updatedAt: ts(0),
    ...extra,
  };
}

const pod = (podId: string, members: MemberDoc[], listings: ListingDoc[]): PodData => ({
  podId,
  podName: podId,
  members,
  listings,
});

describe("buildDirectory", () => {
  it("lists other parents with a listing, nearest first", () => {
    const dir = buildDirectory(
      [
        pod(
          "g8",
          [member("me", 0), member("far", 5), member("near", 1), member("mid", 2.5), member("nolisting", 0.2)],
          [listing("me"), listing("far"), listing("near"), listing("mid")],
        ),
      ],
      "me",
      ME,
    );
    expect(dir.map((e) => e.uid)).toEqual(["near", "mid", "far"]);
    expect(dir[0].distanceM).toBeCloseTo(1000, -1);
  });

  it("puts paused parents after active ones, still by distance", () => {
    const dir = buildDirectory(
      [
        pod(
          "g8",
          [member("pausedNear", 0.5), member("pausedFar", 4), member("active", 3)],
          [listing("pausedNear", { status: "paused" }), listing("pausedFar", { status: "paused" }), listing("active")],
        ),
      ],
      "me",
      ME,
    );
    expect(dir.map((e) => e.uid)).toEqual(["active", "pausedNear", "pausedFar"]);
  });

  it("shows a parent in two of your pods once, using their newest copy", () => {
    const dir = buildDirectory(
      [
        // The newer copy comes first, so "last one wins" would get it wrong.
        pod("g8", [member("both", 1, { displayName: "New name", lastConfirmedAt: ts(5) })], [listing("both", { seats: 3, updatedAt: ts(5) })]),
        pod(
          "g9",
          [member("both", 1, { displayName: "Old name" }), member("g9only", 2)],
          [listing("both", { seats: 1 }), listing("g9only")],
        ),
      ],
      "me",
      ME,
    );
    expect(dir.map((e) => e.uid)).toEqual(["both", "g9only"]);
    expect(dir[0]).toMatchObject({ name: "New name", listing: { seats: 3 } });
  });

  it("sorts parents without a location last and keeps their grades tidy", () => {
    const dir = buildDirectory(
      [
        pod(
          "g8",
          [member("noloc", null), member("loc", 9, { children: [{ grade: "10" }, { grade: "8" }, { grade: "10" }] })],
          [listing("noloc"), listing("loc")],
        ),
      ],
      "me",
      ME,
    );
    expect(dir.map((e) => [e.uid, e.distanceM === null])).toEqual([
      ["loc", false],
      ["noloc", true],
    ]);
    expect(dir[0].grades).toEqual(["8", "10"]);
  });

  it("skips a listing whose member doc is missing", () => {
    expect(buildDirectory([pod("g8", [], [listing("ghost")])], "me", ME)).toEqual([]);
  });
});

describe("formatting", () => {
  it("shows distance as approximate", () => {
    // Nearest half kilometre, never less than 0.5 (SPEC §7).
    expect(formatDistance(1234)).toBe("±1 km");
    expect(formatDistance(1250)).toBe("±1.5 km");
    expect(formatDistance(20)).toBe("±0.5 km");
    expect(formatDistance(0)).toBe("±0.5 km");
    expect(formatDistance(14_600)).toBe("±14.5 km");
  });

  it("names grades and pods", () => {
    expect(formatGrades(["8"])).toBe("Grade 8");
    expect(formatGrades(["8", "10"])).toBe("Grades 8 and 10");
    expect(formatGrades(["8", "9", "11"])).toBe("Grades 8, 9 and 11");
    expect(joinNames(["Grade 8"])).toBe("Grade 8");
    expect(joinNames(["Grade 8", "Grade 9"])).toBe("Grade 8 and Grade 9");
  });
});

describe("filters", () => {
  const l = (type: ListingDoc["type"], period: ListingDoc["period"], days: ListingDoc["days"]) => ({ type, period, days });

  it("matches offering and looking, counting 'both' as either", () => {
    const f = { ...NO_FILTERS, type: "offering" as const };
    expect(matchesFilters(l("offering", "am", ["mon"]), f)).toBe(true);
    expect(matchesFilters(l("both", "am", ["mon"]), f)).toBe(true);
    expect(matchesFilters(l("looking", "am", ["mon"]), f)).toBe(false);
  });

  it("matches mornings and afternoons the same way", () => {
    const f = { ...NO_FILTERS, period: "pm" as const };
    expect(matchesFilters(l("offering", "pm", ["mon"]), f)).toBe(true);
    expect(matchesFilters(l("offering", "both", ["mon"]), f)).toBe(true);
    expect(matchesFilters(l("offering", "am", ["mon"]), f)).toBe(false);
  });

  it("matches any shared day", () => {
    const f = { ...NO_FILTERS, days: ["tue" as const, "fri" as const] };
    expect(matchesFilters(l("offering", "am", ["mon", "fri"]), f)).toBe(true);
    expect(matchesFilters(l("offering", "am", ["mon", "wed"]), f)).toBe(false);
    expect(matchesFilters(l("offering", "am", ["mon"]), NO_FILTERS)).toBe(true);
  });

  it("round-trips through the URL and ignores junk", () => {
    const f = { type: "looking" as const, period: "am" as const, days: ["fri" as const, "mon" as const] };
    const p = filtersToParams(f);
    expect(p.toString()).toBe("type=looking&period=am&days=mon%2Cfri");
    expect(filtersFromParams(p)).toEqual({ ...f, days: ["mon", "fri"] });
    expect(filtersFromParams(new URLSearchParams("type=both&period=x&days=sat,tue"))).toEqual({
      type: null,
      period: null,
      days: ["tue"],
    });
  });
});

describe("shouldNudgeToPost", () => {
  it("waits about two days before pushing", () => {
    expect(shouldNudgeToPost(0, NUDGE_AFTER_MS - 1)).toBe(false);
    expect(shouldNudgeToPost(0, NUDGE_AFTER_MS)).toBe(true);
  });
});
