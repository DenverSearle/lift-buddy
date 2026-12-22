import { useEffect, useRef, useState } from "react";
import type { DirectoryMapViewProps } from "./DirectoryMap";
import { loadMaps } from "./google";
import { APPROX_RADIUS_M } from "./provider";

const ME = "#57534e";
const BRAND = "#0f766e";

/** The directory on a Google map: one soft circle per parent (SPEC §7), never a pin. */
export default function GoogleDirectoryMap({ apiKey, me, parents, selected, onTap }: DirectoryMapViewProps & { apiKey: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const circles = useRef<google.maps.Circle[]>([]);
  const tap = useRef(onTap);
  tap.current = onTap;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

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
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          gestureHandling: "cooperative",
        });
        map.current.addListener("click", (e: google.maps.MapMouseEvent) => e.latLng && tap.current(e.latLng.toJSON()));
        setReady(true);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  // The circles: redrawn when the filtered parents or the selection change.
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
      const c = area(p.location, BRAND, {
        fillOpacity: on ? 0.45 : p.paused ? 0.1 : 0.25,
        strokeWeight: on ? 3 : 1,
        strokeOpacity: p.paused && !on ? 0.5 : 1,
        zIndex: on ? 2 : 1,
      });
      c.addListener("click", (e: google.maps.MapMouseEvent) => e.latLng && tap.current(e.latLng.toJSON()));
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

  if (failed) {
    return <p className="error">The map isn't available right now. The list shows the same parents.</p>;
  }
  return (
    <div className="map-frame directory-map-frame">
      <div ref={el} className="directory-map-canvas" role="img" aria-label="Map of roughly where parents live" />
    </div>
  );
}
