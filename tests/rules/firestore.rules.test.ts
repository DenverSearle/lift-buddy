import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Requires the Firestore emulator: run via `npm test` from the project root.

let env: RulesTestEnvironment;

const G8 = "pod-g8";
const G9 = "pod-g9";

// alice: G8 admin. bob: G8. carol: G9. dave: G8 and G9 (children in both grades).
// outsider: signed in, no membership.
const as = (uid: string): Firestore => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const anon = (): Firestore => env.unauthenticatedContext().firestore() as unknown as Firestore;

const memberRef = (db: Firestore, podId: string, uid: string) => doc(db, "pods", podId, "members", uid);
const members = (db: Firestore, podId: string) => collection(db, "pods", podId, "members");
const listingRef = (db: Firestore, podId: string, id: string) => doc(db, "pods", podId, "listings", id);
const listings = (db: Firestore, podId: string) => collection(db, "pods", podId, "listings");

function member(uid: string, extra: Record<string, unknown> = {}) {
  return {
    uid,
    displayName: "Parent",
    areaLabel: "Walmer",
    location: { lat: -33.98, lng: 25.58 },
    car: null,
    children: [{ grade: "8" }],
    invitedBy: "alice",
    viaCode: "code-1",
    joinedAt: Timestamp.fromMillis(0),
    lastConfirmedAt: Timestamp.fromMillis(0),
    consentAt: Timestamp.fromMillis(0),
    consentVersion: "privacy-test",
    ...extra,
  };
}

// A member as redeemInvite creates them: nothing but a name, no consent yet.
const freshMember = (uid: string) =>
  member(uid, { areaLabel: null, location: null, car: null, children: [], consentAt: null, consentVersion: null });

function listing(uid: string, extra: Record<string, unknown> = {}) {
  return {
    uid,
    type: "offering",
    period: "am",
    days: ["mon", "wed"],
    seats: 2,
    note: "Leaving Walmer around 06:50",
    status: "active",
    updatedAt: serverTimestamp(),
    ...extra,
  };
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-lift-buddy",
    firestore: { rules: readFileSync(fileURLToPath(new URL("../../firestore.rules", import.meta.url)), "utf8") },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, "pods", G8), { schoolName: "Victoria Park High School", podName: "Grade 8", slug: "victoria-park-high-g8", adminUids: ["alice"], createdAt: Timestamp.fromMillis(0) });
    await setDoc(doc(db, "pods", G9), { schoolName: "Victoria Park High School", podName: "Grade 9", slug: "victoria-park-high-g9", adminUids: ["carol"], createdAt: Timestamp.fromMillis(0) });
    await setDoc(memberRef(db, G8, "alice"), member("alice", { invitedBy: null, viaCode: null }));
    await setDoc(memberRef(db, G8, "bob"), member("bob"));
    await setDoc(memberRef(db, G9, "carol"), member("carol", { children: [{ grade: "9" }], invitedBy: "carol", viaCode: "code-9" }));
    await setDoc(memberRef(db, G8, "dave"), member("dave", { children: [{ grade: "8" }, { grade: "9" }] }));
    await setDoc(memberRef(db, G9, "dave"), member("dave", { children: [{ grade: "8" }, { grade: "9" }], invitedBy: "carol", viaCode: "code-9" }));
    await setDoc(memberRef(db, G8, "erin"), freshMember("erin"));
    await setDoc(doc(db, "memberContacts", "bob"), { phone: "+27820000002" });
    await setDoc(listingRef(db, G8, "bob"), { ...listing("bob"), updatedAt: Timestamp.fromMillis(0) });
    await setDoc(listingRef(db, G9, "carol"), { ...listing("carol"), updatedAt: Timestamp.fromMillis(0) });
    await setDoc(doc(db, "invites", "code-1"), { code: "VPHS-G8-7X2MPQ", podId: G8, type: "pod", createdBy: "alice", maxUses: 25, usedCount: 1, expiresAt: Timestamp.fromMillis(Date.now() + 86_400_000), revokedAt: null, pinnedPhone: null });
    await setDoc(doc(db, "contactEvents", "ev-1"), { fromUid: "alice", toUid: "bob", podId: G8, createdAt: Timestamp.fromMillis(0) });
    await setDoc(doc(db, "rateLimits", "ip_x"), { attempts: 1 });
  });
});

