import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import {
  handleCreatePodCode,
  handleListPodAdmin,
  handleRemoveMember,
  handleRevokePodCode,
  limitsOf,
} from "../src/admin/podAdmin";
import { normalizeCode } from "../src/invites/code";
import { handleRedeemInvite, type CallRequest, type InviteDoc } from "../src/invites/redeem";

// Requires the Firestore emulator: run via `npm test` from the project root.
const PROJECT = "demo-lift-buddy";
const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMULATOR) throw new Error("FIRESTORE_EMULATOR_HOST is not set. Run `npm test` from the project root.");

if (getApps().length === 0) initializeApp({ projectId: PROJECT });
const db = getFirestore();

const NOW = Date.UTC(2027, 0, 15, 8, 0, 0);
const DAY = 86_400_000;

beforeEach(async () => {
  const res = await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  expect(res.ok).toBe(true);
  for (const [podId, grade] of [["pod-g8", "8"], ["pod-g9", "9"]]) {
    await db.doc(`pods/${podId}`).set({
      schoolName: "Victoria Park High School",
      podName: `Grade ${grade}`,
      slug: `victoria-park-high-g${grade}`,
      codePrefix: `VPHS-G${grade}`,
      adminUids: ["ada"],
      createdAt: Timestamp.fromMillis(0),
    });
  }
  await member("ada", "pod-g8");
  await member("ada", "pod-g9");
});

async function member(uid: string, podId: string, extra: Record<string, unknown> = {}) {
  await db.doc(`pods/${podId}/members/${uid}`).set({
    uid,
    displayName: `Parent ${uid}`,
    joinedAt: Timestamp.fromMillis(NOW),
    viaCode: null,
    ...extra,
  });
}

const req = (uid: string | null, data: unknown): CallRequest => ({
  data,
  ...(uid ? { auth: { uid, token: {} } } : {}),
});

async function reasonOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (err) {
    const e = err as { code?: string; details?: { reason?: string } };
    return `${e.code}/${e.details?.reason ?? ""}`;
  }
  return "ok";
}

const invite = async (id: string) => (await db.doc(`invites/${id}`).get()).data() as InviteDoc & { createdAt: Timestamp };

let phoneSeq = 0;

/** Join with a code the way a parent would (Google account, verified phone). */
function join(uid: string, code: string) {
  const phone = `+278255501${String(phoneSeq++).padStart(2, "0")}`;
  const token = { name: `Parent ${uid}`, phone_number: phone, firebase: { identities: { "google.com": [uid] } } };
  return handleRedeemInvite(db, { data: { code }, auth: { uid, token }, rawRequest: { ip: "10.0.0.1" } }, NOW);
}

describe("only admins", () => {
  it("refuses everyone who isn't an admin member of the pod", async () => {
    await member("ben", "pod-g8");
    // Started one at a time, as each is awaited.
    const calls = (uid: string | null, podId: string) => [
      () => handleListPodAdmin(db, req(uid, { podId }), NOW),
      () => handleCreatePodCode(db, req(uid, { podId }), NOW),
      () => handleRevokePodCode(db, req(uid, { podId, codeId: "x" }), NOW),
      () => handleRemoveMember(db, req(uid, { podId, uid: "ada" })),
    ];
    // A plain member.
    for (const call of calls("ben", "pod-g8")) expect(await reasonOf(call())).toBe("permission-denied/not-admin");
    // Signed out.
    for (const call of calls(null, "pod-g8")) expect(await reasonOf(call())).toBe("unauthenticated/");
    // Listed as admin but no longer a member.
    await db.doc("pods/pod-g9/members/ada").delete();
    for (const call of calls("ada", "pod-g9")) expect(await reasonOf(call())).toBe("permission-denied/not-admin");
    // A pod that doesn't exist; a malformed pod id.
    expect(await reasonOf(handleListPodAdmin(db, req("ada", { podId: "pod-nope" }), NOW))).toBe("permission-denied/not-admin");
    expect(await reasonOf(handleListPodAdmin(db, req("ada", { podId: "../x" }), NOW))).toBe("invalid-argument/bad-request");
    expect((await db.collection("invites").get()).size).toBe(0);
  });
});

