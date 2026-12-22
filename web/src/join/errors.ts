import { DEAD_SIGN_IN_MESSAGE } from "../deadSignIn";

/**
 * Plain-language messages for the join flow. Returns null for errors that
 * need no message (e.g. the parent closed the Google window themselves).
 */
export function joinErrorMessage(err: unknown): string | null {
  const e = err as { code?: string; message?: string; details?: { reason?: string; retryAfterSeconds?: number } };
  const code = e?.code ?? "";

  switch (code) {
    // ---- invite functions (messages are written server-side) ----
    case "functions/invalid-argument":
      return "That doesn't look like a Lift Buddy code. Codes look like VPHS-G8-7X2MPQ.";
    case "functions/not-found":
    case "functions/permission-denied":
      return e.message ?? GENERIC;
    case "functions/failed-precondition":
      return e.message ?? GENERIC;
    case "functions/resource-exhausted": {
      const mins = Math.max(1, Math.ceil((e.details?.retryAfterSeconds ?? 3600) / 60));
      return `Too many attempts from this device. Try again in about ${mins} minute${mins === 1 ? "" : "s"}.`;
    }
    case "unavailable": // Firestore can't connect
    case "functions/unavailable":
    case "functions/deadline-exceeded":
    case "auth/network-request-failed":
      return "We couldn't reach Lift Buddy. Check your connection and try again.";

    // ---- a remembered sign-in whose account is gone ----
    case "auth/invalid-refresh-token":
    case "auth/user-token-expired":
    case "auth/user-not-found":
    case "auth/user-disabled":
    case "auth/invalid-user-token":
      return DEAD_SIGN_IN_MESSAGE;

    // ---- Google sign-in ----
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return null;
    case "auth/popup-blocked":
      return "Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.";

    // ---- phone verification ----
    case "auth/invalid-phone-number":
    case "auth/missing-phone-number":
      return "That number doesn't look right. Check it and try again.";
    case "auth/too-many-requests":
    case "auth/quota-exceeded":
      return "Too many attempts. Wait a while and try again.";
    case "auth/invalid-verification-code":
    case "auth/missing-verification-code":
      return "That code isn't right. Check the SMS and try again.";
    case "auth/code-expired":
      return "That code has expired. Send a new one.";
    case "auth/credential-already-in-use":
    case "auth/account-exists-with-different-credential":
      return "This number is already linked to a different Google account. Sign in with that account instead.";
    case "auth/captcha-check-failed":
      return "We couldn't confirm you're not a robot. Reload the page and try again.";
  }
  return GENERIC;
}

const GENERIC = "Something went wrong. Please try again.";
