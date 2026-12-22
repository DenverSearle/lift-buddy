import { useEffect, useRef, useState } from "react";
import { APPROX_RADIUS_M, type ApproxMapProps } from "./ApproxMap";
import { loadMaps } from "./google";

export default function GoogleApproxMap({ apiKey, me, them, theirName }: ApproxMapProps & { apiKey: string }) {
  const el = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => setFailed(true);
    (async () => {
      const { Map, Circle } = await loadMaps(apiKey);
      if (cancelled || !el.current) return;
      const map = new Map(el.current, {
        center: me,
        zoom: 13,
        maxZoom: 15,
        disableDefaultUI: true,
        clickableIcons: false,
        gestureHandling: "cooperative",
      });
      const area = (center: typeof me, colour: string) =>
        new Circle({ map, center, radius: APPROX_RADIUS_M, strokeColor: colour, strokeWeight: 1, fillColor: colour, fillOpacity: 0.3 });
      const bounds = area(me, "#57534e").getBounds()!;
      bounds.union(area(them, "#0f766e").getBounds()!);
      map.fitBounds(bounds, 24);
    })().catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [me.lat, me.lng, them.lat, them.lng]);

  if (failed) return null;
  return (
    <div className="map-frame">
      <div ref={el} className="small-map" role="img" aria-label={`Map showing roughly where you and ${theirName} live`} />
    </div>
  );
}