describe("createPodCode", () => {
  it("makes a 25-use, 30-day code by default, in the pod's format", async () => {
    const { id, code } = await handleCreatePodCode(db, req("ada", { podId: "pod-g8" }), NOW);
    expect(code).toMatch(/^VPHS-G8-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/);
    expect(normalizeCode(code)).toBe(code);
    expect(await invite(id)).toEqual({
      code,
      podId: "pod-g8",
      type: "pod",
      createdBy: "ada",
      maxUses: 25,
      usedCount: 0,
      createdAt: Timestamp.fromMillis(NOW),
      expiresAt: Timestamp.fromMillis(NOW + 30 * DAY),
      revokedAt: null,
      pinnedPhone: null,
    });
  });

  it("takes only the limits on offer", async () => {
    const { id } = await handleCreatePodCode(db, req("ada", { podId: "pod-g8", maxUses: 100, days: 7 }), NOW);
    expect(await invite(id)).toMatchObject({ maxUses: 100, expiresAt: Timestamp.fromMillis(NOW + 7 * DAY) });
    for (const bad of [{ maxUses: 1000 }, { maxUses: "25" }, { days: 365 }, { days: 0 }]) {
      expect(await reasonOf(handleCreatePodCode(db, req("ada", { podId: "pod-g8", ...bad }), NOW))).toBe("invalid-argument/bad-settings");
    }
  });

  it("works out the prefix from older codes when the pod has none", async () => {
    await db.doc("pods/pod-g8").update({ codePrefix: null });
    await db.doc("invites/old").set({ code: "VPHS-G8-7X2MPQ", podId: "pod-g8" });
    expect((await handleCreatePodCode(db, req("ada", { podId: "pod-g8" }), NOW)).code).toMatch(/^VPHS-G8-/);
    await db.doc("pods/pod-g9").update({ codePrefix: null });
    expect(await reasonOf(handleCreatePodCode(db, req("ada", { podId: "pod-g9" }), NOW))).toBe("failed-precondition/no-prefix");
  });

  it("a parent can join with the new code, credited to the admin", async () => {
    const { id, code } = await handleCreatePodCode(db, req("ada", { podId: "pod-g8" }), NOW);
    await join("cara", code);
    const cara = (await db.doc("pods/pod-g8/members/cara").get()).data();
    expect(cara).toMatchObject({ invitedBy: "ada", viaCode: id });
  });
});

