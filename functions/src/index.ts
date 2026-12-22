import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { onCall } from "firebase-functions/v2/https";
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
