import { lazy, Suspense } from "react";
import type { LatLng } from "../profile/geo";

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

const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

// Both load only when the picker is shown, keeping maps out of the main bundle.
const GooglePinPicker = lazy(() => import("./GooglePinPicker"));
const DevPinPicker = lazy(() => import("./DevPinPicker"));

export function PinPicker(props: PinPickerProps) {
  let picker;
  if (MAPS_KEY) picker = <GooglePinPicker apiKey={MAPS_KEY} {...props} />;
  else if (import.meta.env.DEV || import.meta.env.VITE_USE_EMULATORS === "true") picker = <DevPinPicker {...props} />;
  else return <p className="error">The map isn't available right now. Please try again later.</p>;

  return <Suspense fallback={<div className="map-frame map-loading">Loading map…</div>}>{picker}</Suspense>;
}
