import { GoogleAuthProvider, signInWithPopup, signOut } from "firebase/auth";
import { useState } from "react";
import { Link, Navigate } from "react-router";
import { useAdminPods } from "../admin/useAdminPods";
import { ContactedYou } from "../contact/ContactedYou";
import { Directory } from "../directory/DirectorySection";
import { shouldNudgeToPost } from "../directory/directory";
import { auth } from "../firebase";
import { joinErrorMessage } from "../join/errors";
import { Layout } from "../Layout";
import { describeListing, type ListingDoc } from "../listing/listing";
import { useStatusToggle } from "../listing/PauseCard";
import { useMyListing } from "../listing/useMyListing";
import { isProfileComplete } from "../profile/member";
import { currentProfile, useSession, type Membership } from "../session";

/**
 * "/": returning parents sign in here and go straight to their pod; only
 * genuinely new parents need a code (SPEC §6, returning users).
 */
export function HomePage() {
  const { user, memberships } = useSession();
  const { listing, reload } = useMyListing(user?.uid, memberships);
  const adminPods = useAdminPods(user?.uid, memberships);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
    } catch (err) {
      setError(joinErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (user === undefined || (user && memberships === undefined)) {
    return (
      <Layout>
        <p className="muted" aria-busy="true">
          Loading…
        </p>
      </Layout>
    );
  }

  if (!user) {
    return (
      <Layout>
        <div className="stack">
          <h1>Lifts with parents near you</h1>
          <p>Find parents at your school who live nearby and drive at similar times, then sort out lifts together on WhatsApp.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="primary google" onClick={signIn} disabled={busy}>
            {busy ? "Signing in…" : "Sign in with Google"}
          </button>
          <p className="muted small">
            New here? <Link to="/join">Join with an invite code</Link> from your grade's WhatsApp group.
          </p>
        </div>
      </Layout>
    );
  }

  if (memberships!.length === 0) {
    return (
      <Layout>
        <div className="stack">
          <h1>You're not in a pod yet</h1>
          <p>Signed in as {user.email}. To join, use the invite code shared in your grade's WhatsApp group.</p>
          <Link to="/join" className="button primary">
            Enter an invite code
          </Link>
          <button type="button" className="link" onClick={() => signOut(auth)}>
            Sign out
          </button>
        </div>
      </Layout>
    );
  }

  const profile = currentProfile(memberships!)!;
  if (!isProfileComplete(profile)) return <Navigate to="/profile" replace />;

  // Browsing is never gated on posting; the nudge only grows after ~2 days (SPEC §5.6).
  const firstJoined = Math.min(...memberships!.map((m) => m.data.joinedAt?.toMillis() ?? Date.now()));
  const nudge = shouldNudgeToPost(firstJoined, Date.now());

  return (
    <Layout>
      <div className="stack" data-testid="member-home">
        <h1>Hi {profile.displayName}</h1>
        <MyListingSummary uid={user.uid} memberships={memberships!} listing={listing} nudge={nudge} reload={reload} />
        <ContactedYou uid={user.uid} />
        <Directory uid={user.uid} myLocation={profile.location} memberships={memberships!} />
        <nav className="stack-tight account-links" aria-label="Account">
          {adminPods.map((p) => (
            <Link key={p.podId} to={`/admin/${p.podId}`}>
              Manage {p.podName} invite codes
            </Link>
          ))}
          <Link to="/profile">Edit your profile</Link>
          <Link to="/join">Join another grade's pod</Link>
          <button type="button" className="link" onClick={() => signOut(auth)}>
            Sign out
          </button>
        </nav>
      </div>
    </Layout>
  );
}

function MyListingSummary({
  uid,
  memberships,
  listing,
  nudge,
  reload,
}: {
  uid: string;
  memberships: Membership[];
  listing: ListingDoc | null | undefined;
  nudge: boolean;
  reload: () => Promise<void>;
}) {
  if (listing === undefined) return null;
  if (listing === null && !nudge) {
    return (
      <p className="muted small" data-testid="my-listing">
        Just looking for now? That's fine. <Link to="/listing">Post your lift times</Link> when you're ready.
      </p>
    );
  }
  if (listing === null) {
    return (
      <div className="summary" data-testid="my-listing">
        <p>Post your lift times so parents nearby can see whether they fit with theirs.</p>
        <Link to="/listing" className="button primary">
          Post your lift times
        </Link>
      </div>
    );
  }
  if (listing.status === "paused") {
    return <PausedSummary uid={uid} memberships={memberships} listing={listing} reload={reload} />;
  }
  const d = describeListing(listing);
  return (
    <div className="summary" data-testid="my-listing">
      <p className="muted small">Your listing</p>
      <p className={`badge role-badge ${listing.type}`}>{d.badge}</p>
      <p>{d.when}</p>
      {d.seats && <p>{d.seats}</p>}
      {listing.note && <p className="muted small">“{listing.note}”</p>}
      <Link to="/listing">Edit your listing</Link>
    </div>
  );
}

/** A paused parent sees that first, with a one-tap way back (easy to forget after the holidays). */
function PausedSummary({
  uid,
  memberships,
  listing,
  reload,
}: {
  uid: string;
  memberships: Membership[];
  listing: ListingDoc;
  reload: () => Promise<void>;
}) {
  const { busy, error, change } = useStatusToggle(uid, memberships, listing, () => void reload());
  const d = describeListing(listing);
  return (
    <div className="summary paused" data-testid="my-listing">
      <p className="muted small">Your listing</p>
      <p className="badge muted-badge">Paused</p>
      <p>Parents still see you, listed after everyone else.</p>
      <p className="muted small">
        {d.badge} · {d.when}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="primary" disabled={busy} onClick={() => change("active")}>
        {busy ? "Saving…" : "Resume listing"}
      </button>
      <Link to="/listing">Edit your listing</Link>
    </div>
  );
}
