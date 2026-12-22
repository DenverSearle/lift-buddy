import { describe, expect, it } from "vitest";
import { offset, type LatLng } from "../profile/geo";
import { fitProjection, parentsAt } from "./mapAreas";

const HOME: LatLng = { lat: -33.97, lng: 25.59 };

describe("parentsAt", () => {
  it("finds everyone whose 500 m circle covers the tap, nearest first", () => {
    const near = { uid: "near", location: offset(HOME, 90, 100) };
    const edge = { uid: "edge", location: offset(HOME, 0, 490) };
    const out = { uid: "out", location: offset(HOME, 180, 520) };
    expect(parentsAt(HOME, [out, edge, near]).map((p) => p.uid)).toEqual(["near", "edge"]);
    expect(parentsAt(offset(HOME, 0, 2000), [out, edge, near])).toEqual([]);
  });
});

describe("fitProjection", () => {
  const pts = [HOME, offset(HOME, 45, 3000), offset(HOME, 200, 1500)];

  it("keeps every circle inside the box", () => {
    const p = fitProjection(pts, 360, 300, 10);
    for (const pt of pts) {
      const { x, y } = p.toXY(pt);
      const r = 500 * p.scale;
      expect(x - r).toBeGreaterThanOrEqual(9.99);
      expect(x + r).toBeLessThanOrEqual(350.01);
      expect(y - r).toBeGreaterThanOrEqual(9.99);
      expect(y + r).toBeLessThanOrEqual(290.01);
    }
  });

  it("turns a tapped pixel back into a place", () => {
    const p = fitProjection(pts, 360, 300, 10);
    const { x, y } = p.toXY(pts[1]);
    const back = p.toLatLng(x, y);
    expect(back.lat).toBeCloseTo(pts[1].lat, 6);
    expect(back.lng).toBeCloseTo(pts[1].lng, 6);
  });

  it("copes with a single point", () => {
    const p = fitProjection([HOME], 360, 300, 10);
    const { x, y } = p.toXY(HOME);
    expect(x).toBeCloseTo(180);
    expect(y).toBeCloseTo(150);
  });
});

describe("mergeBadges", () => {
  it("merges badges that would overlap and keeps the rest apart", async () => {
    const { mergeBadges } = await import("./mapAreas");
    const pts = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 110, y: 104 },
      { id: "c", x: 200, y: 100 },
      { id: "d", x: 104, y: 96 },
    ];
    const groups = mergeBadges(pts, 24);
    expect(groups.map((g) => g.members.map((m) => m.id))).toEqual([["a", "b", "d"], ["c"]]);
    expect(groups[0].x).toBeCloseTo(104.67, 1);
    expect(mergeBadges(pts, 1)).toHaveLength(4);
    expect(mergeBadges([], 24)).toEqual([]);
  });
});
