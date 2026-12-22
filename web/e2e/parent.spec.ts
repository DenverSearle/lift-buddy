import { expect, test, type Page } from "@playwright/test";
import { offset, type LatLng } from "../src/profile/geo";
import { adminDb, completeProfile, createPod, joinNewParent, seedParent } from "./helpers";

const HOME = { lat: -33.9712, lng: 25.5861 };
const THANDI_PHONE = "+27825550199";

async function joinAndSetUp(page: Page, code: string, podId: string, name: string) {
  const { uid } = await joinNewParent(page, code, name);
  await page.getByRole("button", { name: "Continue" }).click();
  await completeProfile(page, { pin: HOME, suburb: "Walmer" });
  const me = (await adminDb().doc(`pods/${podId}/members/${uid}`).get()).data()!.location as LatLng;
  return { uid, at: (km: number) => offset(me, 45, km * 1000) };
}

async function eventsFrom(uid: string) {
  const snap = await adminDb().collection("contactEvents").where("fromUid", "==", uid).get();
  return snap.docs.map((d) => d.data());
}

/** Catch the hand-off to WhatsApp instead of leaving for the real site. */
async function catchWhatsApp(page: Page) {
  const urls: string[] = [];
  await page.route("https://wa.me/**", (route) => {
    urls.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: "<p>WhatsApp would open here</p>" });
  });
  return urls;
}

test("a parent opens another's details and messages them on WhatsApp", async ({ page }) => {
  const pod = await createPod("Grade 10");
  const { uid, at } = await joinAndSetUp(page, pod.code, pod.podId, "Mia Handoff");
  // My own listing: mornings, so the intro can mention shared morning runs.
  await adminDb().doc(`pods/${pod.podId}/listings/${uid}`).set({
    uid, type: "looking", period: "am", days: ["mon"], seats: null, note: "", status: "active", updatedAt: new Date(),
  });
  const thandi = await seedParent(pod.podId, {
    name: "Thandi Mokoena", location: at(1), area: "Walmer", phone: THANDI_PHONE,
    car: { make: "Toyota", model: "Corolla", colour: "Silver", plate: "CA 123-456" },
    listing: { type: "offering", period: "both", days: ["mon", "wed"], seats: 2, note: "Leaving Walmer around 06:50." },
  });
  const whatsApp = await catchWhatsApp(page);

  await page.reload();
  await page.getByRole("link", { name: "Thandi Mokoena" }).click();
  await expect(page).toHaveURL(new RegExp(`/parent/${thandi}$`));
  const detail = page.getByTestId("parent-detail");
  await expect(detail.getByRole("heading", { name: "Thandi Mokoena" })).toBeVisible();
  await expect(detail).toContainText("Walmer · ±1.0 km · Grade 8");
  await expect(detail).toContainText("Offering a lift");
  await expect(detail).toContainText("Mornings and afternoons · Mon, Wed");
  await expect(detail).toContainText("2 seats free");
  await expect(detail).toContainText("“Leaving Walmer around 06:50.”");
  await expect(detail).toContainText("Silver Toyota Corolla · CA 123-456");
  await expect(detail.getByRole("img", { name: "Map showing roughly where you and Thandi Mokoena live" })).toBeVisible();
  await expect(detail).not.toContainText("Paused");

  // Cancel: nothing is revealed or logged.
  await page.getByRole("button", { name: "Message on WhatsApp" }).click();
  const sheet = page.getByRole("dialog", { name: "Message Thandi on WhatsApp?" });
  await expect(sheet).toContainText("This opens WhatsApp and shares your name and number with Thandi. Continue?");
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();
  expect(await eventsFrom(uid)).toEqual([]);

  // The number is never on the page.
  const html = await page.content();
  expect(html).not.toContain("5550199");

  // Continue: a contactEvent is written and WhatsApp opens with the intro.
  await page.getByRole("button", { name: "Message on WhatsApp" }).click();
  await sheet.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("WhatsApp would open here")).toBeVisible();
  expect(whatsApp).toHaveLength(1);
  const link = new URL(whatsApp[0]);
  expect(link.pathname).toBe("/27825550199");
  expect(link.searchParams.get("text")).toBe(
    "Hi Thandi, I'm Mia Handoff — found you on Lift Buddy for Victoria Park High School. " +
      "We're both in Walmer and both do morning runs.",
  );
  const events = await eventsFrom(uid);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ fromUid: uid, toUid: thandi, podId: pod.podId });

  // Back in the app, the directory filters are where they were.
  await page.goBack();
  await expect(page.getByTestId("parent-detail")).toBeVisible();
  await page.getByRole("link", { name: "← All parents" }).click();
  await expect(page.getByTestId("member-home")).toBeVisible();
});

