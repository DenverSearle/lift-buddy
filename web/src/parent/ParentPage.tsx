import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { revealContact } from "../api";
import { buildIntro, contactErrorMessage, firstName, whatsAppLink } from "../contact/intro";
import { Avatar, PeriodPills } from "../directory/Avatar";
import { formatDistance, formatGrades, type DirectoryEntry } from "../directory/directory";
import { roleOf } from "../directory/roles";
import { Layout } from "../Layout";
import { describeListing, type ListingDoc } from "../listing/listing";
import { useMyListing } from "../listing/useMyListing";
import { ApproxMap } from "../map/ApproxMap";
import { SCHOOL } from "../profile/area";
import { isProfileComplete, type MemberDoc } from "../profile/member";
import { currentProfile, useSession } from "../session";
import { useParent } from "./useParent";

/** Parent detail (SPEC §5.7). Their number never reaches the page: it goes straight into the wa.me link. */
export function ParentPage() {
  const { uid = "" } = useParams();
  const { user, memberships } = useSession();

  if (user === undefined || (user && memberships === undefined)) return <Loading />;
  if (!user || memberships!.length === 0) return <Navigate to="/" replace />;
  const me = currentProfile(memberships!)!;
  if (!isProfileComplete(me)) return <Navigate to="/profile" replace />;
  if (uid === user.uid) return <Navigate to="/listing" replace />;

  return <ParentDetail uid={uid} myUid={user.uid} me={me} />;
}

function Loading() {
  return (
    <Layout>
      <p className="muted" aria-busy="true">
        Loading…
      </p>
    </Layout>
  );
}

function BackLink() {
  const navigate = useNavigate();
  // Back keeps the directory's filters (they're in its URL); a direct visit goes home.
  const hasHistory = (window.history.state as { idx?: number } | null)?.idx;
  return (
    <Link
      to="/"
      className="back small"
      onClick={(e) => {
        if (hasHistory) {
          e.preventDefault();
          navigate(-1);
        }
      }}
    >
      ← All parents
    </Link>
  );
}

function ParentDetail({ uid, myUid, me }: { uid: string; myUid: string; me: MemberDoc }) {
  const { memberships } = useSession();
  const entry = useParent(uid, myUid, me.location, memberships!);
  const { listing: myListing } = useMyListing(myUid, memberships);

  if (entry === undefined) return <Loading />;
  if (entry === null) {
    return (
      <Layout>
        <div className="stack">
          <BackLink />
          <h1>We couldn't find this parent</h1>
          <p className="muted">They may have left your pod or taken their listing down.</p>
        </div>
      </Layout>
    );
  }

  const d = describeListing(entry.listing);
  const first = firstName(entry.name);
  const where = [
    entry.areaLabel && entry.areaLabel !== "Other area" ? entry.areaLabel : null,
    entry.distanceM != null ? formatDistance(entry.distanceM) : null,
    formatGrades(entry.grades) || null,
  ].filter(Boolean);
  const car = entry.car && [entry.car.colour, entry.car.make, entry.car.model].filter(Boolean).join(" ");

  return (
    <Layout>
      <div className="stack" data-testid="parent-detail">
        <BackLink />
        <div className="detail-head">
          <Avatar name={entry.name} role={roleOf(entry.listing)} large />
          <div>
            <div className="name-line">
              <h1>{entry.name}</h1>
              <PeriodPills period={entry.listing.period} />
            </div>
            <p className="muted">{where.join(" · ")}</p>
          </div>
        </div>

        {entry.listing.status === "paused" && (
          <p className="notice">
            {first} has paused their listing, so they may not need lifts right now. You can still get in touch.
          </p>
        )}

        <div className="detail-listing">
          <span className={`badge role-badge ${entry.listing.type}`}>{d.badge}</span>
          <p>{d.when}</p>
          {d.seats && <p>{d.seats}</p>}
          {entry.listing.note && <p className="quote">“{entry.listing.note}”</p>}
        </div>

        {car && (
          <div>
            <p className="section-label">Car</p>
            <p>
              {car}
              {entry.car!.plate && <span className="muted"> · {entry.car!.plate}</span>}
            </p>
          </div>
        )}

        {me.location && entry.location && (
          <ApproxMap me={me.location} them={entry.location} theirName={entry.name} />
        )}

        <Handoff entry={entry} me={me} myListing={myListing ?? null} />
        <p className="muted small">
          Lift Buddy introduces parents. It doesn't check drivers, licences or vehicles, so agree the details yourselves.
        </p>
      </div>
    </Layout>
  );
}

/** "Message on WhatsApp", behind a confirmation sheet (SPEC §5.7). */
function Handoff({ entry, me, myListing }: { entry: DirectoryEntry; me: MemberDoc; myListing: ListingDoc | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const first = firstName(entry.name);

  useEffect(() => () => dialog.current?.close(), []);

  const open = () => {
    setError(null);
    dialog.current?.showModal();
  };

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const { data } = await revealContact({ toUid: entry.uid });
      const text = buildIntro({
        toName: entry.name,
        myName: me.displayName,
        school: SCHOOL.name,
        myArea: me.areaLabel,
        theirArea: entry.areaLabel,
        myPeriod: myListing?.period ?? null,
        theirPeriod: entry.listing.period,
      });
      dialog.current?.close();
      setOpened(true);
      window.location.assign(whatsAppLink(data.phone, text));
    } catch (err) {
      setError(contactErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="primary whatsapp" onClick={open}>
        Message on WhatsApp
      </button>
      {opened && (
        <p className="muted small" role="status">
          WhatsApp should open now. If it didn't, tap the button again.
        </p>
      )}

      <dialog ref={dialog} className="sheet" aria-labelledby="handoff-title" onClose={() => setBusy(false)}>
        <div className="stack">
          <h2 id="handoff-title">Message {first} on WhatsApp?</h2>
          <p>This opens WhatsApp and shares your name and number with {first}. Continue?</p>
          <p className="muted small">{first} will also see in Lift Buddy that you've been in touch.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="primary" onClick={confirm} disabled={busy}>
            {busy ? "Opening WhatsApp…" : "Continue"}
          </button>
          <button type="button" className="link" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </dialog>
    </>
  );
}
