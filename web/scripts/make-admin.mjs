// Make a parent an admin of a pod: npm run make-admin -- <email> <podId> [--live]
//
// adminUids can never be written from the app (SPEC §7), so this runs with
// Admin SDK rights. By default it talks to the local emulators: it sets the
// emulator hosts itself, so it can't reach a real project by accident. With
// --live it uses the live project from web/.env.production.local and the key
// in GOOGLE_APPLICATION_CREDENTIALS (see live-admin.mjs).
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { initLive } from "./live-admin.mjs";

const live = process.argv.includes("--live");
const [email, podId] = process.argv.slice(2).filter((a) => a !== "--live");
if (!email || !podId) {
  console.error("Usage: npm run make-admin -- <email> <podId> [--live]   (e.g. pod-g8)");
  process.exit(1);
}

let db;

async function main() {
  if (live) {
    console.log(`Live project: ${initLive().projectId}`);
  } else {
    process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
    process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
    initializeApp({ projectId: "demo-lift-buddy" });
  }
  db = getFirestore();
  await makeAdmin();
}

async function makeAdmin() {
  let user;
  try {
    user = await getAuth().getUserByEmail(email);
  } catch {
    throw new Error(
      live
        ? `No account signed in with ${email}. Join the pod with an invite code first.`
        : `No account signed in with ${email}. Is the app running (npm run dev) and has this parent joined?`,
    );
  }
  const pod = db.doc(`pods/${podId}`);
  if (!(await pod.get()).exists) throw new Error(`There's no pod called ${podId}.`);
  // An admin must be a member: the admin page and every admin action check both.
  if (!(await pod.collection("members").doc(user.uid).get()).exists) {
    throw new Error(`${email} isn't a member of ${podId}. Join it with an invite code first.`);
  }
  await pod.update({ adminUids: FieldValue.arrayUnion(user.uid) });
  console.log(`${email} is now an admin of ${podId}. Reload the app to see "Manage … invite codes" on the home screen.`);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