describe("listPodAdmin", () => {
  it("shows each code's status and who joined with it", async () => {
    const a = await handleCreatePodCode(db, req("ada", { podId: "pod-g8" }), NOW - 2 * DAY);
    const b = await handleCreatePodCode(db, req("ada", { podId: "pod-g8", days: 7 }), NOW - DAY);
    await join("cara", a.code);
    await join("dan", a.code);
    await join("eve", b.code);
    await handleRevokePodCode(db, req("ada", { podId: "pod-g8", codeId: b.id }), NOW);
    // Another pod's codes and members stay out of it.
    await handleCreatePodCode(db, req("ada", { podId: "pod-g9" }), NOW);
    await member("zed", "pod-g9");

    const out = await handleListPodAdmin(db, req("ada", { podId: "pod-g8" }), NOW);
    expect(out.podName).toBe("Grade 8");
    expect(out.codes.map((c) => [c.code, c.status, c.usedCount, c.maxUses])).toEqual([
      [b.code, "revoked", 1, 25],
      [a.code, "active", 2, 25],
    ]);
    const byUid = Object.fromEntries(out.members.map((m) => [m.uid, m]));
    expect(out.codes[1].joined.sort()).toEqual(["cara", "dan"]);
    expect(out.codes[0].joined).toEqual(["eve"]);
    expect(Object.keys(byUid).sort()).toEqual(["ada", "cara", "dan", "eve"]);
    expect(byUid.ada.isAdmin).toBe(true);
    expect(byUid.cara).toMatchObject({ name: "Parent cara", isAdmin: false, viaCode: a.id });
    // Codes themselves never reach anyone but admins: they're only in this response.
  });

  it("marks codes that are used up or expired", async () => {
    await db.doc("invites/full").set({ code: "VPHS-G8-AAAAAA", podId: "pod-g8", type: "pod", createdBy: "ada", maxUses: 25, usedCount: 25, createdAt: Timestamp.fromMillis(NOW - DAY), expiresAt: Timestamp.fromMillis(NOW + DAY), revokedAt: null, pinnedPhone: null });
    await db.doc("invites/old").set({ code: "VPHS-G8-BBBBBB", podId: "pod-g8", type: "pod", createdBy: "ada", maxUses: 25, usedCount: 3, createdAt: Timestamp.fromMillis(NOW - 40 * DAY), expiresAt: Timestamp.fromMillis(NOW - 10 * DAY), revokedAt: null, pinnedPhone: null });
    const out = await handleListPodAdmin(db, req("ada", { podId: "pod-g8" }), NOW);
    expect(out.codes.map((c) => [c.id, c.status])).toEqual([
      ["full", "used-up"],
      ["old", "expired"],
    ]);
  });
});

describe("revokePodCode", () => {
  it("stops new joins and leaves existing members alone", async () => {
    const { id, code } = await handleCreatePodCode(db, req("ada", { podId: "pod-g8" }), NOW);
    await join("cara", code);
    expect(await handleRevokePodCode(db, req("ada", { podId: "pod-g8", codeId: id }), NOW + 1000)).toEqual({ replacedBy: null });
    expect((await invite(id)).revokedAt).toEqual(Timestamp.fromMillis(NOW + 1000));
    expect(await reasonOf(join("dan", code))).toBe("failed-precondition/revoked");
    expect((await db.doc("pods/pod-g8/members/cara").get()).exists).toBe(true);
    // Revoking twice keeps the first time.
    await handleRevokePodCode(db, req("ada", { podId: "pod-g8", codeId: id }), NOW + 5000);
    expect((await invite(id)).revokedAt).toEqual(Timestamp.fromMillis(NOW + 1000));
  });

  it("replace revokes and makes a new code with the same limits", async () => {
    const old = await handleCreatePodCode(db, req("ada", { podId: "pod-g8", maxUses: 50, days: 7 }), NOW - DAY);
    const { replacedBy } = await handleRevokePodCode(db, req("ada", { podId: "pod-g8", codeId: old.id, replace: true }), NOW);
    expect(replacedBy!.code).toMatch(/^VPHS-G8-/);
    expect(replacedBy!.code).not.toBe(old.code);
    expect((await invite(old.id)).revokedAt).toEqual(Timestamp.fromMillis(NOW));
    expect(await invite(replacedBy!.id)).toMatchObject({
      maxUses: 50,
      usedCount: 0,
      revokedAt: null,
      createdAt: Timestamp.fromMillis(NOW),
      expiresAt: Timestamp.fromMillis(NOW + 7 * DAY),
    });
    await join("cara", replacedBy!.code);
  });

  it("replacing a used-up code leaves it marked used up", async () => {
    await db.doc("invites/full").set({ code: "VPHS-G8-AAAAAA", podId: "pod-g8", type: "pod", createdBy: "ada", maxUses: 25, usedCount: 25, createdAt: Timestamp.fromMillis(NOW - DAY), expiresAt: Timestamp.fromMillis(NOW + 29 * DAY), revokedAt: null, pinnedPhone: null });
    const { replacedBy } = await handleRevokePodCode(db, req("ada", { podId: "pod-g8", codeId: "full", replace: true }), NOW);
    expect((await invite("full")).revokedAt).toBeNull();
    const out = await handleListPodAdmin(db, req("ada", { podId: "pod-g8" }), NOW);
    expect(out.codes.map((c) => [c.id, c.status])).toEqual([
      [replacedBy!.id, "active"],
      ["full", "used-up"],
    ]);
  });

  it("can't touch another pod's code", async () => {
    await db.doc("pods/pod-g9").update({ adminUids: ["bob"] });
    await member("bob", "pod-g9");
    const theirs = await handleCreatePodCode(db, req("bob", { podId: "pod-g9" }), NOW);
    // Ada admins Grade 8 only now; naming Grade 8 doesn't reach a Grade 9 code.
    expect(await reasonOf(handleRevokePodCode(db, req("ada", { podId: "pod-g8", codeId: theirs.id }), NOW))).toBe("not-found/no-code");
    expect((await invite(theirs.id)).revokedAt).toBeNull();
  });

  it("limitsOf snaps to the offered choices", () => {
    const at = (days: number, maxUses: number) =>
      ({ maxUses, createdAt: Timestamp.fromMillis(0), expiresAt: Timestamp.fromMillis(days * DAY) }) as InviteDoc & { createdAt: Timestamp };
    expect(limitsOf(at(7, 25))).toEqual({ maxUses: 25, days: 7 });
    expect(limitsOf(at(30, 100))).toEqual({ maxUses: 100, days: 30 });
    expect(limitsOf(at(1, 3))).toEqual({ maxUses: 25, days: 7 });
  });
});

