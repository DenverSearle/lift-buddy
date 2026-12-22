import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { DAYS, type Day } from "../listing/listing";
import { MAP_PROVIDER } from "../map/provider";
import type { LatLng } from "../profile/geo";
import type { Membership } from "../session";
import {
  buildDirectory,
  filtersFromParams,
  filtersToParams,
  hasFilters,
  joinNames,
  matchesFilters,
  NO_FILTERS,
  type Filters,
} from "./directory";
import { ParentCard } from "./ParentCard";
import { useDirectory } from "./useDirectory";

type View = "list" | "map";

// The map (and Google Maps itself) loads only when someone opens it (SPEC §3.1).
const DirectoryMap = lazy(() => import("../map/DirectoryMap"));

/** The pod directory (SPEC §5.6): a list by default, or a map of approximate areas. */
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
  const [view, setView] = useState<View>(() => (MAP_PROVIDER && params.get("view") === "map" ? "map" : "list"));
  useEffect(() => {
    const next = filtersToParams(filters);
    if (view === "map") next.set("view", "map");
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [filters, view]);
  const update = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  const toggleDay = (d: Day) =>
    update({ days: filters.days.includes(d) ? filters.days.filter((x) => x !== d) : [...filters.days, d] });

  const podNames = state.status === "ready" ? state.pods.map((p) => p.podName) : [];
  const everyone = state.status === "ready" ? buildDirectory(state.pods, uid, myLocation) : [];
  const shown = everyone.filter((e) => matchesFilters(e.listing, filters));
  // How many each "Show" choice would give, with the other filters as they are.
  const countFor = (type: Filters["type"]) => everyone.filter((e) => matchesFilters(e.listing, { ...filters, type })).length;
  const counts = state.status === "ready" && everyone.length > 0;
  const clear = (
    <button type="button" className="link small" onClick={() => setFilters(NO_FILTERS)}>
      Clear filters
    </button>
  );

  return (
    <section className="stack directory" aria-labelledby="directory-heading">
      <div className="row directory-head">
        <div>
          <h2 id="directory-heading">Parents near you</h2>
          {podNames.length > 0 && (
            <p className="muted small" data-testid="directory-pods">
              From your {joinNames(podNames)} pod{podNames.length === 1 ? "" : "s"}
            </p>
          )}
        </div>
        {MAP_PROVIDER && myLocation && (
          <FilterChoice<View>
            legend="View as"
            name="directory-view"
            value={view}
            onChange={(v) => setView(v ?? "list")}
            options={[
              ["list", "List"],
              ["map", "Map"],
            ]}
            className="view-toggle"
          />
        )}
      </div>

      <div className="filters">
        <FilterChoice
          legend="Show"
          name="filter-type"
          value={filters.type}
          onChange={(type) => update({ type })}
          options={[
            [null, "Everyone", counts ? countFor(null) : undefined],
            ["offering", "Offering", counts ? countFor("offering") : undefined],
            ["looking", "Looking", counts ? countFor("looking") : undefined],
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
          ) : view === "map" && myLocation ? (
            <Suspense fallback={<div className="map-frame map-loading directory-map-frame">Loading map…</div>}>
              <DirectoryMap me={myLocation} entries={shown} />
            </Suspense>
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

function FilterChoice<T extends string>({
  legend,
  name,
  value,
  onChange,
  options,
  className,
}: {
  legend: string;
  name: string;
  value: T | null;
  onChange: (v: T | null) => void;
  /** [value, label, optional count shown after the label] */
  options: [T | null, string, number?][];
  className?: string;
}) {
  return (
    <fieldset className={className}>
      <legend className="sr-only">{legend}</legend>
      <div className="segmented small">
        {options.map(([v, label, count]) => (
          <label key={label}>
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
            <span>
              {label}
              {count != null && <span className="facet"> {count}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