describe("pods", () => {
  it("are readable by members of that pod", async () => {
    await assertSucceeds(getDoc(doc(as("bob"), "pods", G8)));
  });
  it("are not readable cross-pod, by outsiders or anonymously", async () => {
    await assertFails(getDoc(doc(as("carol"), "pods", G8)));
    await assertFails(getDoc(doc(as("outsider"), "pods", G8)));
    await assertFails(getDoc(doc(anon(), "pods", G8)));
  });
  it("an admin can't remove a member or their listing directly (removeMember function only)", async () => {
    await assertFails(deleteDoc(memberRef(as("alice"), G8, "bob")));
    await assertFails(deleteDoc(listingRef(as("alice"), G8, "bob")));
    await assertFails(updateDoc(doc(as("alice"), "pods", G8), { codePrefix: "HACK-G8" }));
  });
  it("adminUids cannot be written, even by an admin", async () => {
    await assertFails(updateDoc(doc(as("bob"), "pods", G8), { adminUids: ["alice", "bob"] }));
    await assertFails(updateDoc(doc(as("alice"), "pods", G8), { adminUids: ["alice", "bob"] }));
  });
  it("cannot be created by clients", async () => {
    await assertFails(setDoc(doc(as("outsider"), "pods", "pod-new"), { schoolName: "x", podName: "x", slug: "x", adminUids: ["outsider"] }));
  });
});

describe("members: reads", () => {
  it("same-pod members can read each other and list the pod", async () => {
    await assertSucceeds(getDoc(memberRef(as("bob"), G8, "alice")));
    await assertSucceeds(getDocs(members(as("bob"), G8)));
    await assertSucceeds(getDocs(query(members(as("alice"), G8), where("viaCode", "==", "code-1"))));
  });
  it("cross-pod reads are impossible", async () => {
    await assertFails(getDoc(memberRef(as("carol"), G8, "bob")));
    await assertFails(getDocs(members(as("carol"), G8)));
  });
  it("outsiders and anonymous users can't read members", async () => {
    await assertFails(getDoc(memberRef(as("outsider"), G8, "bob")));
    await assertFails(getDocs(members(as("outsider"), G8)));
    await assertFails(getDoc(memberRef(anon(), G8, "bob")));
  });
  it("a removed member loses access to that pod immediately", async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), "pods", G8, "members", "bob")));
    await assertFails(getDoc(memberRef(as("bob"), G8, "alice")));
    await assertFails(getDoc(listingRef(as("bob"), G8, "bob")));
  });
});

describe("members: several pods", () => {
  it("a parent in two pods can read both", async () => {
    await assertSucceeds(getDocs(members(as("dave"), G8)));
    await assertSucceeds(getDocs(members(as("dave"), G9)));
    await assertSucceeds(getDocs(listings(as("dave"), G9)));
  });
  it("a shared member doesn't bridge pods for anyone else", async () => {
    await assertFails(getDocs(members(as("carol"), G8)));
    await assertFails(getDoc(memberRef(as("carol"), G8, "dave")));
    await assertSucceeds(getDoc(memberRef(as("carol"), G9, "dave")));
    await assertFails(getDocs(members(as("bob"), G9)));
  });
  it("removal from one pod leaves the other membership intact", async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), "pods", G8, "members", "dave")));
    await assertFails(getDocs(members(as("dave"), G8)));
    await assertSucceeds(getDocs(members(as("dave"), G9)));
  });
  it("a user can list their own memberships across pods", async () => {
    const snap = await assertSucceeds(getDocs(query(collectionGroup(as("dave"), "members"), where("uid", "==", "dave"))));
    expect(snap.docs.map((d) => d.ref.parent.parent!.id).sort()).toEqual([G8, G9]);
    const none = await assertSucceeds(getDocs(query(collectionGroup(as("outsider"), "members"), where("uid", "==", "outsider"))));
    expect(none.empty).toBe(true);
  });
  it("nobody can list other users' memberships across pods", async () => {
    await assertFails(getDocs(query(collectionGroup(as("bob"), "members"), where("uid", "==", "dave"))));
    await assertFails(getDocs(collectionGroup(as("bob"), "members")));
    await assertFails(getDocs(collectionGroup(as("bob"), "listings")));
  });
});

