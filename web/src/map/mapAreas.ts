import { distanceM, type LatLng } from "../profile/geo";
import { APPROX_RADIUS_M } from "./provider";

/** What the directory map draws for each parent: an area, never a pin (SPEC §7). */
export interface MapParent {
  uid: string;
  name: string;
  location: LatLng;
  paused: boolean;
}

/**
 * Everyone whose circle covers the tapped spot, nearest first. Parents in the
 * same suburb overlap, so one tap can find several.
 */
export function parentsAt<T extends { location: LatLng }>(tap: LatLng, parents: T[], radiusM = APPROX_RADIUS_M): T[] {
  return parents
    .map((p) => ({ p, d: distanceM(tap, p.location) }))
    .filter(({ d }) => d <= radiusM)
    .sort((a, b) => a.d - b.d)
    .map(({ p }) => p);
}

const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LNG = 111_320;

/**
 * A flat projection that fits every circle into a w × h box (plenty accurate
 * over a few kilometres). Used by the dev map, which has no tiles.
 */
export function fitProjection(points: LatLng[], w: number, h: number, pad: number, radiusM = APPROX_RADIUS_M) {
  const lat0 = ((points.reduce((s, p) => s + p.lat, 0) / Math.max(points.length, 1)) * Math.PI) / 180;
  const kx = M_PER_DEG_LNG * Math.cos(lat0);
  const toM = (p: LatLng) => ({ x: p.lng * kx, y: -p.lat * M_PER_DEG_LAT });
  const ms = points.map(toM);
  const minX = Math.min(...ms.map((m) => m.x)) - radiusM;
  const maxX = Math.max(...ms.map((m) => m.x)) + radiusM;
  const minY = Math.min(...ms.map((m) => m.y)) - radiusM;
  const maxY = Math.max(...ms.map((m) => m.y)) + radiusM;
  const scale = Math.min((w - 2 * pad) / (maxX - minX), (h - 2 * pad) / (maxY - minY)); // px per metre
  const ox = (w - (maxX - minX) * scale) / 2;
  const oy = (h - (maxY - minY) * scale) / 2;

  return {
    /** Pixels per metre. */
    scale,
    toXY(p: LatLng) {
      const m = toM(p);
      return { x: ox + (m.x - minX) * scale, y: oy + (m.y - minY) * scale };
    },
    toLatLng(x: number, y: number): LatLng {
      const mx = (x - ox) / scale + minX;
      const my = (y - oy) / scale + minY;
      return { lat: -my / M_PER_DEG_LAT, lng: mx / kx };
    },
  };
}
