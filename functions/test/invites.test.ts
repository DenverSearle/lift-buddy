import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_ATTEMPTS, WINDOW_MS } from "../src/invites/rateLimit";
import { handleRedeemInvite, handleValidateInvite, type CallRequest, type InviteDoc } from "../src/invites/redeem";

// Requires the Firestore emulator: run via `npm test` from the project root.
const PROJECT = "demo-lift-buddy";
const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMULATOR) throw new Error("FIRESTORE_EMULATOR_HOST is not set. Run `npm test` from the project root.");

if (getApps().length === 0) initializeApp({ projectId: PROJECT });
const db = getFirestore();

const NOW = Date.UTC(2027, 0, 15, 8, 0, 0);
const DAY = 86_400_000;
const CODE = "VPHS-G8-7X2MPQ";
const WRONG = "VPHS-G8-ZZZZZZ";
const G9_CODE = "VPHS-G9-ABCDEF";

let seq = 0;

async function seed(invite: Partial<InviteDoc> = {}, codeId = "code-1") {
  await db.doc("pods/pod-g8").set({ schoolName: "Victoria Park High School", podName: "Grade 8", slug: "victoria-park-high-g8", adminUids: ["admin-1"], createdAt: Timestamp.fromMillis(0) });
  await db.doc("pods/pod-g9").set({ schoolName: "Victoria Park High School", podName: "Grade 9", slug: "victoria-park-high-g9", adminUids: ["admin-2"], createdAt: Timestamp.fromMillis(0) });
  await db.doc(`invites/${codeId}`).set({
    code: CODE,
    podId: "pod-g8",
    type: "pod",
    createdBy: "admin-1",
    maxUses: 25,
    usedCount: 0,
    expiresAt: Timestamp.fromMillis(NOW + 30 * DAY),
    revokedAt: null,
    pinnedPhone: null,
    ...invite,
  });
}

function anonReq(code: unknown, ip = "198.51.100.1"): CallRequest {
  return { data: { code }, rawRequest: { ip } };
}

interface Who {
  uid?: string;
  phone?: string | null;
  google?: boolean;
  ip?: string;
}

function userReq(code: unknown, who: Who = {}): CallRequest {
  const n = seq++;
  const uid = who.uid ?? `user-${n}`;
  const phone = who.phone === undefined ? `+2782${String(1_000_000 + n).padStart(7, "0")}` : who.phone;
  const identities: Record<string, unknown> = who.google === false ? {} : { "google.com": [`g-${uid}`] };
  if (phone) identities.phone = [phone];
  return {
    data: { code },
    auth: { uid, token: { name: `Parent ${uid}`, ...(phone ? { phone_number: phone } : {}), firebase: { identities } } },
    rawRequest: { ip: who.ip ?? "198.51.100.1" },
  };
}

async function expectError(p: Promise<unknown>, code: string, reason?: string) {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err, "expected the call to fail").toBeDefined();
  const e = err as { code?: string; details?: { reason?: string } };
  expect(e.code).toBe(code);
  if (reason) expect(e.details?.reason).toBe(reason);
}

const invite = async (id = "code-1") => (await db.doc(`invites/${id}`).get()).data() as InviteDoc;
const memberCount = async () => (await db.collectionGroup("members").count().get()).data().count;
const memberDoc = (podId: string, uid: string) => db.doc(`pods/${podId}/members/${uid}`);

beforeEach(async () => {
  const res = await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  expect(res.ok).toBe(true);
});