describe("members: writes", () => {
  it("owner can edit profile fields", async () => {
    await assertSucceeds(updateDoc(memberRef(as("bob"), G8, "bob"), {
      displayName: "Bob B",
      areaLabel: "Mill Park",
      location: { lat: -33.97, lng: 25.59 },
      car: { make: "Toyota", model: "Corolla", colour: "White", plate: "CA 123-456" },
      children: [{ grade: "8" }, { grade: "11" }],
    }));
  });
  it("a parent in two pods can edit each membership", async () => {
    await assertSucceeds(updateDoc(memberRef(as("dave"), G8, "dave"), { displayName: "Dave D" }));
    await assertSucceeds(updateDoc(memberRef(as("dave"), G9, "dave"), { displayName: "Dave D" }));
  });
  it("nobody can edit someone else's member doc", async () => {
    await assertFails(updateDoc(memberRef(as("alice"), G8, "bob"), { displayName: "Hacked" }));
    await assertFails(updateDoc(memberRef(as("carol"), G8, "bob"), { displayName: "Hacked" }));
  });
  it.each(["uid", "invitedBy", "viaCode", "joinedAt", "podId"])("owner can never write %s", async (field) => {
    const value = field === "joinedAt" ? Timestamp.now() : "someone";
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { [field]: value }));
  });
  it("owner can't add fields outside the schema (e.g. phone)", async () => {
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { phone: "+27820000002" }));
  });
  it("clients can't create or delete memberships", async () => {
    await assertFails(setDoc(memberRef(as("outsider"), G8, "outsider"), member("outsider")));
    await assertFails(setDoc(memberRef(as("bob"), G9, "bob"), member("bob")));
    await assertFails(deleteDoc(memberRef(as("bob"), G8, "bob")));
  });
  it("children are grade-only", async () => {
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { children: [{ grade: "8", name: "Sam" }] }));
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { children: [{ grade: "7" }] }));
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { children: Array(7).fill({ grade: "8" }) }));
  });
  it("location must be just {lat, lng}", async () => {
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { location: { lat: -33.9, lng: 25.5, exact: true } }));
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { location: { lat: 200, lng: 25.5 } }));
  });
  it("car must have exactly make/model/colour/plate", async () => {
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { car: { make: "VW", model: "Polo", colour: "Red", plate: "x", vin: "123" } }));
  });
  it("lastConfirmedAt can only be stamped with the server time", async () => {
    await assertSucceeds(updateDoc(memberRef(as("bob"), G8, "bob"), { lastConfirmedAt: serverTimestamp() }));
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { lastConfirmedAt: Timestamp.fromMillis(Date.now() + 365 * 86_400_000) }));
  });
});

describe("members: POPIA consent", () => {
  const profile = { areaLabel: "Walmer", location: { lat: -33.98, lng: 25.58 }, children: [{ grade: "8" }] };

  it("a new member can't store location, children or car before consenting", async () => {
    const erin = memberRef(as("erin"), G8, "erin");
    await assertFails(updateDoc(erin, { location: { lat: -33.98, lng: 25.58 } }));
    await assertFails(updateDoc(erin, { children: [{ grade: "8" }] }));
    await assertFails(updateDoc(erin, { areaLabel: "Walmer" }));
    await assertFails(updateDoc(erin, { car: { make: "VW", model: "Polo", colour: "Red", plate: "x" } }));
    await assertSucceeds(updateDoc(erin, { displayName: "Erin E" }));
  });
  it("consent and profile can be saved together, stamped with server time", async () => {
    await assertSucceeds(updateDoc(memberRef(as("erin"), G8, "erin"), { ...profile, consentAt: serverTimestamp(), consentVersion: "privacy-v1" }));
  });
  it("consent can't be back-dated, versionless-changed or cleared", async () => {
    const erin = memberRef(as("erin"), G8, "erin");
    await assertFails(updateDoc(erin, { ...profile, consentAt: Timestamp.fromMillis(0), consentVersion: "privacy-v1" }));
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { consentVersion: "privacy-v2" }));
    await assertFails(updateDoc(memberRef(as("bob"), G8, "bob"), { consentAt: null }));
  });
  it("consent fields must be the right types", async () => {
    await assertFails(updateDoc(memberRef(as("erin"), G8, "erin"), { ...profile, consentAt: serverTimestamp(), consentVersion: "" }));
    await assertFails(updateDoc(memberRef(as("erin"), G8, "erin"), { ...profile, consentAt: serverTimestamp(), consentVersion: 42 }));
  });
});

