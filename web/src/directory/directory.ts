import { DAYS, type Day, type ListingDoc, type ListingType, type Period } from "../listing/listing";
import { distanceM, type LatLng } from "../profile/geo";
import type { Car, MemberDoc } from "../profile/member";

/** What one pod contributes to the directory. */
export interface PodData {
  podId: string;
  podName: string;
  members: MemberDoc[];
  listings: ListingDoc[];
}

/** One parent card (SPEC §5.6). */
export interface DirectoryEntry {
  uid: string;
  name: string;
  areaLabel: string | null;
  grades: string[];
  car: Car | null;
  /** Their stored (jittered) point. */
  location: LatLng | null;
  listing: ListingDoc;
  /** Between the two jittered points, so only approximate. null if they have no location. */
  distanceM: number | null;
}

const millis = (t: { toMillis(): number } | null | undefined) => t?.toMillis() ?? 0;

/**
 * Everyone else in the parent's pods who has posted a listing, each parent
 * once (someone in two of your pods has a copy in each: take the newest).
 * Active listings come first, nearest first; paused ones follow, also by
 * distance, as backups (SPEC §5.8).
 */
export function buildDirectory(pods: PodData[], myUid: string, myLocation: LatLng | null): DirectoryEntry[] {
  const members = new Map<string, MemberDoc>();
  const listings = new Map<string, ListingDoc>();
  for (const pod of pods) {
    for (const m of pod.members) {
      const seen = members.get(m.uid);
      if (!seen || millis(m.lastConfirmedAt) > millis(seen.lastConfirmedAt)) members.set(m.uid, m);
    }
    for (const l of pod.listings) {
      const seen = listings.get(l.uid);
      if (!seen || millis(l.updatedAt) > millis(seen.updatedAt)) listings.set(l.uid, l);
    }
  }

  const entries: DirectoryEntry[] = [];
  for (const [uid, listing] of listings) {
    const m = members.get(uid);
    if (uid === myUid || !m) continue;
    entries.push({
      uid,
      name: m.displayName,
      areaLabel: m.areaLabel,
      car: m.car ?? null,
      location: m.location,
      grades: [...new Set((m.children ?? []).map((c) => c.grade))].sort((a, b) => Number(a) - Number(b)),
      listing,
      distanceM: myLocation && m.location ? distanceM(myLocation, m.location) : null,
    });
  }

  const rank = (e: DirectoryEntry) => (e.listing.status === "paused" ? 1 : 0);
  return entries.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity) ||
      a.name.localeCompare(b.name),
  );
}

/** "±1.2 km". Both points are jittered, so this is never exact. */
/**
 * Both ends are jittered 250–500 m, so anything finer than half a kilometre
 * is false precision (SPEC §7): "±0.5 km", "±1 km", "±1.5 km", …
 */
export function formatDistance(m: number): string {
  const km = Math.max(0.5, Math.round(m / 500) / 2);
  return `±${km} km`;
}

/** "Grade 8", "Grades 8 and 10", "Grades 8, 9 and 11". */
export function formatGrades(grades: string[]): string {
  if (grades.length === 0) return "";
  if (grades.length === 1) return `Grade ${grades[0]}`;
  return `Grades ${grades.slice(0, -1).join(", ")} and ${grades.at(-1)}`;
}

/** "Grade 8" or "Grade 8 and Grade 9", for the line under the heading. */
export function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

// ---- filters (kept in the URL so they survive reloads and the back button) ----

export interface Filters {
  /** "offering" shows parents who offer lifts (including "both"); "looking" likewise. */
  type: Exclude<ListingType, "both"> | null;
  /** "am" shows mornings and both; "pm" likewise. */
  period: Exclude<Period, "both"> | null;
  /** Show parents who drive on any of these days. Empty means every day. */
  days: Day[];
}

export const NO_FILTERS: Filters = { type: null, period: null, days: [] };

export function filtersFromParams(p: URLSearchParams): Filters {
  const type = p.get("type");
  const period = p.get("period");
  const days = (p.get("days") ?? "").split(",");
  return {
    type: type === "offering" || type === "looking" ? type : null,
    period: period === "am" || period === "pm" ? period : null,
    days: DAYS.map((d) => d.id).filter((d) => days.includes(d)),
  };
}

export function filtersToParams(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.type) p.set("type", f.type);
  if (f.period) p.set("period", f.period);
  if (f.days.length) p.set("days", DAYS.map((d) => d.id).filter((d) => f.days.includes(d)).join(","));
  return p;
}

export const hasFilters = (f: Filters) => Boolean(f.type || f.period || f.days.length);

export function matchesFilters(l: Pick<ListingDoc, "type" | "period" | "days">, f: Filters): boolean {
  if (f.type && l.type !== f.type && l.type !== "both") return false;
  if (f.period && l.period !== f.period && l.period !== "both") return false;
  if (f.days.length && !f.days.some((d) => l.days.includes(d))) return false;
  return true;
}

// ---- the gentle prompt to post (SPEC §5.6: prompt after ~2 days, never gate) ----

export const NUDGE_AFTER_MS = 2 * 86_400_000;

/** True once the parent has been browsing for about two days without posting. */
export function shouldNudgeToPost(firstJoinedMs: number, nowMs: number): boolean {
  return nowMs - firstJoinedMs >= NUDGE_AFTER_MS;
}
