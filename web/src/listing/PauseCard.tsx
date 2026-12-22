import { useState } from "react";
import type { Membership } from "../session";
import type { ListingDoc, ListingStatus } from "./listing";
import { setListingStatus } from "./saveListing";

/** Pause or resume straight away, for every pod at once. */
export function useStatusToggle(
  uid: string,
  memberships: Membership[],
  listing: ListingDoc,
  onChanged: (status: ListingStatus) => void,
) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(status: ListingStatus) {
    setBusy(true);
    setError(null);
    try {
      await setListingStatus(uid, memberships, listing, status);
      onChanged(status);
    } catch {
      setError(
        `We couldn't ${status === "paused" ? "pause" : "resume"} your listing. Check your connection and try again.`,
      );
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, change };
}

/**
 * The pause toggle on "My listing" (SPEC §5.8): for holidays or when a lift
 * club is full. Pausing never deletes, so the parent stays findable as a
 * backup when someone else's arrangement falls through.
 */
export function PauseCard({
  uid,
  memberships,
  listing,
  onChanged,
}: {
  uid: string;
  memberships: Membership[];
  listing: ListingDoc;
  onChanged: (status: ListingStatus) => void;
}) {
  const [announce, setAnnounce] = useState("");
  const { busy, error, change } = useStatusToggle(uid, memberships, listing, (status) => {
    setAnnounce(status === "paused" ? "Listing paused." : "Listing resumed.");
    onChanged(status);
  });
  const paused = listing.status === "paused";

  return (
    <section className={`pause-card${paused ? " paused" : ""}`} aria-labelledby="pause-heading" data-testid="pause-card">
      <h2 id="pause-heading">{paused ? "Your listing is paused" : "Away, or your lift club is full?"}</h2>
      <p className="small">
        {paused
          ? "Parents still see you, marked Paused and listed after everyone else. Resume when you need lifts again."
          : "Pause your listing. Parents will still see you, marked Paused and listed after everyone else, in case they need a backup later."}
      </p>
      <p className="sr-only" role="status">
        {announce}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className={paused ? "primary" : "secondary"}
        disabled={busy}
        onClick={() => change(paused ? "active" : "paused")}
      >
        {busy ? "Saving…" : paused ? "Resume listing" : "Pause listing"}
      </button>
    </section>
  );
}
