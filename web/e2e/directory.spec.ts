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
  await expect(thandi).toContainText("Walmer · ±1 km · Grade 8");
  await expect(thandi).toContainText("Offering · 3 seats");
  await expect(thandi).not.toContainText("Looking");
  // Initials, coloured by what they need; the role is also always in words.
  await expect(thandi.locator(".avatar")).toHaveText("TN");
  // AM / PM pills beside the name, matching the "when" line.
  await expect(thandi.getByTestId("period-pills")).toHaveText("AM");
  await expect(card(page, "Lerato Both").getByTestId("period-pills")).toHaveText("AMPM");
  await expect(card(page, "Pieter Far").getByTestId("period-pills")).toHaveText("PM");
  await expect(thandi.locator(".avatar")).toHaveClass(/role-offering/);
  await expect(card(page, "Lerato Both")).toContainText("Offering · 2 seats");
  await expect(card(page, "Lerato Both")).toContainText("Looking");
  await expect(card(page, "Lerato Both").locator(".avatar")).toHaveClass(/role-both/);
  await expect(card(page, "Pieter Far").locator(".avatar")).toHaveClass(/role-looking/);
  await expect(card(page, "Pat Paused").locator(".avatar")).toHaveClass(/role-paused/);
  await expect(thandi).toContainText("Mornings · Mon, Wed, Fri");
  await expect(card(page, "Lerato Both")).toContainText("Mill Park · ±3 km · Grades 8 and 10");
  await expect(card(page, "Lerato Both")).toContainText("Mornings and afternoons · Mon, Tue, Wed, Thu");
  const pieter = card(page, "Pieter Far");
  await expect(pieter).toContainText("±6 km · Grade 8");
  await expect(pieter).not.toContainText("Other area");
  await expect(pieter).not.toContainText("seat");
  await expect(card(page, "Pat Paused")).toContainText("Paused");
  await expect(card(page, "Pat Paused")).toContainText("±0.5 km");

  // Phone numbers never reach the page (SPEC §5.7).
  await expect(page.locator("body")).not.toContainText("+27");

  // Each "Show" choice says how many it would give.
  const show = page.getByRole("group", { name: "Show" });
  await expect(show).toContainText("Everyone 4");
  await expect(show).toContainText("Offering 3");
  await expect(show).toContainText("Looking 2");

  // Filters: offering includes "both" and paused parents who offer.
  await page.getByRole("radio", { name: "Offering" }).check();
  await expect(page).toHaveURL(/type=offering/);
  await expect(names(page)).toHaveText(["Thandi Near", "Lerato Both", "Pat Paused"]);
  await page.getByRole("radio", { name: "Afternoons" }).check();
  await expect(names(page)).toHaveText(["Lerato Both"]);
  await expect(page.getByTestId("directory-count")).toHaveText("1 parent");
  // Counts follow the other filters.
  await expect(show).toContainText("Everyone 2");
  await expect(show).toContainText("Offering 1");
  await expect(show).toContainText("Looking 2");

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

