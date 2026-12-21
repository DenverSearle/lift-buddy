import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";

export const usingEmulators = import.meta.env.VITE_USE_EMULATORS === "true";

const config = usingEmulators
  ? { apiKey: "demo-key", authDomain: "localhost", projectId: "demo-lift-buddy", appId: "demo-app" }
  : {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    };

export const app = initializeApp(config);
export const auth = getAuth(app);
export const db = getFirestore(app);
// Must match the region in functions/src/index.ts.
export const functions = getFunctions(app, "africa-south1");

if (usingEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
  // The Auth emulator doesn't check reCAPTCHA for phone sign-in.
  auth.settings.appVerificationDisabledForTesting = true;
}
