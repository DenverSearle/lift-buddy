import type { KeyboardEvent, MouseEvent } from "react";
import { areaColour, badgeColours, initials } from "../directory/roles";
import type { DirectoryMapViewProps } from "./DirectoryMap";
import { badgeLabel, BADGE_MERGE_PX, fitProjection, groupColour, mergeBadges } from "./mapAreas";
import { APPROX_RADIUS_M } from "./provider";

const W = 360;
const H = 300;
const PAD = 10;
const BADGE_R = 12;
const MIXED = "#57534e";

/**
 * Dev stand-in for the Google map when there's no Maps key: the same areas
 * and initials badges, to scale, without streets. Badges are buttons, so the
 * map can be used by keyboard too.
 */
export default function DevDirectoryMap({ me, parents, selected, onTap, onPick }: DirectoryMapViewProps) {
  const proj = fitProjection([me, ...parents.map((p) => p.location)], W, H, PAD);
  const r = APPROX_RADIUS_M * proj.scale;
  const mine = proj.toXY(me);
  // The SVG is drawn at roughly its own size, so viewBox units are close to screen pixels.
  const groups = mergeBadges(
    parents.map((p) => ({ ...p, ...proj.toXY(p.location) })),
    BADGE_MERGE_PX,
  );

  // Turn the click into a place, so overlapping areas are all found.
  function onClick(e: MouseEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    onTap(proj.toLatLng(((e.clientX - box.left) / box.width) * W, ((e.clientY - box.top) / box.height) * H));
  }

  return (
    <div className="map-frame dev-map directory-map-frame">
      <svg viewBox={`0 0 ${W} ${H}`} onClick={onClick} aria-label="Map of roughly where parents live" role="group">
        <circle cx={mine.x} cy={mine.y} r={r} className="me-area" />
        {parents.map((p) => {
          const { x, y } = proj.toXY(p.location);
          const c = areaColour(p.role);
          return (
            <circle
              key={p.uid}
              cx={x}
              cy={y}
              r={r}
              fill={c}
              stroke={c}
              className={`parent-area${p.role === "paused" ? " paused" : ""}${selected.has(p.uid) ? " selected" : ""}`}
            />
          );
        })}
        <text x={mine.x} y={mine.y} dy={4} className="me-label">
          You
        </text>
        {groups.map((g) => {
          const uids = g.members.map((m) => m.uid);
          const one = g.members.length === 1 ? g.members[0] : null;
          const colours = one ? badgeColours(one.role) : null;
          const fill = colours?.fill ?? groupColour(g.members.map((m) => m.role), (r) => areaColour(r), MIXED);
          const on = uids.some((u) => selected.has(u));
          const pick = (e: MouseEvent | KeyboardEvent) => {
            e.stopPropagation();
            onPick(uids);
          };
          return (
            <g
              key={uids.join(",")}
              role="button"
              tabIndex={0}
              aria-label={badgeLabel(g.members)}
              className={`map-badge${on ? " selected" : ""}`}
              onClick={pick}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pick(e);
                }
              }}
            >
              {colours?.ring && <circle cx={g.x} cy={g.y} r={BADGE_R + 2.5} fill={colours.ring} />}
              <circle cx={g.x} cy={g.y} r={BADGE_R} fill={fill} className="badge-dot" />
              <text x={g.x} y={g.y} dy={4} className={`badge-text${one?.role === "paused" ? " paused" : ""}`}>
                {one ? initials(one.name) : g.members.length}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

