import { expect, type Locator, type Page } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";

export const CODES = { g8: "VPHS-G8-7X2MPQ", g9: "VPHS-G9-4K7RTW" };

export function adminDb() {
  if (getApps().length === 0) initializeApp({ projectId: "demo-lift-buddy" });
  return getFirestore();
}

let n = Date.now() % 10_000_000;
/** A fresh SA mobile number per call, typed the way a parent would. */
export function freshPhone() {
  const digits = String(n++).padStart(7, "0").slice(-7);
  return { typed: `082 ${digits.slice(0, 3)} ${digits.slice(3)}`, e164: `+2782${digits}` };
}

export function freshAccount(name: string) {
  return { email: `${name.toLowerCase().replace(/\W+/g, ".")}.${Date.now()}@example.com`, name };
}

/** Complete the Auth emulator's fake Google sign-in popup. */
export async function googleSignIn(page: Page, trigger: Locator, account: { email: string; name?: string }, existing = false) {
  const [popup] = await Promise.all([page.waitForEvent("popup"), trigger.click()]);
  await popup.waitForLoadState();
  if (existing) {
    await popup.getByText(account.email).click();
  } else {
    await popup.getByText("Add new account").click();
    await popup.locator("#email-input").fill(account.email);
    if (account.name) await popup.locator("#display-name-input").fill(account.name);
    await popup.getByText("Sign in with Google.com").click();
  }
  if (!popup.isClosed()) await popup.waitForEvent("close");
}

/** Read the SMS code the Auth emulator "sent" to a number. */
export async function smsCodeFor(e164: string): Promise<string> {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  let code: string | undefined;
  await expect
    .poll(async () => {
      const res = await fetch(`http://${host}/emulator/v1/projects/demo-lift-buddy/verificationCodes`);
      const body = (await res.json()) as { verificationCodes?: { phoneNumber: string; code: string }[] };
      code = body.verificationCodes?.filter((c) => c.phoneNumber === e164).at(-1)?.code;
      return code;
    })
    .toBeTruthy();
  return code!;
}

export async function verifyPhone(page: Page, phone: { typed: string; e164: string }) {
  await expect(page.getByRole("heading", { name: "Your WhatsApp number" })).toBeVisible();
  await expect(page.getByLabel("Country code")).toHaveValue("+27");
  await page.getByLabel("WhatsApp number").fill(phone.typed);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await page.getByLabel("6-digit code").fill(await smsCodeFor(phone.e164));
  await page.getByRole("button", { name: "Confirm" }).click();
}

export async function uidForPhone(e164: string): Promise<string> {
  const snap = await adminDb().collection("memberContacts").where("phone", "==", e164).get();
  expect(snap.size).toBe(1);
  return snap.docs[0].id;
}

/** A brand-new parent joins a pod through the full code → Google → OTP flow. */
export async function joinNewParent(page: Page, code: string, name: string) {
  const account = freshAccount(name);
  const phone = freshPhone();
  await page.goto(`/join/${code}`);
  await googleSignIn(page, page.getByRole("button", { name: "Continue with Google" }), account);
  await verifyPhone(page, phone);
  await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
  return { account, phone, uid: await uidForPhone(phone.e164) };
}

export interface ProfileInput {
  pin: { lat: number; lng: number };
  suburb?: string;
  grades?: string[];
  car?: { make: string; model: string; colour: string; plate: string };
}

/** Place the pin with the dev picker (no Maps key in tests). */
export async function placePin(page: Page, pin: { lat: number; lng: number }) {
  await page.getByLabel("Latitude").fill(String(pin.lat));
  await page.getByLabel("Longitude").fill(String(pin.lng));
}

export async function completeProfile(page: Page, input: ProfileInput) {
  await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
  await placePin(page, input.pin);
  await page.getByLabel("Suburb").selectOption(input.suburb ?? "Walmer");
  const grades = input.grades ?? ["8"];
  for (const [i, g] of grades.entries()) {
    if (i > 0) await page.getByRole("button", { name: "Add another child" }).click();
    await page.getByLabel(`Child ${i + 1}`, { exact: true }).selectOption(g);
  }
  if (input.car) {
    await page.getByLabel("Make").fill(input.car.make);
    await page.getByLabel("Model").fill(input.car.model);
    await page.getByLabel("Colour").fill(input.car.colour);
    await page.getByLabel("Number plate").fill(input.car.plate);
  }
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByTestId("member-home")).toBeVisible();
}

const TAIL = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
let podSeq = 0;

/** A brand-new pod with its own invite code, so a test sees only the parents it seeds. */
export async function createPod(podName: string) {
  const db = adminDb();
  const id = `${Date.now().toString(36)}${podSeq++}`.toUpperCase().slice(-8);
  const tail = Array.from({ length: 6 }, () => TAIL[Math.floor(Math.random() * TAIL.length)]).join("");
  const podId = `pod-e2e-${id.toLowerCase()}`;
  const code = `E2E-${id}-${tail}`;
  await db.doc(`pods/${podId}`).set({
    schoolName: "Victoria Park High School",
    podName,
    slug: podId,
    codePrefix: `E2E-${id}`,
    adminUids: ["seed-admin"],
    createdAt: Timestamp.now(),
  });
  await db.doc(`invites/${podId}`).set({
    code,
    podId,
    type: "pod",
    createdBy: "seed-admin",
    maxUses: 25,
    usedCount: 0,
    createdAt: Timestamp.now(),
    expiresAt: Timestamp.fromMillis(Date.now() + 86_400_000),
    revokedAt: null,
    pinnedPhone: null,
  });
  return { podId, code };
}

/** What `npm run make-admin` does, for a parent who's already a member. */
export async function makeAdmin(podId: string, uid: string) {
  await adminDb().doc(`pods/${podId}`).update({ adminUids: FieldValue.arrayUnion(uid) });
}

export interface SeedListing {
  type: "offering" | "looking" | "both";
  period: "am" | "pm" | "both";
  days: string[];
  seats: number | null;
  status?: "active" | "paused";
  note?: string;
}

/** Put another parent (profile done, optionally with a listing) straight into a pod. */
export async function seedParent(
  podId: string,
  p: {
    uid?: string;
    name: string;
    location: { lat: number; lng: number };
    area?: string;
    grades?: string[];
    listing?: SeedListing;
    /** E.164; stored in memberContacts like a real join would. */
    phone?: string;
    car?: { make: string; model: string; colour: string; plate: string };
  },
) {
  const db = adminDb();
  const uid = p.uid ?? `seed-${p.name.toLowerCase().replace(/\W+/g, "-")}-${Date.now()}`;
  const now = Timestamp.now();
  await db.doc(`pods/${podId}/members/${uid}`).set({
    uid,
    displayName: p.name,
    areaLabel: p.area ?? "Walmer",
    location: p.location,
    car: p.car ?? null,
    children: (p.grades ?? ["8"]).map((grade) => ({ grade })),
    invitedBy: "seed-admin",
    viaCode: podId,
    joinedAt: now,
    lastConfirmedAt: now,
    consentAt: now,
    consentVersion: "e2e",
  });
  if (p.phone) await db.doc(`memberContacts/${uid}`).set({ phone: p.phone });
  if (p.listing) {
    await db.doc(`pods/${podId}/listings/${uid}`).set({
      uid,
      note: "",
      status: "active",
      ...p.listing,
      updatedAt: now,
    });
  }
  return uid;
}
