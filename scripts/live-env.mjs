// Reads the live project's settings from web/.env.production.local, the one
// place they're kept (see web/.env.example). Used by the deploy and live
// admin scripts so they can't point at different projects.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ENV_FILE = fileURLToPath(new URL("../web/.env.production.local", import.meta.url));
const REQUIRED = ["VITE_FIREBASE_API_KEY", "VITE_FIREBASE_AUTH_DOMAIN", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_APP_ID"];

export function readLiveEnv() {
  if (!existsSync(ENV_FILE)) {
    throw new Error(
      "web/.env.production.local is missing. Copy web/.env.example to it and fill in your Firebase web app's settings.",
    );
  }
  const values = {};
  for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) values[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  const missing = REQUIRED.filter((k) => !values[k]);
  if (missing.length) throw new Error(`web/.env.production.local has no value for ${missing.join(", ")}.`);
  if (values.VITE_USE_EMULATORS === "true") {
    throw new Error("web/.env.production.local sets VITE_USE_EMULATORS=true. Remove that line for the live site.");
  }
  const projectId = values.VITE_FIREBASE_PROJECT_ID;
  if (projectId.startsWith("demo-")) throw new Error(`${projectId} is a demo project ID, which only works with the emulators.`);
  return { projectId, mapsKey: values.VITE_GOOGLE_MAPS_API_KEY || null, siteUrl: `https://${projectId}.web.app` };
}
