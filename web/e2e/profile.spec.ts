import { expect, test } from "@playwright/test";
import { Timestamp } from "firebase-admin/firestore";
import { distanceM, offset } from "../src/profile/geo";
import { PRIVACY_NOTICE_VERSION } from "../src/legal";
import { adminDb, CODES, completeProfile, joinNewParent, placePin } from "./helpers";

const HOME = { lat: -33.9712, lng: 25.5861 };

async function storedMember(podId: string, uid: string) {
  return (await adminDb().doc(`pods/${podId}/members/${uid}`).get()).data()!;
}

test("profile setup stores only a jittered location and records consent", async ({ page }) => {
  const { uid } = await joinNewParent(page, CODES.g8, "Pat Parent");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();

  // Name comes from Google; nothing else is filled in.
  await expect(page.getByLabel("Your name")).toHaveValue("Pat Parent");
  await expect(page.getByText("Only your general area is shown to other parents. Never your exact address.")).toBeVisible();

  // Saving an empty profile lists what's missing, consent included.
  await page.getByRole("button", { name: "Save and continue" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Move the map so the pin sits on your home.");
  await expect(alert).toContainText("Choose your suburb.");
  await expect(alert).toContainText("Choose a grade for each child.");
  await expect(alert).toContainText("privacy notice");

  // A half-entered car is caught too.
  await page.getByLabel("Make").fill("Toyota");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(alert).toContainText("make, model and colour");
  await page.getByLabel("Make").fill("");

  const before = Date.now();
  await completeProfile(page, {
    pin: HOME,
    suburb: "Mill Park",
    grades: ["8", "11"],
    car: { make: "Toyota", model: "Corolla", colour: "White", plate: "CA 123-456" },
  });
  await expect(page.getByTestId("member-home")).toContainText("Hi Pat Parent");

  const m = await storedMember("pod-g8", uid);
  expect(m).toMatchObject({
    displayName: "Pat Parent",
    areaLabel: "Mill Park",
    children: [{ grade: "8" }, { grade: "11" }],
    car: { make: "Toyota", model: "Corolla", colour: "White", plate: "CA 123-456" },
    consentVersion: PRIVACY_NOTICE_VERSION,
  });
  expect(Object.keys(m.location).sort()).toEqual(["lat", "lng"]);
  // Only the jittered point was saved: 250–500 m from the real pin (±2 m rounding).
  const d = distanceM(HOME, m.location);
  expect(d).toBeGreaterThanOrEqual(248);
  expect(d).toBeLessThanOrEqual(502);
  expect((m.consentAt as Timestamp).toMillis()).toBeGreaterThanOrEqual(before - 5000);
  expect((m.lastConfirmedAt as Timestamp).toMillis()).toBeGreaterThanOrEqual(before - 5000);
  const firstStored = m.location;

  // Editing: consent isn't asked again, and the map opens on the stored point.
  await page.getByRole("link", { name: "Edit your profile" }).click();
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await expect(page.getByText(/You agreed to the terms and privacy notice on/)).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByLabel("Latitude")).toHaveValue(String(firstStored.lat));

  // Re-placing the pin at home (or nearby) keeps the same stored point.
  await placePin(page, HOME);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("member-home")).toBeVisible();
  expect((await storedMember("pod-g8", uid)).location).toEqual(firstStored);

  // Saving without touching the map keeps it too.
  await page.getByRole("link", { name: "Edit your profile" }).click();
  await page.getByLabel("Your name").fill("Pat P");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("member-home")).toContainText("Hi Pat P");
  expect((await storedMember("pod-g8", uid)).location).toEqual(firstStored);

  // A real move produces a fresh jittered point near the new home.
  const newHome = offset(HOME, 200, 3000);
  await page.getByRole("link", { name: "Edit your profile" }).click();
  await placePin(page, newHome);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("member-home")).toBeVisible();
  const moved = (await storedMember("pod-g8", uid)).location;
  expect(moved).not.toEqual(firstStored);
  expect(distanceM(newHome, moved)).toBeGreaterThanOrEqual(248);
  expect(distanceM(newHome, moved)).toBeLessThanOrEqual(502);
});

test("a parent in two pods keeps one profile across both", async ({ page }) => {
  const { uid } = await joinNewParent(page, CODES.g8, "Sam Two-Pods");
  await page.getByRole("button", { name: "Continue" }).click();
  await completeProfile(page, { pin: HOME, grades: ["8", "9"] });

  await page.goto(`/join/${CODES.g9}`);
  await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("directory-pods")).toHaveText("From your Grade 8 and Grade 9 pods");

  await page.getByRole("link", { name: "Edit your profile" }).click();
  await page.getByLabel("Your name").fill("Sam T");
  await page.getByLabel("Suburb").selectOption("Walmer Heights");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("member-home")).toContainText("Hi Sam T");

  const [g8, g9] = await Promise.all([storedMember("pod-g8", uid), storedMember("pod-g9", uid)]);
  for (const m of [g8, g9]) expect(m).toMatchObject({ displayName: "Sam T", areaLabel: "Walmer Heights" });
  expect(g9.location).toEqual(g8.location);
  expect(g9.consentAt).toBeTruthy();
  // Each pod keeps its own chain of custody.
  expect([g8.viaCode, g9.viaCode]).toEqual(["dev-pod-g8", "dev-pod-g9"]);
});
