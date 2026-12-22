import { Link } from "react-router";
import { describeListing } from "../listing/listing";
import { formatDistance, formatGrades, type DirectoryEntry } from "./directory";

/** One parent in the directory list, or in the map's "who's here" list. Tapping opens their details. */
export function ParentCard({ entry: e }: { entry: DirectoryEntry }) {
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
