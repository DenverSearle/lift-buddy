/**
 * A remembered sign-in whose account is gone (deleted, disabled, or wiped
 * by an emulator restart in dev). Firebase keeps such a user "signed in"
 * until a token refresh fails with one of these, so the app has to notice
 * and sign out itself. Network errors are not on the list: offline is not dead.
 */
const DEAD = new Set([
  "auth/invalid-refresh-token",
  "auth/user-token-expired",
  "auth/user-not-found",
  "auth/user-disabled",
  "auth/invalid-user-token",
]);

export const isDeadSignIn = (err: unknown) => DEAD.has((err as { code?: string } | null)?.code ?? "");

export const DEAD_SIGN_IN_MESSAGE = "Your sign-in had expired. Sign in with Google again to carry on.";
