import type { Period } from "../listing/listing";
import { initials, offeringLabel, type RoleKey } from "./roles";

/** Initials in a circle coloured by what the parent needs (teal offering, purple looking). Decorative: the name is always beside it. */
export function Avatar({ name, role, large = false }: { name: string; role: RoleKey; large?: boolean }) {
  return (
    <span className={`avatar role-${role}${large ? " large" : ""}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/**
 * AM / PM pills beside a name, for a quick scan. Hidden from screen readers:
 * the "when" line already says "Mornings", "Afternoons" or both in words.
 */
export function PeriodPills({ period }: { period: Period }) {
  return (
    <span className="period-pills" aria-hidden="true" data-testid="period-pills">
      {period !== "pm" && <span className="period-pill">AM</span>}
      {period !== "am" && <span className="period-pill">PM</span>}
    </span>
  );
}

/** The role in words, coloured to match: "Offering · 2 seats", "Looking". */
export function RoleChips({ type, seats }: { type: "offering" | "looking" | "both"; seats: number | null }) {
  return (
    <>
      {type !== "looking" && (
        <span className="role-chip offer">
          <CarIcon />
          {offeringLabel(seats)}
        </span>
      )}
      {type !== "offering" && (
        <span className="role-chip look">
          <SearchIcon />
          Looking
        </span>
      )}
    </>
  );
}

const iconProps = {
  width: 14,
  height: 14,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const CarIcon = () => (
  <svg {...iconProps}>
    <path d="M5 17h-1a1 1 0 0 1-1-1v-4l2-5h14l2 5v4a1 1 0 0 1-1 1h-1" />
    <path d="M9 17h6" />
    <circle cx="7" cy="17" r="2" />
    <circle cx="17" cy="17" r="2" />
    <path d="M3 12h18" />
  </svg>
);

const SearchIcon = () => (
  <svg {...iconProps}>
    <circle cx="10" cy="10" r="6" />
    <path d="m20 20-5.5-5.5" />
  </svg>
);
