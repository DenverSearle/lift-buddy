import {
  GoogleAuthProvider,
  linkWithPhoneNumber,
  RecaptchaVerifier,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
} from "firebase/auth";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { redeemInvite, validateInvite, type PodInfo } from "../api";
import { auth } from "../firebase";
import { Layout } from "../Layout";
import { DEAD_SIGN_IN_MESSAGE, isDeadSignIn } from "../deadSignIn";
import { useSession } from "../session";
import { joinErrorMessage } from "./errors";
import { formatPhone, toE164 } from "./phone";

/**
 * Join flow (SPEC §5.1–5.3): invite code → Google sign-in → verify WhatsApp
 * number → membership created by redeemInvite. Steps a returning user has
 * already done (signed in, phone verified) are skipped.
 */
type Step = "code" | "google" | "phone" | "otp" | "joining" | "done";

const CODE_KEY = "liftbuddy.joinCode";
const STEPS: Step[] = ["code", "google", "phone"];

export function JoinPage() {
  const params = useParams();
  const navigate = useNavigate();
  const { user, refreshMemberships } = useSession();

  const [step, setStep] = useState<Step>("code");
  const [code, setCode] = useState(params.code ?? sessionStorage.getItem(CODE_KEY) ?? "");
  const [pod, setPod] = useState<PodInfo | null>(null);
  const [countryCode, setCountryCode] = useState("+27");
  const [national, setNational] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alreadyMember, setAlreadyMember] = useState(false);

  const confirmation = useRef<ConfirmationResult | null>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const recaptchaHolder = useRef<HTMLDivElement>(null);

  useEffect(() => () => verifier.current?.clear(), []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      if (isDeadSignIn(err)) {
        // The remembered account is gone: sign out and start the sign-in step again.
        await signOut(auth).catch(() => {});
        setStep("google");
        setError(DEAD_SIGN_IN_MESSAGE);
        return;
      }
      setError(joinErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // ---- step transitions ----

  async function afterCode() {
    // On a fresh page load Firebase is still restoring any remembered sign-in.
    await auth.authStateReady();
    if (!auth.currentUser) setStep("google");
    else await afterGoogle();
  }

  async function afterGoogle() {
    if (auth.currentUser?.phoneNumber) await join();
    else setStep("phone");
  }

  async function join() {
    setStep("joining");
    try {
      // Refresh the ID token so it carries the newly verified phone number.
      await auth.currentUser!.getIdToken(true);
      const { data } = await redeemInvite({ code });
      await refreshMemberships();
      sessionStorage.removeItem(CODE_KEY);
      setAlreadyMember(data.alreadyMember);
      setStep("done");
    } catch (err) {
      const reason = (err as { details?: { reason?: string } }).details?.reason;
      // The code went stale between checking and joining: start over with a new one.
      if (reason && ["not-found", "revoked", "expired", "exhausted", "malformed"].includes(reason)) {
        setPod(null);
        setStep("code");
      }
      throw err;
    }
  }

  // ---- actions ----

  const checkCode = (value: string) =>
    run(async () => {
      const { data } = await validateInvite({ code: value });
      sessionStorage.setItem(CODE_KEY, value);
      setPod(data);
      await afterCode();
    });

  // A deep link (/join/VPHS-G8-7X2MPQ) is checked straight away.
  const autoChecked = useRef(false);
  useEffect(() => {
    if (params.code && !autoChecked.current) {
      autoChecked.current = true;
      void checkCode(params.code);
    }
  }, [params.code]);

  const onCodeSubmit = (e: FormEvent) => {
    e.preventDefault();
    void checkCode(code);
  };

  const onGoogle = () =>
    run(async () => {
      const provider = new GoogleAuthProvider(); // email + profile scopes only (SPEC §5.2)
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
      await afterGoogle();
    });

  const sendCode = () =>
    run(async () => {
      const e164 = toE164(countryCode, national);
      if (!e164) {
        setError("That number doesn't look right. Check it and try again.");
        return;
      }
      // A fresh element each time: a reCAPTCHA widget can't be re-rendered in place.
      verifier.current?.clear();
      const el = document.createElement("div");
      recaptchaHolder.current!.replaceChildren(el);
      verifier.current = new RecaptchaVerifier(auth, el, { size: "invisible" });
      try {
        confirmation.current = await linkWithPhoneNumber(auth.currentUser!, e164, verifier.current);
      } catch (err) {
        // A number was already verified on this account (e.g. an earlier, unfinished join).
        if ((err as { code?: string }).code === "auth/provider-already-linked") return join();
        throw err;
      }
      setPhone(e164);
      setOtp("");
      setStep("otp");
    });

  const onPhoneSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendCode();
  };

  const onOtpSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await confirmation.current!.confirm(otp.trim());
      await join();
    });
  };

  const onSwitchAccount = () =>
    run(async () => {
      await signOut(auth);
      setStep("google");
    });

  // ---- rendering ----

  const podLine = pod && (
    <p className="pod-line" data-testid="pod-line">
      {pod.schoolName} — {pod.podName}
    </p>
  );

  const errorBox = error && (
    <p className="error" role="alert">
      {error}
    </p>
  );

  const signedInAs = user && (
    <p className="muted small">
      Signed in as {user.email}.{" "}
      <button type="button" className="link" onClick={onSwitchAccount} disabled={busy}>
        Use a different Google account
      </button>
    </p>
  );

  return (
    <Layout>
      <Progress step={step} />

      {step === "code" && (
        <form onSubmit={onCodeSubmit} className="stack">
          <h1>Join your school's Lift Buddy</h1>
          <p>
            Lift Buddy helps parents find others nearby who drive to school at similar times. Once you've found
            someone, you sort out lifts together on WhatsApp.
          </p>
          <p className="muted">
            The directory is only visible to parents who've been invited. Lift Buddy introduces parents; it doesn't
            check drivers, licences or vehicles. Read the <Link to="/terms">terms</Link> and{" "}
            <Link to="/privacy">privacy notice</Link> to see how it works and what's kept about you.
          </p>
          <label htmlFor="code">Invite code</label>
          <input
            id="code"
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="VPHS-G8-7X2MPQ"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            required
          />
          {errorBox}
          <button type="submit" className="primary" disabled={busy || !code.trim()}>
            {busy ? "Checking…" : "Continue"}
          </button>
          <p className="muted small">
            Already joined? <Link to="/">Sign in</Link>
          </p>
        </form>
      )}

      {step === "google" && (
        <div className="stack">
          {podLine}
          <h1>Sign in</h1>
          {errorBox}
          <button type="button" className="primary google" onClick={onGoogle} disabled={busy}>
            {busy ? "Signing in…" : "Continue with Google"}
          </button>
        </div>
      )}

      {step === "phone" && (
        <form onSubmit={onPhoneSubmit} className="stack">
          {podLine}
          <h1>Your WhatsApp number</h1>
          <p>This is the number other parents will message you on. We'll text it a 6-digit code to confirm it's yours.</p>
          <p className="muted small">It's never shown in the directory. A parent only gets it when they tap "Message on WhatsApp".</p>
          <label htmlFor="national">WhatsApp number</label>
          <div className="phone-row">
            <input
              aria-label="Country code"
              className="cc"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              inputMode="tel"
              autoComplete="tel-country-code"
            />
            <input
              id="national"
              name="national"
              value={national}
              onChange={(e) => setNational(e.target.value)}
              placeholder="082 123 4567"
              inputMode="tel"
              autoComplete="tel-national"
              required
            />
          </div>
          {errorBox}
          <button type="submit" className="primary" disabled={busy || !national.trim()}>
            {busy ? "Sending…" : "Send code"}
          </button>
          {signedInAs}
        </form>
      )}

      {step === "otp" && (
        <form onSubmit={onOtpSubmit} className="stack">
          {podLine}
          <h1>Enter the code</h1>
          <p>We sent a 6-digit code to {phone && formatPhone(phone)}.</p>
          <label htmlFor="otp">6-digit code</label>
          <input
            id="otp"
            name="otp"
            className="otp"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            required
          />
          {errorBox}
          <button type="submit" className="primary" disabled={busy || otp.length !== 6}>
            {busy ? "Checking…" : "Confirm"}
          </button>
          <div className="row">
            <button type="button" className="link" onClick={() => setStep("phone")} disabled={busy}>
              Use a different number
            </button>
            <button type="button" className="link" onClick={() => void sendCode()} disabled={busy}>
              Send a new code
            </button>
          </div>
        </form>
      )}

      {step === "joining" && (
        <div className="stack">
          {podLine}
          <h1>Joining…</h1>
          {errorBox}
          {error && (
            <button type="button" className="primary" onClick={() => void run(join)} disabled={busy}>
              Try again
            </button>
          )}
        </div>
      )}

      {step === "done" && (
        <div className="stack">
          {podLine}
          <h1>{alreadyMember ? "You're already in" : "You're in"}</h1>
          <p>Next, set up your profile so other parents can see roughly where you are and when you drive.</p>
          <button type="button" className="primary" onClick={() => navigate("/")}>
            Continue
          </button>
        </div>
      )}

      {/* Invisible reCAPTCHA for phone verification lives here. */}
      <div ref={recaptchaHolder} />
    </Layout>
  );
}

function Progress({ step }: { step: Step }) {
  const current = step === "otp" ? 2 : step === "joining" || step === "done" ? 3 : STEPS.indexOf(step);
  return (
    <ol className="progress" aria-label="Progress">
      {["Code", "Sign in", "Number"].map((label, i) => (
        <li key={label} className={i < current ? "done" : i === current ? "current" : ""}>
          {label}
        </li>
      ))}
    </ol>
  );
}
