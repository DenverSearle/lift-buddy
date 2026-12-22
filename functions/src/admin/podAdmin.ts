import { Firestore, Timestamp } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { HttpsError } from "firebase-functions/v2/https";
import { generateCode, MAX_TAIL_LENGTH } from "../invites/code";
import type { CallRequest, InviteDoc } from "../invites/redeem";

/**
 * Pod admin (SPEC §5.9): pod codes and members. The invites collection is
 * never client-readable, so everything an admin does goes through here.
 *
 * Only parents in the pod's adminUids who are also members of the pod pass.
 */

const DAY_MS = 86_400_000;
export const USE_CAPS = [25, 50, 100] as const;
export const EXPIRY_DAYS = [7, 30] as const;
export const DEFAULT_CAP = 25;
export const DEFAULT_DAYS = 30;
/** How many of a pod's codes the admin page shows (newest first). */
export const CODES_SHOWN = 30;

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const PREFIX = /^([A-Z0-9]{1,10})-([A-Z0-9]{1,10})$/;

type InviteWithCreated = InviteDoc & { createdAt?: Timestamp };
type Status = "active" | "used-up" | "expired" | "revoked";

export interface PodDoc {
  schoolName: string;
  podName: string;
  adminUids?: string[];
  codePrefix?: string;
}

function fail(code: "invalid-argument" | "permission-denied" | "not-found" | "failed-precondition", reason: string, message: string): never {
  throw new HttpsError(code, message, { reason });
}

function field(data: unknown, key: string): unknown {
  return data && typeof data === "object" ? (data as Record<string, unknown>)[key] : undefined;
}

function readId(data: unknown, key: string): string {
  const v = field(data, key);
  if (typeof v !== "string" || !ID.test(v)) fail("invalid-argument", "bad-request", "Something went wrong. Please try again.");
  return v;
}

/** The caller must be signed in, listed in the pod's adminUids and a member of the pod. */
async function requireAdmin(db: Firestore, req: CallRequest) {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please sign in again.");
  const podId = readId(req.data, "podId");
  const podRef = db.collection("pods").doc(podId);
  const [pod, me] = await Promise.all([podRef.get(), podRef.collection("members").doc(uid).get()]);
  const data = pod.data() as PodDoc | undefined;
  if (!data || !me.exists || !(data.adminUids ?? []).includes(uid)) {
    fail("permission-denied", "not-admin", "Only this pod's admins can do that.");
  }
  return { uid, podId, podRef, pod: data };
}

export function statusOf(invite: InviteDoc, nowMs: number): Status {
  if (invite.revokedAt) return "revoked";
  if (invite.usedCount >= invite.maxUses) return "used-up";
  if (invite.expiresAt.toMillis() <= nowMs) return "expired";
  return "active";
}

/** "VPHS-G8": the pod's own setting, else whatever its existing codes use. */
async function codePrefix(db: Firestore, podId: string, pod: PodDoc) {
  const fromPod = pod.codePrefix?.toUpperCase();
  if (fromPod && PREFIX.test(fromPod)) return fromPod.split("-") as [string, string];
  const any = await db.collection("invites").where("podId", "==", podId).limit(1).get();
  const m = any.docs[0]?.get("code")?.match(/^([A-Z0-9]{1,10})-([A-Z0-9]{1,10})-/);
  if (m) return [m[1], m[2]] as [string, string];
  logger.error("Pod has no code prefix", { podId });
  throw new HttpsError("failed-precondition", "This pod isn't set up for codes yet. Ask the Lift Buddy team.", { reason: "no-prefix" });
}

function readSettings(data: unknown) {
  const maxUses = field(data, "maxUses") ?? DEFAULT_CAP;
  const days = field(data, "days") ?? DEFAULT_DAYS;
  if (!USE_CAPS.includes(maxUses as never) || !EXPIRY_DAYS.includes(days as never)) {
    fail("invalid-argument", "bad-settings", "Choose one of the offered limits.");
  }
  return { maxUses: maxUses as number, days: days as number };
}

/** A fresh, unused code. Collisions are vanishingly rare with 8 characters, but check anyway. */
async function newCode(db: Firestore, prefix: [string, string]) {
  for (let i = 0; i < 5; i++) {
    const code = generateCode(prefix[0], prefix[1], MAX_TAIL_LENGTH);
    const clash = await db.collection("invites").where("code", "==", code).limit(1).get();
    if (clash.empty) return code;
  }
  throw new HttpsError("internal", "We couldn't make a new code. Please try again.");
}

function inviteFields(podId: string, createdBy: string, code: string, maxUses: number, days: number, nowMs: number) {
  return {
    code,
    podId,
    type: "pod" as const,
    createdBy,
    maxUses,
    usedCount: 0,
    createdAt: Timestamp.fromMillis(nowMs),
    expiresAt: Timestamp.fromMillis(nowMs + days * DAY_MS),
    revokedAt: null,
    pinnedPhone: null,
  };
}

/** Older codes (the dev seed's) have no createdAt: assume the default lifetime. */
const createdAtOf = (i: InviteWithCreated) => i.createdAt?.toMillis() ?? i.expiresAt.toMillis() - DEFAULT_DAYS * DAY_MS;

/** A replacement keeps the old code's limits, snapped to the choices on offer. */
export function limitsOf(i: InviteWithCreated) {
  const lifetime = i.expiresAt.toMillis() - createdAtOf(i);
  const days = EXPIRY_DAYS.reduce<number>((best, d) => (Math.abs(d * DAY_MS - lifetime) < Math.abs(best * DAY_MS - lifetime) ? d : best), DEFAULT_DAYS);
  const maxUses = USE_CAPS.includes(i.maxUses as never) ? i.maxUses : DEFAULT_CAP;
  return { maxUses, days };
}

