import type { RoleKey } from "../directory/roles";
import { distanceM, type LatLng } from "../profile/geo";
import { APPROX_RADIUS_M } from "./provider";

/** What the directory map draws for each parent: an area, never a pin (SPEC §7). */
export interface MapParent {
  uid: string;
  name: string;
  location: LatLng;
  role: RoleKey;
}

/** Initials badges this close together (screen pixels) merge into one with a count. */
export const BADGE_MERGE_PX = 26;

/** A merged badge: one colour if everyone in it shares a role, neutral otherwise. */
export function groupColour(roles: RoleKey[], colourOf: (r: RoleKey) => string, mixed: string) {
  return roles.every((r) => r === roles[0]) ? colourOf(roles[0]) : mixed;
}

export function badgeLabel(members: { name: string; role: RoleKey }[]) {
  if (members.length === 1) return members[0].role === "paused" ? `${members[0].name} (paused)` : members[0].name;
  return `${members.length} parents: ${members.map((m) => m.name).join(", ")}`;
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

/**
 * Badges whose centres are closer than minPx (in screen pixels) merge into
 * one, shown with a count. Greedy and order-preserving: each point joins the
 * first group whose centre is close enough, and the centre moves to the mean.
 */
export function mergeBadges<T extends { x: number; y: number }>(points: T[], minPx: number) {
  const groups: { x: number; y: number; members: T[] }[] = [];
  for (const p of points) {
    const g = groups.find((g) => Math.hypot(g.x - p.x, g.y - p.y) < minPx);
    if (g) {
      g.members.push(p);
      g.x = g.members.reduce((s, m) => s + m.x, 0) / g.members.length;
      g.y = g.members.reduce((s, m) => s + m.y, 0) / g.members.length;
    } else {
      groups.push({ x: p.x, y: p.y, members: [p] });
    }
  }
  return groups;
}
