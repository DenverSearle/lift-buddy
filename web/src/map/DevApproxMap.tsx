import { APPROX_RADIUS_M, type ApproxMapProps } from "./ApproxMap";

const W = 320;
const H = 160;
const PAD = 16;

/** Dev stand-in when there's no Maps key: the two areas to scale, without streets. */
export default function DevApproxMap({ me, them, theirName }: ApproxMapProps) {
  // Equirectangular projection around the midpoint is plenty for a few km.
  const lat0 = ((me.lat + them.lat) / 2) * (Math.PI / 180);
  const toXY = (p: typeof me) => ({ x: p.lng * 111_320 * Math.cos(lat0), y: -p.lat * 110_540 });
  const a = toXY(me);
  const b = toXY(them);
  const r = APPROX_RADIUS_M;
  const minX = Math.min(a.x, b.x) - r;
  const maxX = Math.max(a.x, b.x) + r;
  const minY = Math.min(a.y, b.y) - r;
  const maxY = Math.max(a.y, b.y) + r;
  const scale = Math.min((W - 2 * PAD) / (maxX - minX), (H - 2 * PAD) / (maxY - minY));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  const pt = (p: { x: number; y: number }) => ({ cx: ox + (p.x - minX) * scale, cy: oy + (p.y - minY) * scale });
  const first = theirName.split(" ")[0];

  return (
    <div className="map-frame dev-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Map showing roughly where you and ${theirName} live`}>
        <circle {...pt(a)} r={r * scale} fill="#57534e" fillOpacity={0.25} />
        <circle {...pt(b)} r={r * scale} fill="#0f766e" fillOpacity={0.3} />
        <text {...labelAt(pt(a))}>You</text>
        <text {...labelAt(pt(b))}>{first}</text>
      </svg>
    </div>
  );
}

const labelAt = ({ cx, cy }: { cx: number; cy: number }) => ({
  x: cx,
  y: cy + 4,
  textAnchor: "middle" as const,
  fontSize: 12,
  fontWeight: 600,
  fill: "#1c1917",
});
