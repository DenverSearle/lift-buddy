import { lazy, Suspense } from "react";
import type { LatLng } from "../profile/geo";

/**
 * A small map of two approximate homes (SPEC §5.7). Both points are already
 * jittered; they're drawn as shaded areas, never pins, so nobody reads them
 * as an address.
 */
export interface ApproxMapProps {
  me: LatLng;
  them: LatLng;
  theirName: string;
}

/** Both stored points are up to 500 m from the real home. */
export const APPROX_RADIUS_M = 500;

const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
const GoogleApproxMap = lazy(() => import("./GoogleApproxMap"));
const DevApproxMap = lazy(() => import("./DevApproxMap"));

export function ApproxMap(props: ApproxMapProps) {
  let map;
  if (MAPS_KEY) map = <GoogleApproxMap apiKey={MAPS_KEY} {...props} />;
  else if (import.meta.env.DEV || import.meta.env.VITE_USE_EMULATORS === "true") map = <DevApproxMap {...props} />;
  else return null; // the map is a nice-to-have here, not worth an error

  return (
    <figure className="approx-map">
      <Suspense fallback={<div className="map-frame map-loading small-map">Loading map…</div>}>{map}</Suspense>
      <figcaption className="muted small">Shaded areas are approximate. Neither home is shown exactly.</figcaption>
    </figure>
  );
}
