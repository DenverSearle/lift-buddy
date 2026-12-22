import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { DirectoryEntry } from "../directory/directory";
import { ParentCard } from "../directory/ParentCard";
import { roleOf } from "../directory/roles";
import type { LatLng } from "../profile/geo";
import { parentsAt, type MapParent } from "./mapAreas";
import { MAP_PROVIDER, MAPS_KEY } from "./provider";

/** What a map provider draws. Screens use DirectoryMap, never a provider directly (SPEC §3.1). */
export interface DirectoryMapViewProps {
  me: LatLng;
  parents: MapParent[];
  selected: ReadonlySet<string>;
  /** A tap anywhere on the map: everyone whose area covers it. */
  onTap: (where: LatLng) => void;
  /** A tap on an initials badge (or merged badge): exactly those parents. */
  onPick: (uids: string[]) => void;
}

// Each provider loads only when the map view is opened.
const GoogleDirectoryMap = lazy(() => import("./GoogleDirectoryMap"));
const DevDirectoryMap = lazy(() => import("./DevDirectoryMap"));

/**
 * The directory as a map (SPEC §5.6): the parents the filters show, as soft
 * circles. Tapping lists everyone whose circle covers that spot.
 */
export default function DirectoryMap({ me, entries }: { me: LatLng; entries: DirectoryEntry[] }) {
  const parents = useMemo(
    () =>
      entries
        .filter((e): e is DirectoryEntry & { location: LatLng } => e.location != null)
        .map((e) => ({ uid: e.uid, name: e.name, location: e.location, role: roleOf(e.listing), entry: e })),
    [entries],
  );
  const [picked, setPicked] = useState<string[] | null>(null);
  const shownKey = parents.map((p) => p.uid).join(",");
  useEffect(() => setPicked(null), [shownKey]);

  const selected = useMemo(() => new Set(picked ?? []), [picked]);
  const pickedEntries = (picked ?? []).map((uid) => parents.find((p) => p.uid === uid)!.entry);
  const onTap = (where: LatLng) => setPicked(parentsAt(where, parents).map((p) => p.uid));

  const view = { me, parents, selected, onTap, onPick: (uids: string[]) => setPicked(uids) };
  const map =
    MAP_PROVIDER === "google" ? <GoogleDirectoryMap apiKey={MAPS_KEY!} {...view} /> : <DevDirectoryMap {...view} />;

  return (
    <div className="stack directory-map" data-testid="directory-map">
      <Suspense fallback={<div className="map-frame map-loading directory-map-frame">Loading map…</div>}>{map}</Suspense>
      <p className="muted small">
        Circles show roughly where parents live, never exact homes: teal is offering a lift, purple is looking for
        one. Tap a circle or initials to see who's there.
      </p>
      <div aria-live="polite" data-testid="map-pick">
        {picked && picked.length === 0 && <p className="muted small">Nobody there. Tap a shaded circle.</p>}
        {pickedEntries.length > 0 && (
          <div className="stack-tight">
            <p className="small strong">
              {pickedEntries.length === 1 ? "1 parent here" : `${pickedEntries.length} parents here`}
            </p>
            <ul className="cards" aria-label="Parents here">
              {pickedEntries.map((e) => (
                <ParentCard key={e.uid} entry={e} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
