# Lift Buddy — v1 Build Specification

Handover document for implementation. Scope is deliberately narrow: this is a
**directory**, not a booking system.

---

## 1. What this is

A closed, invite-only directory that helps parents at a single school find other
parents who live nearby and drive at compatible times. The app introduces them
and then gets out of the way — all coordination happens in WhatsApp.

### Explicit non-goals for v1

Do not build any of the following. They are out of scope and adding them will
sink the timeline:

- In-app chat or messaging
- Trip scheduling, booking, or seat reservation
- Attendance tracking, check-in/check-out, live location
- Payments, fuel splitting, or a reciprocity/credit ledger
- Ratings, reviews, or reputation scores
- Push notifications for trips
- Multi-school support
- Other destinations (workplaces, gyms, clubs) and open neighbourhood groups:
  deliberately later, see §11
- Native mobile apps

### Non-negotiable framing

The product is an **introduction service**. It does not verify driving licences,
insurance, roadworthiness, or criminal records, and it is not a transport
provider. This must be stated in the terms *and* surfaced in the UI at the point
of contact — not buried in a document nobody reads.

---

## 2. Locked decisions

| Decision | Choice |
|---|---|
| Product shape | Directory only; parents self-organise |
| Launch scope | One school, pilot pod(s) |
| Pilot school | Victoria Park High School (grades 8–12) |
| Authentication | Google sign-in (Firebase Auth) |
| Trust model | Invite codes circulated in existing grade WhatsApp groups |
| Contact channel | Handoff to WhatsApp via `wa.me` deep link |
| Lift settlement | Left entirely to parents |
| App name | Lift Buddy (two words, capital L and B) |
| Platform | Installable PWA |
| Maps | Google Maps JavaScript API |
| Location privacy | Client-side jitter (§7) |
| Personal invites | Deferred past v1 — pod codes only |
| POPIA responsible party | Denverino (project owner) |

---

## 3. Stack

- **Frontend:** React + Vite, PWA (installable, offline shell). No app stores.
- **Auth:** Firebase Auth — Google provider + phone provider for OTP.
- **Data:** Firestore.
- **Server logic:** Cloud Functions (callable) for anything privileged.
- **Maps:** Google Maps JavaScript API (Dynamic Maps). See §3.1.
- **Hosting:** Firebase Hosting.

Distribution is a WhatsApp link. Users install from the browser prompt.

PWA manifest: `name` and `short_name` are both "Lift Buddy". Always write it as
two words in UI copy, the manifest and the page title; a separate weightlifting
app uses "LiftBuddy" as one word.

### 3.1 Maps setup

- Enable **Maps JavaScript API only.** Do not enable Geocoding or Places — the
  app doesn't need them (see area label in §5.4).
- Lives in the same Google Cloud project as Firebase. Billing must be enabled,
  but Dynamic Maps includes 10,000 free map loads per month, which a single-school
  pilot will not come close to.
- Restrict the API key to the Maps JavaScript API and to the hosting domain's
  HTTP referrers (`*.web.app`, `*.firebaseapp.com`, plus any custom domain and
  `localhost` for dev).
- Set a billing budget alert (e.g. USD 5) and a daily request quota on the API,
  so a leaked key or a render loop cannot run up a bill.
- Load the map lazily: only when the user opens map view, the detail screen, or
  the pin-drag step. The directory defaults to the list view.
- Keep map calls behind a thin `MapView` / `PinPicker` component so the provider
  could be swapped later without touching screens.

---

## 4. Data model (Firestore)

```
pods/{podId}
  schoolName:    "Victoria Park High School"
  podName:       "Grade 8"
  slug:          "victoria-park-high-g8"
  codePrefix:    "VPHS-G8"           // school and pod part of new codes (§6)
  adminUids:     [uid, ...]
  createdAt:     timestamp

pods/{podId}/members/{uid}         // one doc per pod the parent belongs to
  uid:           string
  displayName:   string
  areaLabel:     "Walmer"            // picked from a fixed suburb list
  location:      { lat, lng }        // jittered, see §7
  car:           { make, model, colour, plate } | null
  children:      [{ grade: "8" }, ...]   // grade ONLY
  invitedBy:     uid | null
  viaCode:       codeId | null
  joinedAt:      timestamp
  lastConfirmedAt: timestamp
  consentAt:     timestamp | null    // POPIA consent, server time (§7)
  consentVersion: string | null      // privacy notice version agreed to

memberContacts/{uid}               // owner-readable, function-written only
  phone:         E.164, verified

pods/{podId}/listings/{uid}       // one per member per pod, same in each pod
  uid:           string
  type:          "offering" | "looking" | "both"
  period:        "am" | "pm" | "both"
  days:          ["mon","tue","wed","thu","fri"]
  seats:         number | null       // offering only
  note:          string, max 140 chars
  status:        "active" | "paused"
  updatedAt:     timestamp

invites/{codeId}
  code:          "VPHS-G8-7X2MPQ"
  podId:         string
  type:          "pod" | "personal"
  createdBy:     uid
  maxUses:       number
  usedCount:     number
  createdAt:     timestamp
  expiresAt:     timestamp
  revokedAt:     timestamp | null
  pinnedPhone:   E.164 | null

contactEvents/{eventId}
  fromUid, toUid, podId, createdAt
```

