import { expect, test, type Browser, type Page } from "@playwright/test";
import { adminDb, completeProfile, createPod, joinNewParent, makeAdmin } from "./helpers";

const HOME = { lat: -33.9712, lng: 25.5861 };

/** Join with a code, finish the profile; optionally become the pod's admin. */
async function setUpParent(page: Page, code: string, name: string) {
  const joined = await joinNewParent(page, code, name);
  await page.getByRole("button", { name: "Continue" }).click();
  await completeProfile(page, { pin: HOME, suburb: "Walmer" });
  return joined;
}

/** A second parent in their own browser. */
async function otherParent(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

const codeCard = (page: Page, code: string) => page.getByRole("listitem", { name: code, exact: true });
const dialog = (page: Page) => page.getByRole("dialog");

async function invitesFor(podId: string) {
  const snap = await adminDb().collection("invites").where("podId", "==", podId).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })) as unknown as {
    id: string;
    code: string;
    maxUses: number;
    usedCount: number;
    revokedAt: unknown;
    createdBy: string;
  }[];
}

test("an admin makes, shares, replaces and revokes codes", async ({ page, browser }) => {
  const pod = await createPod("Grade 11");
  const ada = await setUpParent(page, pod.code, "Ada Admin");
  // Before becoming admin: no link, and the page says no.
  await expect(page.getByRole("link", { name: /invite codes/ })).toHaveCount(0);
  await makeAdmin(pod.podId, ada.uid);
  await page.reload();
  await page.getByRole("link", { name: "Manage Grade 11 invite codes" }).click();
  await expect(page.getByRole("heading", { name: "Grade 11 admin" })).toBeVisible();

  // The pod's first code: the admin joined with it, and it runs out tomorrow.
  const first = codeCard(page, pod.code);
  await expect(first).toContainText("1 of 25 joins used");
  await expect(first).toContainText("Expires tomorrow.");
  await expect(first.getByRole("list", { name: `Joined with ${pod.code}` })).toContainText("Ada Admin");
  await expect(first.getByRole("list", { name: `Joined with ${pod.code}` })).toContainText("You");

  // Make a new 50-use, 7-day code.
  await page.getByRole("group", { name: "How many parents can join with it?" }).getByRole("radio", { name: "50" }).check();
  await page.getByRole("group", { name: "How long does it work?" }).getByRole("radio", { name: "7 days" }).check();
  await page.getByRole("button", { name: "Make a new code" }).click();
  await expect(page.getByText("New code ready.")).toBeVisible();
  let invites = await invitesFor(pod.podId);
  const made = invites.find((i) => i.code !== pod.code)!;
  expect(made).toMatchObject({ maxUses: 50, usedCount: 0, revokedAt: null, createdBy: ada.uid });
  expect(made.code).toMatch(/^E2E-[A-Z0-9]+-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/);
  const card = codeCard(page, made.code);
  await expect(card).toContainText("0 of 50 joins used");
  await expect(card).not.toContainText("Expires");

  // Sharing: the WhatsApp message and the copied link both carry the join link.
  const link = `${new URL(page.url()).origin}/join/${made.code}`;
  const share = new URL((await card.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"))!);
  expect(share.origin + share.pathname).toBe("https://wa.me/");
  expect(share.searchParams.get("text")).toContain(`Grade 11 lift directory on Lift Buddy, to find parents nearby for lifts: ${link}`);
  expect(share.searchParams.get("text")).toContain(`Code: ${made.code}`);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await card.getByRole("button", { name: "Copy link" }).click();
  await expect(card.getByRole("status")).toHaveText("Link copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

  // Someone joins with it, and shows up right by its revoke button.
  const other = await otherParent(browser);
  const ben = await joinNewParent(other.page, made.code, "Ben Joiner");
  await page.reload();
  await expect(card).toContainText("1 of 50 joins used");
  await expect(card.getByRole("list", { name: `Joined with ${made.code}` })).toContainText("Ben Joiner");
  // Each code lists only the parents who used it.
  await expect(card.getByRole("list", { name: `Joined with ${made.code}` })).not.toContainText("Ada Admin");
  await expect(first.getByRole("list", { name: `Joined with ${pod.code}` })).not.toContainText("Ben Joiner");

  // It leaked: replace it in two taps.
  await card.getByRole("button", { name: "Replace code" }).click();
  await expect(dialog(page)).toContainText(`Replace ${made.code}?`);
  await dialog(page).getByRole("button", { name: "Replace code" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByText("New code ready.")).toBeVisible();
  invites = await invitesFor(pod.podId);
  const replacement = invites.find((i) => i.code !== pod.code && i.code !== made.code)!;
  expect(replacement).toMatchObject({ maxUses: 50, usedCount: 0, revokedAt: null });
  expect(invites.find((i) => i.id === made.id)!.revokedAt).not.toBeNull();
  await expect(codeCard(page, replacement.code)).toContainText("0 of 50 joins used");

  // The old one is history now, still showing who joined with it.
  await page.getByText("Older codes (1)").click();
  const old = codeCard(page, made.code);
  await expect(old).toContainText("Revoked");
  await expect(old).toContainText("Ben Joiner");
  await expect(old.getByRole("button", { name: "Replace code" })).toHaveCount(0);
  // Ben is still in; nobody new gets in with it.
  expect((await adminDb().doc(`pods/${pod.podId}/members/${ben.uid}`).get()).exists).toBe(true);
  const late = await otherParent(browser);
  await late.page.goto(`/join/${made.code}`);
  await expect(late.page.getByText("This code is no longer active")).toBeVisible();

  // Revoke the first code outright (cancel once first).
  await first.getByRole("button", { name: "Revoke" }).click();
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(dialog(page)).toBeHidden();
  expect((await invitesFor(pod.podId)).find((i) => i.code === pod.code)!.revokedAt).toBeNull();
  await first.getByRole("button", { name: "Revoke" }).click();
  await expect(dialog(page)).toContainText("Parents who already joined stay in the pod.");
  await dialog(page).getByRole("button", { name: "Revoke code" }).click();
  await expect(page.getByTestId("admin-notice")).toHaveText(`${pod.code} was revoked. Parents who joined with it stay in the pod.`);
  await expect(page.getByText("Older codes (2)")).toBeVisible();
  await expect(page.getByRole("list", { name: "Current codes" }).getByRole("listitem", { name: /^E2E-/ })).toHaveCount(1);

  await other.context.close();
  await late.context.close();
});

test("an admin removes a parent, who loses access to that pod", async ({ page, browser }) => {
  const pod = await createPod("Grade 12");
  const ada = await setUpParent(page, pod.code, "Ada Admin");
  await makeAdmin(pod.podId, ada.uid);

  const other = await otherParent(browser);
  const cleo = await setUpParent(other.page, pod.code, "Cleo Leaker");
  await expect(other.page.getByTestId("member-home")).toBeVisible();

  await page.goto(`/admin/${pod.podId}`);
  const card = codeCard(page, pod.code);
  await expect(card).toContainText("2 of 25 joins used");
  // Admins can't be removed here; ordinary parents can.
  await expect(card.getByRole("button", { name: "Remove Ada Admin" })).toHaveCount(0);
  await card.getByRole("button", { name: "Remove Cleo Leaker" }).click();
  await expect(dialog(page)).toContainText("Remove Cleo Leaker from Grade 12?");
  await expect(dialog(page)).toContainText("Their other pods aren't affected.");
  await dialog(page).getByRole("button", { name: "Remove" }).click();

  // The code she used still works, so the page offers to replace it.
  const notice = page.getByTestId("admin-notice");
  await expect(notice).toContainText(`Cleo Leaker was removed from Grade 12. They joined with ${pod.code}, which still works.`);
  await expect(card.getByRole("list", { name: `Joined with ${pod.code}` })).not.toContainText("Cleo Leaker");
  expect((await adminDb().doc(`pods/${pod.podId}/members/${cleo.uid}`).get()).exists).toBe(false);
  expect((await adminDb().doc(`memberContacts/${cleo.uid}`).get()).exists).toBe(false);

  await notice.getByRole("button", { name: `Replace ${pod.code}` }).click();
  await dialog(page).getByRole("button", { name: "Replace code" }).click();
  await expect(page.getByText("New code ready.")).toBeVisible();
  expect((await invitesFor(pod.podId)).find((i) => i.code === pod.code)!.revokedAt).not.toBeNull();

  // Cleo is out: her app has no pod left.
  await other.page.reload();
  await expect(other.page.getByRole("heading", { name: "You're not in a pod yet" })).toBeVisible();
  await other.context.close();
});

test("parents who aren't admins can't open the admin page", async ({ page }) => {
  const pod = await createPod("Grade 7");
  await setUpParent(page, pod.code, "Plain Parent");
  await expect(page.getByTestId("member-home")).toBeVisible();
  await expect(page.getByRole("link", { name: /invite codes/ })).toHaveCount(0);
  await page.goto(`/admin/${pod.podId}`);
  await expect(page.getByRole("heading", { name: "This page is for pod admins" })).toBeVisible();
  await expect(page.getByText(pod.code)).toHaveCount(0);
});
