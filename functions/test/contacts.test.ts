import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import { handleRevealContact, REVEAL_LIMIT } from "../src/contacts/reveal";
import type { CallRequest } from "../src/invites/redeem";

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
});

/** A member of each listed pod, with a number in memberContacts. */
async function parent(uid: string, pods: string[], opts: { consent?: boolean; phone?: string | null } = {}) {
  for (const podId of pods) {
    await db.doc(`pods/${podId}/members/${uid}`).set({
      uid,
      displayName: `Parent ${uid}`,
      consentAt: opts.consent === false ? null : Timestamp.fromMillis(0),
    });
  }
  if (opts.phone !== null) await db.doc(`memberContacts/${uid}`).set({ phone: opts.phone ?? `+2782000${uid.length}${uid.charCodeAt(0)}`.slice(0, 12) });
}

const req = (fromUid: string | null, data: unknown): CallRequest => ({
  data,
  ...(fromUid ? { auth: { uid: fromUid, token: {} } } : {}),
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

const events = async () => (await db.collection("contactEvents").get()).docs.map((d) => d.data());

describe("revealContact", () => {
  it("returns a pod member's number and logs who asked", async () => {
    await parent("amy", ["pod-g8"]);
    await parent("ben", ["pod-g8"], { phone: "+27825550101" });

    expect(await handleRevealContact(db, req("amy", { toUid: "ben" }), NOW)).toEqual({ phone: "+27825550101" });
    expect(await events()).toEqual([
      { fromUid: "amy", toUid: "ben", podId: "pod-g8", createdAt: Timestamp.fromMillis(NOW) },
    ]);
  });

  it("logs every reveal, including repeats", async () => {
    await parent("amy", ["pod-g8"]);
    await parent("ben", ["pod-g8"]);
    await handleRevealContact(db, req("amy", { toUid: "ben" }), NOW);
    await handleRevealContact(db, req("amy", { toUid: "ben" }), NOW + 1000);
    expect(await events()).toHaveLength(2);
  });

  it("never reveals across pods", async () => {
    await parent("amy", ["pod-g8"]);
    await parent("cat", ["pod-g9"]);
    expect(await reasonOf(handleRevealContact(db, req("amy", { toUid: "cat" }), NOW))).toBe("permission-denied/not-same-pod");
    // Not a member of anything at all.
    expect(await reasonOf(handleRevealContact(db, req("stranger", { toUid: "cat" }), NOW))).toBe("permission-denied/not-same-pod");
    expect(await events()).toEqual([]);
  });

  it("logs against the pod the two parents share", async () => {
    await parent("amy", ["pod-g8", "pod-g9"]);
    await parent("cat", ["pod-g9"]);
    await handleRevealContact(db, req("amy", { toUid: "cat" }), NOW);
    expect((await events())[0].podId).toBe("pod-g9");
  });

  it("needs both parents to have consented", async () => {
    await parent("amy", ["pod-g8"], { consent: false });
    await parent("ben", ["pod-g8"]);
    await parent("dan", ["pod-g8"], { consent: false });
    expect(await reasonOf(handleRevealContact(db, req("amy", { toUid: "ben" }), NOW))).toBe("failed-precondition/profile-incomplete");
    expect(await reasonOf(handleRevealContact(db, req("ben", { toUid: "dan" }), NOW))).toBe("failed-precondition/recipient-unavailable");
    expect(await events()).toEqual([]);
  });

  it("rejects bad requests", async () => {
    await parent("amy", ["pod-g8"]);
    expect(await reasonOf(handleRevealContact(db, req(null, { toUid: "amy" }), NOW))).toBe("unauthenticated/");
    expect(await reasonOf(handleRevealContact(db, req("amy", { toUid: "amy" }), NOW))).toBe("invalid-argument/self");
    for (const bad of [undefined, {}, { toUid: 5 }, { toUid: "" }, { toUid: "a/b" }, { toUid: "x".repeat(129) }]) {
      expect(await reasonOf(handleRevealContact(db, req("amy", bad), NOW))).toBe("invalid-argument/bad-request");
    }
  });

  it("doesn't count a failed lookup against the caller, and logs nothing", async () => {
    await parent("amy", ["pod-g8"]);
    await parent("ben", ["pod-g8"], { phone: null });
    await parent("eve", ["pod-g8"]);
    for (let i = 0; i < REVEAL_LIMIT.max + 2; i++) {
      expect(await reasonOf(handleRevealContact(db, req("amy", { toUid: "ben" }), NOW))).toBe("not-found/no-contact");
    }
    expect(await events()).toEqual([]);
    expect(await reasonOf(handleRevealContact(db, req("amy", { toUid: "eve" }), NOW))).toBe("ok");
  });

  it("caps reveals per parent per day", async () => {
    await parent("amy", ["pod-g8"]);
    await parent("ben", ["pod-g8"]);
    await parent("bob", ["pod-g8"]);
    for (let i = 0; i < REVEAL_LIMIT.max; i++) await handleRevealContact(db, req("amy", { toUid: "ben" }), NOW + i);
    expect(await reasonOf(handleRevealContact(db, req("amy", { toUid: "ben" }), NOW + 100))).toBe("resource-exhausted/rate-limited");
    // Someone else in the pod is unaffected.
    expect(await reasonOf(handleRevealContact(db, req("bob", { toUid: "ben" }), NOW + 100))).toBe("ok");
    // And it lifts after a day.
    expect(await reasonOf(handleRevealContact(db, req("amy", { toUid: "ben" }), NOW + DAY + 1))).toBe("ok");
    expect(await events()).toHaveLength(REVEAL_LIMIT.max + 2);
  });
});