### Notes

- A parent may belong to several pods (e.g. children in Grade 8 and Grade 11).
  Each membership is its own document under that pod, so pod isolation is
  structural and each join keeps its own chain of custody. Profile fields are
  copied into a new pod's membership when the parent joins it; the client keeps
  them in step by updating all of the parent's membership docs together.
- The phone number lives in `memberContacts/{uid}`, not on the membership doc:
  the whole pod can read membership docs and rules cannot hide a single field.
- `invitedBy` and `viaCode` are the chain of custody. If a code leaks, they are
  the only way to identify and remove everyone who entered through it. Include
  them from day one — backfilling is impossible.
- Store **grade only** for children. No names, no ages, no photos, no school
  class. Every additional child field is liability with no matching benefit.
- `lastConfirmedAt` supports the annual re-confirmation cycle (§10).

---

## 5. Screens

### 5.1 Invite (`/join/:code?`)

- Single code input, prefilled from the deep link path.
- Validate the code **before** sign-in via a callable function. On success show
  the pod name back to the user ("Victoria Park High School — Grade 8") so a wrong code fails
  immediately rather than after auth.
- Short copy explaining what the app is and that the directory is only visible
  to invited parents.

### 5.2 Google sign-in

One button, nothing else. Request `email` and `profile` scopes only — no
Contacts, no Calendar, no extras.

### 5.3 Verify WhatsApp number

- Country code defaults to `+27`.
- Six-digit OTP via Firebase phone auth.
- Frame the step as *"this is the number other parents will message you on"*.
  This converts a security chore into an obviously useful step and is where most
  drop-off would otherwise occur.
- Membership is created only **after** both sign-in and OTP succeed.

### 5.4 Profile setup

- Name — prefilled from Google, editable.
- Home area — **map pin drag, not an address field.** Helper text: *"Only your
  general area is shown to other parents. Never your exact address."*
- Suburb — picked from a fixed list of suburbs around the school, used as
  `areaLabel`. Do not reverse-geocode the pin: it adds a billed API, and
  Google's terms restrict storing Geocoding results.
- Car — make, model, colour, plate. Optional but nudged.
- Children — grade only (picker limited to grades 8–12 for the pilot), with
  "add another" for siblings.

### 5.5 Create listing

- Segmented control: offering / looking / both.
- Segmented control: morning / afternoon / both.
- Day chips: M T W T F.
- Seats free — stepper, shown only when offering.
- Note — one line, 140 chars. Placeholder: *"Leaving Walmer around 06:50, happy
  to detour slightly."*

### 5.6 Directory (home)

- Card list, sorted by distance ascending.
- Only parents with a listing appear. Paused listings follow the active ones
  (also by distance), marked *Paused*. A parent in several of your pods appears once.
- Card shows: name, area label + approximate distance ("±1.5 km"), grade,
  offering/looking badge, days, seats.
- Toggle to map view.
- Filters pinned to top: offering/looking, AM/PM, days.
- Browsing is allowed without an active listing. Prompt to post after ~2 days
  rather than hard-gating — a hard gate blocks the cautious parent who wants to
  look first.

Implementation notes (map view): the List / Map choice is kept in the URL
(`?view=map`) alongside the filters. The map shows the filtered parents as
500 m circles (paused ones fainter) and you as a grey circle. A tap lists
everyone whose circle covers that spot, nearest first, as ordinary cards. The
map's code and Google Maps load only when Map is chosen. Without a Maps key, dev
and emulator runs draw a plain SVG map; production hides the toggle. The list
remains the accessible view.

### 5.7 Parent detail

- Full listing, car details, small map with both approximate pins.
- **Phone numbers are never rendered in the DOM.** They are returned only by the
  contact function (§7).
- Single primary action: **Message on WhatsApp**.
- Confirmation sheet before the handoff: *"This opens WhatsApp and shares your
  name and number with Sarah. Continue?"*
- On confirm: write a `contactEvent`, notify the recipient, and open
  `wa.me/<number>?text=<prefilled intro>`.

Prefilled intro template:

```
Hi {name}, I'm {me} — found you on Lift Buddy for {school}. We're both
in {area} and both do {period} runs.
```

### 5.8 My listing

