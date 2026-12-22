import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { DAYS, describeListing, type Day } from "../listing/listing";
import type { LatLng } from "../profile/geo";
import type { Membership } from "../session";
import {
  buildDirectory,
  filtersFromParams,
  filtersToParams,
  formatDistance,
  formatGrades,
  hasFilters,
  joinNames,
  matchesFilters,
  NO_FILTERS,
  type DirectoryEntry,
  type Filters,
} from "./directory";
import { useDirectory } from "./useDirectory";

/** The pod directory (SPEC §5.6). The map view is build step 11; tapping a card is step 8. */
export function Directory({
  uid,
  myLocation,
  memberships,
}: {
  uid: string;
  myLocation: LatLng | null;
  memberships: Membership[];
}) {
  const { state, reload } = useDirectory(memberships);
  // Filters live in component state (so taps respond instantly) and are mirrored
  // into the URL, so they survive a reload and coming back from a parent's page.
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => filtersFromParams(params));
  useEffect(() => {
    const next = filtersToParams(filters);
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [filters]);
  const update = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  const toggleDay = (d: Day) =>
    update({ days: filters.days.includes(d) ? filters.days.filter((x) => x !== d) : [...filters.days, d] });

  const podNames = state.status === "ready" ? state.pods.map((p) => p.podName) : [];
  const everyone = state.status === "ready" ? buildDirectory(state.pods, uid, myLocation) : [];
  const shown = everyone.filter((e) => matchesFilters(e.listing, filters));
  const clear = (
    <button type="button" className="link small" onClick={() => setFilters(NO_FILTERS)}>
      Clear filters
    </button>
  );

  return (
    <section className="stack directory" aria-labelledby="directory-heading">
      <div>
        <h2 id="directory-heading">Parents near you</h2>
        {podNames.length > 0 && (
          <p className="muted small" data-testid="directory-pods">
            From your {joinNames(podNames)} pod{podNames.length === 1 ? "" : "s"}
          </p>
        )}
      </div>

      <div className="filters">
        <FilterChoice
          legend="Show"
          name="filter-type"
          value={filters.type}
          onChange={(type) => update({ type })}
          options={[
            [null, "Everyone"],
            ["offering", "Offering"],
            ["looking", "Looking"],
          ]}
        />
        <FilterChoice
          legend="When"
          name="filter-period"
          value={filters.period}
          onChange={(period) => update({ period })}
          options={[
            [null, "Any time"],
            ["am", "Mornings"],
            ["pm", "Afternoons"],
          ]}
        />
        <fieldset>
          <legend className="sr-only">Days</legend>
          <div className="day-chips small">
            {DAYS.map((d) => (
              <button
                key={d.id}
                type="button"
                className="chip"
                aria-pressed={filters.days.includes(d.id)}
                aria-label={d.label}
                onClick={() => toggleDay(d.id)}
              >
                {d.short}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      {state.status === "loading" && (
        <p className="muted" aria-busy="true">
          Loading parents…
        </p>
      )}

      {state.status === "error" && (
        <div className="error" role="alert">
          We couldn't load the parents in your pod. Check your connection and{" "}
          <button type="button" className="link" onClick={() => void reload()}>
            try again
          </button>
          .
        </div>
      )}

      {state.status === "ready" && everyone.length === 0 && (
        <p className="empty" data-testid="directory-empty">
          No other parents have posted their lift times yet. As parents in your pod post theirs, they'll show up here,
          nearest first.
        </p>
      )}

      {state.status === "ready" && everyone.length > 0 && (
        <>
          <div className="row count">
            <p className="muted small" aria-live="polite" data-testid="directory-count">
              {shown.length} parent{shown.length === 1 ? "" : "s"}
            </p>
            {hasFilters(filters) && clear}
          </div>
          {shown.length === 0 ? (
            <p className="empty">No parents match these filters.</p>
          ) : (
            <ul className="cards" aria-label="Parents">
              {shown.map((e) => (
                <ParentCard key={e.uid} entry={e} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function ParentCard({ entry: e }: { entry: DirectoryEntry }) {
  const d = describeListing(e.listing);
  const paused = e.listing.status === "paused";
  const where = [
    e.areaLabel && e.areaLabel !== "Other area" ? e.areaLabel : null,
    e.distanceM != null ? formatDistance(e.distanceM) : null,
    formatGrades(e.grades) || null,
  ].filter(Boolean);

  return (
    <li className={`parent-card${paused ? " paused" : ""}`} aria-label={e.name} data-testid="parent-card">
      <div className="card-top">
        <h3>
          <Link to={`/parent/${e.uid}`} className="card-link">
            {e.name}
          </Link>
        </h3>
        {paused && <span className="badge muted-badge">Paused</span>}
      </div>
      <p className="muted small">{where.join(" · ")}</p>
      <div className="card-tags">
        <span className="badge">{d.badge}</span>
        {d.seats && <span className="small">{d.seats}</span>}
      </div>
      <p className="small">{d.when}</p>
    </li>
  );
}

function FilterChoice<T extends string>({
  legend,
  name,
  value,
  onChange,
  options,
}: {
  legend: string;
  name: string;
  value: T | null;
  onChange: (v: T | null) => void;
  options: [T | null, string][];
}) {
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="segmented small">
        {options.map(([v, label]) => (
          <label key={label}>
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
