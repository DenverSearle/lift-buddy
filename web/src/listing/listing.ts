import type { Timestamp } from "firebase/firestore";

/** pods/{podId}/listings/{uid} (SPEC §4). One per member per pod, the same in each pod. */
export type ListingType = "offering" | "looking" | "both";
export type Period = "am" | "pm" | "both";
export type Day = "mon" | "tue" | "wed" | "thu" | "fri";
export type ListingStatus = "active" | "paused";

export interface ListingDoc {
  uid: string;
  type: ListingType;
  period: Period;
  days: Day[];
  seats: number | null; // offering only
  note: string;
  status: ListingStatus;
  updatedAt: Timestamp;
}

export const DAYS: { id: Day; short: string; label: string }[] = [
  { id: "mon", short: "M", label: "Monday" },
  { id: "tue", short: "T", label: "Tuesday" },
  { id: "wed", short: "W", label: "Wednesday" },
  { id: "thu", short: "T", label: "Thursday" },
  { id: "fri", short: "F", label: "Friday" },
];

export const NOTE_MAX = 140;
export const SEATS_MIN = 1;
export const SEATS_MAX = 8;

export const offersLift = (type: ListingType | null) => type === "offering" || type === "both";

/** What the form edits. Nulls mean "not chosen yet". */
export interface ListingForm {
  type: ListingType | null;
  period: Period | null;
  days: Day[];
  seats: number;
  note: string;
}

export const EMPTY_FORM: ListingForm = { type: null, period: null, days: [], seats: 1, note: "" };

export function formFromListing(l: ListingDoc): ListingForm {
  return { type: l.type, period: l.period, days: [...l.days], seats: l.seats ?? 1, note: l.note };
}

export function validateListing(f: ListingForm): string[] {
  const e: string[] = [];
  if (!f.type) e.push("Choose whether you're offering lifts, looking, or both.");
  if (!f.period) e.push("Choose mornings, afternoons or both.");
  if (f.days.length === 0) e.push("Choose at least one day.");
  if (offersLift(f.type) && (f.seats < SEATS_MIN || f.seats > SEATS_MAX)) e.push(`Seats must be ${SEATS_MIN}–${SEATS_MAX}.`);
  if (f.note.trim().length > NOTE_MAX) e.push(`Keep the note to ${NOTE_MAX} characters.`);
  return e;
}

/** The fields to save (updatedAt is added by the caller). Call after validateListing passes. */
export function toListingFields(f: ListingForm, uid: string, status: ListingStatus) {
  return {
    uid,
    type: f.type!,
    period: f.period!,
    days: DAYS.map((d) => d.id).filter((d) => f.days.includes(d)),
    seats: offersLift(f.type) ? f.seats : null,
    note: f.note.trim(),
    status,
  };
}

export type ListingFields = ReturnType<typeof toListingFields>;

/** The saved listing with a new status and nothing else changed (pause / resume, SPEC §5.8). */
export function withStatus(l: ListingDoc, status: ListingStatus): ListingFields {
  return { uid: l.uid, type: l.type, period: l.period, days: [...l.days], seats: l.seats, note: l.note, status };
}

const PERIODS: Record<Period, string> = { am: "Mornings", pm: "Afternoons", both: "Mornings and afternoons" };
const TYPES: Record<ListingType, string> = {
  offering: "Offering a lift",
  looking: "Looking for a lift",
  both: "Offering and looking",
};

/** Short descriptions for the summary card (and later the directory, SPEC §5.6). */
export function describeListing(l: Pick<ListingDoc, "type" | "period" | "days" | "seats">) {
  const dayIds = DAYS.map((d) => d.id).filter((d) => l.days.includes(d));
  const days =
    dayIds.length === 5 ? "Weekdays" : dayIds.map((d) => DAYS.find((x) => x.id === d)!.label.slice(0, 3)).join(", ");
  return {
    badge: TYPES[l.type],
    when: `${PERIODS[l.period]} · ${days}`,
    seats: offersLift(l.type) && l.seats != null ? `${l.seats} seat${l.seats === 1 ? "" : "s"} free` : null,
  };
}
