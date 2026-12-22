// Admin SDK access to the live project, for the one-off setup and admin
// scripts. It needs a credential: set GOOGLE_APPLICATION_CREDENTIALS to the
// path of a service account key (Firebase console > Project settings >
// Service accounts > Generate new private key). Keep that file outside this
// folder and never commit it.
import { initializeApp } from "firebase-admin/app";
import { readLiveEnv } from "../../scripts/live-env.mjs";

export function initLive() {
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error("Emulator settings are set in this shell. Open a new terminal for the live project.");
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error(
      "Set GOOGLE_APPLICATION_CREDENTIALS to your service account key file first, e.g.\n" +
        '  $env:GOOGLE_APPLICATION_CREDENTIALS = "C:\\Users\\you\\lift-buddy-admin-key.json"',
    );
  }
  const env = readLiveEnv();
  initializeApp({ projectId: env.projectId });
  return env;
}
