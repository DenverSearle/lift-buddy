import { describe, expect, it } from "vitest";
import { distanceM, jitter, JITTER_MAX_M, JITTER_MIN_M, KEEP_WITHIN_M, locationToStore, offset } from "./geo";

const HOME = { lat: -33.9781, lng: 25.5823 };

describe("distanceM / offset", () => {
  it("matches a known distance", () => {
    // One degree of latitude is about 111.2 km.
    expect(distanceM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111_195, -1);
  });

  it("offset lands at the requested distance and bearing", () => {
    for (const bearing of [0, 45, 90, 180, 270, 359]) {
      const p = offset(HOME, bearing, 400);
      expect(distanceM(HOME, p)).toBeCloseTo(400, 3);
    }
    expect(offset(HOME, 0, 400).lat).toBeGreaterThan(HOME.lat); // north
    expect(offset(HOME, 90, 400).lng).toBeGreaterThan(HOME.lng); // east
  });
});

describe("jitter", () => {
  it("always moves the pin 250–500 m (±2 m for rounding)", () => {
    for (let i = 0; i < 2000; i++) {
      const d = distanceM(HOME, jitter(HOME));
      expect(d).toBeGreaterThanOrEqual(JITTER_MIN_M - 2);
      expect(d).toBeLessThanOrEqual(JITTER_MAX_M + 2);
    }
  });

  it("covers every direction", () => {
    const quadrants = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const p = jitter(HOME);
      quadrants.add(`${p.lat > HOME.lat ? "N" : "S"}${p.lng > HOME.lng ? "E" : "W"}`);
    }
    expect(quadrants.size).toBe(4);
  });

  it("uses the range ends for extreme random values", () => {
    expect(distanceM(HOME, jitter(HOME, () => 0))).toBeCloseTo(JITTER_MIN_M, -1);
    expect(distanceM(HOME, jitter(HOME, () => 0.999999))).toBeCloseTo(JITTER_MAX_M, -1);
  });

  it("never returns the real pin", () => {
    for (let i = 0; i < 200; i++) expect(jitter(HOME)).not.toEqual(HOME);
  });
});

describe("locationToStore", () => {
  it("jitters a first pin", () => {
    const stored = locationToStore(HOME, null);
    expect(distanceM(HOME, stored)).toBeGreaterThanOrEqual(JITTER_MIN_M - 2);
  });

  it("keeps the stored point when the pin hasn't really moved", () => {
    const stored = jitter(HOME);
    // Re-placing the pin at home, or nearby, keeps the same stored point.
    expect(locationToStore(HOME, stored)).toBe(stored);
    expect(locationToStore(offset(stored, 10, KEEP_WITHIN_M - 5), stored)).toBe(stored);
  });

  it("re-jitters after a real move", () => {
    const stored = jitter(HOME);
    const newHome = offset(HOME, 120, 3000);
    const next = locationToStore(newHome, stored);
    expect(next).not.toBe(stored);
    expect(distanceM(newHome, next)).toBeGreaterThanOrEqual(JITTER_MIN_M - 2);
    expect(distanceM(newHome, next)).toBeLessThanOrEqual(JITTER_MAX_M + 2);
  });

  it("repeated saves at home don't leak the home through averaging", () => {
    let stored = locationToStore(HOME, null);
    const first = stored;
    for (let i = 0; i < 50; i++) stored = locationToStore(HOME, stored);
    expect(stored).toBe(first);
  });
});
