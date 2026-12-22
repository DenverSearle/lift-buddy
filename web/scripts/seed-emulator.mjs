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
      codePrefix: `VPHS-G${grade}`,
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
      createdAt: Timestamp.fromMillis(now),
      expiresAt: Timestamp.fromMillis(now + 30 * 86_400_000),
      revokedAt: null,
      pinnedPhone: null,
    });
  }
  return DEV_CODES;
}

// Made-up parents for local dev only (not used by the tests), so the
// directory has something to show. Points sit around the school.
const DEMO_PARENTS = [
  ["Thandi Mokoena", "Walmer", [-33.9705, 25.5872], ["8"], { type: "offering", period: "am", days: ["mon", "wed", "fri"], seats: 3, note: "Leaving Walmer around 06:50." }],
  ["Lerato Dlamini", "Mill Park", [-33.9612, 25.5803], ["8", "10"], { type: "both", period: "both", days: ["mon", "tue", "wed", "thu", "fri"], seats: 2, note: "" }],
  ["Pieter van Wyk", "Lorraine", [-33.9951, 25.5389], ["8"], { type: "looking", period: "pm", days: ["tue", "thu"], seats: null, note: "Sport on Tuesdays and Thursdays." }],
  ["Ayesha Patel", "Framesby", [-33.9534, 25.5397], ["8"], { type: "offering", period: "pm", days: ["mon", "tue"], seats: 1, note: "" }],
  ["Johan Botha", "Summerstrand", [-34.0021, 25.6602], ["8"], { type: "looking", period: "am", days: ["wed"], seats: null, note: "" }],
  ["Pat Naidoo", "Walmer", [-33.9801, 25.5905], ["8"], { type: "offering", period: "am", days: ["mon"], seats: 1, note: "Our club is full for now.", status: "paused" }],
  ["Sam Newcomer", "Newton Park", [-33.9489, 25.5652], ["8"], null],
];

export async function seedDemoParents(podId = "pod-g8") {
  const db = getFirestore();
  const now = Timestamp.now();
  for (const [i, [name, area, [lat, lng], grades, listing]] of DEMO_PARENTS.entries()) {
    const uid = `demo-parent-${i + 1}`;
    await db.doc(`pods/${podId}/members/${uid}`).set({
      uid,
      displayName: name,
      areaLabel: area,
      location: { lat, lng },
      car: { make: "Toyota", model: "Corolla", colour: "White", plate: "DEMO" },
      children: grades.map((grade) => ({ grade })),
      invitedBy: "seed-admin",
      viaCode: `dev-${podId}`,
      joinedAt: now,
      lastConfirmedAt: now,
      consentAt: now,
      consentVersion: "demo",
    });
    // Deliberately impossible numbers (+27 0…): WhatsApp says "invalid" instead of
    // opening a chat with a real person.
    await db.doc(`memberContacts/${uid}`).set({ phone: `+2700000010${i + 1}` });
    if (listing) {
      await db.doc(`pods/${podId}/listings/${uid}`).set({ uid, status: "active", ...listing, updatedAt: now });
    }
  }
  return DEMO_PARENTS.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const codes = await seedEmulator();
  const demo = await seedDemoParents();
  console.log(`Added ${demo} sample parents to pod-g8.`);
  console.log("Seeded emulator. Dev invite codes:");
  for (const [pod, code] of Object.entries(codes)) {
    console.log(`  ${pod}: ${code}  ->  http://localhost:5173/join/${code}`);
  }
}
