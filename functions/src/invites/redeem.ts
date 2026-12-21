import { Firestore, QueryDocumentSnapshot, QuerySnapshot, Timestamp, Transaction } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { HttpsError } from "firebase-functions/v2/https";
import { normalizeCode } from "./code";
import { limitKey, refundAttempt, reserveAttempt } from "./rateLimit";

/**
 * Invite validation and redemption (SPEC §6).
 *
 * The invites collection is never client-readable; these run with Admin SDK
 * privileges behind callable functions (see index.ts).
 */

export interface InviteDoc {
  code: string;
  podId: string;
  type: "pod" | "personal";
  createdBy: string;
  maxUses: number;
  usedCount: number;
  expiresAt: Timestamp;
  revokedAt: Timestamp | null;
  pinnedPhone: string | null;
  exhaustedAt?: Timestamp;
}

/** Minimal shape of a callable request, so handlers can be tested directly. */
export interface CallRequest {
  data: unknown;
  auth?: { uid: string; token: Record<string, unknown> };
  rawRequest?: { ip?: string };
}

const E164 = /^\+[1-9]\d{6,14}$/;

/** Failure reasons that mean "a wrong code was tried": they count toward the rate limit. */
const GUESS_REASONS = new Set(["malformed", "not-found", "revoked", "expired", "exhausted", "phone-mismatch"]);

const INACTIVE_MESSAGE = "This code is no longer active. Ask your pod admin for a new one.";

function inviteError(code: "invalid-argument" | "not-found" | "failed-precondition" | "permission-denied", reason: string, message: string) {
  return new HttpsError(code, message, { reason });
}

function readCode(data: unknown): string {
  const raw = data && typeof data === "object" ? (data as { code?: unknown }).code : undefined;
  const code = normalizeCode(raw);
  if (!code) throw inviteError("invalid-argument", "malformed", "That doesn't look like a Lift Buddy code.");
  return code;
}

function singleInvite(snap: QuerySnapshot) {
  if (snap.empty) {
    throw inviteError("not-found", "not-found", "We couldn't find that code. Check it and try again.");
  }
  if (snap.size > 1) {
    logger.error("Duplicate invite code documents", { ids: snap.docs.map((d) => d.id) });
    throw new HttpsError("internal", "Something went wrong with this code. Ask your pod admin for a new one.");
  }
  return { ref: snap.docs[0].ref, invite: snap.docs[0].data() as InviteDoc };
}

function assertActive(invite: InviteDoc, nowMs: number) {
  if (invite.revokedAt) throw inviteError("failed-precondition", "revoked", INACTIVE_MESSAGE);
  if (!(invite.expiresAt instanceof Timestamp) || invite.expiresAt.toMillis() <= nowMs) {
    throw inviteError("failed-precondition", "expired", INACTIVE_MESSAGE);
  }
  if (!(invite.usedCount < invite.maxUses)) {
    throw inviteError("failed-precondition", "exhausted", INACTIVE_MESSAGE);
  }
}

async function loadPod(db: Firestore, podId: string, tx?: Transaction) {
  const ref = db.collection("pods").doc(podId);
  const snap = tx ? await tx.get(ref) : await ref.get();
  if (!snap.exists) {
    logger.error("Invite points at a missing pod", { podId });
    throw new HttpsError("internal", "Something went wrong with this code. Ask your pod admin for a new one.");
  }
  return snap.data() as { schoolName: string; podName: string };
}

// ---------------------------------------------------------------------------
// Core logic (no auth or rate limiting; callers handle those)
// ---------------------------------------------------------------------------

/** Pre-sign-in check (SPEC §5.1): returns the pod's name so a wrong code fails early. */
export async function validateInviteCore(db: Firestore, data: unknown, nowMs: number) {
  const code = readCode(data);
  const snap = await db.collection("invites").where("code", "==", code).limit(2).get();
  const { invite } = singleInvite(snap);
  assertActive(invite, nowMs);
  const pod = await loadPod(db, invite.podId);
  return { schoolName: pod.schoolName, podName: pod.podName };
}

export interface Caller {
  uid: string;
  phone: string; // verified, E.164
  displayName: string;
}

/**
 * Profile fields a member edits themselves, shared across their pods. Consent
 * is per person, so it carries over to a further pod along with the profile.
 */
const PROFILE_FIELDS = ["displayName", "areaLabel", "location", "car", "children", "consentAt", "consentVersion"] as const;

function emptyProfile(caller: Caller) {
  return {
    displayName: caller.displayName.slice(0, 60),
    areaLabel: null,
    location: null,
    car: null,
    children: [],
    consentAt: null,
    consentVersion: null,
  };
}

function copyProfile(doc: QueryDocumentSnapshot) {
  return Object.fromEntries(PROFILE_FIELDS.map((f) => [f, doc.get(f) ?? null]));
}

function latestBy(docs: QueryDocumentSnapshot[], field: string) {
  const at = (d: QueryDocumentSnapshot) => (d.get(field) as Timestamp | undefined)?.toMillis() ?? 0;
  return docs.reduce((a, b) => (at(b) > at(a) ? b : a));
}

const latestMembership = (docs: QueryDocumentSnapshot[]) => latestBy(docs, "lastConfirmedAt");

const LISTING_FIELDS = ["uid", "type", "period", "days", "seats", "note", "status"] as const;

function copyListing(doc: QueryDocumentSnapshot) {
  return Object.fromEntries(LISTING_FIELDS.map((f) => [f, doc.get(f) ?? null]));
}

