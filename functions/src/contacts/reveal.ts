import { Firestore, Timestamp } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { HttpsError } from "firebase-functions/v2/https";
import type { CallRequest } from "../invites/redeem";
import { limitKey, refundAttempt, reserveAttempt, type Limit } from "../invites/rateLimit";

/**
 * revealContact (SPEC §5.7, §7 "Phone number handling").
 *
 * Phone numbers live in memberContacts/{uid}, which only the owner can read.
 * This is the one way to get someone else's number: the caller must be a
 * consented member of a pod the other parent is also in. Every reveal writes a
 * contactEvent first, which is also how the recipient is told (they see it in
 * the app), so a number never leaves without a record of who asked for it.
 */

/** Plenty for a parent ringing round for a lift club; slows anyone harvesting a pod. */
export const REVEAL_LIMIT: Limit = {
  max: 20,
  windowMs: 24 * 60 * 60 * 1000,
  message: "You've contacted a lot of parents today. Please try again tomorrow.",
};

const E164 = /^\+[1-9]\d{6,14}$/;
const UID = /^[A-Za-z0-9_-]{1,128}$/;

function readToUid(data: unknown): string {
  const raw = data && typeof data === "object" ? (data as { toUid?: unknown }).toUid : undefined;
  if (typeof raw !== "string" || !UID.test(raw)) {
    throw new HttpsError("invalid-argument", "Choose a parent to contact.", { reason: "bad-request" });
  }
  return raw;
}

const consented = (d: FirebaseFirestore.DocumentData | undefined) => d?.consentAt instanceof Timestamp;

/** The pods both parents are in, and whether each has consented there. */
async function sharedPods(db: Firestore, fromUid: string, toUid: string) {
  const mine = await db.collectionGroup("members").where("uid", "==", fromUid).get();
  if (mine.empty) return [];
  const podIds = mine.docs.map((d) => d.ref.parent.parent!.id).sort();
  const theirs = await db.getAll(...podIds.map((p) => db.doc(`pods/${p}/members/${toUid}`)));
  return podIds
    .map((podId, i) => ({
      podId,
      fromConsented: consented(mine.docs.find((d) => d.ref.parent.parent!.id === podId)!.data()),
      to: theirs[i],
    }))
    .filter((s) => s.to.exists)
    .map((s) => ({ podId: s.podId, fromConsented: s.fromConsented, toConsented: consented(s.to.data()) }));
}

export async function handleRevealContact(db: Firestore, req: CallRequest, nowMs = Date.now()) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const fromUid = req.auth.uid;
  const toUid = readToUid(req.data);
  if (toUid === fromUid) {
    throw new HttpsError("invalid-argument", "That's you.", { reason: "self" });
  }

  const shared = await sharedPods(db, fromUid, toUid);
  if (shared.length === 0) {
    throw new HttpsError("permission-denied", "You can only contact parents in your own pods.", { reason: "not-same-pod" });
  }
  const pod = shared.find((s) => s.fromConsented && s.toConsented);
  if (!pod) {
    const reason = shared.some((s) => s.fromConsented) ? "recipient-unavailable" : "profile-incomplete";
    throw new HttpsError(
      "failed-precondition",
      reason === "profile-incomplete" ? "Finish setting up your profile first." : "This parent isn't available to contact.",
      { reason },
    );
  }

  const reservation = await reserveAttempt(db, [limitKey("reveal", fromUid)], nowMs, REVEAL_LIMIT);
  try {
    const phone = (await db.doc(`memberContacts/${toUid}`).get()).data()?.phone;
    if (typeof phone !== "string" || !E164.test(phone)) {
      logger.error("Member has no usable contact number", { toUid });
      throw new HttpsError("not-found", "We couldn't find a number for this parent.", { reason: "no-contact" });
    }
    // Record first: no number goes out without a contactEvent.
    await db.collection("contactEvents").add({
      fromUid,
      toUid,
      podId: pod.podId,
      createdAt: Timestamp.fromMillis(nowMs),
    });
    logger.info("Contact revealed", { fromUid, toUid, podId: pod.podId });
    return { phone };
  } catch (err) {
    await refundAttempt(db, reservation).catch((e) => logger.warn("Rate-limit refund failed", e));
    throw err;
  }
}
