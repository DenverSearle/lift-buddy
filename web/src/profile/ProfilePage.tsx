import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { db } from "../firebase";
import { Layout } from "../Layout";
import { PinPicker } from "../map/PinPicker";
import { PRIVACY_NOTICE_VERSION } from "../legal";
import { currentProfile, useSession, type Membership } from "../session";
import { GRADES, SCHOOL, SUBURBS } from "./area";
import { locationToStore, type LatLng } from "./geo";
import { isProfileComplete, type Car } from "./member";

/** Profile setup and editing (SPEC §5.4). */
export function ProfilePage() {
  const { user, memberships } = useSession();

  if (user === undefined || (user && memberships === undefined)) {
    return (
      <Layout>
        <p className="muted" aria-busy="true">
          Loading…
        </p>
      </Layout>
    );
  }
  if (!user || memberships!.length === 0) return <Navigate to="/" replace />;

  return <ProfileForm uid={user.uid} googleName={user.displayName ?? ""} memberships={memberships!} />;
}

const EMPTY_CAR: Car = { make: "", model: "", colour: "", plate: "" };

function ProfileForm({ uid, googleName, memberships }: { uid: string; googleName: string; memberships: Membership[] }) {
  const navigate = useNavigate();
  const { refreshMemberships } = useSession();
  const profile = currentProfile(memberships)!;
  const isNew = !isProfileComplete(profile);
  const alreadyConsented = Boolean(profile.consentAt);

  const [name, setName] = useState(profile.displayName || googleName);
  // The real pin as placed in this visit. Held in memory only, never saved or logged.
  const [pin, setPin] = useState<LatLng | null>(null);
  const [areaLabel, setAreaLabel] = useState(profile.areaLabel ?? "");
  const [grades, setGrades] = useState<string[]>(profile.children.length ? profile.children.map((c) => c.grade) : [""]);
  const [car, setCar] = useState<Car>(profile.car ?? EMPTY_CAR);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const stored = profile.location;
  const carEntered = Object.values(car).some((v) => v.trim());

  function validate(): string[] {
    const e: string[] = [];
    if (!name.trim()) e.push("Add your name.");
    if (!pin && !stored) e.push("Move the map so the pin sits on your home.");
    if (!areaLabel) e.push("Choose your suburb.");
    if (grades.some((g) => !g)) e.push("Choose a grade for each child.");
    if (carEntered && (!car.make.trim() || !car.model.trim() || !car.colour.trim())) {
      e.push("Add your car's make, model and colour, or leave the car section empty.");
    }
    if (!alreadyConsented && !consent) e.push("Tick the box to agree to the privacy notice.");
    return e;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problems = validate();
    setErrors(problems);
    if (problems.length) return;

    setBusy(true);
    try {
      const location = pin ? locationToStore(pin, stored) : stored!;
      const fields = {
        displayName: name.trim(),
        areaLabel,
        location,
        car: carEntered
          ? { make: car.make.trim(), model: car.model.trim(), colour: car.colour.trim(), plate: car.plate.trim() }
          : null,
        children: grades.map((grade) => ({ grade })),
        lastConfirmedAt: serverTimestamp(),
        ...(alreadyConsented ? {} : { consentAt: serverTimestamp(), consentVersion: PRIVACY_NOTICE_VERSION }),
      };
      // The profile is copied into each pod the parent belongs to; keep them all in step.
      const batch = writeBatch(db);
      for (const m of memberships) batch.update(doc(db, "pods", m.podId, "members", uid), fields);
      await batch.commit();
      await refreshMemberships();
      navigate("/");
    } catch {
      setErrors(["We couldn't save your profile. Check your connection and try again."]);
      setBusy(false);
    }
  }

  const setCarField = (k: keyof Car) => (e: ChangeEvent<HTMLInputElement>) => setCar({ ...car, [k]: e.target.value });

  return (
    <Layout>
      <form onSubmit={onSubmit} className="stack" noValidate>
        <h1>{isNew ? "Set up your profile" : "Your profile"}</h1>
        {isNew && <p className="muted">This is what other parents in your pod see. It takes about a minute.</p>}

        <div className="stack">
          <label htmlFor="name" className="section-label">
            Your name
          </label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
        </div>

        <fieldset className="stack">
          <legend>Where you live</legend>
          <p className="small">Move the map so the pin sits on your home.</p>
          <p className="helper">Only your general area is shown to other parents. Never your exact address.</p>
          <PinPicker initial={stored ?? SCHOOL.location} onChange={setPin} />
          <label htmlFor="suburb">Suburb</label>
          <select id="suburb" value={areaLabel} onChange={(e) => setAreaLabel(e.target.value)}>
            <option value="">Choose your suburb</option>
            {SUBURBS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </fieldset>

        <fieldset className="stack">
          <legend>Your children</legend>
          <p className="muted small">Grade only. We don't ask for names or ages.</p>
          {grades.map((g, i) => (
            <div key={i} className="child-row">
              <label htmlFor={`grade-${i}`}>Child {i + 1}</label>
              <select
                id={`grade-${i}`}
                value={g}
                onChange={(e) => setGrades(grades.map((x, j) => (j === i ? e.target.value : x)))}
              >
                <option value="">Grade</option>
                {GRADES.map((gr) => (
                  <option key={gr} value={gr}>
                    Grade {gr}
                  </option>
                ))}
              </select>
              {grades.length > 1 && (
                <button
                  type="button"
                  className="link"
                  aria-label={`Remove child ${i + 1}`}
                  onClick={() => setGrades(grades.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {grades.length < 6 && (
            <button type="button" className="link" onClick={() => setGrades([...grades, ""])}>
              Add another child
            </button>
          )}
        </fieldset>

        <fieldset className="stack">
          <legend>Your car</legend>
          <p className="muted small">
            Optional, but parents are much more comfortable when they can recognise the car that's collecting their child.
          </p>
          <div className="grid-2">
            <div className="stack-tight">
              <label htmlFor="make">Make</label>
              <input id="make" value={car.make} onChange={setCarField("make")} placeholder="Toyota" maxLength={40} />
            </div>
            <div className="stack-tight">
              <label htmlFor="model">Model</label>
              <input id="model" value={car.model} onChange={setCarField("model")} placeholder="Corolla" maxLength={40} />
            </div>
            <div className="stack-tight">
              <label htmlFor="colour">Colour</label>
              <input id="colour" value={car.colour} onChange={setCarField("colour")} placeholder="White" maxLength={40} />
            </div>
            <div className="stack-tight">
              <label htmlFor="plate">Number plate</label>
              <input
                id="plate"
                value={car.plate}
                onChange={setCarField("plate")}
                placeholder="CA 123-456"
                maxLength={20}
                autoCapitalize="characters"
              />
            </div>
          </div>
        </fieldset>

        {alreadyConsented ? (
          <p className="muted small">
            You agreed to the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy notice</Link> on{" "}
            {profile.consentAt!.toDate().toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" })}.
          </p>
        ) : (
          <label className="consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              I'm the parent or guardian of the children listed. I agree to the{" "}
              <Link to="/terms" target="_blank">
                terms of use
              </Link>
              , to Lift Buddy storing these details as set out in the{" "}
              <Link to="/privacy" target="_blank">
                privacy notice
              </Link>
              , and to parents in my pod seeing my name, general area, car and children's grades. My WhatsApp number is
              only shared with a parent who taps "Message on WhatsApp".
            </span>
          </label>
        )}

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
          {busy ? "Saving…" : isNew ? "Save and continue" : "Save changes"}
        </button>
        {!isNew && (
          <Link to="/" className="muted small">
            Cancel
          </Link>
        )}
      </form>
    </Layout>
  );
}