// ---------------------------------------------------------------------------

/** Everything the admin page shows: codes (newest first) with who joined each, and all members. */
export async function handleListPodAdmin(db: Firestore, req: CallRequest, nowMs = Date.now()) {
  const { podId, podRef, pod } = await requireAdmin(db, req);
  const [invites, members] = await Promise.all([
    db.collection("invites").where("podId", "==", podId).get(),
    podRef.collection("members").get(),
  ]);

  const admins = new Set(pod.adminUids ?? []);
  const people = members.docs
    .map((d) => ({
      uid: d.id,
      name: (d.get("displayName") as string | null) || "A parent",
      joinedAt: (d.get("joinedAt") as Timestamp | null)?.toMillis() ?? null,
      viaCode: (d.get("viaCode") as string | null) ?? null,
      isAdmin: admins.has(d.id),
    }))
    .sort((a, b) => (b.joinedAt ?? 0) - (a.joinedAt ?? 0));

  const codes = invites.docs
    .map((d) => ({ id: d.id, invite: d.data() as InviteWithCreated }))
    .sort((a, b) => createdAtOf(b.invite) - createdAtOf(a.invite))
    .slice(0, CODES_SHOWN)
    .map(({ id, invite }) => ({
      id,
      code: invite.code,
      status: statusOf(invite, nowMs),
      usedCount: invite.usedCount,
      maxUses: invite.maxUses,
      createdAt: createdAtOf(invite),
      expiresAt: invite.expiresAt.toMillis(),
      revokedAt: invite.revokedAt?.toMillis() ?? null,
      joined: people.filter((p) => p.viaCode === id).map((p) => p.uid),
    }));

  return { schoolName: pod.schoolName, podName: pod.podName, codes, members: people };
}

/** A new pod code (SPEC §6: 25 uses and 30 days unless the admin picks otherwise). */
export async function handleCreatePodCode(db: Firestore, req: CallRequest, nowMs = Date.now()) {
  const { uid, podId, pod } = await requireAdmin(db, req);
  const { maxUses, days } = readSettings(req.data);
  const code = await newCode(db, await codePrefix(db, podId, pod));
  const ref = db.collection("invites").doc();
  await ref.create(inviteFields(podId, uid, code, maxUses, days, nowMs));
  logger.info("Pod code created", { podId, codeId: ref.id, by: uid });
  return { id: ref.id, code };
}

async function loadPodInvite(db: Firestore, podId: string, codeId: string) {
  const ref = db.collection("invites").doc(codeId);
  const snap = await ref.get();
  const invite = snap.data() as InviteDoc | undefined;
  // Don't tell an admin of one pod whether another pod's code exists.
  if (!invite || invite.podId !== podId) fail("not-found", "no-code", "We couldn't find that code.");
  return { ref, invite };
}

/**
 * Revoke a code. Existing members keep their membership. With replace: true,
 * also make a new code with the same limits, in the same write (the two-tap
 * "regenerate" from SPEC §6).
 */
export async function handleRevokePodCode(db: Firestore, req: CallRequest, nowMs = Date.now()) {
  const { uid, podId, pod } = await requireAdmin(db, req);
  const codeId = readId(req.data, "codeId");
  const replace = field(req.data, "replace") === true;
  const { ref, invite } = await loadPodInvite(db, podId, codeId);

  const batch = db.batch();
  // A code that's used up or expired already can't be used: leave it showing why.
  if (statusOf(invite, nowMs) === "active") batch.update(ref, { revokedAt: Timestamp.fromMillis(nowMs) });

  let created: { id: string; code: string } | null = null;
  if (replace) {
    const { maxUses, days } = limitsOf(invite);
    const code = await newCode(db, await codePrefix(db, podId, pod));
    const newRef = db.collection("invites").doc();
    batch.create(newRef, inviteFields(podId, uid, code, maxUses, days, nowMs));
    created = { id: newRef.id, code };
  }
  await batch.commit();
  logger.info(replace ? "Pod code replaced" : "Pod code revoked", { podId, codeId, by: uid, newCodeId: created?.id });
  return { replacedBy: created };
}

/**
 * Remove a parent from this pod: their membership and listing here go; their
 * other pods are untouched. If this was their last pod, their stored number
 * goes too. The admin should replace the code if they mustn't rejoin.
 */
export async function handleRemoveMember(db: Firestore, req: CallRequest) {
  const { uid, podId, podRef, pod } = await requireAdmin(db, req);
  const target = readId(req.data, "uid");
  if (target === uid) fail("failed-precondition", "self", "You can't remove yourself here.");
  if ((pod.adminUids ?? []).includes(target)) fail("failed-precondition", "admin", "Admins can't be removed here.");

  const memberRef = podRef.collection("members").doc(target);
  const member = await memberRef.get();
  if (!member.exists) fail("not-found", "not-member", "That parent isn't in this pod any more.");

  const elsewhere = await db.collectionGroup("members").where("uid", "==", target).get();
  const otherPods = elsewhere.docs.filter((d) => d.ref.parent.parent?.id !== podId).length;

  const batch = db.batch();
  batch.delete(memberRef);
  batch.delete(podRef.collection("listings").doc(target));
  if (otherPods === 0) batch.delete(db.collection("memberContacts").doc(target));
  await batch.commit();
  logger.info("Member removed", { podId, member: target, by: uid, otherPods });
  return { viaCode: (member.get("viaCode") as string | null) ?? null };
}
