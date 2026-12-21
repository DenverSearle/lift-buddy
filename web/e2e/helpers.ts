import { expect, type Locator, type Page } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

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
