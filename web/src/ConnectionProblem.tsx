import { useState, type ReactNode } from "react";
import { Layout } from "./Layout";
import { useSession } from "./session";

/**
 * Shown instead of any page when the signed-in parent's pods couldn't be
 * loaded. Without this, a connection problem looked like "not in a pod yet".
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const { user, membershipsFailed, refreshMemberships } = useSession();
  const [busy, setBusy] = useState(false);
  const [stillFailing, setStillFailing] = useState(false);
  if (!user || !membershipsFailed) return <>{children}</>;

  async function retry() {
    setBusy(true);
    setStillFailing(false);
    try {
      await refreshMemberships();
    } catch {
      setStillFailing(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout>
      <div className="stack" data-testid="connection-problem">
        <h1>We couldn't reach Lift Buddy</h1>
        <p>Check your connection, then try again.</p>
        {stillFailing && (
          <p className="error" role="alert">
            Still can't connect. Try again in a moment.
          </p>
        )}
        <button type="button" className="primary" onClick={retry} disabled={busy}>
          {busy ? "Trying…" : "Try again"}
        </button>
      </div>
    </Layout>
  );
}