describe("validateInvite", () => {
  it("returns the pod name for an active code without consuming a use", async () => {
    await seed();
    await expect(handleValidateInvite(db, anonReq(CODE), NOW)).resolves.toEqual({
      schoolName: "Victoria Park High School",
      podName: "Grade 8",
    });
    expect((await invite()).usedCount).toBe(0);
  });

  it("is forgiving about case and spaces", async () => {
    await seed();
    await expect(handleValidateInvite(db, anonReq(" vphs-g8-7x2 mpq "), NOW)).resolves.toMatchObject({ podName: "Grade 8" });
  });

  it("rejects malformed and unknown codes", async () => {
    await seed();
    await expectError(handleValidateInvite(db, anonReq("hello"), NOW), "invalid-argument", "malformed");
    await expectError(handleValidateInvite(db, { data: null, rawRequest: { ip: "1.1.1.1" } }, NOW), "invalid-argument", "malformed");
    await expectError(handleValidateInvite(db, anonReq(WRONG), NOW), "not-found", "not-found");
  });

  it("rejects revoked, expired and exhausted codes", async () => {
    await seed({ revokedAt: Timestamp.fromMillis(NOW - DAY) }, "c-revoked");
    await expectError(handleValidateInvite(db, anonReq(CODE), NOW), "failed-precondition", "revoked");

    await db.doc("invites/c-revoked").delete();
    await seed({ expiresAt: Timestamp.fromMillis(NOW - 1) }, "c-expired");
    await expectError(handleValidateInvite(db, anonReq(CODE), NOW), "failed-precondition", "expired");

    await db.doc("invites/c-expired").delete();
    await seed({ maxUses: 3, usedCount: 3 }, "c-full");
    await expectError(handleValidateInvite(db, anonReq(CODE), NOW), "failed-precondition", "exhausted");
  });
});

describe("redeemInvite: caller checks", () => {
  it("requires sign-in", async () => {
    await seed();
    await expectError(handleRedeemInvite(db, anonReq(CODE), NOW), "unauthenticated");
  });

  it("requires a Google identity", async () => {
    await seed();
    await expectError(handleRedeemInvite(db, userReq(CODE, { google: false }), NOW), "failed-precondition", "google-required");
  });

  it("requires a verified phone number (OTP before membership)", async () => {
    await seed();
    await expectError(handleRedeemInvite(db, userReq(CODE, { phone: null }), NOW), "failed-precondition", "phone-not-verified");
    expect(await memberCount()).toBe(0);
  });
});

