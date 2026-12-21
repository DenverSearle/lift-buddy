// Seeds the Firestore emulator with pilot pods and invite codes for local dev
// and end-to-end tests. Refuses to run against anything but an emulator.
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { pathToFileURL } from "node:url";

export const PROJECT_ID = "demo-lift-buddy";
export const DEV_CODES = { "pod-g8": "VPHS-G8-7X2MPQ", "pod-g9": "VPHS-G9-4K7RTW" };

export async function seedEmulator() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("FIRESTORE_EMULATOR_HOST is not set: refusing to seed a real database.");
  }
  if (getApps().length === 0) initializeApp({ projectId: PROJECT_ID });
  const db = getFirestore();
  const now = Date.now();

  // Everything runs from 127.0.0.1, so wrong-code attempts from earlier test
  // runs would otherwise add up to a lockout.
  await db.recursiveDelete(db.collection("rateLimits"));

  for (const [podId, grade] of [["pod-g8", "8"], ["pod-g9", "9"]]) {
    await db.doc(`pods/${podId}`).set({
      schoolName: "Victoria Park High School",
      podName: `Grade ${grade}`,
      slug: `victoria-park-high-g${grade}`,
      adminUids: ["seed-admin"],
      createdAt: Timestamp.fromMillis(now),
    });
    await db.doc(`invites/dev-${podId}`).set({
      code: DEV_CODES[podId],
      podId,
      type: "pod",
      createdBy: "seed-admin",
      maxUses: 25,
      usedCount: 0,
      expiresAt: Timestamp.fromMillis(now + 30 * 86_400_000),
      revokedAt: null,
      pinnedPhone: null,
    });
  }
  return DEV_CODES;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const codes = await seedEmulator();
  console.log("Seeded emulator. Dev invite codes:");
  for (const [pod, code] of Object.entries(codes)) {
    console.log(`  ${pod}: ${code}  ->  http://localhost:5173/join/${code}`);
  }
}
