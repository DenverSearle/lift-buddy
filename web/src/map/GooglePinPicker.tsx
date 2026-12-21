import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { useEffect, useRef, useState } from "react";
import { distanceM } from "../profile/geo";
import type { PinPickerProps } from "./PinPicker";

let configured = false;

/**
 * Google Maps picker with a fixed centre pin: the parent moves the map until
 * the pin sits on their home. Easier on a phone than dragging a small marker,
 * and needs no Map ID.
 */
export default function GooglePinPicker({ apiKey, initial, onChange }: PinPickerProps & { apiKey: string }) {
  const el = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let cancelled = false;
    let listener: google.maps.MapsEventListener | undefined;
    // Google calls this when the key is rejected (bad key, referrer or quota).
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => setFailed(true);

    (async () => {
      if (!configured) {
        setOptions({ key: apiKey, v: "weekly", region: "ZA" });
        configured = true;
      }
      const { Map } = await importLibrary("maps");
      if (cancelled || !el.current) return;
      const map = new Map(el.current, {
        center: initial,
        zoom: 15,
        disableDefaultUI: true,
        zoomControl: true,
        clickableIcons: false,
        gestureHandling: "greedy",
      });
      listener = map.addListener("idle", () => {
        const c = map.getCenter();
        if (!c) return;
        const pin = { lat: c.lat(), lng: c.lng() };
        // The first idle is the map settling where it opened: not a placement.
        if (distanceM(pin, initial) > 1) onChangeRef.current(pin);
      });
    })().catch(() => !cancelled && setFailed(true));

    return () => {
      cancelled = true;
      listener?.remove();
    };
    // The map is created once; later changes to `initial` don't move it.
  }, []);

  if (failed) return <p className="error">The map couldn't load. Check your connection and try again.</p>;

  return (
    <div className="map-frame">
      <div ref={el} className="map" />
      <svg className="map-pin" viewBox="0 0 24 36" aria-hidden="true">
        <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 24 12 24s12-15 12-24C24 5.4 18.6 0 12 0z" fill="#0f766e" />
        <circle cx="12" cy="12" r="4.5" fill="#fff" />
      </svg>
    </div>
  );
}
