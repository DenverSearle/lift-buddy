import { useEffect, useRef, useState } from "react";
import { areaColour, badgeColours, initials } from "../directory/roles";
import type { DirectoryMapViewProps } from "./DirectoryMap";
import { loadMaps } from "./google";
import { badgeLabel, BADGE_MERGE_PX, groupColour, mergeBadges } from "./mapAreas";
import { APPROX_RADIUS_M } from "./provider";

const ME = "#57534e";
const MIXED = "#57534e";
/**
 * No closer than about street level: a 500 m area stays far bigger than its
 * initials badge, so the badge never reads as a pin on a house (SPEC §7).
 */
export const MAX_ZOOM = 15;

/** The directory on a Google map: one soft area per parent (SPEC §7) with an initials badge, never a pin. */
export default function GoogleDirectoryMap({
  apiKey,
  me,
  parents,
  selected,
  onTap,
  onPick,
}: DirectoryMapViewProps & { apiKey: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const circles = useRef<google.maps.Circle[]>([]);
  const markers = useRef<google.maps.Marker[]>([]);
  const handlers = useRef({ onTap, onPick });
  handlers.current = { onTap, onPick };
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoomTick, setZoomTick] = useState(0);

  // The map itself, once.
  useEffect(() => {
    let cancelled = false;
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => setFailed(true);
    loadMaps(apiKey)
      .then(({ Map }) => {
        if (cancelled || !el.current) return;
        map.current = new Map(el.current, {
          center: me,
          zoom: 13,
          maxZoom: MAX_ZOOM,
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          gestureHandling: "cooperative",
        });
        map.current.addListener("click", (e: google.maps.MapMouseEvent) => e.latLng && handlers.current.onTap(e.latLng.toJSON()));
        // Badges merge by on-screen distance, so regroup whenever the view settles.
        map.current.addListener("idle", () => setZoomTick((t) => t + 1));
        setReady(true);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      for (const m of markers.current) m.setMap(null);
    };
  }, []);

  // Areas: redrawn when the filtered parents or the selection change.
  const key = parents.map((p) => p.uid).join(",");
  useEffect(() => {
    if (!ready || !map.current) return;
    const m = map.current;
    for (const c of circles.current) c.setMap(null);
    const area = (center: google.maps.LatLngLiteral, colour: string, opts: google.maps.CircleOptions = {}) =>
      new google.maps.Circle({ map: m, center, radius: APPROX_RADIUS_M, strokeColor: colour, strokeWeight: 1, fillColor: colour, fillOpacity: 0.25, ...opts });

    const mine = area(me, ME, { clickable: false });
    const drawn = parents.map((p) => {
      const on = selected.has(p.uid);
      const c = area(p.location, areaColour(p.role), {
        fillOpacity: on ? 0.45 : p.role === "paused" ? 0.12 : 0.25,
        strokeWeight: on ? 3 : 1,
        zIndex: on ? 2 : 1,
      });
      c.addListener("click", (e: google.maps.MapMouseEvent) => e.latLng && handlers.current.onTap(e.latLng.toJSON()));
      return c;
    });
    circles.current = [mine, ...drawn];
  }, [ready, key, selected, me.lat, me.lng]);

  // Fit everyone in view when who's shown changes, not on every tap.
  useEffect(() => {
    if (!ready || !map.current) return;
    const bounds = new google.maps.LatLngBounds();
    for (const c of circles.current) bounds.union(c.getBounds()!);
    map.current.fitBounds(bounds, 24);
  }, [ready, key]);

  // Initials badges, merged where they'd overlap at the current zoom.
  useEffect(() => {
    const m = map.current;
    const projection = m?.getProjection();
    const zoom = m?.getZoom();
    if (!ready || !m || !projection || zoom == null) return;
    for (const mk of markers.current) mk.setMap(null);
    const scale = 2 ** zoom;
    const points = parents.map((p) => {
      const pt = projection.fromLatLngToPoint(p.location)!;
      return { ...p, x: pt.x * scale, y: pt.y * scale };
    });
    markers.current = mergeBadges(points, BADGE_MERGE_PX).map((g) => {
      const one = g.members.length === 1 ? g.members[0] : null;
      const colours = one ? badgeColours(one.role) : null;
      const fill = colours?.fill ?? groupColour(g.members.map((x) => x.role), areaColour, MIXED);
      const on = g.members.some((x) => selected.has(x.uid));
      const position = {
        lat: g.members.reduce((s, x) => s + x.location.lat, 0) / g.members.length,
        lng: g.members.reduce((s, x) => s + x.location.lng, 0) / g.members.length,
      };
      const marker = new google.maps.Marker({
        map: m,
        position,
        title: badgeLabel(g.members),
        zIndex: on ? 20 : 10,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 12,
          fillColor: fill,
          fillOpacity: 1,
          strokeColor: on ? "#1c1917" : (colours?.ring ?? "#ffffff"),
          strokeWeight: on || colours?.ring ? 3 : 2,
        },
        label: {
          text: one ? initials(one.name) : String(g.members.length),
          color: "#ffffff",
          fontSize: "11px",
          fontWeight: "700",
        },
      });
      marker.addListener("click", () => handlers.current.onPick(g.members.map((x) => x.uid)));
      return marker;
    });
  }, [ready, key, selected, zoomTick]);

  if (failed) {
    return <p className="error">The map isn't available right now. The list shows the same parents.</p>;
  }
  return (
    <div className="map-frame directory-map-frame">
      <div ref={el} className="directory-map-canvas" role="img" aria-label="Map of roughly where parents live" />
    </div>
  );
}
