import { httpsCallable } from "firebase/functions";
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
