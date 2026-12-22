import { Link } from "react-router";
import { Layout } from "../Layout";
import { DELETION_DAYS, LAST_UPDATED, RECONFIRM_DEADLINE, RESPONSIBLE_PARTY } from "../legal";

/** The POPIA privacy notice (SPEC §7), in plain language. */
export function PrivacyPage() {
  const { legalName, contactEmail } = RESPONSIBLE_PARTY;
  const mail = <a href={`mailto:${contactEmail}`}>{contactEmail}</a>;
  return (
    <Layout>
      <article className="stack prose">
        <h1>Privacy notice</h1>
        <p className="muted small">Last updated {LAST_UPDATED}</p>
        <p>
          Lift Buddy helps parents at Victoria Park High School find other parents nearby to share school lifts with.
          This notice explains what we keep about you, why, who sees it and how to have it removed. It's written to meet
          South Africa's Protection of Personal Information Act (POPIA).
        </p>

        <h2>Who is responsible</h2>
        <p>
          Lift Buddy is run by {legalName}, who is the responsible party and Information Officer under POPIA. For any
          question or request about your information, email {mail}.
        </p>

        <h2>What we keep</h2>
        <p>Only what's needed to introduce you to nearby parents:</p>
        <ul>
          <li>
            <strong>From your Google sign-in:</strong> your name, email address and profile picture link, so you can
            sign in again. We don't ask Google for your contacts, calendar or anything else.
          </li>
          <li>
            <strong>Your WhatsApp number</strong>, checked with a text message.
          </li>
          <li>
            <strong>Your profile:</strong> the name you show other parents, your suburb, an approximate home location,
            your car's make, model, colour and registration (if you add them), and your children's grades.
          </li>
          <li>
            <strong>Your listing:</strong> whether you're offering or looking for lifts, mornings or afternoons, which
            days, free seats and a short note.
          </li>
          <li>
            <strong>Records of contact:</strong> when you message another parent through Lift Buddy, we record who and
            when.
          </li>
          <li>
            <strong>How you joined:</strong> which invite code you used, and when you agreed to this notice.
          </li>
        </ul>

        <h2>Your children</h2>
        <p>
          We keep each child's grade and nothing else: no names, ages, photos or class. By adding a child, you confirm
          you're their parent or guardian and agree to us keeping their grade for this purpose.
        </p>

        <h2>Your home location</h2>
        <p>
          You place a pin on your home, but the exact spot never leaves your phone. Before saving, the app moves it a
          random 250–500 m in a random direction, and only that moved point is stored. Other parents see a circle about
          1 km across and a distance rounded to half a kilometre.
        </p>

        <h2>Who can see what</h2>
        <ul>
          <li>
            <strong>Parents in your grade group</strong> (only those who joined with an invite code) see your name,
            suburb, approximate location, car, children's grades and listing. Parents in other groups don't.
          </li>
          <li>
            <strong>Your WhatsApp number</strong> is never shown in the directory. A parent gets it only when they tap
            "Message on WhatsApp" on your profile. You'll see in the app who has done that.
          </li>
          <li>
            <strong>Group admins</strong> (parents who manage a grade's invite codes) also see who joined with which
            code, so they can remove people if a code leaks.
          </li>
        </ul>
        <p>We don't sell your information, show adverts or use analytics or tracking tools.</p>

        <h2>Who processes it for us</h2>
        <p>
          Lift Buddy runs on Google's Firebase services (sign-in, database, hosting and the text message check) and
          shows maps with Google Maps. The database is in Google's Johannesburg region. Sign-in records and text
          messages may be handled on Google's servers outside South Africa, under Google's data protection terms. When
          you message a parent, WhatsApp handles that conversation under its own terms.
        </p>

        <h2>Why we may use it</h2>
        <p>
          We use your information only to run the directory you signed up for, with your consent, which you give when
          you set up your profile. Giving it is voluntary, but without a WhatsApp number and profile the directory
          can't work, so you can't join without them.
        </p>

        <h2>How long we keep it</h2>
        <ul>
          <li>
            Each January we'll ask you to confirm your details are still current. If you haven't confirmed by{" "}
            {RECONFIRM_DEADLINE}, we delete your account.
          </li>
          <li>If a group admin removes you from your last group, your WhatsApp number is deleted straight away.</li>
          <li>
            Short-lived security records used to stop code guessing and number harvesting (scrambled, never your
            actual number or internet address) are deleted automatically within a few days.
          </li>
        </ul>

        <h2>Your rights</h2>
        <p>You can at any time:</p>
        <ul>
          <li>change your profile, listing and car details in the app;</li>
          <li>pause your listing so you stop appearing as available;</li>
          <li>ask for a copy of what we hold about you, or for it to be corrected;</li>
          <li>withdraw your consent and ask us to delete your account and everything linked to it.</li>
        </ul>
        <p>
          Email {mail} for any of these. We'll delete your account within {DELETION_DAYS} days of a deletion request.
        </p>
        <p>
          If you're unhappy with how we've handled your information, you can complain to the Information Regulator at{" "}
          <a href="https://inforegulator.org.za" target="_blank" rel="noreferrer">
            inforegulator.org.za
          </a>
          .
        </p>

        <h2>Keeping it safe</h2>
        <p>
          Only signed-in parents in the same grade group can read the directory, and phone numbers are handed out one
          at a time and logged. If we learn of a breach affecting your information, we'll tell you and the Information
          Regulator.
        </p>

        <h2>Changes</h2>
        <p>
          If we change this notice in a way that matters, we'll tell you before the change applies. See also the{" "}
          <Link to="/terms">terms of use</Link>.
        </p>
      </article>
    </Layout>
  );
}
