import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { Membership } from "../session";
import { withStatus, type ListingDoc, type ListingFields, type ListingStatus } from "./listing";

/**
 * A parent has one listing, copied into every pod they belong to. Write all
 * the copies in one batch so they can't drift apart (e.g. paused in Grade 8
 * but still active in Grade 9).
 */
export async function saveListing(uid: string, memberships: Membership[], fields: ListingFields) {
  const data = { ...fields, updatedAt: serverTimestamp() };
  const batch = writeBatch(db);
  for (const m of memberships) batch.set(doc(db, "pods", m.podId, "listings", uid), data);
  await batch.commit();
}

/** Pause or resume: the saved listing with only its status changed. */
export function setListingStatus(uid: string, memberships: Membership[], listing: ListingDoc, status: ListingStatus) {
  return saveListing(uid, memberships, withStatus(listing, status));
}
