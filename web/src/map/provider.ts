/**
 * Which map to draw (SPEC §3.1): Google when a Maps key is configured, the
 * built-in dev map in development and emulator runs, otherwise none.
 */
export const MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || undefined;

export const MAP_PROVIDER: "google" | "dev" | null = MAPS_KEY
  ? "google"
  : import.meta.env.DEV || import.meta.env.VITE_USE_EMULATORS === "true"
    ? "dev"
    : null;

/** Every stored point is up to 500 m from the real home: draw it as a circle that size. */
export const APPROX_RADIUS_M = 500;