test("the map view shows parents as areas, loads only when opened, and taps find who's there", async ({ page }) => {
  // The map's code must not load until someone asks for it (SPEC §3.1).
  const mapRequests: string[] = [];
  page.on("request", (r) => /DirectoryMap/.test(r.url()) && mapRequests.push(r.url()));

  const pod = await createPod("Grade 10");
  const { at } = await joinAndSetUp(page, pod.code, pod.podId, "Mia Map");
  await seedParent(pod.podId, { name: "Thandi Near", location: at(1), listing: { type: "offering", period: "am", days: ["mon"], seats: 2 } });
  // 200 m from Thandi: their circles overlap.
  await seedParent(pod.podId, { name: "Lerato Close", location: at(1.2), listing: { type: "looking", period: "am", days: ["tue"], seats: null } });
  await seedParent(pod.podId, { name: "Pieter Far", location: at(6), listing: { type: "looking", period: "pm", days: ["thu"], seats: null } });
  await seedParent(pod.podId, { name: "Pat Paused", location: at(3), listing: { type: "offering", period: "pm", days: ["mon"], seats: 1, status: "paused" } });
  await page.reload();
  await expect(names(page)).toHaveCount(4);
  expect(mapRequests).toEqual([]);

  const viewAs = page.getByRole("group", { name: "View as" });
  await viewAs.getByRole("radio", { name: "Map" }).check();
  await expect(page).toHaveURL(/view=map/);
  const map = page.getByTestId("directory-map");
  // One initials badge per parent, except where they'd overlap: Thandi and Lerato share one.
  const badges = map.getByRole("button");
  await expect(badges).toHaveCount(3);
  await expect(map.getByRole("button", { name: "Pat Paused (paused)" })).toBeVisible();
  await expect(map.getByRole("button", { name: "Pieter Far" })).toHaveText("PF");
  const pair = map.getByRole("button", { name: "2 parents: Thandi Near, Lerato Close" });
  await expect(pair).toHaveText("2");
  expect(mapRequests.length).toBeGreaterThan(0);
  // No list while the map shows, and no exact homes: areas only.
  await expect(page.getByRole("list", { name: "Parents" })).toHaveCount(0);

  // Tap beside a badge, inside its shaded area: everyone whose area covers that spot.
  const tapArea = async (name: string) => {
    const badge = map.getByRole("button", { name });
    await badge.scrollIntoViewIfNeeded();
    const box = (await badge.boundingBox())!;
    await page.mouse.click(box.x + box.width * 1.25, box.y + box.height / 2);
  };
  const here = page.getByTestId("map-pick");
  await tapArea("2 parents: Thandi Near, Lerato Close");
  await expect(here).toContainText("2 parents here");
  // Nearest the tapped spot first, so the order depends on where the tap lands.
  const hereNames = here.getByRole("list", { name: "Parents here" }).getByRole("heading");
  await expect(hereNames.filter({ hasText: "Thandi Near" })).toHaveCount(1);
  await expect(hereNames.filter({ hasText: "Lerato Close" })).toHaveCount(1);
  await tapArea("Pieter Far");
  await expect(here).toContainText("1 parent here");
  await expect(here.getByRole("listitem")).toHaveText(/Pieter Far/);
  // Tapping the merged badge lists exactly who's in it.
  await pair.click();
  await expect(here.getByRole("list", { name: "Parents here" }).getByRole("heading")).toHaveText(["Thandi Near", "Lerato Close"]);
  await map.getByRole("button", { name: "Pieter Far" }).click();
  await expect(here).toContainText("1 parent here");
  await expect(here.getByRole("listitem")).toHaveText(/Pieter Far/);

  // Keyboard works too.
  await map.getByRole("button", { name: "Pat Paused (paused)" }).focus();
  await page.keyboard.press("Enter");
  await expect(here.getByRole("listitem")).toHaveText(/Pat Paused/);

  // Filters apply to the map, and clear the old tap.
  await page.getByRole("group", { name: "When" }).getByRole("radio", { name: "Afternoons" }).check();
  await expect(badges).toHaveCount(2);
  await expect(here.getByRole("listitem")).toHaveCount(0);

  // Into a parent's details and back: still on the map, still filtered.
  await map.getByRole("button", { name: "Pieter Far" }).click();
  await here.getByRole("link", { name: "Pieter Far" }).click();
  await expect(page.getByTestId("parent-detail")).toBeVisible();
  await page.getByRole("link", { name: "← All parents" }).click();
  await expect(page).toHaveURL(/view=map/);
  await expect(page).toHaveURL(/period=pm/);
  await expect(badges).toHaveCount(2);

  await viewAs.getByRole("radio", { name: "List" }).check();
  await expect(names(page)).toHaveText(["Pieter Far", "Pat Paused"]); // active first, paused last
  await expect(page).not.toHaveURL(/view=map/);
});