test("back from a parent keeps the directory's filters", async ({ page }) => {
  const pod = await createPod("Grade 11");
  const { at } = await joinAndSetUp(page, pod.code, pod.podId, "Filter Keeper");
  await seedParent(pod.podId, { name: "Ola Offering", location: at(1), listing: { type: "offering", period: "am", days: ["mon"], seats: 1 } });
  await seedParent(pod.podId, { name: "Lu Looking", location: at(2), listing: { type: "looking", period: "am", days: ["mon"], seats: null } });
  await page.reload();
  await page.getByRole("radio", { name: "Looking" }).check();
  await expect(page.getByRole("list", { name: "Parents" }).getByRole("heading")).toHaveText(["Lu Looking"]);
  await page.getByRole("link", { name: "Lu Looking" }).click();
  await page.getByRole("link", { name: "← All parents" }).click();
  await expect(page).toHaveURL(/type=looking/);
  await expect(page.getByRole("radio", { name: "Looking" })).toBeChecked();
  await expect(page.getByRole("list", { name: "Parents" }).getByRole("heading")).toHaveText(["Lu Looking"]);
});

test("paused parents can still be contacted; other pods' parents can't be opened", async ({ page }) => {
  const pod = await createPod("Grade 12");
  const { at } = await joinAndSetUp(page, pod.code, pod.podId, "Careful Parent");
  const paused = await seedParent(pod.podId, {
    name: "Pat Paused", location: at(1), phone: "+27825550177",
    listing: { type: "offering", period: "am", days: ["mon"], seats: 1, status: "paused" },
  });
  const other = await createPod("Grade 9");
  const stranger = await seedParent(other.podId, {
    name: "Sam Stranger", location: at(0.5), phone: "+27825550188",
    listing: { type: "offering", period: "am", days: ["mon"], seats: 1 },
  });

  await page.goto(`/parent/${paused}`);
  await expect(page.getByText("Pat has paused their listing")).toBeVisible();
  await expect(page.getByRole("button", { name: "Message on WhatsApp" })).toBeVisible();

  await page.goto(`/parent/${stranger}`);
  await expect(page.getByRole("heading", { name: "We couldn't find this parent" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Sam Stranger");
});

test("the parent who was contacted sees who got their number", async ({ page }) => {
  const pod = await createPod("Grade 10");
  const { uid, at } = await joinAndSetUp(page, pod.code, pod.podId, "Popular Parent");
  const nomsa = await seedParent(pod.podId, { name: "Nomsa Dube", location: at(1) });
  const old = await seedParent(pod.podId, { name: "Old Contact", location: at(2) });
  const db = adminDb();
  const day = 86_400_000;
  // Twice from Nomsa (shown once), and one too old to show.
  await db.collection("contactEvents").add({ fromUid: nomsa, toUid: uid, podId: pod.podId, createdAt: new Date(Date.now() - 3 * day) });
  await db.collection("contactEvents").add({ fromUid: nomsa, toUid: uid, podId: pod.podId, createdAt: new Date() });
  await db.collection("contactEvents").add({ fromUid: old, toUid: uid, podId: pod.podId, createdAt: new Date(Date.now() - 40 * day) });

  await page.reload();
  const panel = page.getByTestId("contacted-you");
  await expect(panel).toContainText("Recently in touch");
  await expect(panel.getByRole("listitem")).toHaveText(["Nomsa Dube · today"]);
});
