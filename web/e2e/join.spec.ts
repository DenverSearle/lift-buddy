import { expect, test } from "@playwright/test";
import { adminDb, CODES, completeProfile, createPod, freshAccount, freshPhone, googleSignIn, joinNewParent, uidForPhone, verifyPhone } from "./helpers";

test("a new parent joins from a WhatsApp link, comes back later, and joins a second grade", async ({ page }) => {
  const parent = freshAccount("Thandi Parent");
  const phone = freshPhone();

  // §5.1: the code from the link is checked before sign-in and the pod is shown back.
  await page.goto(`/join/${CODES.g8}`);
  await expect(page.getByTestId("pod-line")).toHaveText("Victoria Park High School — Grade 8");

  // §5.2: Google sign-in.
  await googleSignIn(page, page.getByRole("button", { name: "Continue with Google" }), parent);

  // §5.3: verify the WhatsApp number, then membership is created.
  await verifyPhone(page, phone);
  await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();

  const db = adminDb();
  const uid = await uidForPhone(phone.e164);
  const member = (await db.doc(`pods/pod-g8/members/${uid}`).get()).data();
  expect(member).toMatchObject({
    uid,
    displayName: "Thandi Parent",
    invitedBy: "seed-admin",
    viaCode: "dev-pod-g8",
    children: [],
  });
  expect(member).not.toHaveProperty("phone");

  // New members go on to profile setup (§5.4) before reaching the app.
  await page.getByRole("button", { name: "Continue" }).click();
  await completeProfile(page, { pin: { lat: -33.975, lng: 25.59 } });
  await expect(page.getByTestId("directory-pods")).toHaveText("From your Grade 8 pod");

  // The session survives a reload.
  await page.reload();
  await expect(page.getByTestId("member-home")).toBeVisible();

  // Returning user: sign out, sign back in, straight to the app with no code.
  await page.getByRole("button", { name: "Sign out" }).click();
  await googleSignIn(page, page.getByRole("button", { name: "Sign in with Google" }), parent, true);
  await expect(page.getByTestId("directory-pods")).toHaveText("From your Grade 8 pod");

  // A second grade's pod: already signed in and verified, so no Google or OTP step.
  await page.goto(`/join/${CODES.g9}`);
  await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
  await expect(page.getByTestId("pod-line")).toHaveText("Victoria Park High School — Grade 9");
  expect((await db.doc(`pods/pod-g9/members/${uid}`).get()).get("viaCode")).toBe("dev-pod-g9");
  // The profile came along with the new membership, so no second setup.
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("directory-pods")).toHaveText("From your Grade 8 and Grade 9 pods");

  // Opening the same pod's link again is harmless.
  await page.goto(`/join/${CODES.g8}`);
  await expect(page.getByRole("heading", { name: "You're already in" })).toBeVisible();
});

test("the join screen links to the terms and privacy notice, which say what Lift Buddy is", async ({ page }) => {
  await page.goto(`/join/${CODES.g8}`);
  await page.getByRole("main").getByRole("link", { name: "terms" }).click();
  await expect(page.getByRole("heading", { name: "Terms of use" })).toBeVisible();
  await expect(page.getByText(/doesn.t check anyone.s identity, driving licence, insurance/)).toBeVisible();
  await expect(page.getByText(/isn.t a transport service/)).toBeVisible();

  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Who is responsible" })).toBeVisible();
  await expect(page.getByText(/We keep each child.s grade and nothing else/)).toBeVisible();
  await expect(page.getByRole("link", { name: "inforegulator.org.za" })).toBeVisible();
});

