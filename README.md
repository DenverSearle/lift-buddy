# Lift Buddy

Invite-only lift directory for one school. See `SPEC.md.md` for the full v1 spec.

## Layout

```
firebase.json            Firestore, Functions, Hosting and emulator config
.firebaserc              Project alias (currently the offline demo project)
firestore.rules          Security rules (SPEC §7)
firestore.indexes.json   Indexes + TTL policy on rateLimits.expireAt
functions/               Cloud Functions (TypeScript)
  src/index.ts             validateInvite, redeemInvite, revealContact and pod admin callables
  src/invites/code.ts      Code format: generate + normalise
  src/invites/redeem.ts    Validation and transactional redemption (SPEC §6)
  src/invites/rateLimit.ts 5 guesses per hour per IP / uid / phone
  src/admin/podAdmin.ts    Pod admin: list, create, revoke/replace codes, remove member (SPEC §5.9)
  test/                    Function tests (run against the Firestore emulator)
tests/rules/             Security rules tests
web/                     PWA (React + Vite), built to web/dist
  src/join/                Join flow: code -> Google -> WhatsApp number -> membership
  src/pages/               Landing / returning user, privacy notice, terms
  src/legal.ts             Responsible party, contact and notice version used by both
  src/admin/               Pod admin page (/admin/:podId)
  src/map/                 Maps behind thin components (PinPicker, ApproxMap, DirectoryMap); Google or a dev SVG stand-in
  src/session.tsx          Signed-in user + their pod memberships
  scripts/seed-emulator.mjs  Dev pods and invite codes for the emulators
  scripts/make-admin.mjs     Add a parent to a pod's adminUids (emulators, or the live project with --live)
  scripts/make-icons.mjs     Logo, favicon and app icons in public/ (npm --prefix web run icons)
  scripts/live-setup.mjs     Create the live pods and their first invite codes
scripts/deploy.mjs       npm run deploy: checks, builds and publishes to the live project
  e2e/                     Playwright tests of the join flow (against emulators)
```

## Setup

Requires Node 22+ and a JDK (Java 21 works with the pinned Firebase CLI 15; CLI 16 needs Java 25).

```
npm install        # also installs functions/ and web/ dependencies
npm run dev        # emulators (auth, firestore, functions) + seed + web dev server
npm test           # rules + function tests (Firestore emulator) and web unit tests
npm run test:e2e   # join flow end to end in Edge, on fresh emulators
npm run build      # functions -> functions/lib, web -> web/dist
npm run make-admin -- <email> <podId>   # while `npm run dev` runs: make a parent a pod admin
```

`npm run dev` prints dev invite links such as http://localhost:5173/join/VPHS-G8-7X2MPQ.
The emulator's Google sign-in is a fake account picker, and SMS codes appear in the
Emulator UI (http://127.0.0.1:4000/auth) instead of being sent. Without
`VITE_GOOGLE_MAPS_API_KEY` (see `web/.env.example`), the profile screen's map is replaced
by latitude/longitude inputs, which is also what the end-to-end tests use. End-to-end tests use the
Edge that ships with Windows; set `PW_CHANNEL=chrome` (or another channel) elsewhere.

To see the pod admin page, join a pod in the running app, then run
`npm run make-admin -- <the email you signed in with> pod-g8` and reload. The home screen
shows "Manage Grade 8 invite codes".

`.firebaserc` points at `demo-lift-buddy`, a demo project ID that only works with
the emulators. The live project's ID comes from `web/.env.production.local` instead.

## Deploying

One-time setup in the Firebase console:

1. Create a project. Create its Firestore database in **africa-south1** (the functions' region).
2. Switch to the Blaze plan (needed for functions and SMS) and set a budget alert.
3. Authentication > Sign-in method: turn on **Google** and **Phone**. Under Settings > SMS region
   policy, allow South Africa only.
4. Project settings > Your apps: add a web app. Copy `web/.env.example` to
   `web/.env.production.local`, fill in its values and delete the `VITE_USE_EMULATORS` line.
5. Create a Maps JavaScript API key restricted as in SPEC §3.1, and add it as
   `VITE_GOOGLE_MAPS_API_KEY`.
6. Fill in the responsible party's legal name and contact email in `web/src/legal.ts`.
7. `npx firebase login`.

Then:

```
npm run deploy                 # refuses while step 4, 5 or 6 is missing; then builds and deploys
```

The live site is `https://<project-id>.web.app`. To create the grade pods and their first codes,
download a service account key (Project settings > Service accounts > Generate new private key),
keep it outside this folder, and in PowerShell:

```
$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\path\to\key.json"
npm run live:setup             # all grades, or: npm run live:setup -- 8 9
```

It prints a join link per grade. Join with one yourself, then
`npm run make-admin -- <your email> pod-g8 --live` to manage that grade's codes in the app.

## Data notes

- Memberships and listings live under their pod: `pods/{podId}/members/{uid}` and
  `pods/{podId}/listings/{uid}` (one listing per member, the same in each pod). A parent can be in several pods; find yours with
  `collectionGroup('members').where('uid', '==', myUid)`.
- Profile and listing edits must update every one of the parent's pods (batched write);
  joining another pod copies both across.
- Phone numbers live in `memberContacts/{uid}` (owner-readable, function-written), not on
  membership docs. Those are readable by the whole pod and rules can't hide one field.
- Membership creation, invites, contact events, pod admin actions and account deletion are
  function-only.
