import { createHash } from "node:crypto";
import { Firestore, Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

/**
 * Invite-attempt rate limiting (SPEC §6): 5 attempts per hour, then lockout.
 *
 * Each attempt reserves a slot up front, inside a transaction, so a burst of
 * parallel requests can't get more than MAX_ATTEMPTS guesses in. Attempts that
 * turn out not to be code guesses (a successful redemption, or an unrelated
 * precondition such as "phone not verified") are refunded afterwards. Legit
 * parents behind a shared IP (school Wi-Fi, carrier NAT) therefore don't lock
 * each other out, while brute-force guessing is capped.
 *
 * A caller is identified by several keys (IP, and when signed in, uid and
 * verified phone). Any one key over the limit blocks the attempt.
 */
export const MAX_ATTEMPTS = 5;
export const WINDOW_MS = 60 * 60 * 1000;

const COLLECTION = "rateLimits";

export interface Reservation {
  keys: string[];
  windowStarts: Map<string, number>;
}

/** Hash identifiers so raw IPs and phone numbers are never stored here. */
export function limitKey(kind: "ip" | "uid" | "phone" | "reveal", value: string): string {
  const digest = createHash("sha256").update(`${kind}:${value}`).digest("hex").slice(0, 40);
  return `${kind}_${digest}`;
}

/** A limit other than the invite one (e.g. contact reveals). Defaults to invite attempts. */
export interface Limit {
  max: number;
  windowMs: number;
  message: string;
}

export const INVITE_LIMIT: Limit = {
  max: MAX_ATTEMPTS,
  windowMs: WINDOW_MS,
  message: "Too many attempts. Please try again later.",
};

export async function reserveAttempt(
  db: Firestore,
  keys: string[],
  nowMs: number,
  limit: Limit = INVITE_LIMIT,
): Promise<Reservation> {
  const unique = [...new Set(keys)];
  return db.runTransaction(async (tx) => {
    const refs = unique.map((k) => db.collection(COLLECTION).doc(k));
    const snaps = await tx.getAll(...refs);

    const next = snaps.map((snap) => {
      const data = snap.data();
      const windowStart = data?.windowStart instanceof Timestamp ? data.windowStart.toMillis() : 0;
      const live = nowMs - windowStart < limit.windowMs;
      return {
        windowStart: live ? windowStart : nowMs,
        attempts: live ? Number(data?.attempts ?? 0) : 0,
      };
    });

    const blocked = next.filter((s) => s.attempts >= limit.max);
    if (blocked.length > 0) {
      const unlockAt = Math.max(...blocked.map((s) => s.windowStart + limit.windowMs));
      throw new HttpsError("resource-exhausted", limit.message, {
        reason: "rate-limited",
        retryAfterSeconds: Math.ceil((unlockAt - nowMs) / 1000),
      });
    }

    const windowStarts = new Map<string, number>();
    next.forEach((s, i) => {
      windowStarts.set(unique[i], s.windowStart);
      tx.set(refs[i], {
        windowStart: Timestamp.fromMillis(s.windowStart),
        attempts: s.attempts + 1,
        // Firestore TTL policy on this field cleans old counters up.
        expireAt: Timestamp.fromMillis(s.windowStart + 2 * limit.windowMs),
      });
    });
    return { keys: unique, windowStarts };
  });
}

/** Give back a reserved slot (only if its window is still the current one). */
export async function refundAttempt(db: Firestore, reservation: Reservation): Promise<void> {
  await db.runTransaction(async (tx) => {
    const refs = reservation.keys.map((k) => db.collection(COLLECTION).doc(k));
    const snaps = await tx.getAll(...refs);
    snaps.forEach((snap, i) => {
      const data = snap.data();
      if (!data || !(data.windowStart instanceof Timestamp)) return;
      if (data.windowStart.toMillis() !== reservation.windowStarts.get(reservation.keys[i])) return;
      tx.update(refs[i], { attempts: Math.max(0, Number(data.attempts ?? 0) - 1) });
    });
  });
}