describe("redeemInvite: redemption", () => {
  it("creates the membership with chain of custody and increments usedCount", async () => {
    await seed({ usedCount: 4 });
    const req = userReq(CODE, { uid: "parent-1", phone: "+27821234567" });
    await expect(handleRedeemInvite(db, req, NOW)).resolves.toEqual({ podId: "pod-g8", alreadyMember: false });

    const m = (await memberDoc("pod-g8", "parent-1").get()).data()!;
    expect(m).toEqual({
      uid: "parent-1",
      displayName: "Parent parent-1",
      invitedBy: "admin-1",
      viaCode: "code-1",
      areaLabel: null,
      location: null,
      car: null,
      children: [],
      consentAt: null,
      consentVersion: null,
      joinedAt: Timestamp.fromMillis(NOW),
      lastConfirmedAt: Timestamp.fromMillis(NOW),
    });
    expect(m).not.toHaveProperty("phone");

    const contact = (await db.doc("memberContacts/parent-1").get()).data();
    expect(contact).toEqual({ phone: "+27821234567" });

    const inv = await invite();
    expect(inv.usedCount).toBe(5);
    expect(inv.exhaustedAt).toBeUndefined();
  });

  it("is idempotent for an existing member of the same pod", async () => {
    await seed({ maxUses: 1 });
    const who = { uid: "parent-1", phone: "+27821234567" };
    await handleRedeemInvite(db, userReq(CODE, who), NOW);
    // Retry after the code filled up with this user's own redemption.
    await expect(handleRedeemInvite(db, userReq(CODE, who), NOW)).resolves.toEqual({ podId: "pod-g8", alreadyMember: true });
    expect((await invite()).usedCount).toBe(1);
  });

  it("is idempotent under a double-tap (same user, simultaneous calls)", async () => {
    await seed();
    const who = { uid: "parent-1", phone: "+27821234567" };
    const results = await Promise.all([1, 2, 3].map(() => handleRedeemInvite(db, userReq(CODE, who), NOW)));
    expect(results.filter((r) => !r.alreadyMember)).toHaveLength(1);
    expect((await invite()).usedCount).toBe(1);
    expect(await memberCount()).toBe(1);
  });

  it("lets a parent join a second pod, keeping their profile, consent and per-pod chain of custody", async () => {
    await seed();
    await seed({ code: G9_CODE, podId: "pod-g9", createdBy: "admin-2" }, "code-9");
    const who = { uid: "parent-1", phone: "+27821234567" };
    await handleRedeemInvite(db, userReq(CODE, who), NOW);
    const profile = {
      displayName: "Sam Parent",
      areaLabel: "Walmer",
      location: { lat: -33.98, lng: 25.58 },
      car: { make: "VW", model: "Polo", colour: "Red", plate: "CA 1" },
      children: [{ grade: "8" }, { grade: "9" }],
      consentAt: Timestamp.fromMillis(NOW + 1000),
      consentVersion: "privacy-v1",
    };
    await memberDoc("pod-g8", "parent-1").update(profile);

    const later = NOW + DAY;
    await expect(handleRedeemInvite(db, userReq(G9_CODE, who), later)).resolves.toEqual({ podId: "pod-g9", alreadyMember: false });

    const g9 = (await memberDoc("pod-g9", "parent-1").get()).data()!;
    expect(g9).toEqual({
      uid: "parent-1",
      ...profile,
      invitedBy: "admin-2",
      viaCode: "code-9",
      joinedAt: Timestamp.fromMillis(later),
      lastConfirmedAt: Timestamp.fromMillis(later),
    });
    // The first membership is untouched.
    expect((await memberDoc("pod-g8", "parent-1").get()).get("viaCode")).toBe("code-1");
    expect(await memberCount()).toBe(2);
    expect((await invite("code-1")).usedCount).toBe(1);
    expect((await invite("code-9")).usedCount).toBe(1);
  });

  it.each([
    ["revoked", { revokedAt: Timestamp.fromMillis(NOW - DAY) }],
    ["expired", { expiresAt: Timestamp.fromMillis(NOW) }],
    ["exhausted", { maxUses: 25, usedCount: 25 }],
  ] as const)("refuses a %s code and creates nothing", async (reason, overrides) => {
    await seed(overrides);
    await expectError(handleRedeemInvite(db, userReq(CODE), NOW), "failed-precondition", reason);
    expect(await memberCount()).toBe(0);
  });

  it("copies the parent's listing into a new pod, and doesn't invent one", async () => {
    await seed();
    await seed({ code: G9_CODE, podId: "pod-g9", createdBy: "admin-2" }, "code-9");
    const withListing = { uid: "parent-1", phone: "+27821234567" };
    const without = { uid: "parent-2", phone: "+27827654321" };
    await handleRedeemInvite(db, userReq(CODE, withListing), NOW);
    await handleRedeemInvite(db, userReq(CODE, without), NOW);
    const posted = {
      uid: "parent-1",
      type: "offering",
      period: "am",
      days: ["mon", "wed"],
      seats: 2,
      note: "Leaving Walmer around 06:50",
      status: "paused",
    };
    await db.doc("pods/pod-g8/listings/parent-1").set({ ...posted, updatedAt: Timestamp.fromMillis(NOW) });

    const later = NOW + DAY;
    await handleRedeemInvite(db, userReq(G9_CODE, withListing), later);
    await handleRedeemInvite(db, userReq(G9_CODE, without), later);

    expect((await db.doc("pods/pod-g9/listings/parent-1").get()).data()).toEqual({ ...posted, updatedAt: Timestamp.fromMillis(later) });
    expect((await db.doc("pods/pod-g9/listings/parent-2").get()).exists).toBe(false);
  });

  it("refuses unknown codes", async () => {
    await seed();
    await expectError(handleRedeemInvite(db, userReq(WRONG), NOW), "not-found", "not-found");
    expect(await memberCount()).toBe(0);
  });

  it("enforces a pinned phone number", async () => {
    await seed({ type: "personal", maxUses: 1, pinnedPhone: "+27829999999" });
    await expectError(handleRedeemInvite(db, userReq(CODE, { phone: "+27821111111" }), NOW), "permission-denied", "phone-mismatch");
    expect(await memberCount()).toBe(0);
    await expect(handleRedeemInvite(db, userReq(CODE, { phone: "+27829999999" }), NOW)).resolves.toMatchObject({ alreadyMember: false });
  });

  it("marks the code exhausted when the last use is taken", async () => {
    await seed({ maxUses: 2, usedCount: 1 });
    await handleRedeemInvite(db, userReq(CODE), NOW);
    const inv = await invite();
    expect(inv.usedCount).toBe(2);
    expect(inv.exhaustedAt?.toMillis()).toBe(NOW);
    await expectError(handleRedeemInvite(db, userReq(CODE), NOW), "failed-precondition", "exhausted");
  });

  it("lets exactly one of several simultaneous parents take the last slot", async () => {
    await seed({ maxUses: 5, usedCount: 4 });
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => handleRedeemInvite(db, userReq(CODE, { ip: `203.0.113.${i}` }), NOW)),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    for (const f of failed) expect(f.reason.details?.reason).toBe("exhausted");
    expect((await invite()).usedCount).toBe(5);
    expect(await memberCount()).toBe(1);
  });

  it("never over-fills a cap under concurrent load", async () => {
    await seed({ maxUses: 3, usedCount: 0 });
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => handleRedeemInvite(db, userReq(CODE, { ip: `203.0.113.${i}` }), NOW)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect((await invite()).usedCount).toBe(3);
    expect(await memberCount()).toBe(3);
  });
});

