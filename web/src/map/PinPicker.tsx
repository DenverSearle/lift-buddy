import { lazy, Suspense } from "react";
import type { LatLng } from "../profile/geo";
import { MAP_PROVIDER, MAPS_KEY } from "./provider";

/**
 * Where-do-you-live picker (SPEC §5.4). Screens use this, never the map
 * provider directly, so the provider can be swapped later (SPEC §3.1).
 *
 * `onChange` gets the real pin. It must stay on the device: callers pass it
 * through locationToStore() and only ever save the result.
 */
export interface PinPickerProps {
  /** Where the map opens: the stored (jittered) point, or the school. */
  initial: LatLng;
  onChange: (pin: LatLng) => void;
}


// Both load only when the picker is shown, keeping maps out of the main bundle.
const GooglePinPicker = lazy(() => import("./GooglePinPicker"));
const DevPinPicker = lazy(() => import("./DevPinPicker"));

export function PinPicker(props: PinPickerProps) {
  let picker;
  if (MAP_PROVIDER === "google") picker = <GooglePinPicker apiKey={MAPS_KEY!} {...props} />;
  else if (MAP_PROVIDER === "dev") picker = <DevPinPicker {...props} />;
  else return <p className="error">The map isn't available right now. Please try again later.</p>;

  return <Suspense fallback={<div className="map-frame map-loading">Loading map…</div>}>{picker}</Suspense>;
}
