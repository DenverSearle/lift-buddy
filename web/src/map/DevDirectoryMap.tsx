import type { MouseEvent } from "react";
import type { LatLng } from "../profile/geo";
import { fitProjection } from "./mapAreas";
import type { DirectoryMapViewProps } from "./DirectoryMap";
import { APPROX_RADIUS_M } from "./provider";

const W = 360;
const H = 300;
const PAD = 10;

/**
 * Dev stand-in for the Google map when there's no Maps key: the same
 * circles, to scale, without streets. Each circle can also be reached by
 * keyboard, which the Google map can't offer.
 */
export default function DevDirectoryMap({ me, parents, selected, onTap }: DirectoryMapViewProps) {
  const proj = fitProjection([me, ...parents.map((p) => p.location)], W, H, PAD);
  const r = APPROX_RADIUS_M * proj.scale;
  const at = (p: LatLng) => {
    const { x, y } = proj.toXY(p);
    return { cx: x, cy: y };
  };

  // Turn the click into a place, so overlapping circles are all found.
  function onClick(e: MouseEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    onTap(proj.toLatLng(((e.clientX - box.left) / box.width) * W, ((e.clientY - box.top) / box.height) * H));
  }

  return (
    <div className="map-frame dev-map directory-map-frame">
      <svg viewBox={`0 0 ${W} ${H}`} onClick={onClick} aria-label="Map of roughly where parents live" role="group">
        <circle {...at(me)} r={r} className="me-area" />
        <text x={proj.toXY(me).x} y={proj.toXY(me).y} dy={4} className="me-label">
          You
        </text>
        {parents.map((p) => (
          <circle
            key={p.uid}
            {...at(p.location)}
            r={r}
            role="button"
            tabIndex={0}
            aria-label={p.paused ? `${p.name} (paused)` : p.name}
            className={`parent-area${p.paused ? " paused" : ""}${selected.has(p.uid) ? " selected" : ""}`}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onTap(p.location);
              }
            }}
          />
        ))}
      </svg>
    </div>
  );
}
