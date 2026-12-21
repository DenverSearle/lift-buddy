import type { LatLng } from "./geo";

// Pilot school (single-school v1). The location only sets where the map opens.
// TODO(pilot): confirm the school's coordinates and the suburb list with the school.
export const SCHOOL = {
  name: "Victoria Park High School",
  location: { lat: -33.978, lng: 25.582 } satisfies LatLng,
};

/**
 * Fixed list of suburbs around the school, used as the member's areaLabel.
 * Chosen from a list (never reverse-geocoded from the pin, SPEC §5.4).
 */
export const SUBURBS = [
  "Central",
  "Charlo",
  "Fairview",
  "Fernglen",
  "Forest Hill",
  "Framesby",
  "Humewood",
  "Kabega Park",
  "Linkside",
  "Lorraine",
  "Lovemore Heights",
  "Mill Park",
  "Miramar",
  "Mount Pleasant",
  "Newton Park",
  "Richmond Hill",
  "South End",
  "Summerstrand",
  "Sunridge Park",
  "Theescombe",
  "Walmer",
  "Walmer Downs",
  "Walmer Heights",
  "Westering",
  "Other area",
] as const;

/** Grades in the pilot school (SPEC §5.4). */
export const GRADES = ["8", "9", "10", "11", "12"] as const;