test("a wrong code fails before sign-in", async ({ page }) => {
  await page.goto("/join");
  await page.getByLabel("Invite code").fill("VPHS-G8-ZZZZZZ");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toHaveText(/couldn't find that code/);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);

  await page.getByLabel("Invite code").fill("hello");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toHaveText(/doesn't look like a Lift Buddy code/);
});

test("a signed-in parent without a pod is sent to the code screen", async ({ page }) => {
  await page.goto("/");
  await googleSignIn(page, page.getByRole("button", { name: "Sign in with Google" }), freshAccount("No Pod"));
  await expect(page.getByRole("heading", { name: "You're not in a pod yet" })).toBeVisible();
  await page.getByRole("link", { name: "Enter an invite code" }).click();
  await page.getByLabel("Invite code").fill(CODES.g8);
  await page.getByRole("button", { name: "Continue" }).click();
  // Already signed in: goes straight to phone verification.
  await expect(page.getByRole("heading", { name: "Your WhatsApp number" })).toBeVisible();
});

test("a number already linked to another Google account is refused", async ({ browser }) => {
  const phone = freshPhone();

  const first = await browser.newPage();
  await first.goto(`/join/${CODES.g8}`);
  await googleSignIn(first, first.getByRole("button", { name: "Continue with Google" }), freshAccount("First Parent"));
  await verifyPhone(first, phone);
  await expect(first.getByRole("heading", { name: "You're in" })).toBeVisible();

  const second = await (await browser.newContext()).newPage();
  await second.goto(`/join/${CODES.g8}`);
  await googleSignIn(second, second.getByRole("button", { name: "Continue with Google" }), freshAccount("Second Parent"));
  await expect(second.getByRole("heading", { name: "Your WhatsApp number" })).toBeVisible();
  await second.getByLabel("WhatsApp number").fill(phone.typed);
  await second.getByRole("button", { name: "Send code" }).click();
  // Depending on the backend, the clash shows up when sending or when confirming.
  const alert = second.getByRole("alert");
  const otp = second.getByLabel("6-digit code");
  await expect(alert.or(otp)).toBeVisible();
  if (await otp.isVisible()) {
    const res = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/demo-lift-buddy/verificationCodes`);
    const codes = ((await res.json()) as { verificationCodes: { phoneNumber: string; code: string }[] }).verificationCodes;
    await otp.fill(codes.filter((c) => c.phoneNumber === phone.e164).at(-1)!.code);
    await second.getByRole("button", { name: "Confirm" }).click();
  }
  await expect(alert).toHaveText(/already linked to a different Google account/);
  await expect(second.getByRole("heading", { name: "You're in" })).toHaveCount(0);
});

test("a remembered sign-in whose account is gone starts sign-in again instead of getting stuck", async ({ page }) => {
  const first = await createPod("Grade 6");
  const second = await createPod("Grade 5");
  await joinNewParent(page, first.code, "Gone Parent");

  // What an emulator restart does in dev (and account deletion in production):
  // the browser still remembers the sign-in, but the account no longer exists.
  const wipe = await fetch("http://127.0.0.1:9099/emulator/v1/projects/demo-lift-buddy/accounts", { method: "DELETE" });
  expect(wipe.ok).toBe(true);

  // Come back hours later: the cached token has expired, so Firebase tries to
  // renew it, the renewal is refused, and (unlike a fresh token) Firebase
  // keeps the dead sign-in. This is what got stuck on "Joining…".
  await page.clock.install({ time: Date.now() + 2 * 3600_000 });
  await page.goto(`/join/${second.code}`);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Joining…" })).toHaveCount(0);

  // And the flow works from there.
  await page.clock.setSystemTime(Date.now());
  const phone = freshPhone();
  await googleSignIn(page, page.getByRole("button", { name: "Continue with Google" }), freshAccount("Back Again"));
  await verifyPhone(page, phone);
  await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
  const uid = await uidForPhone(phone.e164);
  expect((await adminDb().doc(`pods/${second.podId}/members/${uid}`).get()).exists).toBe(true);
});

test("if the pod lookup can't reach the server, the app says so instead of sending a member back to the code screen", async ({ page }) => {
  const pod = await createPod("Grade 12");
  await joinNewParent(page, pod.code, "Patchy Signal");

  // The database becomes unreachable (it was, in a real browser, after the emulators restarted).
  await page.route(/127\.0\.0\.1:8080/, (r) => r.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "We couldn't reach Lift Buddy" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("You're not in a pod yet")).toHaveCount(0);

  // Still down: trying again says so.
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("alert")).toHaveText("Still can't connect. Try again in a moment.", { timeout: 30_000 });

  // Back online: carry on to profile setup.
  await page.unroute(/127\.0\.0\.1:8080/);
  await expect(async () => {
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
});