- Edit all listing fields.
- Prominent **pause** toggle for holidays or when their club is full.
- Pause, do not delete. A paused member stays discoverable as a future backup
  when someone else's arrangement collapses mid-year.

### 5.9 Pod admin

Visible only to `adminUids`.

- Generate pod codes with expiry and use cap.
- List of active codes with usage counts.
- **"Who joined with this code"** list rendered directly beside the revoke
  button, so leak cleanup is obvious rather than forensic.
- Revoke code (does not affect existing members).
- Remove member.

Implementation notes:
- Every admin action is a callable function (`listPodAdmin`, `createPodCode`,
  `revokePodCode`, `removeMember`): invites are never client-readable. Each
  checks the caller is in `adminUids` **and** a member of the pod.
- New codes have an 8-character tail. Admins choose 25, 50 or 100 uses and 7 or
  30 days (defaults 25 and 30). "Replace code" revokes and makes a new code with
  the same limits: two taps, the second a confirmation.
- Used-up, expired and nearly expired (3 days) codes are flagged on the admin
  page. Push or email notifications aren't built.
- Remove member deletes the membership and listing in that pod only. If it was
  their last pod, their stored number goes too. It doesn't stop them rejoining
  with a code that still works, so the admin page offers to replace that code.
  Admins can't remove themselves or other admins.
- Admins are added with `npm run make-admin -- <email> <podId>`, with `--live`
  for the live project. An admin must already be a member of the pod.

---

## 6. Invite code mechanics

### Format

`VPHS-G8-7X2MPQ` — school slug, pod slug, then 6–8 random characters from
Crockford base32 (excludes `0/O` and `1/I/L`).

The random tail is the only secret. The prefix exists so a parent can confirm
they have the right pod. **Minimum 6 random characters** — 4 is roughly a
million combinations and brute-forceable in an afternoon.

### Two types

| | Pod code | Personal invite |
|---|---|---|
| Distribution | Pasted into the grade WhatsApp group | Sent to one specific parent |
| Uses | Multi-use, capped | Single-use |
| Created by | Pod admin | Any member |
| Default cap | 25 uses | 1 use |
| Default expiry | 30 days | 7 days |
| Phone pinning | No | Optional |

**v1 ships pod codes only. Personal invites are deferred.** Do not build the
personal-invite UI or creation path. Keep the `type` and `pinnedPhone` fields in
the schema and the pinned-phone check in redemption, so adding personal invites
later needs no migration. `invitedBy` and `viaCode` are still written on every
join (for a pod code, `invitedBy` is the admin who created the code).

### Redemption

The `invites` collection is **never client-readable** — that is an enumeration
hole. Redemption runs in a callable Cloud Function, inside a Firestore
transaction:

1. Look up by code — does it exist?
2. `revokedAt` is null, `expiresAt` is in the future, `usedCount < maxUses`
3. This Google account is not already a member of this pod (membership of
   other pods is fine)
4. If `pinnedPhone` is set, it matches the verified number
5. Create membership, increment `usedCount`, write `invitedBy` and `viaCode`

The transaction is required. Without it, two parents redeeming the last slot
simultaneously both get in.

### Rate limiting

5 redemption attempts per device per hour, then lockout. Without this the random
tail is doing all the work alone.

### Lifecycle

- A code that hits its cap **auto-expires and notifies the admin** — this turns
  a silent failure ("the link doesn't work?") into a prompt to regenerate.
- Nudge the admin 3 days before a code's 30-day expiry.
- Regenerating a code must be a two-tap operation. Codes leak into wider parent
  groups and school newsletters; assume it will happen.

### Returning users

Membership binds to the Google UID. A reinstall or new phone just works — only
genuinely new parents ever see the code screen.

---

## 7. Security and privacy

### Firestore rules

- `members` and `listings`: readable only by authenticated users who have a
  membership document in the same pod. Cross-pod reads must be impossible.
- `members`: a user may write only their own documents, and may never write
  `uid`, `invitedBy`, `viaCode`, or `joinedAt`.
- `invites`: no client read or write, ever. Functions only.
- `contactEvents`: no client write. Function only.
- `pods.adminUids`: no client write.

### Location handling

Never store or expose an exact home address. Location is protected by
client-side jitter:

- On profile save, offset the dragged pin by a random bearing (0–360°) and a
  random distance between 250 m and 500 m. Persist **only** the jittered
  coordinate. The real pin must never leave the device — not in Firestore, not
  in logs, not in analytics events.
- **Don't re-jitter on every save.** If the new real pin is within 600 m of the
  stored jittered point, keep the stored point unchanged. Otherwise repeated
  saves produce a cloud of points whose average reveals the real home. Only an
  actual move generates a new jittered point.
- Distances shown in the directory are between two jittered points, so round
  them to the nearest 0.5 km and keep the "±" prefix.
