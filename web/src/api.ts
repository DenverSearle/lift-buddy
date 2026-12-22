import { httpsCallable } from "firebase/functions";
import type { AdminData } from "./admin/admin";
import { functions } from "./firebase";

export interface PodInfo {
  schoolName: string;
  podName: string;
}

export const validateInvite = httpsCallable<{ code: string }, PodInfo>(functions, "validateInvite");
export const redeemInvite = httpsCallable<{ code: string }, { podId: string; alreadyMember: boolean }>(
  functions,
  "redeemInvite",
);

/** A pod member's number for the WhatsApp handoff. Logged server-side as a contactEvent. */
export const revealContact = httpsCallable<{ toUid: string }, { phone: string }>(functions, "revealContact");

// Pod admin (SPEC §5.9). The server checks the caller is one of the pod's admins.
export const listPodAdmin = httpsCallable<{ podId: string }, AdminData>(functions, "listPodAdmin");
export const createPodCode = httpsCallable<{ podId: string; maxUses: number; days: number }, { id: string; code: string }>(
  functions,
  "createPodCode",
);
export const revokePodCode = httpsCallable<
  { podId: string; codeId: string; replace: boolean },
  { replacedBy: { id: string; code: string } | null }
>(functions, "revokePodCode");
export const removeMember = httpsCallable<{ podId: string; uid: string }, { viaCode: string | null }>(functions, "removeMember");