describe("memberContacts (phone numbers)", () => {
  it("only the owner can read their number", async () => {
    await assertSucceeds(getDoc(doc(as("bob"), "memberContacts", "bob")));
    await assertFails(getDoc(doc(as("alice"), "memberContacts", "bob")));
    await assertFails(getDocs(collection(as("alice"), "memberContacts")));
  });
  it("is never client-writable", async () => {
    await assertFails(setDoc(doc(as("bob"), "memberContacts", "bob"), { phone: "+27829999999" }));
  });
});

describe("listings", () => {
  it("same-pod members can read listings", async () => {
    await assertSucceeds(getDoc(listingRef(as("alice"), G8, "bob")));
    await assertSucceeds(getDocs(listings(as("alice"), G8)));
  });
  it("cross-pod reads are impossible", async () => {
    await assertFails(getDoc(listingRef(as("carol"), G8, "bob")));
    await assertFails(getDocs(listings(as("carol"), G8)));
    await assertFails(getDoc(listingRef(as("outsider"), G8, "bob")));
  });
  it("a member can post their own listing in their own pods", async () => {
    await assertSucceeds(setDoc(listingRef(as("alice"), G8, "alice"), listing("alice")));
    await assertSucceeds(setDoc(listingRef(as("alice"), G8, "alice"), listing("alice", { type: "looking", seats: null })));
    await assertSucceeds(setDoc(listingRef(as("dave"), G8, "dave"), listing("dave", { type: "both", seats: 3 })));
    await assertSucceeds(setDoc(listingRef(as("dave"), G9, "dave"), listing("dave", { type: "both", seats: 3 })));
  });
  it("a listing lives under its owner's uid: one per member per pod", async () => {
    await assertFails(setDoc(listingRef(as("alice"), G8, "alice-2"), listing("alice")));
    await assertFails(addDoc(listings(as("alice"), G8), listing("alice")));
  });
  it("can't post a listing for someone else or in a pod you're not in", async () => {
    await assertFails(setDoc(listingRef(as("alice"), G8, "bob"), listing("bob")));
    await assertFails(setDoc(listingRef(as("alice"), G8, "alice"), listing("bob")));
    await assertFails(setDoc(listingRef(as("alice"), G9, "alice"), listing("alice")));
    await assertFails(setDoc(listingRef(as("outsider"), G8, "outsider"), listing("outsider")));
  });
  it("can't post a listing before consenting", async () => {
    await assertFails(setDoc(listingRef(as("erin"), G8, "erin"), listing("erin")));
  });
  it("validates listing fields", async () => {
    const mine = listingRef(as("alice"), G8, "alice");
    await assertFails(setDoc(mine, listing("alice", { note: "x".repeat(141) })));
    await assertFails(setDoc(mine, listing("alice", { type: "looking", seats: 2 })));
    await assertFails(setDoc(mine, listing("alice", { seats: 9 })));
    await assertFails(setDoc(mine, listing("alice", { seats: 1.5 })));
    await assertFails(setDoc(mine, listing("alice", { type: "lifts" })));
    await assertFails(setDoc(mine, listing("alice", { period: "night" })));
    await assertFails(setDoc(mine, listing("alice", { days: ["sat"] })));
    await assertFails(setDoc(mine, listing("alice", { days: ["mon", "mon"] })));
    await assertFails(setDoc(mine, listing("alice", { days: [] })));
    await assertFails(setDoc(mine, listing("alice", { status: "deleted" })));
    await assertFails(setDoc(mine, listing("alice", { updatedAt: Timestamp.fromMillis(0) })));
    await assertFails(setDoc(mine, listing("alice", { phone: "+27820000001" })));
    await assertSucceeds(setDoc(mine, listing("alice", { note: "x".repeat(140), seats: null })));
  });
  it("owner can edit their listing", async () => {
    await assertSucceeds(updateDoc(listingRef(as("bob"), G8, "bob"), { type: "looking", seats: null, days: ["tue"], updatedAt: serverTimestamp() }));
  });
  it("owner can pause their listing", async () => {
    await assertSucceeds(updateDoc(listingRef(as("bob"), G8, "bob"), { status: "paused", updatedAt: serverTimestamp() }));
  });
  it("a paused listing stays visible to the pod and can be resumed", async () => {
    // The app writes the whole listing back with the new status (to every pod at once).
    await assertSucceeds(setDoc(listingRef(as("bob"), G8, "bob"), listing("bob", { status: "paused" })));
    const seen = await assertSucceeds(getDoc(listingRef(as("alice"), G8, "bob")));
    expect(seen.data()?.status).toBe("paused");
    await assertSucceeds(setDoc(listingRef(as("bob"), G8, "bob"), listing("bob", { status: "active" })));
    await assertFails(setDoc(listingRef(as("alice"), G8, "bob"), listing("bob", { status: "active" })));
  });
  it("can't edit someone else's listing or reassign it", async () => {
    await assertFails(updateDoc(listingRef(as("alice"), G8, "bob"), { status: "paused", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(listingRef(as("bob"), G8, "bob"), { uid: "alice", updatedAt: serverTimestamp() }));
  });
  it("only the owner can delete a listing", async () => {
    await assertFails(deleteDoc(listingRef(as("alice"), G8, "bob")));
    await assertSucceeds(deleteDoc(listingRef(as("bob"), G8, "bob")));
  });
});

describe("invites", () => {
  it("are never client-readable, even by the pod admin", async () => {
    await assertFails(getDoc(doc(as("alice"), "invites", "code-1")));
    await assertFails(getDocs(query(collection(as("alice"), "invites"), where("podId", "==", G8))));
    await assertFails(getDocs(query(collection(as("outsider"), "invites"), where("code", "==", "VPHS-G8-7X2MPQ"))));
    await assertFails(getDoc(doc(anon(), "invites", "code-1")));
  });
  it("are never client-writable", async () => {
    await assertFails(updateDoc(doc(as("alice"), "invites", "code-1"), { usedCount: 0 }));
    await assertFails(setDoc(doc(as("alice"), "invites", "code-2"), { code: "VPHS-G8-ABCDEF", podId: G8 }));
  });
});

describe("contactEvents", () => {
  it("are never client-writable", async () => {
    await assertFails(addDoc(collection(as("alice"), "contactEvents"), { fromUid: "alice", toUid: "bob", podId: G8, createdAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("alice"), "contactEvents", "ev-1")));
  });
  it("are readable only by the two participants", async () => {
    await assertSucceeds(getDoc(doc(as("alice"), "contactEvents", "ev-1")));
    await assertSucceeds(getDoc(doc(as("bob"), "contactEvents", "ev-1")));
    await assertFails(getDoc(doc(as("carol"), "contactEvents", "ev-1")));
  });
  it("can be listed by the recipient (who contacted me) but not browsed", async () => {
    const events = (who: string) => collection(as(who), "contactEvents");
    await assertSucceeds(getDocs(query(events("bob"), where("toUid", "==", "bob"))));
    await assertSucceeds(getDocs(query(events("alice"), where("fromUid", "==", "alice"))));
    await assertFails(getDocs(query(events("carol"), where("toUid", "==", "bob"))));
    await assertFails(getDocs(events("bob")));
  });
});

describe("everything else", () => {
  it("rateLimits, old top-level paths and unknown collections are closed", async () => {
    await assertFails(getDoc(doc(as("alice"), "rateLimits", "ip_x")));
    await assertFails(setDoc(doc(as("alice"), "rateLimits", "ip_x"), { attempts: 0 }));
    await assertFails(getDoc(doc(as("alice"), "members", "bob")));
    await assertFails(setDoc(doc(as("alice"), "members", "alice"), member("alice")));
    await assertFails(setDoc(doc(as("alice"), "anything", "x"), { a: 1 }));
  });
});