/**
 * Redeem a code inside one transaction, so two parents racing for the last
 * slot can't both get in.
 *
 * The membership check comes right after the lookup rather than after the
 * validity checks (SPEC lists it third). The set of checks is the same; the
 * order makes redemption idempotent: if a client retries after the transaction
 * committed but the response was lost, it gets success instead of
 * "code exhausted" from its own redemption.
 */
export async function redeemInviteCore(db: Firestore, caller: Caller, data: unknown, nowMs: number) {
  const code = readCode(data);
  const now = Timestamp.fromMillis(nowMs);

  return db.runTransaction(async (tx) => {
    // 1. Does the code exist?
    const { ref: inviteRef, invite } = singleInvite(
      await tx.get(db.collection("invites").where("code", "==", code).limit(2)),
    );
    await loadPod(db, invite.podId, tx);
    // A parent may belong to several pods (one per child's grade). Each
    // membership is its own doc with its own chain of custody.
    const memberRef = db.collection("pods").doc(invite.podId).collection("members").doc(caller.uid);
    // Read the doc itself (not just the query) so a double-tap's two
    // transactions contend on it and the second one sees the first's write.
    const memberSnap = await tx.get(memberRef);
    const existing = await tx.get(db.collectionGroup("members").where("uid", "==", caller.uid));
    const listings = await tx.get(db.collectionGroup("listings").where("uid", "==", caller.uid));

    // 3. Not already a member of this pod.
    if (memberSnap.exists) {
      return { podId: invite.podId, alreadyMember: true };
    }

    // 2. Not revoked, not expired, under its cap.
    assertActive(invite, nowMs);

    // 4. Pinned phone (personal invites; unused in v1 but kept for later).
    if (invite.pinnedPhone && invite.pinnedPhone !== caller.phone) {
      throw inviteError("permission-denied", "phone-mismatch", "This invite was issued for a different phone number.");
    }

    // 5. Create membership, increment usage, record chain of custody.
    // A parent joining a further pod keeps the profile they already set up.
    tx.create(memberRef, {
      uid: caller.uid,
      ...(existing.empty ? emptyProfile(caller) : copyProfile(latestMembership(existing.docs))),
      invitedBy: invite.createdBy,
      viaCode: inviteRef.id,
      joinedAt: now,
      lastConfirmedAt: now,
    });
    // The phone lives apart from the membership docs, which the whole pod can read.
    tx.set(db.collection("memberContacts").doc(caller.uid), { phone: caller.phone });
    // Their lift times come along too: a parent posts one listing for all their pods.
    if (!listings.empty) {
      tx.set(db.collection("pods").doc(invite.podId).collection("listings").doc(caller.uid), {
        ...copyListing(latestBy(listings.docs, "updatedAt")),
        updatedAt: now,
      });
    }

    const usedCount = invite.usedCount + 1;
    tx.update(inviteRef, {
      usedCount,
      // Hitting the cap auto-expires the code. exhaustedAt is the hook for
      // notifying the admin (SPEC §6 lifecycle).
      ...(usedCount >= invite.maxUses ? { exhaustedAt: now } : {}),
    });

    return { podId: invite.podId, alreadyMember: false };
  }, { maxAttempts: 10 }); // A fresh pod code gets redeemed in bursts; allow for contention.
}

// ---------------------------------------------------------------------------
// Callable handlers (auth checks + rate limiting around the core)
// ---------------------------------------------------------------------------

/**
 * Client IP as seen by the function. Treat this as a best-effort key only: an
 * IP can be shared (school Wi-Fi, carrier NAT) and, depending on how proxy
 * headers are trusted, spoofable. Firebase App Check is the real per-device
 * control for a PWA; enable enforcement before launch.
 */
function clientIp(req: CallRequest): string {
  return req.rawRequest?.ip || "unknown";
}

async function withRateLimit<T>(db: Firestore, keys: string[], nowMs: number, fn: () => Promise<T>): Promise<T> {
  const reservation = await reserveAttempt(db, keys, nowMs);
  let guess = false;
  try {
    return await fn();
  } catch (err) {
    const reason = err instanceof HttpsError ? (err.details as { reason?: string } | undefined)?.reason : undefined;
    guess = reason !== undefined && GUESS_REASONS.has(reason);
    throw err;
  } finally {
    if (!guess) {
      await refundAttempt(db, reservation).catch((e) => logger.warn("Rate-limit refund failed", e));
    }
  }
}

export async function handleValidateInvite(db: Firestore, req: CallRequest, nowMs = Date.now()) {
  const keys = [limitKey("ip", clientIp(req))];
  return withRateLimit(db, keys, nowMs, () => validateInviteCore(db, req.data, nowMs));
}

export async function handleRedeemInvite(db: Firestore, req: CallRequest, nowMs = Date.now()) {
  if (!req.auth) {
    throw new HttpsError("unauthenticated", "Sign in with Google first.");
  }
  const { uid, token } = req.auth;
  const identities = (token.firebase as { identities?: Record<string, unknown> } | undefined)?.identities ?? {};
  if (!identities["google.com"]) {
    throw new HttpsError("failed-precondition", "Sign in with Google first.", { reason: "google-required" });
  }
  const phone = token.phone_number;
  if (typeof phone !== "string" || !E164.test(phone)) {
    throw new HttpsError("failed-precondition", "Verify your WhatsApp number first.", { reason: "phone-not-verified" });
  }
  const displayName = typeof token.name === "string" ? token.name : "";

  const keys = [limitKey("ip", clientIp(req)), limitKey("uid", uid), limitKey("phone", phone)];
  const result = await withRateLimit(db, keys, nowMs, () =>
    redeemInviteCore(db, { uid, phone, displayName }, req.data, nowMs),
  );
  if (!result.alreadyMember) logger.info("Invite redeemed", { uid, podId: result.podId });
  return result;
}