describe("removeMember", () => {
  it("removes membership and listing in this pod only", async () => {
    const { id, code } = await handleCreatePodCode(db, req("ada", { podId: "pod-g8" }), NOW);
    await join("cara", code);
    await member("cara", "pod-g9");
    await db.doc("pods/pod-g8/listings/cara").set({ uid: "cara" });
    await db.doc("pods/pod-g9/listings/cara").set({ uid: "cara" });

    expect(await handleRemoveMember(db, req("ada", { podId: "pod-g8", uid: "cara" }))).toEqual({ viaCode: id });
    expect((await db.doc("pods/pod-g8/members/cara").get()).exists).toBe(false);
    expect((await db.doc("pods/pod-g8/listings/cara").get()).exists).toBe(false);
    // Grade 9 untouched, number kept for it.
    expect((await db.doc("pods/pod-g9/members/cara").get()).exists).toBe(true);
    expect((await db.doc("pods/pod-g9/listings/cara").get()).exists).toBe(true);
    expect((await db.doc("memberContacts/cara").get()).exists).toBe(true);
  });

  it("drops the stored number when it was their last pod", async () => {
    const { code } = await handleCreatePodCode(db, req("ada", { podId: "pod-g8" }), NOW);
    await join("cara", code);
    expect((await db.doc("memberContacts/cara").get()).exists).toBe(true);
    await handleRemoveMember(db, req("ada", { podId: "pod-g8", uid: "cara" }));
    expect((await db.doc("memberContacts/cara").get()).exists).toBe(false);
  });

  it("refuses self, other admins and non-members", async () => {
    await db.doc("pods/pod-g8").update({ adminUids: ["ada", "bob"] });
    await member("bob", "pod-g8");
    expect(await reasonOf(handleRemoveMember(db, req("ada", { podId: "pod-g8", uid: "ada" })))).toBe("failed-precondition/self");
    expect(await reasonOf(handleRemoveMember(db, req("ada", { podId: "pod-g8", uid: "bob" })))).toBe("failed-precondition/admin");
    expect(await reasonOf(handleRemoveMember(db, req("ada", { podId: "pod-g8", uid: "nobody" })))).toBe("not-found/not-member");
    expect((await db.doc("pods/pod-g8/members/bob").get()).exists).toBe(true);
  });
});
