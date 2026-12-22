import type { ListingDoc, ListingType } from "../listing/listing";

/**
 * How offering and looking are shown (option A: colour). Teal is offering,
 * purple is looking, "both" is teal with a purple ring, paused is grey. The
 * words always appear too, so colour is never the only signal.
 */
export type RoleKey = ListingType | "paused";

export const roleOf = (l: Pick<ListingDoc, "type" | "status">): RoleKey => (l.status === "paused" ? "paused" : l.type);

/** Colours for the map, which draws outside CSS. Keep in step with styles.css (--offer, --look). */
export const ROLE_COLOURS = {
  offer: "#0f766e",
  look: "#5b4fc4",
  paused: "#a8a29e",
} as const;

/** Fill and ring for an initials badge. */
export function badgeColours(role: RoleKey): { fill: string; ring: string | null } {
  if (role === "paused") return { fill: ROLE_COLOURS.paused, ring: null };
  if (role === "looking") return { fill: ROLE_COLOURS.look, ring: null };
  if (role === "both") return { fill: ROLE_COLOURS.offer, ring: ROLE_COLOURS.look };
  return { fill: ROLE_COLOURS.offer, ring: null };
}

/** The shaded area's colour: looking-only parents are purple, anyone offering teal. */
export const areaColour = (role: RoleKey) =>
  role === "paused" ? ROLE_COLOURS.paused : role === "looking" ? ROLE_COLOURS.look : ROLE_COLOURS.offer;

/**
 * Initials like Google's placeholder avatars: first and last word.
 * "Pieter van Wyk" → "PW", "Thandi" → "T".
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = [...words[0]][0];
  const last = words.length > 1 ? [...words[words.length - 1]][0] : "";
  return (first + last).toLocaleUpperCase();
}

/** Seat wording for the chips: "Offering · 2 seats". */
export const offeringLabel = (seats: number | null) =>
  seats == null ? "Offering" : `Offering · ${seats} seat${seats === 1 ? "" : "s"}`;