- On the map, draw each parent as a soft circle (~500 m radius), never a
  precise pin.

Approximate proximity is all anyone needs to decide whether to make contact.

### Phone number handling

Numbers are excluded from every directory and detail read. A `revealContact`
callable returns the number only when the caller is a confirmed member of the
same pod, and it writes a `contactEvent` and notifies the recipient in the same
call. Logging who revealed whose number does more for real safety than any badge
or rating system.

Implementation notes: the event is written before the number is returned. The
recipient is told in the app ("Recently in touch" on their home screen, last 30
days). Each parent can reveal 20 numbers per 24 hours, which slows harvesting a
pod. Push or email notifications are not built.

### POPIA

The pilot is in South Africa and the app processes children's data, which is
special-category personal information under POPIA. Design these in rather than
bolting them on:

- Explicit consent capture at profile setup, with a timestamp.
- Data minimisation — grade only for children, jittered location, no exact
  addresses. Do not add fields "in case they're useful later".
- A working account deletion path that removes the member document, their
  listings, and their contact events.
- A stated retention period, with automatic purge of members inactive past the
  annual re-confirmation window.
- The responsible party is Denverino (project owner). The privacy notice must
  give his legal name and a contact address for access, correction and deletion
  requests. Confirm Information Officer registration with the Information
  Regulator before launch.
- A plain-language privacy notice linked from sign-up.

---

## 8. Build order

1. Firebase project, Auth (Google + phone), Firestore, hosting, empty PWA shell
2. Firestore security rules and their tests — before any feature work
3. Invite redemption function + code validation function
4. Join flow end to end: code → Google → OTP → membership created
5. Profile setup with pin drag and jitter
6. Listing create and edit
7. Directory list, sorting, filters
8. Parent detail + `revealContact` + WhatsApp handoff
9. Pause / resume
10. Pod admin: generate pod codes, list, revoke, who-joined-with-this-code
11. Map view (Google Maps JS API, lazy-loaded)
12. Privacy notice, terms, account deletion

Rules and their tests go first. Retro-fitting them to a working app is where
this kind of project leaks data.

---

## 9. Launch risks to design around

**The empty state.** The first parent through the door sees nothing and leaves.
Seed the pilot pod with 8–10 parents recruited directly, *before* the code goes
into the group chat.

**The one-and-done pattern.** Parents will use this once, form their club, and
never open it again. Retention metrics will look poor and that is expected
behaviour, not failure. Two mitigations: pause-instead-of-delete keeps people
discoverable, and an annual January re-confirmation cycle keeps the directory
from going stale.

**Code leakage.** Covered in §6 — assume it, make cleanup cheap.

---

## 10. Resolved decisions

| Question | Decision |
|---|---|
| Map provider | Google Maps JavaScript API — see §3.1 |
| Jitter or suburb-centroid snapping | Jitter — see §7 |
| Personal invites in v1 | Deferred — pod codes only |
| POPIA responsible party | Denverino (project owner) |

No open questions remain for v1.

---

## 11. Future direction (not v1)

Lift Buddy may grow from school grades into a way for anyone going from their
suburb to a shared destination (school, work, gym) to find each other. This
section records how, so v1 decisions don't close it off. None of it is v1 work.

### Principle

A pod is a **trusted group with a shared destination**. Trust comes from invite
codes passed around an existing group; the shared destination is why living
nearby is enough to match. Each phase keeps both halves until there is a
deliberate replacement for each. Open suburb pods going anywhere would drop
both at once, so growth widens what a pod can be rather than turning pods into
suburbs.

### Phases

| Phase | What it adds | Depends on |
|---|---|---|
| 1. School grades (v1, now) | Grade pods at Victoria Park High School. Success is parents finding each other and forming lift clubs; one-and-done use is expected (§9). | — |
| 2. Other closed groups, one destination | Workplaces, office parks, gyms, sports clubs. Needs a pod type; school wording supplied by the pod (today 86 lines across 19 files in `web/src` say school, grade or Victoria Park, including the privacy notice, terms and `legal.ts`); children's grades optional by pod type; a privacy notice that covers adults-only groups. | Phase 1 working |
| 3. Open neighbourhood groups, mixed destinations | A destination on each listing; matching on origin, destination and time; identity checks and reporting. Needs legal review of carrying passengers for reward (transport operating licences, e-hailing rules) and of POPIA, and rewritten terms. | Phase 2 density, and a trust mechanism to replace invite codes |

### Guardrails for v1 work

- Don't add phase 2 or 3 fields early (data minimisation, §7).
- A destination on pods or listings can be added later by plain migration; no
  backfill is impossible, unlike `invitedBy` and `viaCode` (§4).
- Avoid new hard-coded school wording where the pod document can supply it.
