/**
 * Location privacy (SPEC §7). The real pin never leaves the device: only the
 * jittered point returned by locationToStore() is ever written anywhere.
 */
export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_000;
export const JITTER_MIN_M = 250;
export const JITTER_MAX_M = 500;
/** A new pin this close to the stored point is treated as "not moved". */
export const KEEP_WITHIN_M = 600;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance in metres. */
export function distanceM(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The point `distM` metres from `p` on bearing `bearingDeg` (0 = north). */
export function offset(p: LatLng, bearingDeg: number, distM: number): LatLng {
  const δ = distM / EARTH_RADIUS_M;
  const θ = rad(bearingDeg);
  const φ1 = rad(p.lat);
  const λ1 = rad(p.lng);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: deg(φ2), lng: ((deg(λ2) + 540) % 360) - 180 };
}

/** Uniform in [0, 1), from the platform CSPRNG. */
export function secureRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
}

const round5 = (n: number) => Math.round(n * 1e5) / 1e5; // ~1 m; no false precision

/** Random bearing (0–360°) and random distance (250–500 m) away from the real pin. */
export function jitter(real: LatLng, random: () => number = secureRandom): LatLng {
  const bearing = random() * 360;
  const dist = JITTER_MIN_M + random() * (JITTER_MAX_M - JITTER_MIN_M);
  const p = offset(real, bearing, dist);
  return { lat: round5(p.lat), lng: round5(p.lng) };
}

/**
 * What to save for a newly placed pin. If it's within 600 m of the point
 * already stored, keep that point: re-jittering on every save would build a
 * cloud of points whose average gives the real home away. Only a real move
 * produces a new jittered point.
 */
export function locationToStore(realPin: LatLng, stored: LatLng | null, random: () => number = secureRandom): LatLng {
  if (stored && distanceM(realPin, stored) <= KEEP_WITHIN_M) return stored;
  return jitter(realPin, random);
}
