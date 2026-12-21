# Lift Buddy

Invite-only lift directory for one school. See `SPEC.md.md` for the full v1 spec.

## Layout

```
firebase.json            Firestore, Functions, Hosting and emulator config
.firebaserc              Project alias (currently the offline demo project)
firestore.rules          Security rules (SPEC §7)
firestore.indexes.json   Indexes + TTL policy on rateLimits.expireAt
functions/               Cloud Functions (TypeScript)
  src/index.ts             validateInvite, redeemInvite callables
  src/invites/code.ts      Code format: generate + normalise
  src/invites/redeem.ts    Validation and transactional redemption (SPEC §6)
  src/invites/rateLimit.ts 5 guesses per hour per IP / uid / phone
  test/                    Function tests (run against the Firestore emulator)
tests/rules/             Security rules tests
web/                     (not built yet) PWA, served from web/dist
```

## Setup

Requires Node 22+ and a JDK (Java 21 works with the pinned Firebase CLI 15; CLI 16 needs Java 25).

```
npm install      # also installs functions/ dependencies
npm test         # starts the Firestore emulator and runs rules + function tests
npm run build    # compiles functions to functions/lib
```

`.firebaserc` points at `demo-lift-buddy`, a demo project ID that only works with
the emulators and can't be deployed. Replace it with the real project ID before deploying.

## Data notes

- Memberships and listings live under their pod: `pods/{podId}/members/{uid}` and
  `pods/{podId}/listings/{id}`. A parent can be in several pods; find yours with
  `collectionGroup('members').where('uid', '==', myUid)`.
- Profile edits must update every one of the parent's membership docs (batched write).
- Phone numbers live in `memberContacts/{uid}` (owner-readable, function-written), not on
  membership docs. Those are readable by the whole pod and rules can't hide one field.
- Membership creation, invites, contact events, pod admin actions and account deletion are
  function-only.
