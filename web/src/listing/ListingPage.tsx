import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Layout } from "../Layout";
import { isProfileComplete } from "../profile/member";
import { currentProfile, useSession, type Membership } from "../session";
import {
  DAYS,
  EMPTY_FORM,
  formFromListing,
  NOTE_MAX,
  offersLift,
  SEATS_MAX,
  SEATS_MIN,
  toListingFields,
  validateListing,
  type Day,
  type ListingDoc,
  type ListingForm,
  type ListingStatus,
  type ListingType,
  type Period,
} from "./listing";
import { PauseCard } from "./PauseCard";
import { saveListing } from "./saveListing";
import { useMyListing } from "./useMyListing";

/** Create and edit "My listing" (SPEC §5.5, §5.8), with the pause toggle. */
export function ListingPage() {
  const { user, memberships } = useSession();
  const { listing } = useMyListing(user?.uid, memberships);

  if (user === undefined || (user && memberships === undefined) || (user && memberships?.length && listing === undefined)) {
    return (
      <Layout>
        <p className="muted" aria-busy="true">
          Loading…
        </p>
      </Layout>
    );
  }
  if (!user || memberships!.length === 0) return <Navigate to="/" replace />;
  const profile = currentProfile(memberships!)!;
  if (!isProfileComplete(profile)) return <Navigate to="/profile" replace />;

  return <ListingFormView uid={user.uid} memberships={memberships!} existing={listing ?? null} areaLabel={profile.areaLabel} />;
}

function ListingFormView({
  uid,
  memberships,
  existing,
  areaLabel,
}: {
  uid: string;
  memberships: Membership[];
  existing: ListingDoc | null;
  areaLabel: string | null;
}) {
  const navigate = useNavigate();
  // The listing as stored. Pausing saves straight away, apart from the form,
  // and "Save changes" then keeps whatever the status is by then.
  const [saved, setSaved] = useState<ListingDoc | null>(existing);
  const [form, setForm] = useState<ListingForm>(existing ? formFromListing(existing) : EMPTY_FORM);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<ListingForm>) => setForm((f) => ({ ...f, ...patch }));

  const toggleDay = (d: Day) => set({ days: form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d] });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problems = validateListing(form);
    setErrors(problems);
    if (problems.length) return;

    setBusy(true);
    try {
      await saveListing(uid, memberships, toListingFields(form, uid, saved?.status ?? "active"));
      navigate("/");
    } catch {
      setErrors(["We couldn't save your listing. Check your connection and try again."]);
      setBusy(false);
    }
  }

  const area = areaLabel && areaLabel !== "Other area" ? areaLabel : "home";

  return (
    <Layout>
      <form onSubmit={onSubmit} className="stack" noValidate>
        <h1>{existing ? "Your listing" : "Post your lift times"}</h1>
        {saved && (
          <PauseCard
            uid={uid}
            memberships={memberships}
            listing={saved}
            onChanged={(status: ListingStatus) => setSaved({ ...saved, status })}
          />
        )}
        <p className="muted">
          Parents in your pod see this with your name, general area and car, so they can tell whether your times fit
          theirs.
        </p>

        <Segmented<ListingType>
          legend="Are you offering lifts or looking for one?"
          name="type"
          value={form.type}
          onChange={(type) => set({ type })}
          options={[
            ["offering", "Offering"],
            ["looking", "Looking"],
            ["both", "Both"],
          ]}
        />

        <Segmented<Period>
          legend="When?"
          name="period"
          value={form.period}
          onChange={(period) => set({ period })}
          options={[
            ["am", "Mornings"],
            ["pm", "Afternoons"],
            ["both", "Both"],
          ]}
        />

        <fieldset className="stack">
          <legend>Which days?</legend>
          <div className="day-chips">
            {DAYS.map((d) => (
              <button
                key={d.id}
                type="button"
                className="chip"
                aria-pressed={form.days.includes(d.id)}
                aria-label={d.label}
                onClick={() => toggleDay(d.id)}
              >
                {d.short}
              </button>
            ))}
          </div>
        </fieldset>

        {offersLift(form.type) && (
          <fieldset className="stack">
            <legend>Seats free</legend>
            <div className="stepper">
              <button
                type="button"
                aria-label="Fewer seats"
                onClick={() => set({ seats: Math.max(SEATS_MIN, form.seats - 1) })}
                disabled={form.seats <= SEATS_MIN}
              >
                −
              </button>
              <output aria-live="polite" data-testid="seats">
                {form.seats}
              </output>
              <button
                type="button"
                aria-label="More seats"
                onClick={() => set({ seats: Math.min(SEATS_MAX, form.seats + 1) })}
                disabled={form.seats >= SEATS_MAX}
              >
                +
              </button>
            </div>
          </fieldset>
        )}

        <div className="stack note-field">
          <label htmlFor="note" className="section-label">
            Note
          </label>
          <input
            id="note"
            value={form.note}
            onChange={(e) => set({ note: e.target.value })}
            maxLength={NOTE_MAX}
            placeholder={`Leaving ${area} around 06:50, happy to detour slightly.`}
          />
          <p className="muted small counter">
            {form.note.length}/{NOTE_MAX}
          </p>
        </div>

        {errors.length > 0 && (
          <div className="error" role="alert">
            {errors.length === 1 ? (
              errors[0]
            ) : (
              <ul>
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Saving…" : existing ? "Save changes" : "Post listing"}
        </button>
        <Link to="/" className="muted small">
          Cancel
        </Link>
      </form>
    </Layout>
  );
}

function Segmented<T extends string>({
  legend,
  name,
  value,
  onChange,
  options,
}: {
  legend: string;
  name: string;
  value: T | null;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <fieldset className="stack">
      <legend>{legend}</legend>
      <div className="segmented">
        {options.map(([v, label]) => (
          <label key={v}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
