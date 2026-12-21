import { useState } from "react";
import type { PinPickerProps } from "./PinPicker";

/** Stand-in for local dev and tests when no Google Maps key is set. */
export default function DevPinPicker({ initial, onChange }: PinPickerProps) {
  const [lat, setLat] = useState(String(initial.lat));
  const [lng, setLng] = useState(String(initial.lng));

  function update(nextLat: string, nextLng: string) {
    setLat(nextLat);
    setLng(nextLng);
    const p = { lat: Number(nextLat), lng: Number(nextLng) };
    if (Number.isFinite(p.lat) && Number.isFinite(p.lng) && nextLat.trim() && nextLng.trim()) onChange(p);
  }

  return (
    <div className="map-frame dev-picker">
      <p className="muted small">Dev mode: no Google Maps key is set, so enter your home's coordinates.</p>
      <div className="phone-row">
        <input aria-label="Latitude" value={lat} onChange={(e) => update(e.target.value, lng)} inputMode="decimal" />
        <input aria-label="Longitude" value={lng} onChange={(e) => update(lat, e.target.value)} inputMode="decimal" />
      </div>
    </div>
  );
}
