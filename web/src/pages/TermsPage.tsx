import { Link } from "react-router";
import { Layout } from "../Layout";
import { LAST_UPDATED, RESPONSIBLE_PARTY } from "../legal";

/** Terms of use. The introduction-service framing is non-negotiable (SPEC §1). */
export function TermsPage() {
  const { legalName, contactEmail } = RESPONSIBLE_PARTY;
  return (
    <Layout>
      <article className="stack prose">
        <h1>Terms of use</h1>
        <p className="muted small">Last updated {LAST_UPDATED}</p>
        <p>
          Lift Buddy is run by {legalName}. By joining, you agree to these terms. They're short, so please read them.
        </p>

        <h2>Lift Buddy introduces parents, nothing more</h2>
        <p className="notice">
          Lift Buddy helps you find parents nearby. It doesn't check anyone's identity, driving licence, insurance,
          vehicle, roadworthiness or criminal record, and it isn't a transport service. Any lift is arranged between you
          and the other parent, and you decide whether it's safe for your child.
        </p>
        <p>Before agreeing a lift, it's worth meeting the other parent and checking for yourself:</p>
        <ul>
          <li>that they have a valid driving licence;</li>
          <li>that their car is roadworthy and insured;</li>
          <li>that there's a seat and seatbelt for every child;</li>
          <li>who will drive, the times and what happens if plans change;</li>
          <li>any sharing of costs, which is up to you both.</li>
        </ul>

        <h2>Who can join</h2>
        <p>
          Lift Buddy is for parents and guardians of learners at Victoria Park High School who've been sent an invite
          code by their grade group. Join only for yourself, with your own details.
        </p>

        <h2>Using it fairly</h2>
        <ul>
          <li>Keep invite codes inside your school's parent groups.</li>
          <li>Use other parents' details only to arrange school lifts. Don't share them, sell to them or add them to lists.</li>
          <li>Keep your listing honest and up to date, and pause it when you're not available.</li>
          <li>Be respectful. Group admins can remove anyone who misuses the app.</li>
        </ul>

        <h2>A free beta</h2>
        <p>
          Lift Buddy is free and is being tried out with a small group of parents. It may change, have faults or be
          switched off, and is provided as it is. We'll take reasonable care running it, but to the extent the law
          allows, we're not responsible for lifts, arrangements or anything that happens between parents.
        </p>

        <h2>Your information</h2>
        <p>
          The <Link to="/privacy">privacy notice</Link> explains what we keep, who sees it and how to have it deleted.
          You can stop using Lift Buddy at any time and ask for your account to be deleted.
        </p>

        <h2>Changes and contact</h2>
        <p>
          If these terms change in a way that matters, we'll tell you before the change applies. South African law
          applies. Questions: <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
        </p>
      </article>
    </Layout>
  );
}
