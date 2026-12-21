import { expect, test, type Page } from "@playwright/test";
import { offset, type LatLng } from "../src/profile/geo";
import { adminDb, completeProfile, createPod, joinNewParent, seedParent, type SeedListing } from "./helpers";

const HOME = { lat: -33.9712, lng: 25.5861 };

/** Join a fresh pod as a new parent and finish the profile. Returns where the app stored them. */
async function joinAndSetUp(page: Page, code: string, podId: string, name: string) {
  const { uid } = await joinNewParent(page, code, name);
  await page.getByRole("button", { name: "Continue" }).click();
  await completeProfile(page, { pin: HOME, suburb: "Walmer" });
  const me = (await adminDb().doc(`pods/${podId}/members/${uid}`).get()).data()!.location as LatLng;
  // Other parents are placed relative to the stored (jittered) point, so distances are exact.
  const at = (km: number) => offset(me, 45, km * 1000);
  return { uid, at };
}

const names = (page: Page) => page.getByRole("list", { name: "Parents" }).getByRole("heading");
const card = (page: Page, name: string) => page.getByRole("listitem", { name });

test("the directory lists pod parents nearest first, and filters them", async ({ page }) => {
  const pod = await createPod("Grade 10");
  const { uid, at } = await joinAndSetUp(page, pod.code, pod.podId, "Mia Directory");

  // My own listing stays out of the list.
  await adminDb().doc(`pods/${pod.podId}/listings/${uid}`).set({
    uid, type: "looking", period: "am", days: ["mon"], seats: null, note: "", status: "active", updatedAt: new Date(),
  });
  await seedParent(pod.podId, {
    name: "Thandi Near", location: at(1), area: "Walmer",
    listing: { type: "offering", period: "am", days: ["mon", "wed", "fri"], seats: 3 },
  });
  await seedParent(pod.podId, {
    name: "Lerato Both", location: at(3), area: "Mill Park", grades: ["10", "8"],
    listing: { type: "both", period: "both", days: ["mon", "tue", "wed", "thu"], seats: 2 },
  });
  await seedParent(pod.podId, {
    name: "Pieter Far", location: at(6), area: "Other area",
    listing: { type: "looking", period: "pm", days: ["tue", "thu"], seats: null },
  });
  // Nearest, but paused: shown last as a backup.
  await seedParent(pod.podId, {
    name: "Pat Paused", location: at(0.5),
    listing: { type: "offering", period: "am", days: ["mon"], seats: 1, status: "paused" },
  });
  // No listing yet: not shown.
  await seedParent(pod.podId, { name: "Nick No-Listing", location: at(0.2) });
  // Another pod's parent: never shown, however close.
  const other = await createPod("Grade 11");
  await seedParent(other.podId, {
    name: "Olga Other-Pod", location: at(0.3),
    listing: { type: "offering", period: "am", days: ["mon"], seats: 1 },
  });

  await page.reload();
  await expect(page.getByTestId("directory-pods")).toHaveText("From your Grade 10 pod");
  await expect(page.getByTestId("directory-count")).toHaveText("4 parents");
  await expect(names(page)).toHaveText(["Thandi Near", "Lerato Both", "Pieter Far", "Pat Paused"]);

  const thandi = card(page, "Thandi Near");
  await expect(thandi).toContainText("Walmer · ±1.0 km · Grade 8");
  await expect(thandi).toContainText("Offering a lift");
  await expect(thandi).toContainText("3 seats free");
  await expect(thandi).toContainText("Mornings · Mon, Wed, Fri");
  await expect(card(page, "Lerato Both")).toContainText("Mill Park · ±3.0 km · Grades 8 and 10");
  await expect(card(page, "Lerato Both")).toContainText("Mornings and afternoons · Mon, Tue, Wed, Thu");
  const pieter = card(page, "Pieter Far");
  await expect(pieter).toContainText("±6.0 km · Grade 8");
  await expect(pieter).not.toContainText("Other area");
  await expect(pieter).not.toContainText("seat");
  await expect(card(page, "Pat Paused")).toContainText("Paused");
  await expect(card(page, "Pat Paused")).toContainText("±0.5 km");

  // Phone numbers never reach the page (SPEC §5.7).
  await expect(page.locator("body")).not.toContainText("+27");

  // Filters: offering includes "both" and paused parents who offer.
  await page.getByRole("radio", { name: "Offering" }).check();
  await expect(page).toHaveURL(/type=offering/);
  await expect(names(page)).toHaveText(["Thandi Near", "Lerato Both", "Pat Paused"]);
  await page.getByRole("radio", { name: "Afternoons" }).check();
  await expect(names(page)).toHaveText(["Lerato Both"]);
  await expect(page.getByTestId("directory-count")).toHaveText("1 parent");

  // Filters live in the URL, so they survive a reload.
  await page.reload();
  await expect(page.getByRole("radio", { name: "Afternoons" })).toBeChecked();
  await expect(names(page)).toHaveText(["Lerato Both"]);

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(names(page)).toHaveCount(4);
  await expect(page.getByRole("radio", { name: "Everyone" })).toBeChecked();

  // Days match any overlap.
  await page.getByRole("button", { name: "Tuesday" }).click();
  await expect(names(page)).toHaveText(["Lerato Both", "Pieter Far"]);
  await page.getByRole("button", { name: "Tuesday" }).click();
  await page.getByRole("button", { name: "Friday" }).click();
  await page.getByRole("radio", { name: "Looking" }).check();
  await expect(page.getByText("No parents match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(names(page)).toHaveCount(4);
});

test("a parent in two pods sees both, with shared parents once", async ({ page }) => {
  const a = await createPod("Grade 10");
  const b = await createPod("Grade 12");
  const { at } = await joinAndSetUp(page, a.code, a.podId, "Sipho Two-Pods");
  await page.goto(`/join/${b.code}`);
  await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  const shared = { name: "Anna Both-Pods", location: at(2), listing: { type: "offering", period: "am", days: ["mon"], seats: 2 } satisfies SeedListing };
  const sharedUid = await seedParent(a.podId, shared);
  await seedParent(b.podId, { ...shared, uid: sharedUid });
  await seedParent(b.podId, {
    name: "Ben Only-B", location: at(1),
    listing: { type: "looking", period: "pm", days: ["fri"], seats: null },
  });

  await page.reload();
  await expect(page.getByTestId("directory-pods")).toHaveText("From your Grade 10 and Grade 12 pods");
  await expect(names(page)).toHaveText(["Ben Only-B", "Anna Both-Pods"]);
});

test("an empty pod says so, and the prompt to post grows after two days", async ({ page }) => {
  const pod = await createPod("Grade 11");
  const { uid } = await joinAndSetUp(page, pod.code, pod.podId, "Early Parent");

  await expect(page.getByTestId("directory-empty")).toContainText("No other parents have posted their lift times yet");
  // Browsing first is fine: only a quiet line to begin with.
  const mine = page.getByTestId("my-listing");
  await expect(mine).toContainText("Just looking for now?");
  await expect(mine.getByRole("link", { name: "Post your lift times" })).toBeVisible();

  const threeDaysAgo = new Date(Date.now() - 3 * 86_400_000);
  await adminDb().doc(`pods/${pod.podId}/members/${uid}`).update({ joinedAt: threeDaysAgo });
  await page.reload();
  await expect(mine).toContainText("Post your lift times so parents nearby can see whether they fit with theirs.");
  await mine.getByRole("link", { name: "Post your lift times" }).click();
  await expect(page.getByRole("heading", { name: "Post your lift times" })).toBeVisible();
});