describe("rate limiting", () => {
  it(`locks a device out after ${MAX_ATTEMPTS} wrong codes, even for a valid code`, async () => {
    await seed();
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await expectError(handleValidateInvite(db, anonReq(WRONG), NOW + i), "not-found");
    }
    await expectError(handleValidateInvite(db, anonReq(CODE), NOW + 10), "resource-exhausted", "rate-limited");
    // Other devices are unaffected.
    await expect(handleValidateInvite(db, anonReq(CODE, "198.51.100.99"), NOW + 10)).resolves.toBeDefined();
  });

  it("lifts the lockout after the hour", async () => {
    await seed();
    for (let i = 0; i < MAX_ATTEMPTS; i++) await expectError(handleValidateInvite(db, anonReq(WRONG), NOW), "not-found");
    await expectError(handleValidateInvite(db, anonReq(CODE), NOW + WINDOW_MS - 1), "resource-exhausted");
    await expect(handleValidateInvite(db, anonReq(CODE), NOW + WINDOW_MS)).resolves.toBeDefined();
  });

  it("doesn't count successful attempts (parents sharing an IP don't lock each other out)", async () => {
    await seed();
    for (let i = 0; i < MAX_ATTEMPTS * 2; i++) {
      await handleValidateInvite(db, anonReq(CODE), NOW);
      await handleRedeemInvite(db, userReq(CODE), NOW);
    }
    expect(await memberCount()).toBe(MAX_ATTEMPTS * 2);
  });

  it("caps a parallel burst of guesses at the limit", async () => {
    await seed();
    const results = await Promise.allSettled(
      Array.from({ length: 15 }, (_, i) => handleValidateInvite(db, anonReq(`VPHS-G8-ZZZZZ${"23456789ABCDEFG"[i]}`), NOW)),
    );
    const reasons = results.map((r) => (r.status === "rejected" ? r.reason.details?.reason : "ok"));
    expect(reasons.filter((r) => r === "not-found")).toHaveLength(MAX_ATTEMPTS);
    expect(reasons.filter((r) => r === "rate-limited")).toHaveLength(15 - MAX_ATTEMPTS);
  });

  it("limits a signed-in user across IPs", async () => {
    await seed();
    const who = { uid: "roamer", phone: "+27825555555" };
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await expectError(handleRedeemInvite(db, userReq(WRONG, { ...who, ip: `192.0.2.${i}` }), NOW), "not-found");
    }
    await expectError(handleRedeemInvite(db, userReq(CODE, { ...who, ip: "192.0.2.200" }), NOW), "resource-exhausted");
  });

  it("shares the device budget between validate and redeem", async () => {
    await seed();
    for (let i = 0; i < MAX_ATTEMPTS; i++) await expectError(handleValidateInvite(db, anonReq(WRONG), NOW), "not-found");
    await expectError(handleRedeemInvite(db, userReq(CODE), NOW), "resource-exhausted");
  });

  it("doesn't count repeat joins or non-guess failures", async () => {
    await seed();
    const who = { uid: "parent-9", phone: "+27826666666" };
    for (let i = 0; i < MAX_ATTEMPTS + 2; i++) {
      await expect(handleRedeemInvite(db, userReq(CODE, who), NOW)).resolves.toMatchObject({ podId: "pod-g8" });
      await expectError(handleRedeemInvite(db, userReq(CODE, { google: false }), NOW), "failed-precondition", "google-required");
      await expectError(handleRedeemInvite(db, userReq(CODE, { phone: null }), NOW), "failed-precondition", "phone-not-verified");
    }
  });
});
