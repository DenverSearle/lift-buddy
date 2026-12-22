import { expect, test, type Page } from "@playwright/test";
import { adminDb, CODES, completeProfile, joinNewParent } from "./helpers";

const HOME = { lat: -33.9712, lng: 25.5861 };

async function listingDoc(podId: string, uid: string) {
  const snap = await adminDb().doc(`pods/${podId}/listings/${uid}`).get();
  return snap.exists ? snap.data()! : null;
}

const group = (page: Page, legend: string) => page.getByRole("group", { name: legend });

async function newMemberWithProfile(page: Page, name: string) {
  const parent = await joinNewParent(page, CODES.g8, name);
  await page.getByRole("button", { name: "Continue" }).click();
  await completeProfile(page, { pin: HOME, suburb: "Walmer" });
  return parent;
}

test("a parent posts their lift times and edits them", async ({ page }) => {
  const { uid } = await newMemberWithProfile(page, "Nomsa Parent");

  // No listing yet: the home screen offers to post one (browsing isn't gated).
  const summary = page.getByTestId("my-listing");
  await summary.getByRole("link", { name: "Post your lift times" }).click();
  await expect(page.getByRole("heading", { name: "Post your lift times" })).toBeVisible();
  await expect(page.getByLabel("Note")).toHaveAttribute("placeholder", "Leaving Walmer around 06:50, happy to detour slightly.");

  // Seats only appear when offering.
  await expect(page.getByText("Seats free")).toHaveCount(0);

  // Nothing chosen yet.
  await page.getByRole("button", { name: "Post listing" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("offering lifts, looking, or both");
  await expect(alert).toContainText("mornings, afternoons or both");
  await expect(alert).toContainText("at least one day");

  await group(page, "Are you offering lifts or looking for one?").getByRole("radio", { name: "Offering" }).check();
  await group(page, "When?").getByRole("radio", { name: "Mornings" }).check();
  for (const day of ["Monday", "Wednesday", "Friday"]) await page.getByRole("button", { name: day }).click();
  await expect(page.getByRole("button", { name: "Monday" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Tuesday" })).toHaveAttribute("aria-pressed", "false");

  await expect(page.getByTestId("seats")).toHaveText("1");
  await expect(page.getByRole("button", { name: "Fewer seats" })).toBeDisabled();
  await page.getByRole("button", { name: "More seats" }).click();
  await expect(page.getByTestId("seats")).toHaveText("2");

  // The note stops at 140 characters.
  await page.getByLabel("Note").fill("x".repeat(150));
  await expect(page.getByLabel("Note")).toHaveValue("x".repeat(140));
  await page.getByLabel("Note").fill("Leaving Walmer around 06:50, happy to detour slightly.");

  const before = Date.now();
  await page.getByRole("button", { name: "Post listing" }).click();
  await expect(summary).toContainText("Offering a lift");
  await expect(summary).toContainText("Mornings · Mon, Wed, Fri");
  await expect(summary).toContainText("2 seats free");

  const saved = (await listingDoc("pod-g8", uid))!;
  expect(saved).toMatchObject({
    uid,
    type: "offering",
    period: "am",
    days: ["mon", "wed", "fri"],
    seats: 2,
    note: "Leaving Walmer around 06:50, happy to detour slightly.",
    status: "active",
  });
  expect(saved.updatedAt.toMillis()).toBeGreaterThanOrEqual(before - 5000);

  // Edit: the form opens with what was saved.
  await summary.getByRole("link", { name: "Edit your listing" }).click();
  await expect(page.getByRole("heading", { name: "Your listing" })).toBeVisible();
  await expect(group(page, "Are you offering lifts or looking for one?").getByRole("radio", { name: "Offering" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Wednesday" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("seats")).toHaveText("2");

  // Switch to looking: seats disappear and aren't saved.
  await group(page, "Are you offering lifts or looking for one?").getByRole("radio", { name: "Looking" }).check();
  await expect(page.getByText("Seats free")).toHaveCount(0);
  await group(page, "When?").getByRole("radio", { name: "Afternoons" }).check();
  await page.getByRole("button", { name: "Monday" }).click(); // off
  await page.getByRole("button", { name: "Thursday" }).click(); // on
  await page.getByLabel("Note").fill("");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(summary).toContainText("Looking for a lift");
  await expect(summary).toContainText("Afternoons · Wed, Thu, Fri");
  await expect(summary).not.toContainText("seats free");

  expect(await listingDoc("pod-g8", uid)).toMatchObject({
    type: "looking",
    period: "pm",
    days: ["wed", "thu", "fri"],
    seats: null,
    note: "",
    status: "active",
  });
});

test("a parent in two pods posts once and it shows in both", async ({ page }) => {
  const { uid } = await newMemberWithProfile(page, "Johan Two-Pods");

  await page.getByRole("link", { name: "Post your lift times" }).click();
  await group(page, "Are you offering lifts or looking for one?").getByRole("radio", { name: "Both" }).check();
  await group(page, "When?").getByRole("radio", { name: "Both" }).check();
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) await page.getByRole("button", { name: day }).click();
  await page.getByRole("button", { name: "Post listing" }).click();
  await expect(page.getByTestId("my-listing")).toContainText("Mornings and afternoons · Weekdays");

  // Joining a second grade's pod brings the listing along.
  await page.goto(`/join/${CODES.g9}`);
  await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("directory-pods")).toHaveText("From your Grade 8 and Grade 9 pods");
  const g8 = (await listingDoc("pod-g8", uid))!;
  const g9 = (await listingDoc("pod-g9", uid))!;
  expect({ ...g9, updatedAt: null }).toEqual({ ...g8, updatedAt: null });

  // Editing updates both pods together.
  await page.getByRole("link", { name: "Edit your listing" }).click();
  await page.getByRole("button", { name: "More seats" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("my-listing")).toContainText("2 seats free");
  expect((await listingDoc("pod-g8", uid))!.seats).toBe(2);
  expect((await listingDoc("pod-g9", uid))!.seats).toBe(2);
});

test("a parent pauses and resumes, in every pod at once", async ({ page }) => {
  const { uid } = await newMemberWithProfile(page, "Pause Parent");
  const summary = page.getByTestId("my-listing");

  // A new listing has nothing to pause yet.
  await summary.getByRole("link", { name: "Post your lift times" }).click();
  await expect(page.getByTestId("pause-card")).toHaveCount(0);
  await group(page, "Are you offering lifts or looking for one?").getByRole("radio", { name: "Offering" }).check();
  await group(page, "When?").getByRole("radio", { name: "Mornings" }).check();
  await page.getByRole("button", { name: "Monday" }).click();
  await page.getByRole("button", { name: "Post listing" }).click();
  await expect(summary).toContainText("Offering a lift");

  // In two pods, so pausing has to reach both copies.
  await page.goto(`/join/${CODES.g9}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("directory-pods")).toHaveText("From your Grade 8 and Grade 9 pods");

  await summary.getByRole("link", { name: "Edit your listing" }).click();
  const card = page.getByTestId("pause-card");
  await expect(card.getByRole("heading")).toHaveText("Away, or your lift club is full?");
  await card.getByRole("button", { name: "Pause listing" }).click();
  await expect(card.getByRole("heading")).toHaveText("Your listing is paused");
  await expect(card.getByRole("status")).toHaveText("Listing paused.");
  for (const pod of ["pod-g8", "pod-g9"]) expect((await listingDoc(pod, uid))!.status).toBe("paused");

  // Other edits while paused keep it paused.
  await page.getByRole("button", { name: "More seats" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(summary).toContainText("Paused");
  await expect(summary).toContainText("Parents still see you, listed after everyone else.");
  for (const pod of ["pod-g8", "pod-g9"]) {
    expect(await listingDoc(pod, uid)).toMatchObject({ status: "paused", seats: 2, days: ["mon"] });
  }

  // One tap on the home screen brings it back, everywhere.
  await summary.getByRole("button", { name: "Resume listing" }).click();
  await expect(summary).toContainText("2 seats free");
  await expect(summary).not.toContainText("Paused");
  for (const pod of ["pod-g8", "pod-g9"]) expect((await listingDoc(pod, uid))!.status).toBe("active");
  const g8 = (await listingDoc("pod-g8", uid))!;
  const g9 = (await listingDoc("pod-g9", uid))!;
  expect(g9).toEqual(g8);

  // And the listing page can resume too.
  await summary.getByRole("link", { name: "Edit your listing" }).click();
  await card.getByRole("button", { name: "Pause listing" }).click();
  await card.getByRole("button", { name: "Resume listing" }).click();
  await expect(card.getByRole("heading")).toHaveText("Away, or your lift club is full?");
  await expect(card.getByRole("status")).toHaveText("Listing resumed.");
  for (const pod of ["pod-g8", "pod-g9"]) expect((await listingDoc(pod, uid))!.status).toBe("active");
});

test("listing needs a finished profile first", async ({ page }) => {
  await joinNewParent(page, CODES.g8, "Early Bird");
  await page.goto("/listing");
  await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
});
