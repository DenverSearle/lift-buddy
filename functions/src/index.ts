import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { onCall } from "firebase-functions/v2/https";
import { handleCreatePodCode, handleListPodAdmin, handleRemoveMember, handleRevokePodCode } from "./admin/podAdmin";
import { handleRevealContact } from "./contacts/reveal";
import { handleRedeemInvite, handleValidateInvite } from "./invites/redeem";

initializeApp();
const db = getFirestore();

// Johannesburg: keeps the pilot's (POPIA-covered) data processing in-country.
setGlobalOptions({ region: "africa-south1", maxInstances: 10 });

/** Pre-sign-in code check. Returns { schoolName, podName }. */
export const validateInvite = onCall((req) => handleValidateInvite(db, req));

/** Redeem a code after Google sign-in and phone OTP. Returns { podId, alreadyMember }. */
export const redeemInvite = onCall((req) => handleRedeemInvite(db, req));

/** A pod member's WhatsApp number, logged as a contactEvent. Returns { phone }. */
export const revealContact = onCall((req) => handleRevealContact(db, req));

// Pod admin (SPEC §5.9). Each checks the caller is in the pod's adminUids.
/** Codes with who joined each, and the pod's members. */
export const listPodAdmin = onCall((req) => handleListPodAdmin(db, req));

/** A new pod code. Returns { id, code }. */
export const createPodCode = onCall((req) => handleCreatePodCode(db, req));

/** Revoke a code, optionally replacing it. Returns { replacedBy }. */
export const revokePodCode = onCall((req) => handleRevokePodCode(db, req));

/** Remove a parent from the pod (not their other pods). */
export const removeMember = onCall((req) => handleRemoveMember(db, req));
